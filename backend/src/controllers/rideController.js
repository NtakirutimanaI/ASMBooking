const Ride = require("../models/Ride");
const User = require("../models/User");
const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const { state, makeId } = require("../utils/fallbackStore");
const { autoAssign, enrichFallbackRide, haversineKm, canViewRide, isRidePassenger, sanitizeRide, sanitizeRides } = require("../utils/rideOps");

// Statuses in which a passenger may still cancel (not once the trip has started or ended).
const PASSENGER_CANCELLABLE = ["requested", "assigned", "time_proposed", "accepted", "arrived"];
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
  const km = Number(distance) || 0;
  const calculatedFare = Math.round(km * 2100);
  const reqTime = requestedTime || scheduledTime || "";
  const normalizedFare = priceOnConfirmation ? 0 : calculatedFare;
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
    await notifyAdmins("New ride request", `${req.user.name || "Passenger"} requested a ride (${km ? `${km} km` : "distance pending"}).${reqTime ? ` Requested time: ${reqTime}.` : ""} No driver is currently available.`, created._id);
    }
    return res.status(201).json({ success: true, data: sanitizeRide(enrichFallbackRide(ride), req.user), source: "fallback" });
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
    await notifyAdmins("New ride request", `${req.user.name || "Passenger"} requested a ride (${km ? `${km} km` : "distance pending"}).${reqTime ? ` Requested time: ${reqTime}.` : ""} No driver is currently available.`, ride._id);
  }
  const populated = await Ride.findById(created._id).populate("driver passenger", "name phone email role profileImage plateNumber vehicleModel rating isOnline");
  res.status(201).json({ success: true, data: sanitizeRide(populated, req.user) });
});

exports.getMyRides = asyncHandler(async (req, res) => {
if (!dbReady()) {
    const data = state.rides
      .filter((r) => String(r.passenger?._id || r.passenger) === String(req.user.id))
      .map(enrichFallbackRide);
    return res.json({ success: true, data: sanitizeRides(data, req.user) });
  }
  const rides = await Ride.find({ passenger: req.user.id }).select("+otp").populate("driver", "name phone profileImage plateNumber vehicleModel lastLocation isOnline rating").sort({ createdAt: -1 });
  res.json({ success: true, data: sanitizeRides(rides, req.user) });
});

exports.getRideById = asyncHandler(async (req, res) => {
if (!dbReady()) {
    const ride = state.rides.find((r) => String(r._id) === String(req.params.id));
    if (!ride || !canViewRide(req.user, ride)) { res.status(404); throw new Error("Ride not found"); }
    return res.json({ success: true, data: sanitizeRide(enrichFallbackRide(ride), req.user) });
  }
  if (!mongoose.isValidObjectId(req.params.id)) { res.status(404); throw new Error("Ride not found"); }
  const ride = await Ride.findById(req.params.id).select("+otp").populate("passenger driver", "name phone email role profileImage plateNumber vehicleModel rating");
  if (!ride || !canViewRide(req.user, ride)) { res.status(404); throw new Error("Ride not found"); }
  res.json({ success: true, data: sanitizeRide(ride, req.user) });
});

exports.getNearbyDrivers = asyncHandler(async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const radiusKm = Number(req.query.radius) || 3;
  if (!lat || !lng) { res.status(400); throw new Error("lat and lng are required"); }

  const drivers = [];
  if (!dbReady()) {
    state.users.forEach((u) => {
      if (u.role !== "driver" || !u.isVerified || !u.lastLocation) return;
      const coords = u.lastLocation.coordinates || [u.lastLocation.longitude, u.lastLocation.latitude];
      const d = haversineKm({ latitude: lat, longitude: lng }, { latitude: coords[1], longitude: coords[0] });
      if (d <= radiusKm) {
        drivers.push({
          _id: u._id,
          name: u.name,
          vehicleType: u.vehicleType || "car",
          plateNumber: u.plateNumber || "N/A",
          rating: u.rating || 0,
          distance: Math.round(d * 10) / 10,
          isOnline: !!u.isOnline,
          lastLocation: u.lastLocation,
        });
      }
    });
    return res.json({ success: true, data: drivers, source: "fallback" });
  }

  const allDrivers = await User.find({ role: "driver", isVerified: true }).select("name plateNumber vehicleType rating lastLocation isOnline");
  allDrivers.forEach((d) => {
    const coords = d.lastLocation?.coordinates || [d.lastLocation?.longitude, d.lastLocation?.latitude];
    if (!coords || coords.length < 2) return;
    const dist = haversineKm({ latitude: lat, longitude: lng }, { latitude: coords[1], longitude: coords[0] });
    if (dist <= radiusKm) {
      drivers.push({
        _id: d._id,
        name: d.name,
        vehicleType: d.vehicleType || "car",
        plateNumber: d.plateNumber || "N/A",
        rating: d.rating || 0,
        distance: Math.round(dist * 10) / 10,
        isOnline: !!d.isOnline,
      });
    }
  });
  res.json({ success: true, data: drivers, source: "mongodb" });
});

exports.cancelRide = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const ride = state.rides.find((r) => r._id === req.params.id);
    if (!ride || !isRidePassenger(req.user, ride)) { res.status(404); throw new Error("Ride not found"); }
    if (!PASSENGER_CANCELLABLE.includes(ride.status)) { res.status(400); throw new Error("This ride can no longer be cancelled"); }
    ride.status = "cancelled";
    ride.cancelledBy = "passenger";
    ride.cancellationReason = req.body?.reason || "Cancelled by passenger";
    addHistoryFallback(ride, "cancelled", "passenger", ride.cancellationReason);
    pushNotification(ride.passenger?._id || ride.passenger, "Ride cancelled", "Your ride request was cancelled.", ride._id);
    if (ride.driver) pushNotification(ride.driver?._id || ride.driver, "Ride cancelled", "A ride assigned to you was cancelled by the passenger.", ride._id);
    return res.json({ success: true, data: sanitizeRide(ride, req.user) });
  }
  const ride = mongoose.isValidObjectId(req.params.id) ? await Ride.findById(req.params.id) : null;
  if (!ride || !isRidePassenger(req.user, ride)) { res.status(404); throw new Error("Ride not found"); }
  if (!PASSENGER_CANCELLABLE.includes(ride.status)) { res.status(400); throw new Error("This ride can no longer be cancelled"); }
  ride.status = "cancelled";
  ride.cancelledBy = "passenger";
  ride.cancellationReason = req.body?.reason || "Cancelled by passenger";
  addHistory(ride, "cancelled", "passenger", ride.cancellationReason);
  await ride.save();
  pushNotification(String(ride.passenger), "Ride cancelled", "Your ride request was cancelled.", ride._id);
  if (ride.driver) pushNotification(String(ride.driver), "Ride cancelled", "A ride assigned to you was cancelled by the passenger.", ride._id);
  res.json({ success: true, data: sanitizeRide(ride, req.user) });
});

exports.confirmPayment = asyncHandler(async (req, res) => {
  const method = req.body?.paymentMethod;
  if (!dbReady()) {
    const ride = state.rides.find((r) => r._id === req.params.id);
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    if (String(ride.passenger?._id || ride.passenger) !== String(req.user.id)) { res.status(403); throw new Error("Not authorized"); }
    if (ride.status === "cancelled") { res.status(400); throw new Error("Cannot pay for a cancelled ride"); }
    if (ride.paymentStatus === "paid") { res.status(400); throw new Error("This ride is already paid"); }
    ride.paymentStatus = "paid";
    if (method) ride.paymentMethod = method;
    pushNotification(req.user.id, "Payment confirmed", `Payment confirmed for ${Number(ride.fare || 0).toLocaleString()} RWF.`, ride._id);
    return res.json({ success: true, data: sanitizeRide(ride, req.user) });
  }
  const ride = mongoose.isValidObjectId(req.params.id) ? await Ride.findById(req.params.id) : null;
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  if (String(ride.passenger) !== String(req.user.id)) { res.status(403); throw new Error("Not authorized"); }
  if (ride.status === "cancelled") { res.status(400); throw new Error("Cannot pay for a cancelled ride"); }
  if (ride.paymentStatus === "paid") { res.status(400); throw new Error("This ride is already paid"); }
  ride.paymentStatus = "paid";
  if (method) ride.paymentMethod = method;
  await ride.save();
  pushNotification(req.user.id, "Payment confirmed", `Payment confirmed for ${Number(ride.fare || 0).toLocaleString()} RWF.`, ride._id);
  res.json({ success: true, data: sanitizeRide(ride, req.user) });
});

exports.getNotifications = asyncHandler(async (req, res) => {
  const data = state.notifications.filter((n) => String(n.user) === String(req.user.id)).slice(0, 30);
  res.json({ success: true, data });
});

exports.markNotificationsRead = asyncHandler(async (req, res) => {
  state.notifications.forEach((n) => { if (String(n.user) === String(req.user.id)) n.read = true; });
  res.json({ success: true });
});

exports.rebookRide = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const ride = state.rides.find((r) => r._id === req.params.id);
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    if (String(ride.passenger?._id || ride.passenger) !== String(req.user.id)) { res.status(403); throw new Error("Not authorized"); }
    const newRide = {
      _id: makeId("ride"),
      passenger: { _id: req.user.id, name: req.user.name || "Passenger" },
      pickup: ride.pickup,
      dropoff: ride.dropoff,
      fare: ride.priceOnConfirmation ? 0 : ride.fare,
      priceOnConfirmation: !!ride.priceOnConfirmation,
      distance: ride.distance,
      duration: ride.duration,
      paymentMethod: ride.paymentMethod,
      requestedTime: "",
      status: "requested",
      paymentStatus: "pending",
      statusHistory: [{ status: "requested", at: new Date().toISOString(), by: "passenger", note: "Re-booked same journey" }],
      createdAt: new Date().toISOString(),
      rebookedFrom: ride._id,
    };
    state.rides.unshift(newRide);
    const { assigned, driver } = await autoAssign(newRide, true);
    return res.status(201).json({ success: true, data: enrichFallbackRide(newRide), source: "fallback" });
  }
  const ride = mongoose.isValidObjectId(req.params.id) ? await Ride.findById(req.params.id) : null;
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  if (String(ride.passenger) !== String(req.user.id)) { res.status(403); throw new Error("Not authorized"); }
  const created = await Ride.create({
    passenger: req.user.id,
    pickup: ride.pickup,
    dropoff: ride.dropoff,
    fare: ride.priceOnConfirmation ? 0 : ride.fare,
    priceOnConfirmation: !!ride.priceOnConfirmation,
    distance: ride.distance,
    duration: ride.duration,
    paymentMethod: ride.paymentMethod,
    requestedTime: "",
    status: "requested",
    paymentStatus: "pending",
    statusHistory: [{ status: "requested", at: new Date(), by: "passenger", note: "Re-booked same journey" }],
  });
  const populated = await Ride.findById(created._id).populate("driver passenger", "name phone email role profileImage plateNumber vehicleModel rating isOnline");
  res.status(201).json({ success: true, data: populated });
});

exports.rescheduleRide = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const ride = state.rides.find((r) => r._id === req.params.id);
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    if (String(ride.passenger?._id || ride.passenger) !== String(req.user.id)) { res.status(403); throw new Error("Not authorized"); }
    if (!["requested", "accepted", "assigned", "time_proposed"].includes(ride.status)) { res.status(400); throw new Error("Cannot reschedule a ride in current status"); }
    ride.requestedTime = req.body.requestedTime;
    addHistoryFallback(ride, "time_proposed", "passenger", `Rescheduled to ${req.body.requestedTime}`);
    return res.json({ success: true, data: sanitizeRide(enrichFallbackRide(ride), req.user) });
  }
  const ride = mongoose.isValidObjectId(req.params.id) ? await Ride.findById(req.params.id) : null;
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  if (String(ride.passenger) !== String(req.user.id)) { res.status(403); throw new Error("Not authorized"); }
  if (!["requested", "accepted", "assigned", "time_proposed"].includes(ride.status)) { res.status(400); throw new Error("Cannot reschedule a ride in current status"); }
  ride.requestedTime = req.body.requestedTime;
  ride.status = "time_proposed";
  ride.statusHistory.push({ status: "time_proposed", at: new Date(), by: "passenger", note: `Rescheduled to ${req.body.requestedTime}` });
  await ride.save();
  res.json({ success: true, data: sanitizeRide(ride, req.user) });
});
