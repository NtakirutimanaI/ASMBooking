// Driver records: one service for the admin web portal, the admin mobile app and the driver app.
//
// MongoDB mode: the account lives in `users`, the driver profile (licence, vehicle, documents,
// verification and history) in `drivers`; a few fields are copied to the account so sign-in and
// ride screens can read them cheaply. Offline (development) mode keeps everything on the account.
// The driver's vehicle is also registered in the fleet (Vehicle Categories), so bookings in the
// chosen category can be matched to this driver.
const crypto = require("crypto");
const mongoose = require("mongoose");
const validator = require("validator");
const User = require("../models/User");
const Driver = require("../models/Driver");
const VC = require("./vehicleCategories");
const { state, makeId } = require("./fallbackStore");
const { storePrivate, fileLink, kindOf } = require("./privateFiles");
const { storeImage } = require("./uploads");
const { notifyUser } = require("./notify");
const { trySendSms } = require("./sms");
const { normalizePhone } = require("./phone");
const { hashPassword } = require("./passwords");
const { audit } = require("./audit");

const dbReady = () => mongoose.connection.readyState === 1;
const httpError = (status, message, code, data) => Object.assign(new Error(message), { statusCode: status, code, data });

const DOCUMENTS = [
  { key: "profileImage", label: "Profile photo", pdf: false },
  { key: "licenseImage", label: "Driving licence", pdf: true },
  { key: "nationalIdImage", label: "National ID", pdf: true },
  { key: "vehicleRegistration", label: "Vehicle registration", pdf: true },
  { key: "insurance", label: "Insurance certificate", pdf: true },
  { key: "inspectionCertificate", label: "Inspection certificate", pdf: true },
];
const DOC_KEYS = DOCUMENTS.map((d) => d.key);
const DOC_LABEL = Object.fromEntries(DOCUMENTS.map((d) => [d.key, d.label]));
const VERIFICATION = ["draft", "pending", "approved", "rejected", "corrections_requested"];
const VERIFICATION_LABEL = { draft: "Draft", pending: "Waiting for review", approved: "Approved", rejected: "Rejected", corrections_requested: "Corrections requested" };
const DRIVER_STATUSES = ["active", "suspended"];

// Fields kept on the driver profile, with their labels for history and notifications.
const FIELD_LABEL = {
  name: "Full name", email: "Email", phone: "Phone number", driverCode: "Driver code",
  address: "Address", emergencyContactName: "Emergency contact", emergencyContactPhone: "Emergency contact phone",
  licenseNumber: "Driving licence number", licenseExpiry: "Licence expiry date", nationalId: "National ID number",
  vehicleCategory: "Vehicle category", vehicleMake: "Vehicle make", vehicleModel: "Vehicle model", vehicleNumber: "Plate number",
  vehicleColor: "Vehicle colour", vehicleYear: "Vehicle year", vehicleCapacity: "Seats", insuranceExpiry: "Insurance expiry date",
  inspectionExpiry: "Inspection expiry date",
};
const ACCOUNT_FIELDS = ["name", "email", "phone"];
const PROFILE_FIELDS = Object.keys(FIELD_LABEL).filter((k) => !ACCOUNT_FIELDS.includes(k) && k !== "driverCode");
const DATE_FIELDS = ["licenseExpiry", "insuranceExpiry", "inspectionExpiry"];
const REQUIRED_TO_SUBMIT = ["licenseNumber", "nationalId", "vehicleCategory", "vehicleModel", "vehicleNumber", "vehicleColor"];

// ------------------------------------------------------------------ helpers
const plain = (v) => (v && typeof v.toObject === "function" ? v.toObject() : v && typeof v === "object" ? { ...v } : {});
// The six document references, read key by key (works for Mongoose documents and plain objects).
const docsOf = (profile) => Object.fromEntries(DOC_KEYS.map((k) => [k, profile?.documents?.[k] || ""]).filter(([, v]) => v));
const iso = (d) => { if (!d) return null; const t = new Date(d); return Number.isNaN(t.getTime()) ? null : t.toISOString(); };
const dayOf = (d) => { const s = iso(d); return s ? s.slice(0, 10) : ""; };
const str = (v) => (v === undefined || v === null ? "" : String(v));
const actorOf = (req) => ({ by: String(req?.user?.id || "system"), byName: req?.user?.name || "", byRole: req?.user?.role || "system" });
const plateKeyOf = (p) => String(p || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const typeForCategory = (c) => {
  const eligible = (c?.eligibleVehicleTypes || []).find((t) => VC.DRIVER_VEHICLE_TYPES.includes(t));
  if (eligible) return eligible;
  return { motorcycle: "bike", van: "van", minibus: "van", bus: "van" }[c?.vehicleType] || "car";
};
const baseUrlOf = (req) => `${req.protocol}://${req.get("host")}`;

// Cleans admin input. partial: only the fields that were sent.
function cleanInput(body = {}, { partial = false } = {}) {
  const out = {};
  const has = (k) => body[k] !== undefined && (!partial || body[k] !== undefined);
  const text = (k, max, { required = false, min = 0 } = {}) => {
    if (!has(k)) { if (required && !partial) throw httpError(400, `${FIELD_LABEL[k]} is required.`); return; }
    const s = String(body[k] ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
    if (required && !s) throw httpError(400, `${FIELD_LABEL[k]} is required.`);
    if (s && s.length < min) throw httpError(400, `${FIELD_LABEL[k]} must be at least ${min} characters.`);
    if (s.length > max) throw httpError(400, `${FIELD_LABEL[k]} must be at most ${max} characters.`);
    out[k] = s;
  };
  text("name", 50, { required: true, min: 2 });
  if (has("email")) {
    const e = String(body.email || "").trim().toLowerCase();
    if (!validator.isEmail(e) || e.length > 100) throw httpError(400, "Enter a valid email address.");
    out.email = e;
  } else if (!partial) throw httpError(400, "Email is required.");
  if (has("phone")) {
    const p = normalizePhone(body.phone);
    if (!p) throw httpError(400, "Enter a valid phone number, e.g. 0788 123 456.");
    out.phone = p;
  } else if (!partial) throw httpError(400, "Phone number is required.");
  if (has("driverCode") && String(body.driverCode || "").trim()) {
    const c = String(body.driverCode).trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{3,15}$/.test(c)) throw httpError(400, "Driver code must be 4–16 letters, digits or dashes (e.g. DR-0042).");
    out.driverCode = c;
  }
  text("address", 200);
  text("emergencyContactName", 60);
  if (has("emergencyContactPhone")) {
    const raw = String(body.emergencyContactPhone || "").trim();
    if (raw) { const p = normalizePhone(raw); if (!p) throw httpError(400, "Enter a valid emergency contact phone number."); out.emergencyContactPhone = p; } else out.emergencyContactPhone = "";
  }
  text("licenseNumber", 40);
  if (has("nationalId")) {
    const s = String(body.nationalId || "").replace(/\s+/g, "").trim();
    if (s && !/^[A-Za-z0-9-]{5,30}$/.test(s)) throw httpError(400, "National ID number must be 5–30 letters or digits.");
    out.nationalId = s;
  }
  for (const k of DATE_FIELDS) {
    if (!has(k)) continue;
    const s = String(body[k] || "").trim();
    if (!s) { out[k] = null; continue; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(new Date(`${s}T00:00:00Z`).getTime())) throw httpError(400, `${FIELD_LABEL[k]} must be a date (YYYY-MM-DD).`);
    out[k] = new Date(`${s}T00:00:00Z`);
  }
  if (has("vehicleCategory")) out.vehicleCategory = String(body.vehicleCategory || "").trim();
  text("vehicleMake", 40);
  text("vehicleModel", 60);
  text("vehicleColor", 30);
  if (has("vehicleNumber")) {
    const plate = String(body.vehicleNumber || "").trim().toUpperCase().replace(/\s+/g, " ");
    if (plate && (!/^[A-Z0-9][A-Z0-9 -]{1,18}[A-Z0-9]$/.test(plate) || plateKeyOf(plate).length < 3)) throw httpError(400, "Enter a valid plate number (letters and digits, e.g. RAD 123 A).");
    out.vehicleNumber = plate;
  }
  if (has("vehicleYear")) {
    const s = String(body.vehicleYear ?? "").trim();
    if (!s) out.vehicleYear = null;
    else { const y = Number(s); if (!Number.isInteger(y) || y < 1950 || y > new Date().getFullYear() + 1) throw httpError(400, "Enter a valid vehicle year."); out.vehicleYear = y; }
  }
  if (has("vehicleCapacity")) {
    const s = String(body.vehicleCapacity ?? "").trim();
    if (!s) out.vehicleCapacity = null;
    else { const c = Number(s); if (!Number.isInteger(c) || c < 1 || c > 60) throw httpError(400, "Seats must be a whole number between 1 and 60."); out.vehicleCapacity = c; }
  }
  return out;
}

// ------------------------------------------------------------------ storage access
// raw = { user, profile }: Mongoose documents in MongoDB mode, the same account object offline.
async function loadRaw(userId) {
  if (dbReady()) {
    if (!mongoose.isValidObjectId(userId)) return null;
    const user = await User.findById(userId);
    if (!user || user.role !== "driver") return null;
    const profile = await Driver.findOne({ user: user._id });
    return { user, profile };
  }
  const user = (state.users || []).find((u) => String(u._id) === String(userId) && u.role === "driver");
  if (!user) return null;
  if (!user.vehicleNumber && user.plateNumber) user.vehicleNumber = user.plateNumber;
  return { user, profile: user };
}

const generateCode = () => `DR-${crypto.randomBytes(4).toString("hex").toUpperCase().slice(0, 6)}`;
async function codeTaken(code, exceptUserId) {
  if (dbReady()) {
    const [d, u] = await Promise.all([Driver.findOne({ driverCode: code }).select("user"), User.findOne({ driverCode: code }).select("_id")]);
    return (d && String(d.user) !== String(exceptUserId)) || (u && String(u._id) !== String(exceptUserId));
  }
  return (state.users || []).some((u) => u.driverCode === code && String(u._id) !== String(exceptUserId));
}
async function uniqueCode() {
  for (let i = 0; i < 10; i += 1) { const c = generateCode(); if (!(await codeTaken(c))) return c; }
  throw httpError(500, "Could not create a driver code. Please try again.");
}

// MongoDB drivers registered before profiles existed get one on first change.
async function ensureProfile(raw) {
  if (raw.profile) return raw.profile;
  raw.profile = new Driver({
    user: raw.user._id, driverCode: raw.user.driverCode || await uniqueCode(),
    vehicleModel: raw.user.vehicleModel || "", vehicleNumber: raw.user.plateNumber || "",
    verificationStatus: VERIFICATION.includes(raw.user.verificationStatus) ? raw.user.verificationStatus : "pending",
    isVerified: !!raw.user.isVerified, documents: { profileImage: raw.user.profileImage || undefined },
  });
  return raw.profile;
}

async function emailTaken(email, exceptId) {
  if (dbReady()) { const u = await User.findOne({ email }).select("_id"); return !!u && String(u._id) !== String(exceptId); }
  return (state.users || []).some((u) => String(u.email || "").toLowerCase() === email && String(u._id) !== String(exceptId) && u.accountStatus !== "deleted");
}
async function phoneTaken(phone, exceptId) {
  if (dbReady()) {
    const local = `0${phone.slice(4)}`;
    const owners = await User.find({ phone: mongoose.trusted({ $in: [phone, phone.slice(1), local] }), accountStatus: mongoose.trusted({ $ne: "deleted" }) }).select("_id");
    return owners.some((u) => String(u._id) !== String(exceptId));
  }
  return (state.users || []).some((u) => u.phone && normalizePhone(u.phone) === phone && String(u._id) !== String(exceptId) && u.accountStatus !== "deleted");
}

async function categoryMap() {
  const list = await VC.listCategories({});
  return new Map(list.map((c) => [String(c._id), c]));
}

// ------------------------------------------------------------------ record shape
function alertsOf(p) {
  const out = [];
  const today = new Date(new Date().toISOString().slice(0, 10));
  const soon = new Date(today.getTime() + 30 * 864e5);
  for (const [k, label] of [["licenseExpiry", "Driving licence"], ["insuranceExpiry", "Insurance"], ["inspectionExpiry", "Inspection certificate"]]) {
    if (!p[k]) continue;
    const d = new Date(p[k]);
    if (Number.isNaN(d.getTime())) continue;
    if (d < today) out.push({ level: "danger", field: k, message: `${label} expired on ${dayOf(d)}` });
    else if (d < soon) out.push({ level: "warning", field: k, message: `${label} expires on ${dayOf(d)}` });
  }
  return out;
}

function toRecord(raw, { baseUrl, categories, full = false } = {}) {
  const u = plain(raw.user);
  const p = raw.profile ? plain(raw.profile) : {};
  const docs = plain(p.documents);
  if (!docs.profileImage && u.profileImage) docs.profileImage = u.profileImage;
  const meta = plain(p.documentMeta);
  const status = VERIFICATION.includes(p.verificationStatus) ? p.verificationStatus : VERIFICATION.includes(u.verificationStatus) ? u.verificationStatus : "pending";
  const documents = {};
  let uploaded = 0;
  const missing = [];
  for (const d of DOCUMENTS) {
    const ref = docs[d.key] || "";
    const m = plain(meta[d.key]);
    if (ref) uploaded += 1; else missing.push(d.label);
    documents[d.key] = {
      label: d.label, uploaded: !!ref, url: ref ? fileLink(ref, baseUrl) : "", kind: ref ? kindOf(ref) : "",
      status: ref ? (m.status || (status === "approved" ? "approved" : "pending")) : "missing",
      note: m.note || "", uploadedAt: iso(m.uploadedAt), uploadedBy: m.uploadedBy || "", reviewedAt: iso(m.reviewedAt), reviewedByName: m.reviewedByName || "",
    };
  }
  const categoryId = p.vehicleCategory ? String(p.vehicleCategory) : "";
  const category = categoryId && categories ? categories.get(categoryId) : null;
  const plate = p.vehicleNumber || u.plateNumber || "";
  const rec = {
    _id: String(u._id),
    role: "driver",
    profileId: raw.profile ? String(p._id || u._id) : "",
    driverCode: p.driverCode || u.driverCode || "",
    name: u.name || "", email: u.email || "", phone: u.phone || "",
    profileImage: docs.profileImage ? fileLink(docs.profileImage, baseUrl) : "",
    address: p.address || "", emergencyContactName: p.emergencyContactName || "", emergencyContactPhone: p.emergencyContactPhone || "",
    licenseNumber: p.licenseNumber || "", licenseExpiry: dayOf(p.licenseExpiry), nationalId: p.nationalId || "",
    vehicleCategory: categoryId, vehicleCategoryName: category?.name || "", vehicleCategoryStatus: category?.status || "",
    vehicleType: p.vehicleType || "", vehicleMake: p.vehicleMake || "", vehicleModel: p.vehicleModel || u.vehicleModel || "",
    vehicleNumber: plate, plateNumber: plate, vehicleColor: p.vehicleColor || "", vehicleYear: p.vehicleYear || "", vehicleCapacity: p.vehicleCapacity || "",
    vehicleId: p.vehicle ? String(p.vehicle) : "",
    insuranceExpiry: dayOf(p.insuranceExpiry), inspectionExpiry: dayOf(p.inspectionExpiry),
    verificationStatus: status, verificationLabel: VERIFICATION_LABEL[status],
    isVerified: status === "approved",
    rejectionReason: p.rejectionReason || u.rejectionReason || "", correctionNote: p.correctionNote || "",
    driverStatus: p.driverStatus || u.driverStatus || "active", statusReason: p.statusReason || "",
    accountStatus: u.accountStatus || "active",
    isOnline: !!u.isOnline, rating: u.rating || p.rating || 0, totalRides: u.totalRides || p.totalRides || 0, earnings: u.earnings || p.earnings || 0,
    documents, documentsUploaded: uploaded, documentsRequired: DOCUMENTS.length, missingDocuments: missing,
    documentsToReview: DOCUMENTS.filter((d) => documents[d.key].status === "pending").length,
    alerts: alertsOf(p),
    submittedAt: iso(p.submittedAt || u.applicationSubmittedAt), decidedAt: iso(p.decidedAt),
    createdAt: iso(u.createdAt), updatedAt: iso(p.updatedAt || u.updatedAt), lastSeen: iso(u.lastSeen),
  };
  if (full) rec.history = (p.history || []).map((h) => ({ ...plain(h), at: iso(h.at) })).reverse();
  return rec;
}

// ------------------------------------------------------------------ reads
async function listDrivers(req) {
  const baseUrl = baseUrlOf(req);
  const categories = await categoryMap();
  if (dbReady()) {
    const users = await User.find({ role: "driver" }).sort({ createdAt: -1 }).lean();
    const profiles = await Driver.find({ user: mongoose.trusted({ $in: users.map((u) => u._id) }) }).select("-history").lean();
    const byUser = new Map(profiles.map((p) => [String(p.user), p]));
    return users.map((u) => toRecord({ user: u, profile: byUser.get(String(u._id)) || null }, { baseUrl, categories }));
  }
  const seen = new Set();
  return (state.users || [])
    .filter((u) => u.role === "driver" && !seen.has(String(u._id)) && seen.add(String(u._id)))
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
    .map((u) => toRecord({ user: u, profile: u }, { baseUrl, categories }));
}

async function getDriver(req, id) {
  const raw = await loadRaw(id);
  if (!raw) throw httpError(404, "Driver not found");
  const rec = toRecord(raw, { baseUrl: baseUrlOf(req), categories: await categoryMap(), full: true });
  rec.vehicles = (await VC.listVehicles({})).filter((v) => String(v.driver) === rec._id).map((v) => ({ _id: v._id, plateNumber: v.plateNumber, make: v.make, model: v.model, status: v.status, category: String(v.category) }));
  return rec;
}

async function options() {
  const categories = (await VC.listCategories({ statuses: ["published"] })).map((c) => ({ _id: String(c._id), name: c.name, capacity: c.capacity, vehicleType: c.vehicleType }));
  return {
    categories, documents: DOCUMENTS.map((d) => ({ key: d.key, label: d.label, pdf: d.pdf })),
    verificationStatuses: VERIFICATION.map((v) => ({ value: v, label: VERIFICATION_LABEL[v] })),
    driverStatuses: DRIVER_STATUSES,
  };
}

// ------------------------------------------------------------------ writes
async function checkCategory(id, currentId) {
  if (!id) return null;
  const c = await VC.getCategory(id);
  if (!c) throw httpError(400, "The selected vehicle category was not found.");
  if (c.status !== "published" && String(c._id) !== String(currentId || "")) throw httpError(400, `${c.name} is not a published vehicle category. Choose an approved category.`, "CATEGORY_NOT_PUBLISHED");
  return c;
}

// Registers (or updates) the driver's vehicle in the fleet so category bookings reach them.
async function syncFleetVehicle(userId, next, req) {
  if (!next.vehicleCategory || !next.vehicleNumber) return next.vehicle || null;
  const input = {
    category: String(next.vehicleCategory), plateNumber: next.vehicleNumber, make: next.vehicleMake || "", model: next.vehicleModel || "",
    color: next.vehicleColor || "", driver: String(userId),
    ...(next.vehicleYear ? { year: next.vehicleYear } : {}), ...(next.vehicleCapacity ? { capacity: next.vehicleCapacity } : {}),
  };
  const all = await VC.listVehicles({});
  let current = next.vehicle ? all.find((v) => v._id === String(next.vehicle)) : null;
  if (!current) current = all.find((v) => v.plateKey === plateKeyOf(next.vehicleNumber) && String(v.driver || "") === String(userId));
  const saved = current ? await VC.updateVehicle(current, input, req?.user?.id) : await VC.createVehicle({ ...input, status: "active" }, req?.user?.id);
  return saved._id;
}

function pushHistory(profile, entry) {
  const row = { ...entry, at: new Date() };
  if (dbReady()) profile.history.push(row);
  else { profile.history = profile.history || []; profile.history.push({ ...row, at: row.at.toISOString() }); }
}

function setMeta(profile, key, patch) {
  const meta = plain(profile.documentMeta);
  meta[key] = { ...plain(meta[key]), ...patch };
  profile.documentMeta = meta;
  if (dbReady() && profile.markModified) profile.markModified("documentMeta");
}
function setDoc(profile, key, ref) {
  const docs = docsOf(profile);
  docs[key] = ref;
  profile.documents = docs;
  if (dbReady() && profile.markModified) profile.markModified("documents");
}

// Copies the fields sign-in, the live map and ride screens read from the account.
function syncAccount(user, profile) {
  user.driverCode = profile.driverCode;
  user.plateNumber = profile.vehicleNumber || "";
  user.vehicleModel = profile.vehicleModel || "";
  user.verificationStatus = profile.verificationStatus;
  user.isVerified = profile.verificationStatus === "approved";
  user.rejectionReason = profile.rejectionReason || undefined;
  user.driverStatus = profile.driverStatus || "active";
  if (profile.documents?.profileImage) user.profileImage = profile.documents.profileImage;
}

async function saveRaw(raw) {
  if (!dbReady()) { raw.user.updatedAt = new Date().toISOString(); return; }
  await raw.profile.save();
  await raw.user.save();
}

// Stores uploaded files: the profile photo with the public profile photos, the rest privately.
async function storeFiles(files = {}, uploadedBy) {
  const out = {};
  for (const d of DOCUMENTS) {
    const f = files[d.key]?.[0];
    if (!f) continue;
    out[d.key] = d.key === "profileImage"
      ? await storeImage(f, "profiles", files.__baseUrl, d.label.toLowerCase())
      : await storePrivate(f, "drivers", d.label.toLowerCase(), { allowPdf: d.pdf });
  }
  return { refs: out, meta: Object.fromEntries(Object.keys(out).map((k) => [k, { status: "pending", note: "", uploadedAt: new Date(), uploadedBy, kind: kindOf(out[k]) }])) };
}
// Checks file contents before anything is saved, so a bad file never leaves a half-made record.
function checkFiles(files = {}) {
  const { detectType } = require("./privateFiles");
  for (const d of DOCUMENTS) {
    const f = files[d.key]?.[0];
    if (!f) continue;
    const t = detectType(f.buffer);
    if (!t || (t === "pdf" && !d.pdf)) throw httpError(400, d.pdf ? `${d.label} must be a photo (JPG, PNG, WebP) or a PDF.` : `${d.label} must be a photo (JPG, PNG or WebP).`);
  }
}

function missingForSubmit(values, docs) {
  // Drivers who applied in the app chose a vehicle type instead of a category: either is enough.
  const missing = REQUIRED_TO_SUBMIT.filter((k) => !values[k] && !(k === "vehicleCategory" && values.vehicleType)).map((k) => FIELD_LABEL[k]);
  DOCUMENTS.forEach((d) => { if (!docs[d.key]) missing.push(d.label); });
  return missing;
}

const smsTo = (user, message) => {
  const phone = normalizePhone(user.phone);
  if (phone && user.notificationPrefs?.sms !== false) trySendSms(phone, `DIRECT RIDE: ${message}`);
};
async function notifyAdmins(title, message, exceptId) {
  const admins = dbReady() ? await User.find({ role: "admin" }).select("_id") : (state.users || []).filter((u) => u.role === "admin");
  admins.filter((a) => String(a._id) !== String(exceptId)).forEach((a) => notifyUser(a._id, title, message, null, "driver"));
}

async function createDriver(req, body = {}, files = {}) {
  const v = cleanInput(body, { partial: false });
  const actor = actorOf(req);
  if (await emailTaken(v.email)) throw httpError(409, "An account with this email already exists.", "EMAIL_TAKEN");
  if (await phoneTaken(v.phone)) throw httpError(409, "This phone number is already used by another account.", "PHONE_TAKEN");
  if (v.driverCode && await codeTaken(v.driverCode)) throw httpError(409, `Driver code ${v.driverCode} is already in use.`, "CODE_TAKEN");
  const category = await checkCategory(v.vehicleCategory);
  if (v.vehicleNumber && (await VC.listVehicles({})).some((x) => x.plateKey === plateKeyOf(v.vehicleNumber))) throw httpError(409, `Plate ${v.vehicleNumber} is already registered.`, "DUPLICATE_PLATE");
  const password = String(body.password || "");
  if (password && password.length < 8) throw httpError(400, "The password must be at least 8 characters.");
  checkFiles(files);
  const submit = String(body.submit) === "true" || body.submit === true;
  const uploadedNames = DOC_KEYS.filter((k) => files[k]?.[0]);
  if (submit) {
    const missing = missingForSubmit(v, Object.fromEntries(uploadedNames.map((k) => [k, true])));
    if (missing.length) throw httpError(400, `To submit for verification, add: ${missing.join(", ")}. Or save it as a draft.`, "INCOMPLETE", { missing });
  }

  files.__baseUrl = baseUrlOf(req);
  const { refs, meta } = await storeFiles(files, "admin");
  const temporaryPassword = password ? "" : `${crypto.randomBytes(6).toString("base64url")}${crypto.randomInt(10, 99)}`;
  const driverCode = v.driverCode || await uniqueCode();
  const now = new Date();
  const status = submit ? "pending" : "draft";
  const profileFields = {
    driverCode, ...Object.fromEntries(PROFILE_FIELDS.filter((k) => v[k] !== undefined && v[k] !== null && v[k] !== "").map((k) => [k, v[k]])),
    vehicleType: category ? typeForCategory(category) : undefined,
    serviceCategories: category ? [typeForCategory(category)] : ["car"],
    documents: refs, documentMeta: meta, verificationStatus: status, isVerified: false, driverStatus: "active",
    submittedAt: submit ? now : undefined, createdBy: actor.by,
  };
  if (!profileFields.vehicleCategory) delete profileFields.vehicleCategory;

  let raw;
  if (dbReady()) {
    const user = await User.create({
      name: v.name, email: v.email, phone: v.phone, password: password || temporaryPassword, role: "driver", phoneVerified: false,
      driverCode, verificationStatus: status, isVerified: false, driverStatus: "active", profileImage: refs.profileImage || undefined,
      plateNumber: v.vehicleNumber || undefined, vehicleModel: v.vehicleModel || undefined,
    });
    let profile;
    try {
      profile = new Driver({ user: user._id, ...profileFields });
      raw = { user, profile };
      pushHistory(profile, { action: "created", status, note: submit ? "Created and submitted for verification" : "Created as a draft", ...actor });
      if (submit) pushHistory(profile, { action: "submitted", status: "pending", ...actor });
      profile.vehicle = await syncFleetVehicle(user._id, profileFields, req) || undefined;
      await profile.save();
    } catch (e) {
      await User.deleteOne({ _id: user._id });
      if (profile?._id) await Driver.deleteOne({ _id: profile._id });
      throw e;
    }
  } else {
    const user = {
      _id: makeId("user"), name: v.name, email: v.email, phone: v.phone, password: await hashPassword(password || temporaryPassword), role: "driver",
      phoneVerified: false, authProvider: "password", language: "en", notificationPrefs: { rideUpdates: true, promotions: true, sms: true, email: true },
      accountStatus: "active", isOnline: false, profileImage: refs.profileImage || "", createdAt: now.toISOString(),
      ...profileFields, licenseExpiry: iso(v.licenseExpiry), insuranceExpiry: iso(v.insuranceExpiry), inspectionExpiry: iso(v.inspectionExpiry),
      submittedAt: submit ? now.toISOString() : undefined, history: [],
      documentMeta: Object.fromEntries(Object.entries(meta).map(([k, m]) => [k, { ...m, uploadedAt: m.uploadedAt.toISOString() }])),
    };
    state.users.push(user);
    raw = { user, profile: user };
    try {
      pushHistory(user, { action: "created", status, note: submit ? "Created and submitted for verification" : "Created as a draft", ...actor });
      if (submit) pushHistory(user, { action: "submitted", status: "pending", ...actor });
      user.vehicle = await syncFleetVehicle(user._id, profileFields, req) || undefined;
    } catch (e) {
      state.users = state.users.filter((x) => x !== user);
      throw e;
    }
  }
  syncAccount(raw.user, raw.profile);
  await saveRaw(raw);

  await audit(req, "driver.create", "driver", raw.user._id, `Driver ${v.name} (${driverCode}) created${submit ? " and submitted" : " as a draft"}`, { driverCode, status, documents: uploadedNames });
  notifyUser(raw.user._id, "Welcome to DIRECT RIDE", `Your driver account was created. Your driver code is ${driverCode}. Sign in with ${v.email} or your phone number.`, null, "driver");
  smsTo(raw.user, `Your driver account was created. Driver code: ${driverCode}. Sign in with your phone number; use "Forgot password" to set your own password.`);
  const record = await getDriver(req, raw.user._id);
  return { record, temporaryPassword: temporaryPassword || undefined };
}

async function updateDriver(req, id, body = {}, files = {}) {
  const raw = await loadRaw(id);
  if (!raw) throw httpError(404, "Driver not found");
  const v = cleanInput(body, { partial: true });
  checkFiles(files);
  const actor = actorOf(req);
  const profile = await ensureProfile(raw);
  const u = raw.user;
  if (v.email && v.email !== String(u.email || "").toLowerCase() && await emailTaken(v.email, u._id)) throw httpError(409, "An account with this email already exists.", "EMAIL_TAKEN");
  if (v.phone && v.phone !== normalizePhone(u.phone) && await phoneTaken(v.phone, u._id)) throw httpError(409, "This phone number is already used by another account.", "PHONE_TAKEN");
  if (v.driverCode && v.driverCode !== profile.driverCode && await codeTaken(v.driverCode, u._id)) throw httpError(409, `Driver code ${v.driverCode} is already in use.`, "CODE_TAKEN");
  const category = v.vehicleCategory !== undefined ? await checkCategory(v.vehicleCategory, profile.vehicleCategory) : null;
  if (v.vehicleCategory === "" && profile.vehicleCategory) throw httpError(400, "Choose a vehicle category.");

  // What changes (compared as text, so "2024-01-01" equals the stored date).
  const cmp = (k, val) => (DATE_FIELDS.includes(k) ? dayOf(val) : str(val));
  const changes = [];
  for (const k of ACCOUNT_FIELDS) if (v[k] !== undefined && cmp(k, v[k]) !== cmp(k, k === "phone" ? normalizePhone(u.phone) || u.phone : u[k])) changes.push(k);
  if (v.driverCode !== undefined && v.driverCode !== profile.driverCode) changes.push("driverCode");
  for (const k of PROFILE_FIELDS) if (v[k] !== undefined && cmp(k, v[k]) !== cmp(k, profile[k])) changes.push(k);
  const fileKeys = DOC_KEYS.filter((k) => files[k]?.[0]);
  if (!changes.length && !fileKeys.length) return { record: await getDriver(req, id), changes: [] };

  // The fleet vehicle is checked and saved first: if it is refused, nothing else changes.
  const next = { ...plain(profile), ...Object.fromEntries(changes.filter((k) => PROFILE_FIELDS.includes(k)).map((k) => [k, v[k]])) };
  const vehicleChanged = changes.some((k) => k.startsWith("vehicle"));
  let vehicleId = profile.vehicle;
  if (vehicleChanged) vehicleId = await syncFleetVehicle(u._id, next, req);

  files.__baseUrl = baseUrlOf(req);
  const { refs, meta } = await storeFiles(files, "admin");

  for (const k of ACCOUNT_FIELDS) if (changes.includes(k)) u[k] = v[k];
  if (changes.includes("driverCode")) profile.driverCode = v.driverCode;
  for (const k of PROFILE_FIELDS) {
    if (!changes.includes(k)) continue;
    const val = v[k];
    profile[k] = val === null || val === "" ? undefined : dbReady() || !DATE_FIELDS.includes(k) ? val : iso(val);
  }
  if (category) { profile.vehicleType = typeForCategory(category); profile.serviceCategories = [profile.vehicleType]; }
  if (vehicleId) profile.vehicle = vehicleId;
  for (const k of fileKeys) {
    setDoc(profile, k, refs[k]);
    setMeta(profile, k, dbReady() ? meta[k] : { ...meta[k], uploadedAt: meta[k].uploadedAt.toISOString(), reviewedAt: null, reviewedByName: "" });
  }
  const labels = [...changes.map((k) => FIELD_LABEL[k]), ...fileKeys.map((k) => `${DOC_LABEL[k]} (new file)`)];
  pushHistory(profile, { action: "updated", status: profile.verificationStatus, changes: labels, ...actor });
  syncAccount(u, profile);
  await saveRaw(raw);

  await audit(req, "driver.update", "driver", u._id, `Driver ${u.name} (${profile.driverCode}) updated: ${labels.join(", ")}`, { changes: labels });
  notifyUser(u._id, "Your driver profile was updated", `DIRECT RIDE updated your driver profile: ${labels.join(", ")}.`, null, "driver");
  return { record: await getDriver(req, id), changes: labels };
}

async function submitDriver(req, id) {
  const raw = await loadRaw(id);
  if (!raw) throw httpError(404, "Driver not found");
  const profile = await ensureProfile(raw);
  if (profile.verificationStatus === "pending") throw httpError(409, "This application is already waiting for review.");
  if (profile.verificationStatus === "approved") throw httpError(409, "This driver is already approved.");
  const missing = missingForSubmit(plain(profile), docsOf(profile));
  if (missing.length) throw httpError(400, `Before submitting, add: ${missing.join(", ")}.`, "INCOMPLETE", { missing });
  const actor = actorOf(req);
  profile.verificationStatus = "pending";
  profile.isVerified = false;
  profile.submittedAt = dbReady() ? new Date() : new Date().toISOString();
  pushHistory(profile, { action: "submitted", status: "pending", ...actor });
  syncAccount(raw.user, profile);
  await saveRaw(raw);
  await audit(req, "driver.submit", "driver", raw.user._id, `Driver ${raw.user.name} (${profile.driverCode}) submitted for verification`);
  notifyUser(raw.user._id, "Application submitted", "Your driver application was submitted for verification. We will notify you of the decision.", null, "driver");
  notifyAdmins("Driver application to review", `${raw.user.name} (${profile.driverCode}) is waiting for verification.`, req.user?.id);
  return getDriver(req, id);
}

// One document reviewed on its own (Approve / Reject next to it), for any driver, approved or
// not. The driver's verification status does not change: an approved driver stays approved, and
// a rejected document only asks for a new file. status: approved | rejected; note required to reject.
async function reviewDocument(req, id, key, body = {}) {
  if (!DOC_KEYS.includes(key)) throw httpError(400, "Unknown document type");
  const status = String(body.status || "");
  if (!["approved", "rejected"].includes(status)) throw httpError(400, "Status must be approved or rejected.");
  const note = String(body.note || "").replace(/[<>]/g, "").trim().slice(0, 300);
  if (status === "rejected" && note.length < 3) throw httpError(400, "Say why the document is not accepted.");
  const raw = await loadRaw(id);
  if (!raw) throw httpError(404, "Driver not found");
  const profile = await ensureProfile(raw);
  const docs = docsOf(profile);
  if (!docs[key] && !(key === "profileImage" && raw.user.profileImage)) throw httpError(400, `${DOC_LABEL[key]} has not been uploaded yet.`);
  if (!docs[key]) setDoc(profile, key, raw.user.profileImage);
  const actor = actorOf(req);
  const now = dbReady() ? new Date() : new Date().toISOString();
  setMeta(profile, key, { status, note: status === "rejected" ? note : "", reviewedAt: now, reviewedBy: actor.by, reviewedByName: actor.byName });
  pushHistory(profile, { action: status === "approved" ? "document_approved" : "document_rejected", status: profile.verificationStatus, changes: [DOC_LABEL[key]], reason: note || undefined, ...actor });
  syncAccount(raw.user, profile);
  await saveRaw(raw);
  await audit(req, `driver.document.${status}`, "driver", raw.user._id, `${DOC_LABEL[key]} of ${raw.user.name} (${profile.driverCode}) ${status}${note ? `: ${note}` : ""}`, { key, status });
  notifyUser(raw.user._id, status === "approved" ? "Document approved" : "Document not accepted",
    status === "approved" ? `Your ${DOC_LABEL[key].toLowerCase()} was approved.` : `Your ${DOC_LABEL[key].toLowerCase()} was not accepted: ${note}. Upload a new one in Documents Center.`, null, "driver");
  return getDriver(req, id);
}

// The driver uploads one document (Documents Center): a missing one or one that was not
// accepted. It waits for an administrator's review; the verification status does not change.
async function uploadOwnDocument(req, key, file) {
  if (!DOC_KEYS.includes(key)) throw httpError(400, "Unknown document type");
  if (!file) throw httpError(400, "Choose a file to upload");
  const raw = await loadRaw(req.user.id);
  if (!raw) throw httpError(404, "Driver not found");
  if (raw.profile?.driverStatus === "suspended" || raw.user.driverStatus === "suspended") throw httpError(403, "Your driver account is suspended. Please contact DIRECT RIDE support.");
  const profile = await ensureProfile(raw);
  const current = plain(plain(profile.documentMeta)[key]);
  const has = !!docsOf(profile)[key] || (key === "profileImage" && !!raw.user.profileImage);
  const status = has ? (current.status || (profile.verificationStatus === "approved" ? "approved" : "pending")) : "missing";
  if (status === "pending") throw httpError(409, `${DOC_LABEL[key]} is already waiting for review.`);
  if (status === "approved") throw httpError(409, `${DOC_LABEL[key]} is already approved. Contact support to change it.`);
  const files = { [key]: [file] };
  checkFiles(files);
  files.__baseUrl = baseUrlOf(req);
  const { refs, meta } = await storeFiles(files, "driver");
  setDoc(profile, key, refs[key]);
  setMeta(profile, key, dbReady() ? meta[key] : { ...meta[key], uploadedAt: meta[key].uploadedAt.toISOString(), reviewedAt: null, reviewedByName: "" });
  pushHistory(profile, { action: "document_uploaded", status: profile.verificationStatus, changes: [`${DOC_LABEL[key]} (new file)`], ...actorOf(req) });
  syncAccount(raw.user, profile);
  await saveRaw(raw);
  await audit(req, "driver.document.upload", "driver", raw.user._id, `${raw.user.name} uploaded ${DOC_LABEL[key]}`, { key });
  notifyAdmins("Driver document to review", `${raw.user.name} (${profile.driverCode}) uploaded ${DOC_LABEL[key].toLowerCase()}. Approve or reject it in the driver's documents.`, req.user.id);
  return ownStatus(req);
}

// decision: approve | reject | corrections. documents: { key: { status: "approved"|"rejected", note } }
async function reviewDriver(req, id, body = {}) {
  const decision = String(body.decision || "");
  if (!["approve", "reject", "corrections"].includes(decision)) throw httpError(400, "Decision must be approve, reject or corrections.");
  const reason = String(body.reason || "").replace(/[<>]/g, "").trim().slice(0, 1000);
  if (decision !== "approve" && reason.length < 3) throw httpError(400, decision === "reject" ? "Rejection reason is required." : "Describe the corrections the driver must make.");
  const raw = await loadRaw(id);
  if (!raw) throw httpError(404, "Driver not found");
  const profile = await ensureProfile(raw);
  const actor = actorOf(req);
  const now = dbReady() ? new Date() : new Date().toISOString();

  const reviews = body.documents && typeof body.documents === "object" ? body.documents : {};
  const docs = docsOf(profile);
  const reviewed = [];
  for (const [key, r] of Object.entries(reviews)) {
    if (!DOC_KEYS.includes(key) || !docs[key]) continue;
    const st = String(r?.status || "");
    if (!["approved", "rejected", "pending"].includes(st)) continue;
    setMeta(profile, key, { status: st, note: String(r?.note || "").replace(/[<>]/g, "").trim().slice(0, 300), reviewedAt: now, reviewedBy: actor.by, reviewedByName: actor.byName });
    reviewed.push(key);
  }
  const meta = plain(profile.documentMeta);
  const rejectedDocs = DOC_KEYS.filter((k) => docs[k] && plain(meta[k]).status === "rejected");

  if (decision === "approve") {
    const missing = missingForSubmit(plain(profile), docs);
    if (missing.length) throw httpError(400, `This driver cannot be approved yet. Missing: ${missing.join(", ")}.`, "INCOMPLETE", { missing });
    if (rejectedDocs.length) throw httpError(400, `These documents are marked as not accepted: ${rejectedDocs.map((k) => DOC_LABEL[k]).join(", ")}. Request corrections instead.`, "DOCUMENT_REJECTED");
    for (const k of DOC_KEYS) if (plain(meta[k]).status !== "approved") setMeta(profile, k, { status: "approved", reviewedAt: now, reviewedBy: actor.by, reviewedByName: actor.byName });
    profile.verificationStatus = "approved";
    profile.isVerified = true;
    profile.rejectionReason = undefined;
    profile.correctionNote = undefined;
  } else if (decision === "reject") {
    profile.verificationStatus = "rejected";
    profile.isVerified = false;
    profile.rejectionReason = reason.slice(0, 500);
    profile.correctionNote = undefined;
  } else {
    profile.verificationStatus = "corrections_requested";
    profile.isVerified = false;
    profile.correctionNote = reason;
    profile.rejectionReason = undefined;
  }
  if (decision !== "approve") { raw.user.isOnline = false; profile.isOnline = false; if (!dbReady()) state.online[raw.user._id] = false; }
  profile.decidedAt = now;
  const action = { approve: "approved", reject: "rejected", corrections: "corrections_requested" }[decision];
  pushHistory(profile, { action, status: profile.verificationStatus, note: reason, changes: reviewed.map((k) => `${DOC_LABEL[k]}: ${plain(plain(profile.documentMeta)[k]).status}`), ...actor });
  syncAccount(raw.user, profile);
  await saveRaw(raw);

  const docList = rejectedDocs.map((k) => DOC_LABEL[k]).join(", ");
  const message = {
    approve: "Congratulations! Your DIRECT RIDE driver account is approved. You can now go online and receive ride requests.",
    reject: `Your DIRECT RIDE driver application was not approved. Reason: ${reason}.`,
    corrections: `Your DIRECT RIDE driver application needs corrections: ${reason}${docList ? ` Documents to replace: ${docList}.` : ""} Update your details and submit again.`,
  }[decision];
  const title = { approve: "Driver application approved", reject: "Driver application not approved", corrections: "Corrections needed on your application" }[decision];
  notifyUser(raw.user._id, title, message, null, "driver");
  smsTo(raw.user, message);
  await audit(req, `driver.${action}`, "driver", raw.user._id, `Driver ${raw.user.name} (${profile.driverCode}): ${VERIFICATION_LABEL[profile.verificationStatus]}`, { reason: reason || undefined, documents: reviewed });
  return getDriver(req, id);
}

async function setDriverStatus(req, id, body = {}) {
  const status = String(body.status || "");
  if (!DRIVER_STATUSES.includes(status)) throw httpError(400, "Status must be active or suspended.");
  const reason = String(body.reason || "").replace(/[<>]/g, "").trim().slice(0, 500);
  if (status === "suspended" && reason.length < 3) throw httpError(400, "Give a reason for the suspension.");
  const raw = await loadRaw(id);
  if (!raw) throw httpError(404, "Driver not found");
  const profile = await ensureProfile(raw);
  if ((profile.driverStatus || "active") === status) throw httpError(409, status === "suspended" ? "This driver is already suspended." : "This driver is already active.");
  const actor = actorOf(req);
  profile.driverStatus = status;
  profile.statusReason = status === "suspended" ? reason : undefined;
  if (status === "suspended") { raw.user.isOnline = false; profile.isOnline = false; if (!dbReady()) state.online[raw.user._id] = false; }
  pushHistory(profile, { action: status === "suspended" ? "suspended" : "reactivated", status: profile.verificationStatus, note: reason, ...actor });
  syncAccount(raw.user, profile);
  await saveRaw(raw);
  const message = status === "suspended"
    ? `Your DIRECT RIDE driver account is suspended. Reason: ${reason}. Contact support for help.`
    : "Your DIRECT RIDE driver account is active again. You can go online and receive rides.";
  notifyUser(raw.user._id, status === "suspended" ? "Driver account suspended" : "Driver account reactivated", message, null, "driver");
  smsTo(raw.user, message);
  await audit(req, status === "suspended" ? "driver.suspend" : "driver.reactivate", "driver", raw.user._id, `Driver ${raw.user.name} (${profile.driverCode}) ${status === "suspended" ? "suspended" : "reactivated"}`, { reason: reason || undefined });
  return getDriver(req, id);
}

// The driver's own view (driver app): status, notes per document and links to their files.
async function ownStatus(req) {
  const raw = await loadRaw(req.user.id);
  if (!raw) return { verificationStatus: "not_applied", driverCode: "", rejectionReason: "" };
  const r = toRecord(raw, { baseUrl: baseUrlOf(req), categories: await categoryMap() });
  return {
    verificationStatus: r.verificationStatus, verificationLabel: r.verificationLabel, isVerified: r.isVerified,
    rejectionReason: r.rejectionReason, correctionNote: r.correctionNote, driverStatus: r.driverStatus, statusReason: r.statusReason,
    driverCode: r.driverCode,
    vehicle: { model: [r.vehicleMake, r.vehicleModel].filter(Boolean).join(" "), number: r.vehicleNumber, type: r.vehicleType, color: r.vehicleColor, category: r.vehicleCategoryName },
    documents: Object.fromEntries(DOC_KEYS.map((k) => [k, r.documents[k].url])),
    documentReviews: Object.fromEntries(DOC_KEYS.map((k) => [k, { status: r.documents[k].status, note: r.documents[k].note, kind: r.documents[k].kind }])),
    alerts: r.alerts,
    submittedAt: r.submittedAt,
  };
}

module.exports = {
  DOCUMENTS, DOC_KEYS, VERIFICATION, DRIVER_STATUSES, FIELD_LABEL,
  listDrivers, getDriver, options, createDriver, updateDriver, submitDriver, reviewDriver, reviewDocument, uploadOwnDocument, setDriverStatus, ownStatus,
  loadRaw, ensureProfile, pushHistory, setMeta, setDoc, syncAccount, saveRaw, httpError,
};
