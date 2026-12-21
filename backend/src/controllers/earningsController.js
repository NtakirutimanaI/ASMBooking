const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const Ride = require("../models/Ride");
const { state, makeId } = require("../utils/fallbackStore");

const dbReady = () => mongoose.connection.readyState === 1;
const { COMMISSION_RATE } = require("../utils/money");
const MIN_WITHDRAWAL = 1000;

const buildSummary = (rides) => {
  const completed = rides.filter((r) => r.status === "completed");
  const now = new Date();
  const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0);
  const startOfWeek = new Date(now); startOfWeek.setDate(now.getDate() - now.getDay()); startOfWeek.setHours(0, 0, 0, 0);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const inRange = (d, from) => new Date(d) >= from && new Date(d) <= now;

  const sum = (list) => list.reduce((s, r) => s + Number(r.fare || 0), 0);
  const today = completed.filter((r) => inRange(r.rideEndTime || r.createdAt, startOfDay));
  const week = completed.filter((r) => inRange(r.rideEndTime || r.createdAt, startOfWeek));
  const month = completed.filter((r) => inRange(r.rideEndTime || r.createdAt, startOfMonth));

  const cash = completed.filter((r) => String(r.paymentMethod || "cash") === "cash");
  const digital = completed.filter((r) => String(r.paymentMethod || "") !== "cash");

  const totalEarnings = sum(completed);
  const commission = Math.round(totalEarnings * COMMISSION_RATE);
  const lastTrip = completed.slice().sort((a, b) => new Date(b.rideEndTime || b.createdAt) - new Date(a.rideEndTime || a.createdAt))[0];

  const recent = completed.slice(0, 50).map((r) => {
    const rideCommission = Math.round(Number(r.fare || 0) * COMMISSION_RATE);
    return {
      id: r._id,
      bookingReference: String(r._id || r.id).slice(-8).toUpperCase(),
      fare: r.fare,
      commission: rideCommission,
      netEarnings: Number(r.fare || 0) - rideCommission,
      status: r.status,
      paymentMethod: r.paymentMethod,
      paymentStatus: r.paymentStatus,
      pickup: r.pickup ? { address: r.pickup.address || "Pickup", coordinates: r.pickup.coordinates } : null,
      dropoff: r.dropoff ? { address: r.dropoff.address || "Destination", coordinates: r.dropoff.coordinates } : null,
      createdAt: r.createdAt,
      rideEndTime: r.rideEndTime,
    };
  });

  return {
    totalTrips: completed.length,
    totalEarnings,
    commission,
    driverNetEarnings: totalEarnings - commission,
    lastTripEarnings: lastTrip ? Number(lastTrip.fare || 0) : 0,
    lastTrip: lastTrip ? { id: lastTrip._id, fare: lastTrip.fare, createdAt: lastTrip.rideEndTime || lastTrip.createdAt } : null,
    cashPayments: sum(cash),
    mobileMoneyPayments: sum(digital),
    today: { trips: today.length, earnings: sum(today) },
    week: { trips: week.length, earnings: sum(week) },
    month: { trips: month.length, earnings: sum(month) },
    recent,
  };
};

exports.getMyEarnings = asyncHandler(async (req, res) => {
  const driverId = req.user.id;
  if (!dbReady()) {
    const rides = state.rides.filter((r) => String(r.driver?._id || r.driver) === String(driverId));
    return res.json({ success: true, data: { source: "fallback", ...buildSummary(rides) } });
  }
  const rides = await Ride.find({ driver: driverId }).sort({ createdAt: -1 });
  res.json({ success: true, data: buildSummary(rides) });
});

exports.requestWithdrawal = asyncHandler(async (req, res) => {
  const { amount } = req.body || {};
  const num = Number(amount);
  if (!num || num <= 0) { res.status(400); throw new Error("Valid withdrawal amount is required"); }
  if (num < MIN_WITHDRAWAL) { res.status(400); throw new Error(`Minimum withdrawal amount is ${MIN_WITHDRAWAL.toLocaleString()} RWF`); }

  // Prevent duplicate pending withdrawal requests
  if (!dbReady()) {
    const existingPending = (state.withdrawals || []).find((w) => String(w.driver) === String(req.user.id) && w.status === "pending");
    if (existingPending) { res.status(400); throw new Error("A withdrawal request is already pending. Please wait for it to be processed."); }
    const w = { _id: makeId("wd"), driver: String(req.user.id), amount: num, status: "pending", createdAt: new Date().toISOString() };
    state.withdrawals = (state.withdrawals || []).concat(w);
    return res.json({ success: true, data: w, minWithdrawal: MIN_WITHDRAWAL });
  }
  const existingPending = await require("../models/Withdrawal").findOne({ driver: req.user.id, status: "pending" });
  if (existingPending) { res.status(400); throw new Error("A withdrawal request is already pending. Please wait for it to be processed."); }
  return res.json({ success: true, data: { _id: makeId("wd"), driver: String(req.user.id), amount: num, status: "pending", createdAt: new Date().toISOString() }, minWithdrawal: MIN_WITHDRAWAL });
});

exports.getWithdrawals = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const list = (state.withdrawals || []).filter((w) => String(w.driver) === String(req.user.id));
    return res.json({ success: true, data: list });
  }
  const list = await require("../models/Withdrawal").find({ driver: req.user.id }).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});
