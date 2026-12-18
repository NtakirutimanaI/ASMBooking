const Ride = require("../models/Ride");
const User = require("../models/User");
const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const { state, makeId } = require("../utils/fallbackStore");
const { autoAssign, enrichFallbackRide } = require("../utils/rideOps");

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

const addHistory = (ride, status, by, note) => {
  const entry = { status, at: new Date(), by: by || "system", note: note || "" };
  if (!ride.statusHistory) ride.statusHistory = [];
  ride.statusHistory.push(entry);
};

const addHistoryFallback = (ride, status, by, note) => {
  if (!ride.statusHistory) ride.statusHistory = [];
  ride.statusHistory.push({ status, at: new Date().toISOString(), by: by || "system", note: note || "" });
};

exports.requestRide = asyncHandler(async (req, res) => {
  const { pickup, dropoff, fare, distance, duration, paymentMethod, requestedTime, priceOnConfirmation, scheduledTime } = req.body;
  const normalizedFare = priceOnConfirmation ? 0 : fare;
  const reqTime = requestedTime || scheduledTime || "";
  const km = Number(distance) || 0;
  const ride = {
    _id: makeId("ride"),
    passenger: { _id: req.user.id, name: req.user.name || "Passenger" },
    pickup,
    dropoff,
    fare: normalizedFare,
    priceOnConfirmation: !!priceOnConfirmation,
    distance,
    duration,
    paymentMethod,
    requestedTime: reqTime,
    status: "requested",
    paymentStatus: "pending",
    statusHistory: [{ status: "requested", at: new Date().toISOString(), by: "passenger", note: "Ride requested" }],
    createdAt: new Date().toISOString(),
  };

  if (!dbReady()) {
    state.rides.unshift(ride);
    const { assigned, driver } = await autoAssign(ride, true);
    if (assigned) {
      await notifyAdmins("Ride auto-assigned", `${req.user.name || "Passenger"} requested a ${km ? `${km} km` : "ride"}. Auto-matched to ${driver.name}.${reqTime ? ` Requested: ${reqTime}.` : ""}`, ride._id);
    } else {
      pushNotification(req.user.id, "No drivers available", `No driver is currently available${km ? ` within ${km} km` : ""}. Your request is pending admin assignment.${reqTime ? ` Requested: ${reqTime}.` : ""}`, ride._id);
      await notifyAdmins("New ride request", `${req.user.name || "Passenger"} requested a ride (${km ? `${km} km` : "distance pending"}).${reqTime ? ` Requested time: ${reqTime}.` : ""} No driver is currently available.`, ride._id);
    }
    return res.status(201).json({ success: true, data: enrichFallbackRide(ride), source: "fallback" });
  }

  const created = await Ride.create({
    passenger: req.user.id,
    pickup,
    dropoff,
    fare: normalizedFare,
    priceOnConfirmation: !!priceOnConfirmation,
    distance,
    duration,
    paymentMethod,
    requestedTime: reqTime,
    status: "requested",
    statusHistory: [{ status: "requested", at: new Date(), by: "passenger", note: "Ride requested" }],
  });
  const { assigned, driver } = await autoAssign(created, false);
  if (assigned) {
    await notifyAdmins("Ride auto-assigned", `${req.user.name || "Passenger"} requested a ${km ? `${km} km` : "ride"}. Auto-matched to ${driver.name}.${reqTime ? ` Requested: ${reqTime}.` : ""}`, created._id);
  } else {
    await notifyAdmins("New ride request", `${req.user.name || "Passenger"} requested a ride (${km ? `${km} km` : "distance pending"}).${reqTime ? ` Requested time: ${reqTime}.` : ""} No driver is currently available.`, created._id);
  }
  const populated = await Ride.findById(created._id).populate("driver passenger", "name phone email role profileImage plateNumber vehicleModel rating isOnline");
  res.status(201).json({ success: true, data: populated });
});

exports.getMyRides = asyncHandler(async (req, res) => {
if (!dbReady()) {
    const data = state.rides
      .filter((r) => String(r.passenger?._id || r.passenger) === String(req.user.id))
      .map(enrichFallbackRide);
    return res.json({ success: true, data });
  }
  const rides = await Ride.find({ passenger: req.user.id }).populate("driver", "name phone profileImage plateNumber vehicleModel lastLocation isOnline rating").sort({ createdAt: -1 });
  res.json({ success: true, data: rides });
});

exports.getRideById = asyncHandler(async (req, res) => {
if (!dbReady()) {
    const ride = state.rides.find((r) => String(r._id) === String(req.params.id));
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    return res.json({ success: true, data: enrichFallbackRide(ride) });
  }
  const ride = await Ride.findById(req.params.id).populate("passenger driver", "name phone email role profileImage plateNumber vehicleModel rating");
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  res.json({ success: true, data: ride });
});

exports.cancelRide = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const ride = state.rides.find((r) => r._id === req.params.id);
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    ride.status = "cancelled";
    ride.cancelledBy = "passenger";
    ride.cancellationReason = req.body?.reason || "Cancelled by passenger";
    addHistoryFallback(ride, "cancelled", "passenger", ride.cancellationReason);
    pushNotification(ride.passenger?._id || ride.passenger, "Ride cancelled", "Your ride request was cancelled.", ride._id);
    if (ride.driver) pushNotification(ride.driver?._id || ride.driver, "Ride cancelled", "A ride assigned to you was cancelled by the passenger.", ride._id);
    return res.json({ success: true, data: ride });
  }
  const ride = await Ride.findById(req.params.id);
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  ride.status = "cancelled";
  ride.cancelledBy = "passenger";
  ride.cancellationReason = req.body?.reason || "Cancelled by passenger";
  addHistory(ride, "cancelled", "passenger", ride.cancellationReason);
  await ride.save();
  pushNotification(String(ride.passenger), "Ride cancelled", "Your ride request was cancelled.", ride._id);
  if (ride.driver) pushNotification(String(ride.driver), "Ride cancelled", "A ride assigned to you was cancelled by the passenger.", ride._id);
  res.json({ success: true, data: ride });
});

exports.confirmPayment = asyncHandler(async (req, res) => {
  const method = req.body?.paymentMethod;
  if (!dbReady()) {
    const ride = state.rides.find((r) => r._id === req.params.id);
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    if (String(ride.passenger?._id || ride.passenger) !== String(req.user.id)) { res.status(403); throw new Error("Not authorized"); }
    ride.paymentStatus = "paid";
    if (method) ride.paymentMethod = method;
    pushNotification(req.user.id, "Payment confirmed", `Payment confirmed for ${Number(ride.fare || 0).toLocaleString()} RWF.`, ride._id);
    return res.json({ success: true, data: ride });
  }
  const ride = await Ride.findById(req.params.id);
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  if (String(ride.passenger) !== String(req.user.id)) { res.status(403); throw new Error("Not authorized"); }
  ride.paymentStatus = "paid";
  if (method) ride.paymentMethod = method;
  await ride.save();
  pushNotification(req.user.id, "Payment confirmed", `Payment confirmed for ${Number(ride.fare || 0).toLocaleString()} RWF.`, ride._id);
  res.json({ success: true, data: ride });
});

exports.getNotifications = asyncHandler(async (req, res) => {
  const data = state.notifications.filter((n) => String(n.user) === String(req.user.id)).slice(0, 30);
  res.json({ success: true, data });
});

exports.markNotificationsRead = asyncHandler(async (req, res) => {
  state.notifications.forEach((n) => { if (String(n.user) === String(req.user.id)) n.read = true; });
  res.json({ success: true });
});
