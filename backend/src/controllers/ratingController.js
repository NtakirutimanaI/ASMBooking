const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const Ride = require("../models/Ride");
const Rating = require("../models/Rating");
const User = require("../models/User");
const { state, makeId } = require("../utils/fallbackStore");
const { recomputeDriverStatsFallback, passengerIdOf, driverIdOf } = require("../utils/rideOps");
const { cleanTags } = require("../utils/ratingStats");
const { bookingRef } = require("../utils/records");

// The driver hears about each passenger rating (stars, tags, comment); the passenger is not named.
const tellDriver = (fromRole, toUserId, ride, stars, tags, comment) => {
  if (fromRole !== "passenger") return;
  const extra = [tags.length ? tags.join(", ") : "", comment ? `"${String(comment).slice(0, 140)}"` : ""].filter(Boolean).join(" · ");
  require("../utils/notify").notifyUser(toUserId, `New rating: ${stars} star${stars === 1 ? "" : "s"}`, `A passenger rated trip #${bookingRef(ride)} ${"★".repeat(stars)}${"☆".repeat(5 - stars)}.${extra ? ` ${extra}` : ""} See Performance for all your ratings.`, ride._id);
};

// A rating must go to the other person on the ride (passenger <-> driver).
const counterpartOf = (ride, uid) => {
  const p = passengerIdOf(ride);
  const d = driverIdOf(ride);
  if (uid === p) return d;
  if (uid === d) return p;
  return "";
};

const dbReady = () => mongoose.connection.readyState === 1;

const recomputeUserRating = async (userId) => {
  if (!dbReady()) { recomputeDriverStatsFallback(userId); return; }
  const agg = await Rating.aggregate([
    { $match: { toUser: new mongoose.Types.ObjectId(String(userId)) } },
    { $group: { _id: null, avg: { $avg: "$stars" }, count: { $sum: 1 } } },
  ]);
  const avg = agg[0]?.avg ? Number(agg[0].avg.toFixed(2)) : 0;
  await User.findByIdAndUpdate(userId, { rating: avg });
};

exports.createRating = asyncHandler(async (req, res) => {
  const { rideId, toUserId, stars, comment } = req.body || {};
  const tags = cleanTags(req.body?.tags);
  const s = Number(stars);
  if (!rideId || !toUserId || !s || s < 1 || s > 5) {
    res.status(400);
    throw new Error("rideId, toUserId and stars (1-5) are required");
  }

  if (!dbReady()) {
    const ride = state.rides.find((r) => String(r._id) === String(rideId));
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    const uid = String(req.user.id);
    if (String(ride.passenger?._id || ride.passenger) !== uid && String(ride.driver?._id || ride.driver) !== uid) {
      res.status(403); throw new Error("Not part of this ride");
    }
    if (ride.status !== "completed") { res.status(400); throw new Error("You can rate only completed rides"); }
    if (!counterpartOf(ride, uid) || counterpartOf(ride, uid) !== String(toUserId)) { res.status(400); throw new Error("You can only rate the other person on this ride"); }
    const existing = state.ratings && state.ratings.find((x) => String(x.ride) === String(rideId) && String(x.fromUser) === uid);
    if (existing) { res.status(400); throw new Error("You already rated this trip. A rating cannot be changed."); }
    state.ratings = state.ratings || [];
    const fromRole = req.user.role;
    const rating = { _id: makeId("rat"), ride: rideId, fromUser: uid, toUser: String(toUserId), fromRole, stars: s, comment: comment || "", tags, createdAt: new Date().toISOString() };
    state.ratings.push(rating);
if (fromRole === "passenger") ride.ratedByPassenger = true;
    if (fromRole === "driver") ride.ratedByDriver = true;
    await recomputeUserRating(toUserId);
    tellDriver(fromRole, toUserId, ride, s, tags, comment);
    return res.status(201).json({ success: true, data: rating, source: "fallback" });
  }

  const ride = mongoose.isValidObjectId(rideId) ? await Ride.findById(rideId) : null;
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  const uid = String(req.user.id);
  if (String(ride.passenger) !== uid && String(ride.driver) !== uid) {
    res.status(403); throw new Error("Not part of this ride");
  }
  if (ride.status !== "completed") { res.status(400); throw new Error("You can rate only completed rides"); }
  if (!counterpartOf(ride, uid) || counterpartOf(ride, uid) !== String(toUserId)) { res.status(400); throw new Error("You can only rate the other person on this ride"); }
  const dup = await Rating.findOne({ ride: rideId, fromUser: uid });
  if (dup) { res.status(400); throw new Error("You already rated this trip. A rating cannot be changed."); }
  const fromRole = req.user.role;
  // One rating per trip and person: the unique index (ride + fromUser) also stops two taps at once.
  let rating;
  try {
    rating = await Rating.create({
      ride: rideId,
      fromUser: uid,
      toUser: toUserId,
      fromRole,
      stars: s,
      comment: comment || "",
      tags,
    });
  } catch (e) {
    if (e && e.code === 11000) { res.status(400); throw new Error("You already rated this trip. A rating cannot be changed."); }
    throw e;
  }
  if (fromRole === "passenger") ride.ratedByPassenger = true;
  if (fromRole === "driver") ride.ratedByDriver = true;
  await ride.save();
  await recomputeUserRating(toUserId);
  tellDriver(fromRole, toUserId, ride, s, tags, comment);
  res.status(201).json({ success: true, data: rating });
});

exports.getRatingsForUser = asyncHandler(async (req, res) => {
  const { userId } = req.params;
if (!dbReady()) {
    const list = (state.ratings || [])
      .filter((r) => String(r.toUser) === String(userId))
      .map((r) => {
        const from = state.users.find((u) => String(u._id) === String(r.fromUser));
        return { ...r, fromUser: from ? { _id: from._id, name: from.name, profileImage: from.profileImage || "", role: from.role } : null };
      });
    return res.json({ success: true, data: list });
  }
  // Enough for the driver's Performance page (stars per day and week, breakdown).
  const list = await Rating.find({ toUser: userId }).populate("fromUser", "name profileImage role").sort({ createdAt: -1 }).limit(1000);
  res.json({ success: true, data: list });
});
