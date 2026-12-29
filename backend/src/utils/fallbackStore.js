const fs = require("fs");
const path = require("path");
const { isHashed, hashPasswordSync } = require("./passwords");

// Offline / development data store used when MongoDB is not connected.
// The file location can be overridden (tests use an isolated temp file).
const DATA_FILE = process.env.FALLBACK_STATE_FILE
  ? path.resolve(process.env.FALLBACK_STATE_FILE)
  : path.join(__dirname, "..", "..", ".fallback-state.json");
const COLLECTIONS = ["users", "rides", "notifications", "ratings", "safetyReports", "trustedContacts", "chatMessages", "conversations", "withdrawals", "complaints", "promotions", "walletTransactions", "settings", "policies", "policyAcceptances", "auditLogs", "documents", "documentShares", "counters", "vehicleCategories", "vehicles", "pricingZones", "pricingRules", "roadSections", "fareQuotes"];

// Seed accounts come only from environment variables (see .env.example).
// An account is seeded only when both its EMAIL and PASSWORD are set.
// Existing accounts are never overwritten (their password is left as is).
const seedFromEnv = (prefix, base) => {
  const email = process.env[`SEED_${prefix}_EMAIL`];
  const password = process.env[`SEED_${prefix}_PASSWORD`];
  if (!email || !password) return null;
  return {
    ...base,
    email: String(email).toLowerCase().trim(),
    password,
    name: process.env[`SEED_${prefix}_NAME`] || base.name,
    phone: process.env[`SEED_${prefix}_PHONE`] || base.phone,
  };
};

const buildSeedUsers = () => [
  seedFromEnv("ADMIN", { _id: "seed-admin-1", name: "DIRECT RIDE Admin", phone: "", role: "admin", isOnline: false }),
  seedFromEnv("PASSENGER", { _id: "seed-passenger-1", name: "Demo Passenger", phone: "", role: "passenger" }),
  seedFromEnv("DRIVER", {
    _id: "seed-driver-1", name: "Demo Driver", phone: "", role: "driver", isOnline: false,
    availabilityFrom: "08:00", availabilityTo: "18:00",
    plateNumber: process.env.SEED_DRIVER_PLATE || "", vehicleModel: process.env.SEED_DRIVER_VEHICLE_MODEL || "",
    vehicleType: "car", serviceCategories: ["car"], verificationStatus: "approved", isVerified: true,
    rating: 0, totalRides: 0, earnings: 0, documents: { profileImage: "" }, profileImage: "",
  }),
].filter(Boolean);

const state = {
  users: [],
  rides: [],
  online: {},
  notifications: [],
  ratings: [],
  safetyReports: [],
  trustedContacts: [],
  chatMessages: [],
  conversations: [],
};
const makeId = (p = "id") => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const persistState = () => {
  try {
    const snapshot = {};
    COLLECTIONS.forEach((k) => { if (state[k] !== undefined) snapshot[k] = state[k]; });
    fs.writeFileSync(DATA_FILE, JSON.stringify(snapshot, null, 2));
  } catch (e) {
    console.error("Failed to persist fallback data:", e.message);
  }
};

const loadState = () => {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
      COLLECTIONS.forEach((k) => { if (parsed[k] !== undefined) state[k] = parsed[k]; });
      console.log("Loaded fallback data from", DATA_FILE);
    }
  } catch (e) {
    console.error("Failed to load fallback data:", e.message);
  }
};

// Older offline data stored passwords in plaintext. Hash them in memory so
// plaintext is never compared or written back; the file is rewritten with
// hashes on the next persist. Accounts and passwords stay the same.
const hashLegacyPasswords = () => {
  let changed = false;
  state.users.forEach((u) => {
    if (u.password && !isHashed(u.password)) { u.password = hashPasswordSync(u.password); changed = true; }
  });
  return changed;
};

const mergeSeedUsers = () => {
  let changed = false;
  buildSeedUsers().forEach((seed) => {
    const u = state.users.find((x) => String(x.email).toLowerCase() === seed.email);
    if (!u) {
      // The fixed seed id may already belong to another account (e.g. the seed email was changed
      // in .env): never reuse it, or two people would share one id (chats, rides, payments).
      const taken = state.users.some((x) => String(x._id) === seed._id);
      state.users.push({ ...seed, _id: taken ? makeId("user") : seed._id, password: hashPasswordSync(seed.password), createdAt: new Date().toISOString() });
      changed = true;
    }
  });
  return changed;
};

// Repair accounts that share one id. The first keeps the id and every record that points to it.
// - Different people (different emails): each later one gets its own new id; login and profile unchanged.
// - The same person listed twice (same email): the later copy is dropped. Sign-in always found the
//   first copy, so the later one could not be used.
const repairDuplicateUserIds = () => {
  let changed = false;
  const firstById = new Map();
  const drop = new Set();
  state.users.forEach((u) => {
    const id = String(u._id);
    const first = firstById.get(id);
    if (!first) { firstById.set(id, u); return; }
    if (String(first.email || "").toLowerCase() === String(u.email || "").toLowerCase()) {
      console.warn(`Account ${u.email || id} was listed twice; the extra copy was removed`);
      drop.add(u);
    } else {
      const fresh = makeId("user");
      console.warn(`Account id ${id} was shared by two people; ${u.email || u.phone || u.name} now has id ${fresh}`);
      u._id = fresh;
    }
    changed = true;
  });
  if (drop.size) state.users = state.users.filter((u) => !drop.has(u));
  return changed;
};

loadState();
const migrated = hashLegacyPasswords();
const repaired = repairDuplicateUserIds();
const seeded = mergeSeedUsers();
if (migrated || repaired || seeded || !fs.existsSync(DATA_FILE)) persistState();

module.exports = { state, makeId, persistState, loadState, DATA_FILE };
