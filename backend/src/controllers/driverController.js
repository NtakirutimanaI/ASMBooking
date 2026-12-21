const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const Ride = require("../models/Ride");
const User = require("../models/User");
const Driver = require("../models/Driver");
const { state, makeId } = require("../utils/fallbackStore");
const { storeImage, requestBaseUrl } = require("../utils/uploads");
const { finalizeRide, reassignOrCancel, enrichFallbackRide, isRideDriver, sanitizeRide, sanitizeRides } = require("../utils/rideOps");

// Drivers never receive the trip code (OTP); sanitizeRide strips it for them.
const out = (req, ride) => sanitizeRide(ride, req.user);
const findRideDb = (id, withOtp = false) => {
  if (!mongoose.isValidObjectId(id)) return null;
  const q = Ride.findById(id);
  return withOtp ? q.select("+otp") : q;
};

const dbReady = () => mongoose.connection.readyState === 1;

const pushNotification = (userId, title, message, rideId) => {
  if (!userId) return;
  state.notifications.unshift({ _id: makeId("ntf"), user: String(userId), title, message, ride: rideId ? String(rideId) : null, read: false, createdAt: new Date().toISOString() });
  state.notifications = state.notifications.slice(0, 100);
};

const addHistoryDb = (ride, status, by, note) => {
  if (!ride.statusHistory) ride.statusHistory = [];
  ride.statusHistory.push({ status, at: new Date(), by, note: note || "" });
};

const addHistoryFallback = (ride, status, by, note) => {
  if (!ride.statusHistory) ride.statusHistory = [];
  ride.statusHistory.push({ status, at: new Date().toISOString(), by, note: note || "" });
};

exports.toggleAvailability = asyncHandler(async (req, res) => {
  const { isOnline, availabilityFrom, availabilityTo } = req.body || {};
  if (!dbReady()) {
    const u = state.users.find((x) => x._id === req.user.id) || { _id: req.user.id };
    if (isOnline !== undefined) { state.online[req.user.id] = !!isOnline; u.isOnline = !!isOnline; }
    if (availabilityFrom !== undefined) u.availabilityFrom = availabilityFrom;
    if (availabilityTo !== undefined) u.availabilityTo = availabilityTo;
    return res.json({ success: true, data: { isOnline: !!(u.isOnline ?? state.online[req.user.id]), availabilityFrom: u.availabilityFrom || "08:00", availabilityTo: u.availabilityTo || "18:00", source: "fallback" } });
  }
  const user = await User.findById(req.user.id);
  if (isOnline !== undefined) user.isOnline = !!isOnline;
  if (availabilityFrom !== undefined) user.availabilityFrom = availabilityFrom;
  if (availabilityTo !== undefined) user.availabilityTo = availabilityTo;
  await user.save();
  res.json({ success: true, data: { isOnline: user.isOnline, availabilityFrom: user.availabilityFrom, availabilityTo: user.availabilityTo } });
});

exports.getAvailability = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const u = state.users.find((x) => x._id === req.user.id) || {};
    return res.json({ success: true, data: { isOnline: !!(u.isOnline ?? state.online[req.user.id]), availabilityFrom: u.availabilityFrom || "08:00", availabilityTo: u.availabilityTo || "18:00" } });
  }
  const user = await User.findById(req.user.id).select("isOnline availabilityFrom availabilityTo");
  res.json({ success: true, data: { isOnline: !!user?.isOnline, availabilityFrom: user?.availabilityFrom || "08:00", availabilityTo: user?.availabilityTo || "18:00" } });
});

exports.updateLocation = asyncHandler(async (req, res) => {
  const { longitude, latitude } = req.body;
  const coords = [parseFloat(longitude), parseFloat(latitude)];
  if (coords.some((n) => Number.isNaN(n))) { res.status(400); throw new Error("Valid latitude and longitude are required"); }
  if (!dbReady()) {
    const u = state.users.find((x) => x._id === req.user.id);
    if (u) u.lastLocation = { type: "Point", coordinates: coords, updatedAt: new Date().toISOString() };
    return res.json({ success: true, data: { lastLocation: { type: "Point", coordinates: coords }, source: "fallback" } });
  }
  const user = await User.findById(req.user.id);
  user.lastLocation = { type: "Point", coordinates: coords };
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
        return { ...r, passenger: passenger ? { _id: passenger._id, name: passenger.name, phone: passenger.phone, profileImage: passenger.profileImage || "" } : r.passenger };
      });
    return res.json({ success: true, data: sanitizeRides(rides, req.user) });
  }
  const rides = await Ride.find({ driver: req.user.id }).populate("passenger", "name phone profileImage").sort({ createdAt: -1 });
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
    ride.otp = String(Math.floor(100000 + Math.random() * 900000));
    addHistoryFallback(ride, "accepted", "driver", ride.driverNote);
    const pid = ride.passenger?._id || ride.passenger;
    pushNotification(pid, "Driver accepted", `Your driver accepted the ride. OTP: ${ride.otp}`, ride._id);
    return res.json({ success: true, data: out(req, ride) });
  }
  const ride = await findRideDb(req.params.id);
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  if (String(ride.driver) !== String(req.user.id)) { res.status(403); throw new Error("Not your assigned ride"); }
  if (!["requested", "time_proposed", "assigned"].includes(ride.status)) { res.status(400); throw new Error("Ride cannot be accepted in current status"); }
  ride.status = "accepted";
  if (req.body?.note) ride.driverNote = req.body.note;
  ride.otp = String(Math.floor(100000 + Math.random() * 900000));
  addHistoryDb(ride, "accepted", "driver", ride.driverNote || "");
  await ride.save();
  pushNotification(String(ride.passenger), "Driver accepted", `Your driver accepted the ride. OTP: ${ride.otp}`, ride._id);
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
  const previousDocs = (dbReady() ? existingDriver?.documents?.toObject?.() : user.documents) || {};

  // Every document must be present: newly uploaded now, or kept from an earlier application.
  const files = req.files || {};
  const absent = DOCUMENTS.filter((d) => !files[d.key]?.[0] && !previousDocs[d.key]).map((d) => d.label);
  if (absent.length) { res.status(400); throw new Error(`Please upload: ${absent.join(", ")}.`); }

  const baseUrl = requestBaseUrl(req);
  const documents = { ...previousDocs };
  for (const d of DOCUMENTS) {
    const f = files[d.key]?.[0];
    if (f) documents[d.key] = await storeImage(f, "drivers", baseUrl, d.label);
  }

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
    await notifyAdmins("New driver application", `${user.name} applied to drive (${vehicleModel}, ${vehicleNumber}). Review the documents in Driver Management.`);
    return res.status(201).json({ success: true, data: { driverId: user._id, driverCode: user.driverCode, verificationStatus: "pending" }, source: "fallback" });
  }

  // Save the driver profile first: if it fails validation, the account is left unchanged.
  let driver = existingDriver;
  const fields = { licenseNumber, nationalId, vehicleType, vehicleModel, vehicleNumber, vehicleColor, serviceCategories, documents, isVerified: false, verificationStatus: "pending", rejectionReason: undefined };
  if (!driver) driver = await Driver.create({ user: user._id, driverCode: user.driverCode || await uniqueDriverCode(), ...fields });
  else { Object.assign(driver, fields); await driver.save(); }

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

exports.getVerificationStatus = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const u = state.users.find((x) => String(x._id) === String(req.user.id) && x.role === "driver");
    if (!u) return res.json({ success: true, data: { verificationStatus: "not_applied", driverCode: "", rejectionReason: "" } });
    return res.json({ success: true, data: {
      verificationStatus: u.verificationStatus || "pending",
      rejectionReason: u.rejectionReason || "",
      isVerified: !!u.isVerified,
      driverCode: u.driverCode || "",
      vehicle: { model: u.vehicleModel || "", number: u.plateNumber || "", type: u.vehicleType || "" },
      documents: u.documents || {},
      submittedAt: u.applicationSubmittedAt || null,
    }});
  }
  const driver = await Driver.findOne({ user: req.user.id });
  if (!driver) return res.json({ success: true, data: { verificationStatus: "not_applied", driverCode: "", rejectionReason: "" } });
  res.json({ success: true, data: {
    verificationStatus: driver.verificationStatus,
    rejectionReason: driver.rejectionReason || "",
    isVerified: driver.isVerified,
    driverCode: driver.driverCode,
    vehicle: { model: driver.vehicleModel, number: driver.vehicleNumber, type: driver.vehicleType },
    documents: driver.documents,
    submittedAt: driver.updatedAt,
  }});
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
