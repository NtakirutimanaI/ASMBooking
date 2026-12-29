const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const Ride = require("../models/Ride");
const User = require("../models/User");
const Driver = require("../models/Driver");
const { state, makeId } = require("../utils/fallbackStore");
const { storeImage, requestBaseUrl } = require("../utils/uploads");
const { storePrivate } = require("../utils/privateFiles");
const DR = require("../utils/driverRecords");
const { finalizeRide, reassignOrCancel, enrichFallbackRide, isRideDriver, sanitizeRide, sanitizeRides, issueTripCode } = require("../utils/rideOps");

// Drivers never receive the trip code (OTP); sanitizeRide strips it for them.
const out = (req, ride) => sanitizeRide(ride, req.user);
const findRideDb = (id, withOtp = false) => {
  if (!mongoose.isValidObjectId(id)) return null;
  const q = Ride.findById(id);
  return withOtp ? q.select("+otp") : q;
};

const dbReady = () => mongoose.connection.readyState === 1;

// Saved notification (database or offline file), also pushed live to the user's apps.
const pushNotification = (userId, title, message, rideId) => require("../utils/notify").notifyUser(userId, title, message, rideId);

const addHistoryDb = (ride, status, by, note) => {
  if (!ride.statusHistory) ride.statusHistory = [];
  ride.statusHistory.push({ status, at: new Date(), by, note: note || "" });
};

const addHistoryFallback = (ride, status, by, note) => {
  if (!ride.statusHistory) ride.statusHistory = [];
  ride.statusHistory.push({ status, at: new Date().toISOString(), by, note: note || "" });
};

// Online status, working hours and the preferred service categories (car, van, bike, auto).
// Anything not sent is left as it is.
const SERVICES = ["car", "van", "bike", "auto"];
const servicesOf = (u) => (Array.isArray(u?.preferredServices) && u.preferredServices.length ? u.preferredServices.filter((x) => SERVICES.includes(x)) : ["car"]);
const availabilityOf = (u, online) => ({ isOnline: !!online, availabilityFrom: u?.availabilityFrom || "08:00", availabilityTo: u?.availabilityTo || "18:00", categories: servicesOf(u) });

exports.toggleAvailability = asyncHandler(async (req, res) => {
  const { isOnline, availabilityFrom, availabilityTo, categories } = req.body || {};
  const services = Array.isArray(categories) ? [...new Set(categories.map(String))].filter((x) => SERVICES.includes(x)) : undefined;
  if (services && !services.length) { res.status(400); throw new Error("Choose at least one service category"); }
  if (isOnline !== undefined) require("../sockets").toAdmins("driver:status", { driverId: String(req.user.id), isOnline: !!isOnline });
  if (!dbReady()) {
    const u = state.users.find((x) => x._id === req.user.id) || { _id: req.user.id };
    if (isOnline !== undefined) { state.online[req.user.id] = !!isOnline; u.isOnline = !!isOnline; }
    if (availabilityFrom !== undefined) u.availabilityFrom = availabilityFrom;
    if (availabilityTo !== undefined) u.availabilityTo = availabilityTo;
    if (services) u.preferredServices = services;
    return res.json({ success: true, data: { ...availabilityOf(u, u.isOnline ?? state.online[req.user.id]), source: "fallback" } });
  }
  const user = await User.findById(req.user.id);
  if (isOnline !== undefined) user.isOnline = !!isOnline;
  if (availabilityFrom !== undefined) user.availabilityFrom = availabilityFrom;
  if (availabilityTo !== undefined) user.availabilityTo = availabilityTo;
  if (services) user.preferredServices = services;
  await user.save();
  res.json({ success: true, data: availabilityOf(user, user.isOnline) });
});

exports.getAvailability = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const u = state.users.find((x) => x._id === req.user.id) || {};
    return res.json({ success: true, data: availabilityOf(u, u.isOnline ?? state.online[req.user.id]) });
  }
  const user = await User.findById(req.user.id).select("isOnline availabilityFrom availabilityTo preferredServices");
  res.json({ success: true, data: availabilityOf(user, user?.isOnline) });
});

exports.updateLocation = asyncHandler(async (req, res) => {
  const { longitude, latitude } = req.body;
  const coords = [parseFloat(longitude), parseFloat(latitude)];
  if (coords.some((n) => Number.isNaN(n))) { res.status(400); throw new Error("Valid latitude and longitude are required"); }
  // Optional direction from the phone's GPS (0-360 degrees); left out when unknown.
  const h = Number(req.body.heading);
  const heading = req.body.heading != null && Number.isFinite(h) && h >= 0 && h <= 360 ? Math.round(h) : undefined;
  const point = { type: "Point", coordinates: coords, ...(heading != null ? { heading } : {}) };
  // Live admin map: the new position goes straight to every signed-in administrator.
  require("../sockets").toAdmins("driver:location", { driverId: String(req.user.id), name: req.user.name || "", lastLocation: { ...point, updatedAt: new Date().toISOString() } });
  if (!dbReady()) {
    const u = state.users.find((x) => x._id === req.user.id);
    if (u) u.lastLocation = { ...point, updatedAt: new Date().toISOString() };
    return res.json({ success: true, data: { lastLocation: point, source: "fallback" } });
  }
  const user = await User.findById(req.user.id);
  user.lastLocation = { ...point, updatedAt: new Date() };
  await user.save();
  res.json({ success: true, data: { lastLocation: user.lastLocation } });
});

exports.getDriverRides = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const rides = state.rides
      .filter((r) => String(r.driver?._id || r.driver || "") === String(req.user.id))
      .map((r) => {
        const passengerId = r.passenger?._id || r.passenger;
        const passenger = state.users.find((u) => String(u._id) === String(passengerId));
        return { ...r, passenger: passenger ? { _id: passenger._id, name: passenger.name, phone: passenger.phone, profileImage: passenger.profileImage || "", allowDriverCalls: passenger.allowDriverCalls !== false } : r.passenger };
      });
    return res.json({ success: true, data: sanitizeRides(rides, req.user) });
  }
  const rides = await Ride.find({ driver: req.user.id }).populate("passenger", "name phone profileImage allowDriverCalls").sort({ createdAt: -1 });
  res.json({ success: true, data: sanitizeRides(rides, req.user) });
});

exports.acceptRide = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const ride = state.rides.find((r) => r._id === req.params.id);
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    if (String(ride.driver?._id || ride.driver || "") !== String(req.user.id)) { res.status(403); throw new Error("Not your assigned ride"); }
    if (!["requested", "time_proposed", "assigned"].includes(ride.status)) { res.status(400); throw new Error("Ride cannot be accepted in current status"); }
    ride.status = "accepted";
    ride.driverNote = req.body?.note || ride.driverNote || "";
    await issueTripCode(ride, true); // the code made at assignment stays the same
    addHistoryFallback(ride, "accepted", "driver", ride.driverNote);
    const pid = ride.passenger?._id || ride.passenger;
    pushNotification(pid, "Driver accepted", "Your driver accepted the ride and is on the way.", ride._id);
    return res.json({ success: true, data: out(req, ride) });
  }
  const ride = await findRideDb(req.params.id);
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  if (String(ride.driver) !== String(req.user.id)) { res.status(403); throw new Error("Not your assigned ride"); }
  if (!["requested", "time_proposed", "assigned"].includes(ride.status)) { res.status(400); throw new Error("Ride cannot be accepted in current status"); }
  ride.status = "accepted";
  if (req.body?.note) ride.driverNote = req.body.note;
  addHistoryDb(ride, "accepted", "driver", ride.driverNote || "");
  await ride.save();
  await issueTripCode(ride, false); // the code made at assignment stays the same
  pushNotification(String(ride.passenger), "Driver accepted", "Your driver accepted the ride and is on the way.", ride._id);
  res.json({ success: true, data: out(req, ride) });
});

const PROPOSABLE = ["requested", "assigned", "time_proposed"];

exports.proposeTime = asyncHandler(async (req, res) => {
  const { proposedTime, note } = req.body || {};
  if (!proposedTime) { res.status(400); throw new Error("proposedTime is required"); }
  if (!dbReady()) {
    const ride = state.rides.find((r) => r._id === req.params.id);
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    if (!isRideDriver(req.user, ride)) { res.status(403); throw new Error("Not your assigned ride"); }
    if (!PROPOSABLE.includes(ride.status)) { res.status(400); throw new Error("Cannot propose a time in current status"); }
    ride.status = "time_proposed";
    ride.proposedTime = proposedTime;
    ride.driverNote = note || "Driver proposed a different time.";
    addHistoryFallback(ride, "time_proposed", "driver", ride.driverNote);
    pushNotification(ride.passenger?._id || ride.passenger, "Driver proposed time", `Driver proposed pickup time: ${proposedTime}.`, ride._id);
    return res.json({ success: true, data: out(req, ride) });
  }
  const ride = await findRideDb(req.params.id);
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  if (!isRideDriver(req.user, ride)) { res.status(403); throw new Error("Not your assigned ride"); }
  if (!PROPOSABLE.includes(ride.status)) { res.status(400); throw new Error("Cannot propose a time in current status"); }
  ride.status = "time_proposed";
  ride.proposedTime = proposedTime;
  ride.driverNote = note || "Driver proposed a different time.";
  addHistoryDb(ride, "time_proposed", "driver", ride.driverNote);
  await ride.save();
  pushNotification(String(ride.passenger), "Driver proposed time", `Driver proposed pickup time: ${proposedTime}.`, ride._id);
  res.json({ success: true, data: out(req, ride) });
});

exports.arriveRide = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const ride = state.rides.find((r) => r._id === req.params.id);
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
if (String(ride.driver?._id || ride.driver || "") !== String(req.user.id)) { res.status(403); throw new Error("Not your assigned ride"); }
    if (ride.status !== "accepted") { res.status(400); throw new Error("Ride must be accepted before arrival"); }
    ride.status = "arrived";
    addHistoryFallback(ride, "arrived", "driver", "Driver arrived at pickup");
    pushNotification(ride.passenger?._id || ride.passenger, "Driver arrived", "Your driver has arrived at the pickup location.", ride._id);
    return res.json({ success: true, data: out(req, ride) });
  }
  const ride = await findRideDb(req.params.id);
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
if (String(ride.driver) !== String(req.user.id)) { res.status(403); throw new Error("Not your assigned ride"); }
  if (ride.status !== "accepted") { res.status(400); throw new Error("Ride must be accepted before arrival"); }
  ride.status = "arrived";
  addHistoryDb(ride, "arrived", "driver", "Driver arrived at pickup");
  await ride.save();
  pushNotification(String(ride.passenger), "Driver arrived", "Your driver has arrived at the pickup location.", ride._id);
  res.json({ success: true, data: out(req, ride) });
});

exports.startTrip = asyncHandler(async (req, res) => {
  const { otp } = req.body || {};
    if (!dbReady()) {
    const ride = state.rides.find((r) => r._id === req.params.id);
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    if (String(ride.driver?._id || ride.driver || "") !== String(req.user.id)) { res.status(403); throw new Error("Not your assigned ride"); }
    if (ride.status !== "picked_up") { res.status(400); throw new Error("Ride must be picked up before starting"); }
    if (!otp || String(otp) !== String(ride.otp)) { res.status(400); throw new Error("Invalid OTP"); }
    ride.status = "in_progress";
    ride.rideStartTime = ride.rideStartTime || new Date().toISOString();
    const last = ride.statusHistory?.[ride.statusHistory.length - 1];
    if (!last || last.status !== "picked_up") addHistoryFallback(ride, "picked_up", "driver", "Passenger picked up");
    addHistoryFallback(ride, "in_progress", "driver", "Trip started");
    pushNotification(ride.passenger?._id || ride.passenger, "Trip started", "Your trip is in progress.", ride._id);
    return res.json({ success: true, data: out(req, ride) });
  }
  const ride = await findRideDb(req.params.id, true);
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  if (String(ride.driver) !== String(req.user.id)) { res.status(403); throw new Error("Not your assigned ride"); }
  if (ride.status !== "picked_up") { res.status(400); throw new Error("Ride must be picked up before starting"); }
  if (!otp || String(otp) !== String(ride.otp)) { res.status(400); throw new Error("Invalid OTP"); }
  ride.status = "in_progress";
  if (!ride.rideStartTime) ride.rideStartTime = new Date();
  const lastDb = ride.statusHistory?.[ride.statusHistory.length - 1];
  if (!lastDb || lastDb.status !== "picked_up") addHistoryDb(ride, "picked_up", "driver", "Passenger picked up");
  addHistoryDb(ride, "in_progress", "driver", "Trip started");
  await ride.save();
  pushNotification(String(ride.passenger), "Trip started", "Your trip is in progress.", ride._id);
  res.json({ success: true, data: out(req, ride) });
});

const DOCUMENTS = [
  { key: "profileImage", label: "profile photo" },
  { key: "licenseImage", label: "driving licence" },
  { key: "nationalIdImage", label: "national ID" },
  { key: "vehicleRegistration", label: "vehicle registration document" },
  { key: "insurance", label: "vehicle insurance" },
  { key: "inspectionCertificate", label: "vehicle inspection certificate" },
];
const VEHICLE_TYPES = ["bike", "car", "auto", "van"];

// Driver codes look like DR-4K7Q2M and are unique.
const generateDriverCode = () => `DR-${require("crypto").randomBytes(4).toString("hex").toUpperCase().slice(0, 6)}`;
const uniqueDriverCode = async () => {
  for (let i = 0; i < 10; i++) {
    const code = generateDriverCode();
    const taken = dbReady()
      ? await Driver.exists({ driverCode: code }) || await User.exists({ driverCode: code })
      : state.users.some((u) => u.driverCode === code);
    if (!taken) return code;
  }
  throw new Error("Could not create a driver code. Please try again.");
};

const parseCategories = (raw, vehicleType) => {
  let cats = raw;
  if (typeof cats === "string") {
    try { cats = JSON.parse(cats); } catch { cats = cats.split(",").map((c) => c.trim()); }
  }
  cats = (Array.isArray(cats) ? cats : []).map(String).filter((c) => VEHICLE_TYPES.includes(c));
  if (!cats.length) cats = [vehicleType];
  return [...new Set(cats)];
};

const notifyAdmins = async (title, message) => {
  const admins = dbReady()
    ? await User.find({ role: "admin" }).select("_id")
    : state.users.filter((u) => u.role === "admin");
  admins.forEach((a) => pushNotification(a._id, title, message, null));
};

// Driver application for the logged-in account only (passenger or driver).
// The account is identified by the token, never by an email in the request,
// so nobody can take over or change the role of another account.
// Documents arrive as multipart files; the first application needs all of them.
exports.registerDriver = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const clean = (v, max = 60) => String(v || "").trim().slice(0, max);
  const licenseNumber = clean(body.licenseNumber, 40);
  const nationalId = clean(body.nationalId, 30);
  const vehicleType = clean(body.vehicleType, 10).toLowerCase();
  const vehicleModel = clean(body.vehicleModel);
  const vehicleNumber = clean(body.vehicleNumber, 20).toUpperCase();
  const vehicleColor = clean(body.vehicleColor, 30);
  const name = clean(body.name, 50);

  const missing = [];
  if (!licenseNumber) missing.push("driving licence number");
  if (!nationalId) missing.push("national ID number");
  if (!VEHICLE_TYPES.includes(vehicleType)) missing.push("vehicle category");
  if (!vehicleModel) missing.push("vehicle make and model");
  if (!vehicleNumber) missing.push("plate number");
  if (!vehicleColor) missing.push("vehicle colour");
  if (missing.length) { res.status(400); throw new Error(`Please provide: ${missing.join(", ")}.`); }
  const serviceCategories = parseCategories(body.serviceCategories, vehicleType);

  const user = dbReady() ? await User.findById(req.user.id) : state.users.find((u) => String(u._id) === String(req.user.id));
  if (!user) { res.status(401); throw new Error("Session invalid. Please login again."); }
  if (user.role === "driver" && (user.isVerified || user.verificationStatus === "approved")) {
    res.status(409); throw new Error("Your driver account is already approved.");
  }
  const existingDriver = dbReady() ? await Driver.findOne({ user: user._id }) : null;
  if ((existingDriver?.driverStatus || user.driverStatus) === "suspended") {
    res.status(403); throw new Error("Your driver account is suspended. Please contact DIRECT RIDE support.");
  }
  const docSource = dbReady() ? existingDriver : user;
  const previousDocs = Object.fromEntries(DOCUMENTS.map((d) => [d.key, docSource?.documents?.[d.key]]).filter(([, v]) => v));

  // Every document must be present: newly uploaded now, or kept from an earlier application.
  const files = req.files || {};
  const absent = DOCUMENTS.filter((d) => !files[d.key]?.[0] && !previousDocs[d.key]).map((d) => d.label);
  if (absent.length) { res.status(400); throw new Error(`Please upload: ${absent.join(", ")}.`); }

  const baseUrl = requestBaseUrl(req);
  const documents = { ...previousDocs };
  // The profile photo is public (passengers see it); the other documents are stored privately.
  const uploadedKeys = [];
  for (const d of DOCUMENTS) {
    const f = files[d.key]?.[0];
    if (!f) continue;
    documents[d.key] = d.key === "profileImage" ? await storeImage(f, "profiles", baseUrl, d.label) : await storePrivate(f, "drivers", d.label, { allowPdf: false });
    uploadedKeys.push(d.key);
  }
  const markSubmitted = (profile) => {
    const at = dbReady() ? new Date() : new Date().toISOString();
    uploadedKeys.forEach((k) => DR.setMeta(profile, k, { status: "pending", note: "", uploadedAt: at, uploadedBy: "driver", reviewedAt: null, reviewedByName: "" }));
    profile.submittedAt = at;
    profile.correctionNote = undefined;
    DR.pushHistory(profile, { action: "submitted", status: "pending", note: "Submitted by the driver", changes: uploadedKeys.map((k) => `${DOCUMENTS.find((d) => d.key === k).label} (new file)`), by: String(user._id), byName: user.name || "", byRole: "driver" });
  };

  if (!dbReady()) {
    if (name) user.name = name;
    user.role = "driver";
    user.isVerified = false;
    user.verificationStatus = "pending";
    user.rejectionReason = undefined;
    user.driverCode = user.driverCode || await uniqueDriverCode();
    Object.assign(user, { licenseNumber, nationalId, vehicleType, vehicleModel, vehicleColor, plateNumber: vehicleNumber, serviceCategories, documents });
    user.profileImage = documents.profileImage || user.profileImage;
    user.applicationSubmittedAt = new Date().toISOString();
    user.vehicleNumber = vehicleNumber;
    markSubmitted(user);
    await notifyAdmins("New driver application", `${user.name} applied to drive (${vehicleModel}, ${vehicleNumber}). Review the documents in Driver Management.`);
    return res.status(201).json({ success: true, data: { driverId: user._id, driverCode: user.driverCode, verificationStatus: "pending" }, source: "fallback" });
  }

  // Save the driver profile first: if it fails validation, the account is left unchanged.
  let driver = existingDriver;
  const fields = { licenseNumber, nationalId, vehicleType, vehicleModel, vehicleNumber, vehicleColor, serviceCategories, documents, isVerified: false, verificationStatus: "pending", rejectionReason: undefined };
  if (!driver) driver = new Driver({ user: user._id, driverCode: user.driverCode || await uniqueDriverCode(), ...fields });
  else Object.assign(driver, fields);
  markSubmitted(driver);
  await driver.save();

  if (name) user.name = name;
  user.role = "driver";
  user.driverCode = driver.driverCode;
  user.plateNumber = vehicleNumber;
  user.vehicleModel = vehicleModel;
  if (documents.profileImage) user.profileImage = documents.profileImage;
  user.verificationStatus = "pending";
  user.isVerified = false;
  user.rejectionReason = undefined;
  await user.save();
  await notifyAdmins("New driver application", `${user.name} applied to drive (${vehicleModel}, ${vehicleNumber}). Review the documents in Driver Management.`);

  return res.status(201).json({ success: true, data: { driverId: driver._id, driverCode: driver.driverCode, verificationStatus: driver.verificationStatus } });
});

// The driver's own application: status, review notes per document and links to their files.
exports.getVerificationStatus = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await DR.ownStatus(req) });
});

exports.rejectRide = asyncHandler(async (req, res) => {
  const { reason } = req.body || {};
  if (!reason) { res.status(400); throw new Error("Rejection reason is required"); }
  const result = await reassignOrCancel({ rideId: req.params.id, rejectingDriverId: req.user.id, reason, byRole: "driver", expectedDriverId: req.user.id });
  if (result.error) { res.status(result.status || 400); throw new Error(result.error); }
  return res.json({ success: true, data: out(req, result.ride), reassigned: result.reassigned });
});

exports.confirmPickup = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const ride = state.rides.find((r) => r._id === req.params.id);
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    if (String(ride.driver?._id || ride.driver || "") !== String(req.user.id)) { res.status(403); throw new Error("Not your assigned ride"); }
    if (!["accepted", "arrived"].includes(ride.status)) { res.status(400); throw new Error("Ride must be accepted or arrived first"); }
    ride.status = "picked_up"; ride.pickupConfirmed = true;
    addHistoryFallback(ride, "picked_up", "driver", "Passenger picked up");
    pushNotification(ride.passenger?._id || ride.passenger, "Passenger picked up", "Passenger confirmed pickup.", ride._id);
    return res.json({ success: true, data: out(req, ride) });
  }
  const ride = await findRideDb(req.params.id);
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  if (String(ride.driver) !== String(req.user.id)) { res.status(403); throw new Error("Not your assigned ride"); }
  if (!["accepted", "arrived"].includes(ride.status)) { res.status(400); throw new Error("Ride must be accepted or arrived first"); }
  ride.status = "picked_up"; ride.pickupConfirmed = true;
  addHistoryDb(ride, "picked_up", "driver", "Passenger picked up");
  await ride.save();
  pushNotification(String(ride.passenger), "Passenger picked up", "Passenger confirmed pickup.", ride._id);
  res.json({ success: true, data: out(req, ride) });
});

exports.completeRide = asyncHandler(async (req, res) => {
  const ACTIVE = ["accepted", "arrived", "picked_up", "in_progress"];
  if (!dbReady()) {
    const ride = state.rides.find((r) => String(r._id) === String(req.params.id));
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    if (String(ride.driver?._id || ride.driver || "") !== String(req.user.id)) { res.status(403); throw new Error("Not your assigned ride"); }
    if (!ACTIVE.includes(ride.status)) { res.status(400); throw new Error("Ride cannot be completed in current status"); }
    ride.status = "completed";
    ride.rideEndTime = new Date().toISOString();
    addHistoryFallback(ride, "completed", "driver", "Trip completed");
    const fare = await finalizeRide(ride, true);
    return res.json({ success: true, data: out(req, enrichFallbackRide(ride)), fare, source: "fallback" });
  }
  const ride = await findRideDb(req.params.id);
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  if (String(ride.driver) !== String(req.user.id)) { res.status(403); throw new Error("Not your assigned ride"); }
  if (!ACTIVE.includes(ride.status)) { res.status(400); throw new Error("Ride cannot be completed in current status"); }
  ride.status = "completed";
  ride.rideEndTime = new Date();
  addHistoryDb(ride, "completed", "driver", "Trip completed");
  const fare = await finalizeRide(ride, false);
  res.json({ success: true, data: out(req, ride), fare });
});

// End Trip: after "Arrived at destination" and the passenger's payment, the driver ends the trip
// and the fare is shared (driver wallet, or debt for cash). cashReceived confirms a cash payment.
exports.endTrip = asyncHandler(async (req, res) => {
  const { ride, settlement, wallet } = await require("../utils/settlement")
    .endTrip({ rideId: req.params.id, driverId: req.user.id, cashReceived: req.body?.cashReceived === true })
    .catch((e) => { res.status(e.statusCode || 500); throw e; });
  const view = dbReady() ? ride : enrichFallbackRide(ride);
  res.json({ success: true, data: out(req, view), settlement, wallet });
});
