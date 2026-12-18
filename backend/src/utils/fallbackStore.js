const fs = require("fs");
const path = require("path");

const DATA_FILE = path.join(__dirname, "..", "..", ".fallback-state.json");
const COLLECTIONS = ["users", "rides", "notifications", "ratings", "safetyReports", "trustedContacts", "chatMessages", "withdrawals", "complaints"];

const SEED_USERS = [
  { _id: "seed-admin-1", name: "DIRECT RIDE Admin", email: "info@directride.com", phone: "+250788000001", password: "DIRECTRIDE123@", role: "admin", isOnline: false, availabilityFrom: "08:00", availabilityTo: "18:00" },
  { _id: "seed-passenger-1", name: "Jean Umunyana", email: "passenger@asmbooking.com", phone: "+250788123456", password: "Passenger@123", role: "passenger" },
  { _id: "seed-driver-1", name: "Paul Ndayisaba", email: "driver@asmbooking.com", phone: "+250788987654", password: "Driver@123", role: "driver", isOnline: false, availabilityFrom: "08:00", availabilityTo: "18:00", plateNumber: "RAB 001 A", vehicleModel: "Toyota Corolla", vehicleType: "car", serviceCategories: ["car"], driverCode: "DRV001", verificationStatus: "approved", isVerified: true, rating: 4.8, totalRides: 0, earnings: 0, documents: { profileImage: "" }, lastLocation: { type: "Point", coordinates: [30.0619, -1.9441], updatedAt: new Date().toISOString() }, profileImage: "" },
];

const state = {
  users: [],
  rides: [],
  online: {},
  notifications: [],
  ratings: [],
  safetyReports: [],
  trustedContacts: [],
  chatMessages: [],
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

const mergeSeedUsers = () => {
  let changed = false;
  SEED_USERS.forEach((seed) => {
    let u = state.users.find((x) => String(x.email).toLowerCase() === String(seed.email).toLowerCase());
    if (!u) { state.users.push({ ...seed }); changed = true; return; }
    Object.keys(seed).forEach((k) => {
      if (u[k] === undefined || u[k] === null) { u[k] = seed[k]; changed = true; }
    });
    if (!Array.isArray(u.serviceCategories) || u.serviceCategories.length === 0) { u.serviceCategories = seed.serviceCategories || ["car"]; changed = true; }
    if (!u.documents || typeof u.documents !== "object") { u.documents = seed.documents || { profileImage: "" }; changed = true; }
    if (u.verificationStatus === undefined) { u.verificationStatus = seed.verificationStatus || "pending"; changed = true; }
    if (u.isVerified === undefined) { u.isVerified = u.verificationStatus === "approved"; changed = true; }
    if (u.verificationStatus === "rejected") u.isVerified = false;
  });
  return changed;
};

loadState();
if (mergeSeedUsers()) persistState();
if (!fs.existsSync(DATA_FILE)) persistState();

module.exports = { state, makeId, persistState, loadState };
