const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const SafetyReport = require("../models/SafetyReport");
const TrustedContact = require("../models/TrustedContact");
const Ride = require("../models/Ride");
const User = require("../models/User");
const { state, makeId } = require("../utils/fallbackStore");
const { canViewRide } = require("../utils/rideOps");

// A safety report may reference only a ride the user takes part in.
const assertRideAccess = async (req, res, rideId) => {
  if (!rideId) return;
  let ride = null;
  if (!dbReady()) ride = state.rides.find((r) => String(r._id) === String(rideId));
  else if (mongoose.isValidObjectId(rideId)) ride = await Ride.findById(rideId).select("passenger driver");
  if (!ride || !canViewRide(req.user, ride)) { res.status(404); throw new Error("Ride not found"); }
};

const dbReady = () => mongoose.connection.readyState === 1;

const pushNotification = (userId, title, message, rideId) => {
  if (!userId) return;
  state.notifications.unshift({ _id: makeId("ntf"), user: String(userId), title, message, ride: rideId ? String(rideId) : null, read: false, createdAt: new Date().toISOString() });
  state.notifications = state.notifications.slice(0, 100);
};

const notifyAdmins = async (title, message, rideId) => {
  if (!dbReady()) {
    state.users.filter((u) => u.role === "admin").forEach((a) => pushNotification(a._id, title, message, rideId));
    return;
  }
  const admins = await User.find({ role: "admin" }).select("_id");
  admins.forEach((a) => pushNotification(a._id, title, message, rideId));
};

const buildLocation = (latitude, longitude) => {
  const lat = parseFloat(latitude);
  const lng = parseFloat(longitude);
  if (Number.isFinite(lat) && Number.isFinite(lng)) return { type: "Point", coordinates: [lng, lat] };
  return { type: "Point", coordinates: [0, 0] };
};

exports.createSos = asyncHandler(async (req, res) => {
  const { rideId, message, latitude, longitude } = req.body || {};
  const loc = buildLocation(latitude, longitude);
  const text = message || "SOS triggered by passenger/driver.";
  await assertRideAccess(req, res, rideId);

  if (!dbReady()) {
    state.safetyReports = state.safetyReports || [];
    const rep = { _id: makeId("sos"), user: req.user.id, ride: rideId || null, type: "sos", message: text, location: loc, createdAt: new Date().toISOString() };
    state.safetyReports.push(rep);
    await notifyAdmins("SOS alert", `${req.user.name || "User"} triggered SOS. ${text}`, rideId || null);
    if (rideId) {
      const ride = state.rides.find((r) => String(r._id) === String(rideId));
      const passengerId = ride?.passenger?._id || ride?.passenger;
      const driverId = ride?.driver?._id || ride?.driver;
      if (passengerId) pushNotification(passengerId, "SOS sent", "Your SOS alert was recorded. Admins were notified.", rideId);
      if (driverId) pushNotification(driverId, "SOS on ride", "An SOS alert was triggered on this ride. Admins were notified.", rideId);
    }
    return res.status(201).json({ success: true, data: rep, source: "fallback" });
  }

  const rep = await SafetyReport.create({ user: req.user.id, ride: rideId || undefined, type: "sos", message: text, location: loc });
  await notifyAdmins("SOS alert", `${req.user.name || "User"} triggered SOS. ${text}`, rideId || null);
  if (rideId) {
    const ride = await Ride.findById(rideId).select("passenger driver");
    if (ride?.passenger) pushNotification(String(ride.passenger), "SOS sent", "Your SOS alert was recorded. Admins were notified.", rideId);
    if (ride?.driver) pushNotification(String(ride.driver), "SOS on ride", "An SOS alert was triggered on this ride. Admins were notified.", rideId);
  }
  res.status(201).json({ success: true, data: rep });
});

exports.shareTrip = asyncHandler(async (req, res) => {
  const { rideId, message, latitude, longitude } = req.body || {};
  const loc = buildLocation(latitude, longitude);
  const text = message || "Trip share requested.";
  await assertRideAccess(req, res, rideId);

  if (!dbReady()) {
    state.safetyReports = state.safetyReports || [];
    const rep = { _id: makeId("shp"), user: req.user.id, ride: rideId || null, type: "share_trip", message: text, location: loc, createdAt: new Date().toISOString(), meta: { sharedAt: new Date().toISOString() } };
    state.safetyReports.push(rep);
    if (rideId) {
      const ride = state.rides.find((r) => String(r._id) === String(rideId));
      const passengerId = ride?.passenger?._id || ride?.passenger;
      if (passengerId) pushNotification(passengerId, "Trip shared (simulated)", "Trip details copied/share prepared. Add real SMS/WhatsApp in production.", rideId);
    }
    return res.status(201).json({ success: true, data: rep, source: "fallback" });
  }

  const rep = await SafetyReport.create({ user: req.user.id, ride: rideId || undefined, type: "share_trip", message: text, location: loc, meta: { sharedAt: new Date() } });
  if (rideId) {
    const ride = await Ride.findById(rideId).select("passenger");
    if (ride?.passenger) pushNotification(String(ride.passenger), "Trip shared (simulated)", "Trip details recorded for sharing. Integrate SMS/WhatsApp for real delivery.", rideId);
  }
  res.status(201).json({ success: true, data: rep });
});

exports.listTrustedContacts = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    state.trustedContacts = state.trustedContacts || [];
    const list = state.trustedContacts.filter((c) => String(c.user) === String(req.user.id));
    return res.json({ success: true, data: list });
  }
  const list = await TrustedContact.find({ user: req.user.id }).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

exports.addTrustedContact = asyncHandler(async (req, res) => {
  const { name, phone, relation } = req.body || {};
  if (!dbReady()) {
    state.trustedContacts = state.trustedContacts || [];
    const c = { _id: makeId("tc"), user: req.user.id, name, phone, relation: relation || "", createdAt: new Date().toISOString() };
    state.trustedContacts.push(c);
    return res.status(201).json({ success: true, data: c, source: "fallback" });
  }
  const c = await TrustedContact.create({ user: req.user.id, name, phone, relation: relation || "" });
  res.status(201).json({ success: true, data: c });
});

exports.deleteTrustedContact = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    state.trustedContacts = state.trustedContacts || [];
    const idx = state.trustedContacts.findIndex((c) => String(c._id) === String(req.params.id) && String(c.user) === String(req.user.id));
    if (idx === -1) { res.status(404); throw new Error("Contact not found"); }
    state.trustedContacts.splice(idx, 1);
    return res.json({ success: true });
  }
  const c = mongoose.isValidObjectId(req.params.id) ? await TrustedContact.findOne({ _id: req.params.id, user: req.user.id }) : null;
  if (!c) { res.status(404); throw new Error("Contact not found"); }
  await c.deleteOne();
  res.json({ success: true });
});
