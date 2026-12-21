const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const ChatMessage = require("../models/ChatMessage");
const Ride = require("../models/Ride");
const { state, makeId } = require("../utils/fallbackStore");
const { canViewRide } = require("../utils/rideOps");

// Only the ride's passenger, its driver, or an admin may read or post messages.
const assertParticipantFallback = (req, res, rideId) => {
  const ride = state.rides.find((r) => String(r._id) === String(rideId));
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  if (!canViewRide(req.user, ride)) { res.status(403); throw new Error("Not allowed"); }
};

const dbReady = () => mongoose.connection.readyState === 1;

exports.listMessages = asyncHandler(async (req, res) => {
  const { rideId } = req.params;
  if (!dbReady()) {
    assertParticipantFallback(req, res, rideId);
    state.chatMessages = state.chatMessages || [];
    const list = state.chatMessages.filter((m) => String(m.ride) === String(rideId)).slice(-200);
    return res.json({ success: true, data: list });
  }
  const ride = mongoose.isValidObjectId(rideId) ? await Ride.findById(rideId).select("passenger driver") : null;
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  const uid = String(req.user.id);
  if (String(ride.passenger) !== uid && String(ride.driver) !== uid && req.user.role !== "admin") {
    res.status(403); throw new Error("Not allowed");
  }
  const list = await ChatMessage.find({ ride: rideId }).populate("sender", "name role profileImage").sort({ createdAt: 1 }).limit(200);
  res.json({ success: true, data: list });
});

exports.sendMessage = asyncHandler(async (req, res) => {
  const { rideId } = req.params;
  const { text } = req.body || {};
  if (!text || !String(text).trim()) { res.status(400); throw new Error("text is required"); }

  if (!dbReady()) {
    assertParticipantFallback(req, res, rideId);
    state.chatMessages = state.chatMessages || [];
    const msg = { _id: makeId("msg"), ride: rideId, sender: { _id: req.user.id, name: req.user.name || "User", role: req.user.role }, text: String(text).trim(), createdAt: new Date().toISOString() };
    state.chatMessages.push(msg);
    if (state.chatMessages.length > 2000) state.chatMessages = state.chatMessages.slice(-2000);
    return res.status(201).json({ success: true, data: msg, source: "fallback" });
  }

  const ride = mongoose.isValidObjectId(rideId) ? await Ride.findById(rideId).select("passenger driver") : null;
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  const uid = String(req.user.id);
  if (String(ride.passenger) !== uid && String(ride.driver) !== uid && req.user.role !== "admin") {
    res.status(403); throw new Error("Not allowed");
  }
  const msg = await ChatMessage.create({ ride: rideId, sender: uid, text: String(text).trim() });
  const populated = await ChatMessage.findById(msg._id).populate("sender", "name role profileImage");
  res.status(201).json({ success: true, data: populated });
});
