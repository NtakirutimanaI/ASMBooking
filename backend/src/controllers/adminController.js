const User = require("../models/User");
const Ride = require("../models/Ride");
const asyncHandler = require("express-async-handler");

exports.getDashboardStats = asyncHandler(async (req, res) => {
  const totalUsers = await User.countDocuments();
  const totalDrivers = await User.countDocuments({ role: "driver" });
  const totalPassengers = await User.countDocuments({ role: "passenger" });
  const totalRides = await Ride.countDocuments();
  const completedRides = await Ride.countDocuments({ status: "completed" });
  res.json({ success: true, data: { totalUsers, totalDrivers, totalPassengers, totalRides, completedRides } });
});

exports.getAllUsers = asyncHandler(async (req, res) => {
  const users = await User.find().select("-password");
  res.json({ success: true, data: users });
});

exports.getAllRides = asyncHandler(async (req, res) => {
  const rides = await Ride.find().populate("passenger driver", "name email role").sort({ createdAt: -1 });
  res.json({ success: true, data: rides });
});

exports.getAllDrivers = asyncHandler(async (req, res) => {
  const drivers = await User.find({ role: "driver" }).select("-password");
  res.json({ success: true, data: drivers });
});

exports.updateUserRole = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }
  user.role = req.body.role;
  await user.save();
  res.json({ success: true, data: user });
});
