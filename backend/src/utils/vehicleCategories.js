// Vehicle categories and registered vehicles: storage (MongoDB or offline file), validation,
// fare estimates, arrival estimates and driver eligibility. Used by the admin screens, the
// passenger booking flow and driver matching, so every part of the app reads the same data.
const mongoose = require("mongoose");
const VehicleCategory = require("../models/VehicleCategory");
const Vehicle = require("../models/Vehicle");
const Setting = require("../models/Setting");
const User = require("../models/User");
const Driver = require("../models/Driver");
const Ride = require("../models/Ride");
const { state, makeId } = require("./fallbackStore");
const { rideMoney } = require("./money");

const dbReady = () => mongoose.connection.readyState === 1;
const T = (v) => mongoose.trusted(v);
const httpError = (status, message, code, data) => Object.assign(new Error(message), { statusCode: status, code, data });

const STATUSES = ["draft", "published", "unpublished", "archived"];
const VEHICLE_KINDS = ["car", "suv", "electric", "van", "minibus", "bus", "motorcycle", "other"];
// The passenger app groups categories by service (REQUEST, OUTSIDE KIGALI, RENT) and, inside
// each, by level (Ride or VIP). Older categories saved with service "ride" or "vip" are REQUEST;
// without a level they are VIP when the name or key says so, otherwise Ride.
const SERVICES = ["request", "outside_kigali", "rent"];
const TIERS = ["ride", "vip"];
const serviceOf = (c) => (SERVICES.includes(c?.service) ? c.service : "request");
const tierOf = (c) => (TIERS.includes(c?.tier) ? c.tier : c?.service === "vip" || /\bvip\b/i.test(`${c?.name || ""} ${c?.key || ""}`.replace(/[-_]/g, " ")) ? "vip" : "ride");
const DRIVER_VEHICLE_TYPES = ["bike", "car", "auto", "van"]; // types drivers choose at registration
const CURRENCIES = ["RWF", "USD", "EUR", "KES", "UGX", "TZS"];
const BOOKABLE_CURRENCIES = ["RWF"]; // payments (mobile money, wallet, cash) are settled in RWF
const VEHICLE_STATUSES = ["active", "inactive", "maintenance"];
const BUSY_RIDE_STATUSES = ["accepted", "arrived", "picked_up", "in_progress"];
const ROAD_FACTOR = 1.3; // straight-line distance -> approximate road distance
const MAX_PICKUP_KM = 25;
const plain = (d) => (d && typeof d.toObject === "function" ? d.toObject() : d ? { ...d } : d);
const idOf = (d) => (d ? String(d._id || d.id || "") : "");
const round10 = (n) => Math.round(n / 10) * 10;
const plateKeyOf = (plate) => String(plate || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// ---------------------------------------------------------------- default categories
// Created once, on first use, from the pricing already configured in Settings (car / van / bike)
// and the price levels the passenger app used so far. Administrators can change or remove them.
const DEFAULT_SPECS = [
  { key: "4seats", name: "Ride – 4 Seats", description: "Standard sedan for everyday trips.", vehicleType: "car", icon: "car", capacity: 4, from: "car", factor: 1, eligible: ["car"] },
  { key: "luxury", name: "Luxury / SUV", description: "Premium comfort in a luxury car or SUV.", vehicleType: "suv", icon: "car-sports", capacity: 4, from: "car", factor: 1.8, eligible: [] },
  { key: "electric", name: "Electric", description: "Eco-friendly electric vehicle.", vehicleType: "electric", icon: "leaf", capacity: 4, from: "car", factor: 1.2, eligible: [] },
  { key: "7seats", name: "7 Seats", description: "Family and group trips.", vehicleType: "van", icon: "van-passenger", capacity: 7, from: "van", factor: 1, eligible: ["van"] },
  { key: "12seats", name: "12 Seats", description: "Large groups and events.", vehicleType: "minibus", icon: "bus", capacity: 12, from: "van", factor: 1.35, eligible: [] },
  { key: "moto", name: "Moto Taxi", description: "Fast and affordable, one passenger.", vehicleType: "motorcycle", icon: "motorbike", capacity: 1, from: "bike", factor: 1, eligible: ["bike"], speed: 30 },
  { key: "women", name: "Women Plus", description: "Rides with women drivers.", vehicleType: "car", icon: "human-female", capacity: 4, from: "car", factor: 1.1, eligible: [] },
  { key: "tourist", name: "The Tourist", description: "Comfortable rides for visitors and tours.", vehicleType: "car", icon: "camera", capacity: 4, from: "car", factor: 1.4, eligible: [] },
];

async function pricingSettings() {
  if (!dbReady()) return state.settings?.pricing || Setting.PRICING_DEFAULT;
  const doc = await Setting.findOne({ key: "pricing" }).lean();
  return doc?.value || Setting.PRICING_DEFAULT;
}

async function seededFlag(set) {
  if (!dbReady()) {
    if (set) state.settings = { ...(state.settings || {}), vehicleCategoriesSeeded: true };
    return !!state.settings?.vehicleCategoriesSeeded;
  }
  if (set) { await Setting.updateOne({ key: "vehicleCategoriesSeeded" }, { value: true }, { upsert: true }); return true; }
  return !!(await Setting.findOne({ key: "vehicleCategoriesSeeded" }).lean());
}

let seeding = null;
// Adds the default categories the first time the feature is used. Never runs again once done,
// so categories an administrator deletes do not come back.
async function ensureDefaults() {
  if (seeding) return seeding;
  seeding = (async () => {
    if (await seededFlag(false)) return;
    const existing = dbReady() ? await VehicleCategory.countDocuments({}) : (state.vehicleCategories || []).length;
    if (!existing) {
      const pricing = await pricingSettings();
      const base = (cat) => (pricing.categories || []).find((c) => c.category === cat) || Setting.PRICING_DEFAULT.categories.find((c) => c.category === cat);
      const now = new Date();
      const docs = DEFAULT_SPECS.map((s, i) => {
        const p = base(s.from);
        return {
          key: s.key, name: s.name, description: s.description, vehicleType: s.vehicleType, icon: s.icon, image: "",
          capacity: s.capacity,
          baseFare: round10(p.baseFare * s.factor), pricePerKm: round10(p.pricePerKm * s.factor),
          pricePerMinute: round10((p.pricePerMinute || 0) * s.factor), minimumFare: round10((p.minimumFare || 0) * s.factor),
          currency: "RWF", averageSpeedKmh: s.speed || 25, eligibleVehicleTypes: s.eligible,
          status: "published", isAvailable: true, displayOrder: i + 1, publishedAt: now, createdBy: "system", updatedBy: "system",
        };
      });
      if (dbReady()) await VehicleCategory.insertMany(docs);
      else state.vehicleCategories = docs.map((d) => ({ _id: makeId("vcat"), ...d, publishedAt: now.toISOString(), createdAt: now.toISOString(), updatedAt: now.toISOString() }));
    }
    await seededFlag(true);
  })();
  try { await seeding; } finally { seeding = null; }
  await ensureFixedServices();
}

// The fixed-price services of the passenger app (REQUEST VIP, OUTSIDE KIGALI Ride and VIP, RENT
// Sedan and VIP) each need a category to book with. Added once, only where the service and level
// has none yet, with the starting prices (Admin > Vehicle Categories > Fixed price); REQUEST Ride
// categories without a fixed price get 10,000 RWF. Administrators can change or remove all of it.
const REQUEST_RIDE_FARE = 10000;
const FIXED_SPECS = [
  { key: "vip", name: "VIP", fixedFare: 250000, service: "request", tier: "vip", description: "Premium car and service.", vehicleType: "suv", icon: "crown", capacity: 4, eligible: ["car"] },
  { key: "outside-ride", name: "Outside Kigali – Ride", fixedFare: 100000, service: "outside_kigali", tier: "ride", description: "Trips from outside Kigali.", vehicleType: "car", icon: "highway", capacity: 4, eligible: ["car"] },
  { key: "outside-vip", name: "Outside Kigali – VIP", fixedFare: 250000, service: "outside_kigali", tier: "vip", description: "Premium trips from outside Kigali.", vehicleType: "suv", icon: "crown", capacity: 4, eligible: ["car"] },
  { key: "rent-sedan", name: "Sedan", fixedFare: 60000, service: "rent", tier: "ride", description: "Suitable for standard personal and business travel.", vehicleType: "car", icon: "car-side", capacity: 4, eligible: ["car"] },
  { key: "rent-vip", name: "VIP – Jeep / SUV", fixedFare: 80000, service: "rent", tier: "vip", description: "SUV – 4 Seats · SUV – 7 Seats · Sunroof · 12 Seats", vehicleType: "suv", icon: "car-estate", capacity: 12, eligible: ["car", "van"] },
];
let fixing = null;
async function ensureFixedServices() {
  if (fixing) return fixing;
  fixing = (async () => {
    const done = dbReady() ? !!(await Setting.findOne({ key: "fixedServicesSeeded" }).lean()) : !!state.settings?.fixedServicesSeeded;
    if (done) return;
    const all = dbReady() ? await VehicleCategory.find({}).lean() : (state.vehicleCategories || []);
    const live = all.filter((c) => c.status !== "archived");
    const now = new Date();
    const add = FIXED_SPECS.filter((f) => !live.some((c) => serviceOf(c) === f.service && tierOf(c) === f.tier) && !all.some((c) => c.key === f.key));
    const order = all.reduce((m, c) => Math.max(m, Number(c.displayOrder) || 0), 0);
    const docs = add.map((f, i) => ({
      key: f.key, name: f.name, service: f.service, tier: f.tier, description: f.description, vehicleType: f.vehicleType, icon: f.icon, image: "",
      capacity: f.capacity, baseFare: 0, pricePerKm: 0, pricePerMinute: 0, minimumFare: 0, fixedFare: f.fixedFare, currency: "RWF", averageSpeedKmh: 25,
      eligibleVehicleTypes: f.eligible, status: "published", isAvailable: true, displayOrder: order + i + 1, publishedAt: now, createdBy: "system", updatedBy: "system",
    }));
    const rideKeys = live.filter((c) => serviceOf(c) === "request" && tierOf(c) === "ride" && !Number(c.fixedFare)).map((c) => c.key);
    if (dbReady()) {
      if (docs.length) await VehicleCategory.insertMany(docs);
      if (rideKeys.length) await VehicleCategory.updateMany({ key: T({ $in: rideKeys }) }, { $set: { fixedFare: REQUEST_RIDE_FARE } });
      await Setting.updateOne({ key: "fixedServicesSeeded" }, { value: true }, { upsert: true });
    } else {
      (state.vehicleCategories || []).forEach((c) => { if (rideKeys.includes(c.key)) c.fixedFare = REQUEST_RIDE_FARE; });
      state.vehicleCategories = [...(state.vehicleCategories || []), ...docs.map((d) => ({ _id: makeId("vcat"), ...d, publishedAt: now.toISOString(), createdAt: now.toISOString(), updatedAt: now.toISOString() }))];
      state.settings = { ...(state.settings || {}), fixedServicesSeeded: true };
    }
  })();
  try { await fixing; } finally { fixing = null; }
}

// ---------------------------------------------------------------- categories
const sortCategories = (list, sort) => {
  const by = {
    name: (a, b) => a.name.localeCompare(b.name),
    capacity: (a, b) => a.capacity - b.capacity || a.name.localeCompare(b.name),
    fare: (a, b) => (a.baseFare + a.pricePerKm) - (b.baseFare + b.pricePerKm),
    updated: (a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0),
    order: (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0) || a.name.localeCompare(b.name),
  };
  return list.slice().sort(by[sort] || by.order);
};

async function listCategories({ statuses, q, sort } = {}) {
  await ensureDefaults();
  let list = dbReady()
    ? (await VehicleCategory.find(statuses ? { status: T({ $in: statuses }) } : {}).lean()).map((c) => ({ ...c, _id: String(c._id) }))
    : (state.vehicleCategories || []).filter((c) => !statuses || statuses.includes(c.status)).map((c) => ({ ...c }));
  const term = String(q || "").trim().toLowerCase();
  if (term) list = list.filter((c) => [c.name, c.key, c.description, c.vehicleType].some((v) => String(v || "").toLowerCase().includes(term)));
  return sortCategories(list, sort);
}

const publishedCategories = () => listCategories({ statuses: ["published"] });

async function getCategory(idOrKey) {
  await ensureDefaults();
  const v = String(idOrKey || "").trim();
  if (!v) return null;
  if (dbReady()) {
    const doc = mongoose.isValidObjectId(v) ? await VehicleCategory.findById(v).lean() : await VehicleCategory.findOne({ key: v.toLowerCase() }).lean();
    return doc ? { ...doc, _id: String(doc._id) } : null;
  }
  const c = (state.vehicleCategories || []).find((x) => x._id === v || x.key === v.toLowerCase());
  return c ? { ...c } : null;
}

const slugify = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

const numField = (body, name, label, { min = 0, max = 1000000, integer = false } = {}) => {
  const raw = body[name];
  if (raw === undefined || raw === null || raw === "") return { missing: true };
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    return { error: `${label} must be ${integer ? "a whole number" : "a number"} between ${min.toLocaleString("en-US")} and ${max.toLocaleString("en-US")}.` };
  }
  return { value: n };
};

// Validates create (partial=false) or edit (partial=true) input. Unknown fields are ignored.
function cleanCategoryInput(body = {}, { partial = false } = {}) {
  const out = {};
  const req = (name) => !partial || body[name] !== undefined;

  if (req("name")) {
    const name = String(body.name || "").trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 60) return { error: "Name must be 2 to 60 characters." };
    out.name = name;
  }
  if (!partial && body.key !== undefined && body.key !== "") {
    const key = String(body.key).trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(key)) return { error: "Code may use lowercase letters, digits and dashes (2–40 characters)." };
    out.key = key;
  }
  if (body.description !== undefined) {
    const d = String(body.description || "").trim();
    if (d.length > 300) return { error: "Description must be at most 300 characters." };
    out.description = d;
  }
  if (req("vehicleType")) {
    const vt = String(body.vehicleType || "car").trim().toLowerCase();
    if (!VEHICLE_KINDS.includes(vt)) return { error: `Vehicle type must be one of: ${VEHICLE_KINDS.join(", ")}.` };
    out.vehicleType = vt;
  }
  if (body.service !== undefined && body.service !== "") {
    const sv = String(body.service).trim().toLowerCase();
    if (![...SERVICES, ...TIERS].includes(sv)) return { error: "Service must be REQUEST, OUTSIDE KIGALI or RENT." };
    out.service = TIERS.includes(sv) ? "request" : sv; // older apps sent "ride" / "vip"
    if (sv === "vip" && (body.tier === undefined || body.tier === "")) out.tier = "vip";
  }
  if (body.tier !== undefined && body.tier !== "") {
    const tr = String(body.tier).trim().toLowerCase();
    if (!TIERS.includes(tr)) return { error: "Level must be Ride or VIP." };
    out.tier = tr;
  }
  if (body.icon !== undefined) {
    const icon = String(body.icon || "car").trim();
    if (!/^[a-z0-9-]{2,40}$/.test(icon)) return { error: "Icon name is not valid." };
    out.icon = icon;
  }
  const nums = [
    ["capacity", "Passenger capacity", { min: 1, max: 60, integer: true }, true],
    ["baseFare", "Base fare", {}, true],
    ["pricePerKm", "Fare per kilometre", {}, true],
    ["pricePerMinute", "Fare per minute", {}, false],
    ["minimumFare", "Minimum fare", {}, false],
    ["fixedFare", "Fixed price", { max: 100000000 }, false],
    ["averageSpeedKmh", "Average speed", { min: 5, max: 120 }, false],
    ["displayOrder", "Display order", { min: 0, max: 999, integer: true }, false],
  ];
  for (const [name, label, opts, required] of nums) {
    const r = numField(body, name, label, opts);
    if (r.error) return { error: r.error };
    if (r.missing) { if (required && !partial) return { error: `${label} is required.` }; continue; }
    out[name] = r.value;
  }
  if (body.currency !== undefined) {
    const cur = String(body.currency || "RWF").trim().toUpperCase();
    if (!CURRENCIES.includes(cur)) return { error: `Currency must be one of: ${CURRENCIES.join(", ")}.` };
    out.currency = cur;
  }
  if (body.eligibleVehicleTypes !== undefined) {
    const list = Array.isArray(body.eligibleVehicleTypes) ? body.eligibleVehicleTypes : String(body.eligibleVehicleTypes || "").split(",");
    const types = [...new Set(list.map((x) => String(x).trim().toLowerCase()).filter(Boolean))];
    const bad = types.filter((x) => !DRIVER_VEHICLE_TYPES.includes(x));
    if (bad.length) return { error: `Unknown driver vehicle type: ${bad.join(", ")}.` };
    out.eligibleVehicleTypes = types;
  }
  if (body.isAvailable !== undefined) out.isAvailable = body.isAvailable === true || body.isAvailable === "true";
  if (!partial && body.status !== undefined) {
    if (!["draft", "published"].includes(body.status)) return { error: "A new category is saved as a draft or published." };
    out.status = body.status;
  }
  return { value: out };
}

const publishProblem = (c) => {
  if (!BOOKABLE_CURRENCIES.includes(c.currency || "RWF")) return `Only categories priced in ${BOOKABLE_CURRENCIES.join(", ")} can be published, because payments are settled in ${BOOKABLE_CURRENCIES.join(", ")}.`;
  if (!(c.capacity >= 1)) return "Set the passenger capacity before publishing.";
  if (!(Number(c.fixedFare) > 0 || Number(c.baseFare) > 0 || Number(c.pricePerKm) > 0 || Number(c.minimumFare) > 0)) return "Set the fares (or a fixed price) before publishing.";
  return null;
};

async function keyTaken(key, exceptId) {
  if (dbReady()) return !!(await VehicleCategory.findOne({ key, ...(exceptId ? { _id: T({ $ne: exceptId }) } : {}) }).lean());
  return (state.vehicleCategories || []).some((c) => c.key === key && c._id !== exceptId);
}

async function nameTaken(name, exceptId) {
  const n = name.toLowerCase();
  const list = await listCategories({ statuses: ["draft", "published", "unpublished"] });
  return list.some((c) => c.name.toLowerCase() === n && String(c._id) !== String(exceptId || ""));
}

async function createCategory(input, actorId) {
  const { value, error } = cleanCategoryInput(input, { partial: false });
  if (error) throw httpError(400, error);
  await ensureDefaults();
  if (await nameTaken(value.name)) throw httpError(409, "A category with this name already exists.", "DUPLICATE_NAME");
  let key = value.key || slugify(value.name) || "category";
  if (value.key && await keyTaken(key)) throw httpError(409, "This category code is already used.", "DUPLICATE_KEY");
  if (!value.key) { const root = key.slice(0, 34); let i = 2; while (await keyTaken(key)) key = `${root}-${i++}`; }
  const status = value.status || "draft";
  const doc = {
    description: "", vehicleType: "car", icon: "car", image: "", pricePerMinute: 0, minimumFare: 0, currency: "RWF",
    averageSpeedKmh: 25, eligibleVehicleTypes: [], isAvailable: true, displayOrder: 0,
    ...value, key, status, createdBy: String(actorId || ""), updatedBy: String(actorId || ""),
  };
  if (!value.displayOrder && value.displayOrder !== 0) {
    const all = await listCategories({});
    doc.displayOrder = Math.min(999, all.reduce((m, c) => Math.max(m, c.displayOrder || 0), 0) + 1);
  }
  if (status === "published") {
    const problem = publishProblem(doc);
    if (problem) throw httpError(400, problem, "CANNOT_PUBLISH");
    doc.publishedAt = new Date();
  }
  if (dbReady()) { const created = await VehicleCategory.create(doc); return { ...created.toObject(), _id: String(created._id) }; }
  const now = new Date().toISOString();
  const row = { _id: makeId("vcat"), ...doc, publishedAt: doc.publishedAt ? now : undefined, createdAt: now, updatedAt: now };
  state.vehicleCategories = state.vehicleCategories || [];
  state.vehicleCategories.push(row);
  return { ...row };
}

async function saveCategory(id, changes) {
  if (dbReady()) {
    const doc = await VehicleCategory.findByIdAndUpdate(id, { $set: changes }, { new: true, runValidators: true }).lean();
    return doc ? { ...doc, _id: String(doc._id) } : null;
  }
  const c = (state.vehicleCategories || []).find((x) => x._id === id);
  if (!c) return null;
  const now = new Date().toISOString();
  Object.entries(changes).forEach(([k, v]) => { c[k] = v instanceof Date ? v.toISOString() : v; });
  c.updatedAt = now;
  return { ...c };
}

async function updateCategory(cat, input, actorId) {
  const { value, error } = cleanCategoryInput(input, { partial: true });
  if (error) throw httpError(400, error);
  if (cat.status === "archived") throw httpError(409, "Restore this category before editing it.", "ARCHIVED");
  if (value.name && await nameTaken(value.name, cat._id)) throw httpError(409, "A category with this name already exists.", "DUPLICATE_NAME");
  const next = { ...cat, ...value };
  if (cat.status === "published") {
    const problem = publishProblem(next);
    if (problem) throw httpError(400, `${problem} Unpublish the category first to save these values.`, "CANNOT_PUBLISH");
  }
  return saveCategory(cat._id, { ...value, updatedBy: String(actorId || "") });
}

// published / unpublished / archived. Archived categories are hidden everywhere except history.
async function setCategoryStatus(cat, status, actorId) {
  if (!["published", "unpublished", "archived"].includes(status)) throw httpError(400, "Status must be published, unpublished or archived.");
  if (cat.status === status) return cat;
  if (status === "published") {
    const problem = publishProblem(cat);
    if (problem) throw httpError(400, problem, "CANNOT_PUBLISH");
  }
  if (status === "unpublished" && cat.status === "draft") throw httpError(409, "A draft is not published yet.", "NOT_PUBLISHED");
  const changes = { status, updatedBy: String(actorId || "") };
  if (status === "published") changes.publishedAt = new Date();
  if (status === "archived") changes.archivedAt = new Date();
  return saveCategory(cat._id, changes);
}

async function categoryUsage(cat) {
  if (dbReady()) {
    const [rides, activeRides, vehicles] = await Promise.all([
      Ride.countDocuments({ vehicleCategory: cat.key }),
      Ride.countDocuments({ vehicleCategory: cat.key, status: T({ $nin: ["completed", "cancelled"] }) }),
      Vehicle.countDocuments({ category: cat._id }),
    ]);
    return { rides, activeRides, vehicles };
  }
  const rides = (state.rides || []).filter((r) => r.vehicleCategory === cat.key);
  return {
    rides: rides.length,
    activeRides: rides.filter((r) => !["completed", "cancelled"].includes(r.status)).length,
    vehicles: (state.vehicles || []).filter((v) => v.category === cat._id).length,
  };
}

// Permanent deletion only for categories that no booking or vehicle refers to.
async function deleteCategory(cat) {
  const usage = await categoryUsage(cat);
  if (usage.rides || usage.vehicles) {
    const parts = [];
    if (usage.rides) parts.push(`${usage.rides} booking${usage.rides === 1 ? "" : "s"}${usage.activeRides ? ` (${usage.activeRides} active)` : ""}`);
    if (usage.vehicles) parts.push(`${usage.vehicles} registered vehicle${usage.vehicles === 1 ? "" : "s"}`);
    throw httpError(409, `This category is used by ${parts.join(" and ")}, so it cannot be deleted. Archive it instead to hide it from new bookings while keeping the records.`, "CATEGORY_IN_USE", usage);
  }
  if (dbReady()) await VehicleCategory.deleteOne({ _id: cat._id });
  else state.vehicleCategories = (state.vehicleCategories || []).filter((c) => c._id !== cat._id);
  return usage;
}

// ---------------------------------------------------------------- vehicles
async function listVehicles({ category, includeArchived = false, q } = {}) {
  let list;
  if (dbReady()) {
    const filter = {};
    if (category) filter.category = category;
    if (!includeArchived) filter.status = T({ $ne: "archived" });
    list = (await Vehicle.find(filter).sort({ createdAt: -1 }).lean()).map((v) => ({ ...v, _id: String(v._id), category: String(v.category), driver: v.driver ? String(v.driver) : null }));
  } else {
    list = (state.vehicles || []).filter((v) => (!category || v.category === String(category)) && (includeArchived || v.status !== "archived")).map((v) => ({ ...v }));
  }
  const term = String(q || "").trim().toLowerCase();
  if (term) list = list.filter((v) => [v.plateNumber, v.make, v.model, v.color].some((x) => String(x || "").toLowerCase().includes(term)));
  return list;
}

async function getVehicle(id) {
  if (dbReady()) {
    if (!mongoose.isValidObjectId(id)) return null;
    const v = await Vehicle.findById(id).lean();
    return v ? { ...v, _id: String(v._id), category: String(v.category), driver: v.driver ? String(v.driver) : null } : null;
  }
  const v = (state.vehicles || []).find((x) => x._id === String(id));
  return v ? { ...v } : null;
}

function cleanVehicleInput(body = {}, { partial = false } = {}) {
  const out = {};
  if (!partial || body.plateNumber !== undefined) {
    const plate = String(body.plateNumber || "").trim().toUpperCase().replace(/\s+/g, " ");
    if (!/^[A-Z0-9][A-Z0-9 -]{1,18}[A-Z0-9]$/.test(plate) || plateKeyOf(plate).length < 3) return { error: "Enter a valid plate number (letters and digits, e.g. RAD 123 A)." };
    out.plateNumber = plate;
    out.plateKey = plateKeyOf(plate);
  }
  for (const [name, max] of [["make", 40], ["model", 60], ["color", 30], ["notes", 300]]) {
    if (body[name] !== undefined) {
      const s = String(body[name] || "").trim();
      if (s.length > max) return { error: `${name[0].toUpperCase() + name.slice(1)} must be at most ${max} characters.` };
      out[name] = s;
    }
  }
  if (body.year !== undefined && body.year !== "" && body.year !== null) {
    const y = Number(body.year);
    if (!Number.isInteger(y) || y < 1950 || y > new Date().getFullYear() + 1) return { error: "Enter a valid year." };
    out.year = y;
  }
  if (body.capacity !== undefined && body.capacity !== "" && body.capacity !== null) {
    const c = Number(body.capacity);
    if (!Number.isInteger(c) || c < 1 || c > 60) return { error: "Vehicle capacity must be a whole number between 1 and 60." };
    out.capacity = c;
  }
  if (body.status !== undefined) {
    if (!VEHICLE_STATUSES.includes(body.status)) return { error: "Status must be active, inactive or maintenance." };
    out.status = body.status;
  }
  if (body.driver !== undefined) out.driver = body.driver ? String(body.driver) : null;
  if (!partial && body.category !== undefined) out.category = String(body.category || "");
  return { value: out };
}

async function loadDriverUser(id) {
  if (!id) return null;
  if (dbReady()) {
    if (!mongoose.isValidObjectId(id)) return null;
    const u = await User.findById(id).select("name role plateNumber").lean();
    return u && u.role === "driver" ? { ...u, _id: String(u._id) } : null;
  }
  const u = (state.users || []).find((x) => String(x._id) === String(id));
  return u && u.role === "driver" ? u : null;
}

async function checkVehicle(next, exceptId) {
  const category = await getCategory(next.category);
  if (!category) throw httpError(400, "Choose a vehicle category.");
  if (category.status === "archived") throw httpError(409, "Vehicles cannot be added to an archived category.", "ARCHIVED");
  const capacity = next.capacity || category.capacity;
  if (capacity < category.capacity) throw httpError(400, `This vehicle carries ${capacity} passenger${capacity === 1 ? "" : "s"}, but the ${category.name} category needs ${category.capacity}.`, "CAPACITY_TOO_LOW");
  const others = (await listVehicles({})).filter((v) => v._id !== exceptId);
  const dup = others.find((v) => v.plateKey === next.plateKey);
  if (dup) throw httpError(409, `Plate ${next.plateNumber} is already registered.`, "DUPLICATE_PLATE");
  if (next.driver) {
    const driver = await loadDriverUser(next.driver);
    if (!driver) throw httpError(400, "The selected driver was not found.");
    // The plate a different driver registered with belongs to that driver's vehicle.
    const drivers = await loadDrivers();
    const owner = drivers.find((d) => d.userId !== String(next.driver) && plateKeyOf(d.plateNumber) && plateKeyOf(d.plateNumber) === next.plateKey);
    if (owner) throw httpError(409, `Plate ${next.plateNumber} is registered to driver ${owner.name}.`, "PLATE_OF_OTHER_DRIVER");
  }
  return category;
}

async function createVehicle(input, actorId) {
  const { value, error } = cleanVehicleInput(input, { partial: false });
  if (error) throw httpError(400, error);
  const next = { make: "", model: "", color: "", notes: "", status: "active", driver: null, ...value };
  const category = await checkVehicle(next);
  next.category = category._id;
  if (!next.capacity) next.capacity = category.capacity;
  next.createdBy = String(actorId || ""); next.updatedBy = String(actorId || "");
  if (dbReady()) {
    try {
      const created = await Vehicle.create({ ...next, driver: next.driver || undefined });
      return getVehicle(String(created._id));
    } catch (e) {
      if (e?.code === 11000) throw httpError(409, `Plate ${next.plateNumber} is already registered.`, "DUPLICATE_PLATE");
      throw e;
    }
  }
  const now = new Date().toISOString();
  const row = { _id: makeId("veh"), ...next, createdAt: now, updatedAt: now };
  state.vehicles = state.vehicles || [];
  state.vehicles.push(row);
  return { ...row };
}

async function updateVehicle(vehicle, input, actorId) {
  if (vehicle.status === "archived") throw httpError(409, "This vehicle is archived.", "ARCHIVED");
  const { value, error } = cleanVehicleInput(input, { partial: true });
  if (error) throw httpError(400, error);
  if (input.category !== undefined) value.category = String(input.category || "");
  const next = { ...vehicle, ...value };
  const category = await checkVehicle(next, vehicle._id);
  value.category = category._id;
  value.updatedBy = String(actorId || "");
  if (dbReady()) {
    const set = { ...value };
    const unset = {};
    if (set.driver === null) { delete set.driver; unset.driver = 1; }
    try { await Vehicle.updateOne({ _id: vehicle._id }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { runValidators: true }); } catch (e) {
      if (e?.code === 11000) throw httpError(409, `Plate ${next.plateNumber} is already registered.`, "DUPLICATE_PLATE");
      throw e;
    }
    return getVehicle(vehicle._id);
  }
  const v = state.vehicles.find((x) => x._id === vehicle._id);
  Object.assign(v, value, { updatedAt: new Date().toISOString() });
  return { ...v };
}

// Vehicles used by bookings are archived (kept for history); unused ones are deleted.
async function removeVehicle(vehicle, actorId) {
  const used = dbReady() ? await Ride.countDocuments({ vehicle: vehicle._id }) : (state.rides || []).filter((r) => r.vehicle === vehicle._id).length;
  if (used) {
    if (dbReady()) await Vehicle.updateOne({ _id: vehicle._id }, { $set: { status: "archived", archivedAt: new Date(), updatedBy: String(actorId || "") } });
    else Object.assign(state.vehicles.find((x) => x._id === vehicle._id), { status: "archived", archivedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    return { result: "archived", bookings: used };
  }
  if (dbReady()) await Vehicle.deleteOne({ _id: vehicle._id });
  else state.vehicles = state.vehicles.filter((x) => x._id !== vehicle._id);
  return { result: "deleted", bookings: 0 };
}

// ---------------------------------------------------------------- drivers, availability, ETA
const coordsOf = (loc) => {
  if (!loc) return null;
  const c = Array.isArray(loc.coordinates) ? loc.coordinates : loc.latitude != null ? [loc.longitude, loc.latitude] : null;
  if (!c || c.length < 2) return null;
  const lng = Number(c[0]); const lat = Number(c[1]);
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || (lng === 0 && lat === 0)) return null;
  return [lng, lat];
};

const haversineKm = (a, b) => {
  const c1 = coordsOf(a); const c2 = coordsOf(b);
  if (!c1 || !c2) return null;
  const R = 6371;
  const lat1 = (c1[1] * Math.PI) / 180; const lat2 = (c2[1] * Math.PI) / 180;
  const dLat = lat2 - lat1; const dLng = ((c2[0] - c1[0]) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

// Every driver account in one shape, for both storage modes.
async function loadDrivers() {
  if (dbReady()) {
    const [users, profiles, busy] = await Promise.all([
      User.find({ role: "driver" }).select("name phone rating isOnline isVerified verificationStatus lastLocation plateNumber vehicleModel profileImage").lean(),
      Driver.find({}).select("user vehicleType vehicleModel vehicleNumber vehicleColor serviceCategories isOnline isVerified verificationStatus currentLocation rating").lean(),
      Ride.distinct("driver", { status: T({ $in: BUSY_RIDE_STATUSES }) }),
    ]);
    const byUser = new Map(profiles.map((p) => [String(p.user), p]));
    const busySet = new Set(busy.map(String));
    return users.map((u) => {
      const p = byUser.get(String(u._id)) || {};
      return {
        userId: String(u._id), name: u.name, phone: u.phone, rating: u.rating || p.rating || 0, profileImage: u.profileImage || "",
        approved: u.isVerified === true || u.verificationStatus === "approved" || p.isVerified === true,
        online: !!(u.isOnline || p.isOnline), busy: busySet.has(String(u._id)),
        vehicleType: p.vehicleType || "", vehicleModel: p.vehicleModel || u.vehicleModel || "", plateNumber: p.vehicleNumber || u.plateNumber || "",
        location: coordsOf(u.lastLocation) ? u.lastLocation : coordsOf(p.currentLocation) ? p.currentLocation : null,
      };
    });
  }
  const busySet = new Set((state.rides || []).filter((r) => BUSY_RIDE_STATUSES.includes(r.status)).map((r) => String(r.driver?._id || r.driver || "")));
  const seen = new Set();
  return (state.users || []).filter((u) => u.role === "driver" && !seen.has(String(u._id)) && seen.add(String(u._id))).map((u) => ({
    userId: String(u._id), name: u.name, phone: u.phone, rating: u.rating || 0, profileImage: u.profileImage || "",
    approved: u.isVerified === true || u.verificationStatus === "approved",
    online: !!(u.isOnline || state.online?.[u._id]), busy: busySet.has(String(u._id)),
    vehicleType: u.vehicleType || (u.vehicleModel ? "car" : ""), vehicleModel: u.vehicleModel || "", plateNumber: u.plateNumber || "",
    location: coordsOf(u.lastLocation) ? u.lastLocation : null,
  }));
}

// Active registered vehicles grouped by driver id.
async function vehiclesByDriver() {
  const map = new Map();
  (await listVehicles({})).filter((v) => v.status === "active" && v.driver).forEach((v) => {
    const k = String(v.driver);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(v);
  });
  return map;
}

// Can this driver serve this category? Drivers with vehicles registered by an administrator serve
// only those vehicles' categories; other drivers qualify through their registration vehicle type.
function eligibility(category, driver, byDriver, passengers = 1) {
  const own = byDriver.get(driver.userId) || [];
  if (own.length) {
    const vehicle = own.find((v) => String(v.category) === String(category._id) && (v.capacity || category.capacity) >= passengers);
    return vehicle ? { ok: true, vehicle } : { ok: false };
  }
  if ((category.eligibleVehicleTypes || []).includes(driver.vehicleType) && category.capacity >= passengers) return { ok: true, vehicle: null };
  return { ok: false };
}

const etaMinutes = (km, category) => Math.max(1, Math.ceil(((km * ROAD_FACTOR) / (category.averageSpeedKmh || 25)) * 60));

// Fare for a distance (km) and duration (minutes) with a category's (or a ride snapshot's) prices.
function fareFor(pricing, km, minutes) {
  if (!pricing || !(Number(km) > 0)) return null;
  const raw = Number(pricing.baseFare || 0) + Number(pricing.pricePerKm || 0) * Number(km) + Number(pricing.pricePerMinute || 0) * Math.max(0, Number(minutes) || 0);
  return Math.max(Number(pricing.minimumFare || 0), round10(raw));
}

const snapshotOf = (c) => ({ name: c.name, fixedFare: Number(c.fixedFare || 0), service: serviceOf(c), capacity: c.capacity, baseFare: c.baseFare, pricePerKm: c.pricePerKm, pricePerMinute: c.pricePerMinute || 0, minimumFare: c.minimumFare || 0, currency: c.currency || "RWF" });

// What passengers see: published categories with live availability around the pickup point.
async function estimate({ pickup, distanceKm, durationMin, passengers = 1 } = {}) {
  const [categories, drivers, byDriver] = await Promise.all([publishedCategories(), loadDrivers(), vehiclesByDriver()]);
  const ready = drivers.filter((d) => d.approved && d.online && !d.busy);
  const hasPickup = !!coordsOf(pickup);
  return categories.map((c) => {
    let nearest = null; let available = 0;
    for (const d of ready) {
      if (!eligibility(c, d, byDriver, 1).ok) continue;
      const km = hasPickup ? haversineKm(pickup, d.location) : null;
      if (hasPickup && (km == null || km > MAX_PICKUP_KM)) continue;
      available += 1;
      if (km != null && (nearest == null || km < nearest)) nearest = km;
    }
    const fits = c.capacity >= passengers;
    return {
      ...publicCategory(c),
      estimatedFare: fareFor(c, distanceKm, durationMin),
      fromFare: Math.max(Number(c.minimumFare || 0), Number(c.baseFare || 0)),
      availableVehicles: available,
      etaMinutes: nearest == null ? null : etaMinutes(nearest, c),
      nearestKm: nearest == null ? null : Math.round(nearest * 10) / 10,
      bookable: c.isAvailable !== false && fits,
      unavailableReason: c.isAvailable === false ? "Temporarily unavailable" : !fits ? `Up to ${c.capacity} passenger${c.capacity === 1 ? "" : "s"}` : "",
    };
  });
}

// Best driver for a booking in this category: nearest online, approved, free and eligible driver.
// ---------------------------------------------------------------- matching a driver to a booking
// Order of preference for a new booking:
//   1. A free driver (approved, online, no trip in hand) who can serve the category, within reach.
//      Among them: a driver this passenger rated 4-5 stars before comes first; then drivers close
//      to the pickup (NEAR_KM), best rating first; then the nearest.
//   2. Only if no free driver: a driver finishing a trip in about ENDING_SOON_MIN minutes or less,
//      whose drop-off is within reach of the new pickup and who has no other booking waiting.
//   3. Nobody: the caller leaves the booking for an administrator to assign (and tells them).
const NEAR_KM = 5;
const ENDING_SOON_MIN = 10;
const CITY_KMH = 25; // average city speed used to estimate the time left on a trip
const OPEN_RIDE_STATUSES = ["assigned", "time_proposed", "accepted", "arrived", "picked_up", "in_progress"];
const atOf = (ride, status) => { const h = (ride.statusHistory || []).filter((x) => x.status === status).pop(); return h ? new Date(h.at || h.createdAt).getTime() : null; };

// Drivers this passenger rated 4 or 5 stars: driver id -> best stars given.
async function favouriteDriversOf(passengerId) {
  const out = new Map();
  if (!passengerId) return out;
  let ratings = [];
  if (dbReady()) {
    try { ratings = await require("../models/Rating").find({ fromUser: T(String(passengerId)), fromRole: "passenger", stars: T({ $gte: 4 }) }).select("toUser stars").lean(); } catch (e) { ratings = []; }
  } else {
    ratings = (state.ratings || []).filter((r) => String(r.fromUser) === String(passengerId) && r.fromRole === "passenger" && Number(r.stars) >= 4);
  }
  ratings.forEach((r) => { const k = String(r.toUser); out.set(k, Math.max(out.get(k) || 0, Number(r.stars))); });
  return out;
}

// Minutes left on a trip in progress: from the driver's position when known, else from the
// planned duration and the time the trip started. null when it cannot be told.
function minutesLeft(ride, driverLocation) {
  const km = haversineKm(driverLocation, ride.dropoff);
  if (km != null) return (km * ROAD_FACTOR / CITY_KMH) * 60;
  const started = atOf(ride, "in_progress") || atOf(ride, "picked_up");
  if (started && Number(ride.duration) > 0) return Math.max(0, Number(ride.duration) - (Date.now() - started) / 60000);
  return null;
}

// Drivers on a trip that ends soon: driver id -> the ride in progress. Drivers with any other
// booking open (one already waiting for them) are left out.
async function tripsInProgressByDriver() {
  const rides = dbReady()
    ? await Ride.find({ status: T({ $in: OPEN_RIDE_STATUSES }), driver: T({ $ne: null }) }).select("driver status dropoff duration statusHistory").lean()
    : (state.rides || []).filter((r) => OPEN_RIDE_STATUSES.includes(r.status) && (r.driver?._id || r.driver));
  const open = new Map();
  rides.forEach((r) => { const k = String(r.driver?._id || r.driver); if (!open.has(k)) open.set(k, []); open.get(k).push(r); });
  const out = new Map();
  open.forEach((list, k) => { if (list.length === 1 && list[0].status === "in_progress") out.set(k, list[0]); });
  return out;
}

async function findDriverForCategory({ pickup, category, passengers = 1, excludeDriverId, maxDistanceKm = MAX_PICKUP_KM, passengerId }) {
  const [drivers, byDriver, favourites] = await Promise.all([loadDrivers(), vehiclesByDriver(), favouriteDriversOf(passengerId)]);
  const excluded = new Set([].concat(excludeDriverId || []).filter(Boolean).map(String));
  const free = []; const busy = []; let fallback = null;
  for (const d of drivers) {
    if (!d.approved || !d.online) continue;
    if (excluded.has(d.userId)) continue;
    const el = eligibility(category, d, byDriver, passengers);
    if (!el.ok) continue;
    if (d.busy) { busy.push({ d, vehicle: el.vehicle }); continue; }
    const km = haversineKm(pickup, d.location);
    if (km == null) { if (!fallback) fallback = { d, vehicle: el.vehicle }; continue; }
    if (km <= maxDistanceKm) free.push({ d, vehicle: el.vehicle, km });
  }
  const fav = (x) => favourites.get(x.d.userId) || 0;

  let pick = null;
  if (free.length) {
    free.sort((a, b) => (fav(b) - fav(a))
      || ((a.km <= NEAR_KM ? 0 : 1) - (b.km <= NEAR_KM ? 0 : 1))
      || (Number(b.d.rating || 0) - Number(a.d.rating || 0))
      || (a.km - b.km));
    pick = free[0];
  } else if (busy.length) {
    const trips = await tripsInProgressByDriver();
    const soon = [];
    for (const x of busy) {
      const trip = trips.get(x.d.userId);
      if (!trip) continue;
      const left = minutesLeft(trip, x.d.location);
      if (left == null || left > ENDING_SOON_MIN) continue;
      const km = haversineKm(trip.dropoff, pickup); // where they will be when the trip ends
      if (km == null || km > maxDistanceKm) continue;
      soon.push({ ...x, km, endingSoon: Math.max(1, Math.round(left)) });
    }
    // Who reaches the new pickup first: time left plus the drive from their drop-off.
    const arrival = (x) => x.endingSoon + (x.km * ROAD_FACTOR / CITY_KMH) * 60;
    soon.sort((a, b) => (fav(b) - fav(a)) || (arrival(a) - arrival(b)));
    pick = soon[0] || null;
  }
  if (!pick && !dbReady()) pick = fallback; // offline mode keeps its old "driver without GPS" fallback
  if (!pick) return null;
  const { d, vehicle } = pick;
  return {
    _id: d.userId, name: d.name, phone: d.phone, rating: d.rating, isOnline: true, verificationStatus: "approved",
    plateNumber: vehicle?.plateNumber || d.plateNumber || "", vehicleModel: vehicle ? [vehicle.make, vehicle.model].filter(Boolean).join(" ") : d.vehicleModel,
    lastLocation: d.location || null, vehicleId: vehicle?._id || null,
    favourite: fav(pick) > 0, endingSoonMinutes: pick.endingSoon || null,
  };
}

// Categories a driver can currently serve, plus the vehicles registered to them.
async function driverCategories(driverId) {
  const [categories, drivers, byDriver] = await Promise.all([listCategories({ statuses: ["published", "unpublished", "draft"] }), loadDrivers(), vehiclesByDriver()]);
  const d = drivers.find((x) => x.userId === String(driverId));
  const vehicles = (await listVehicles({})).filter((v) => String(v.driver || "") === String(driverId));
  const catById = new Map(categories.map((c) => [String(c._id), c]));
  const eligible = d ? categories.filter((c) => c.status === "published" && eligibility(c, d, byDriver, 1).ok) : [];
  return {
    vehicles: vehicles.map((v) => ({ ...publicVehicle(v), categoryName: catById.get(String(v.category))?.name || "" })),
    categories: eligible.map(publicCategory),
    registeredVehicleType: d?.vehicleType || "",
  };
}

// ---------------------------------------------------------------- statistics
async function categoryStats(categories) {
  const keys = categories.map((c) => c.key);
  const since90 = new Date(Date.now() - 90 * 864e5);
  const since30 = Date.now() - 30 * 864e5;
  let rides;
  if (dbReady()) {
    rides = await Ride.find({ vehicleCategory: T({ $in: keys }) }).select("vehicleCategory status fare discount amountPaid paymentStatus createdAt statusHistory").lean();
  } else {
    rides = (state.rides || []).filter((r) => keys.includes(r.vehicleCategory));
  }
  const [drivers, byDriver, vehicles] = await Promise.all([loadDrivers(), vehiclesByDriver(), listVehicles({})]);
  const ready = drivers.filter((d) => d.approved && d.online && !d.busy);
  const stats = {};
  for (const c of categories) {
    const mine = rides.filter((r) => r.vehicleCategory === c.key);
    const completed = mine.filter((r) => r.status === "completed");
    const arrivals = mine.filter((r) => new Date(r.createdAt) >= since90).map((r) => {
      const at = (r.statusHistory || []).find((h) => h.status === "arrived");
      return at ? (new Date(at.at) - new Date(r.createdAt)) / 60000 : null;
    }).filter((m) => m != null && m >= 0 && m < 24 * 60);
    const own = vehicles.filter((v) => String(v.category) === String(c._id));
    stats[String(c._id)] = {
      bookings: mine.length,
      bookings30: mine.filter((r) => new Date(r.createdAt).getTime() >= since30).length,
      activeBookings: mine.filter((r) => !["completed", "cancelled"].includes(r.status)).length,
      completed: completed.length,
      cancelled: mine.filter((r) => r.status === "cancelled").length,
      revenue: completed.reduce((s, r) => s + rideMoney(r).charged, 0),
      avgArrivalMin: arrivals.length ? Math.round(arrivals.reduce((s, m) => s + m, 0) / arrivals.length) : null,
      arrivalSamples: arrivals.length,
      vehicles: own.length,
      activeVehicles: own.filter((v) => v.status === "active").length,
      availableNow: ready.filter((d) => eligibility(c, d, byDriver, 1).ok).length,
    };
  }
  return stats;
}

// ---------------------------------------------------------------- output shapes
const publicCategory = (c) => ({
  _id: String(c._id), key: c.key, name: c.name, description: c.description || "", vehicleType: c.vehicleType, service: serviceOf(c), tier: tierOf(c), icon: c.icon || "car",
  image: c.image || "", capacity: c.capacity, baseFare: c.baseFare, pricePerKm: c.pricePerKm, pricePerMinute: c.pricePerMinute || 0,
  minimumFare: c.minimumFare || 0, fixedFare: Number(c.fixedFare || 0), priceUnit: serviceOf(c) === "rent" ? "day" : "trip", currency: c.currency || "RWF", isAvailable: c.isAvailable !== false, displayOrder: c.displayOrder || 0,
});

const publicVehicle = (v) => ({
  _id: String(v._id), category: String(v.category), plateNumber: v.plateNumber, make: v.make || "", model: v.model || "",
  color: v.color || "", year: v.year || null, capacity: v.capacity || null, status: v.status,
});

module.exports = {
  STATUSES, VEHICLE_KINDS, SERVICES, TIERS, serviceOf, tierOf, DRIVER_VEHICLE_TYPES, CURRENCIES, BOOKABLE_CURRENCIES, VEHICLE_STATUSES, MAX_PICKUP_KM,
  ensureDefaults, listCategories, publishedCategories, getCategory, cleanCategoryInput, createCategory, updateCategory,
  setCategoryStatus, saveCategory, categoryUsage, deleteCategory,
  listVehicles, getVehicle, createVehicle, updateVehicle, removeVehicle, plateKeyOf,
  loadDrivers, vehiclesByDriver, eligibility, estimate, findDriverForCategory, driverCategories, categoryStats,
  fareFor, snapshotOf, etaMinutes, haversineKm, publicCategory, publicVehicle, httpError,
};
