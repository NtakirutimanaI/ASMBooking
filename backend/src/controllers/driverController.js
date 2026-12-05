const Ride = require("../models/Ride");
const User = require("../models/User");
const asyncHandler = require("express-async-handler");

exports.toggleAvailability = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);
  user.isOnline = req.body.isOnline !== undefined ? req.body.isOnline : !user.isOnline;
  await user.save();
  res.json({ success: true, data: { isOnline: user.isOnline } });
});

exports.updateLocation = asyncHandler(async (req, res) => {
  const { longitude, latitude } = req.body;
  const user = await User.findById(req.user.id);
  user.lastLocation = { type: "Point", coordinates: [parseFloat(longitude), parseFloat(latitude)] };
  await user.save();
  res.json({ success: true, data: { lastLocation: user.lastLocation } });
});

exports.getDriverRides = asyncHandler(async (req, res) => {
  const rides = await Ride.find({ driver: req.user.id }).sort({ createdAt: -1 });
  res.json({ success: true, data: rides });
});

exports.acceptRide = asyncHandler(async (req, res) => {
  const ride = await Ride.findById(req.params.id);
  if (!ride) {
    res.status(404);
    throw new Error("Ride not found");
  }
  if (ride.status !== "requested") {
    res.status(400);
    throw new Error("Ride is not available for acceptance");
  }
  ride.driver = req.user.id;
  ride.status = "accepted";
  await ride.save();
  res.json({ success: true, data: ride });
});

exports.completeRide = asyncHandler(async (req, res) => {
  const ride = await Ride.findById(req.params.id);
  if (!ride) {
    res.status(404);
    throw new Error("Ride not found");
  }
  ride.status = "completed";
  ride.rideEndTime = new Date();
  await ride.save();
  res.json({ success: true, data: ride });
});
