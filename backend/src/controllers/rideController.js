const Ride = require("../models/Ride");
const User = require("../models/User");
const asyncHandler = require("express-async-handler");

exports.requestRide = asyncHandler(async (req, res) => {
  const { pickup, dropoff, fare, distance, duration, paymentMethod } = req.body;

  const ride = await Ride.create({
    passenger: req.user.id,
    pickup,
    dropoff,
    fare,
    distance,
    duration,
    paymentMethod,
    status: "requested",
  });

  res.status(201).json({ success: true, data: ride });
});

exports.getMyRides = asyncHandler(async (req, res) => {
  const rides = await Ride.find({ passenger: req.user.id }).sort({ createdAt: -1 });
  res.json({ success: true, data: rides });
});

exports.getRideById = asyncHandler(async (req, res) => {
  const ride = await Ride.findById(req.params.id);
  if (!ride) {
    res.status(404);
    throw new Error("Ride not found");
  }
  res.json({ success: true, data: ride });
});

exports.cancelRide = asyncHandler(async (req, res) => {
  const ride = await Ride.findById(req.params.id);
  if (!ride) {
    res.status(404);
    throw new Error("Ride not found");
  }
  ride.status = "cancelled";
  ride.cancelledBy = "passenger";
  ride.cancellationReason = req.body.reason || "Cancelled by passenger";
  await ride.save();
  res.json({ success: true, data: ride });
});
