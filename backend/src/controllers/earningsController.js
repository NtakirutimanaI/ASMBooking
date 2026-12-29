const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const Ride = require("../models/Ride");
const { state, makeId } = require("../utils/fallbackStore");

const dbReady = () => mongoose.connection.readyState === 1;
const { commissionOf } = require("../utils/money");
const S = require("../utils/settlement");
// The minimum withdrawal is set by administrators (Payments > Fare split).
const minWithdrawal = async () => (await S.getSplit()).minWithdrawal;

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
  const commission = completed.reduce((s, r) => s + commissionOf(r), 0);
  const lastTrip = completed.slice().sort((a, b) => new Date(b.rideEndTime || b.createdAt) - new Date(a.rideEndTime || a.createdAt))[0];

  const recent = completed.slice(0, 50).map((r) => {
    const rideCommission = commissionOf(r);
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
  const money = await S.driverMoney(driverId);
  const wallet = { walletBalance: money.walletBalance, cashDebt: money.cashDebt, systemNumber: money.systemNumber, minWithdrawal: money.split.minWithdrawal, driverPercent: money.split.driverPercent };
  if (!dbReady()) {
    const rides = state.rides.filter((r) => String(r.driver?._id || r.driver) === String(driverId));
    return res.json({ success: true, data: { source: "fallback", ...buildSummary(rides), ...wallet } });
  }
  const rides = await Ride.find({ driver: driverId }).sort({ createdAt: -1 });
  res.json({ success: true, data: { ...buildSummary(rides), ...wallet } });
});

// ---------- wallet and debt (cash debt) ----------
const send = (res, fn) => fn.then((data) => res.json({ success: true, data })).catch((e) => { res.status(e.statusCode || 500); throw e; });

// Wallet balance, debt, the system number to pay to, and the money log.
exports.getMyMoney = asyncHandler(async (req, res) => send(res, S.driverMoney(req.user.id)));

// Pays the debt from the wallet.
exports.payDebtFromWallet = asyncHandler(async (req, res) => send(res, S.payDebtFromWallet({ driverId: req.user.id, amount: req.body?.amount })));

// Sends an MTN MoMo / Airtel Money prompt to the driver's phone to pay the debt.
exports.payDebtByPhone = asyncHandler(async (req, res) => {
  const tx = await S.startDebtPayment({ driverId: req.user.id, method: req.body?.method, phone: req.body?.phone, amount: req.body?.amount }).catch((e) => { res.status(e.statusCode || 500); throw e; });
  res.status(202).json({ success: true, data: { _id: String(tx._id), status: tx.status, amount: tx.amount, method: tx.method } });
});

// Follows an debt payment prompt until it is approved or declined.
exports.getDebtPayment = asyncHandler(async (req, res) => {
  const svc = require("../utils/paymentService");
  const tx = await svc.findTx(req.params.id, req.user.id);
  if (!tx || tx.type !== "debt_payment") { res.status(404); throw new Error("Payment not found"); }
  if (tx.status === "pending") await svc.refreshTransaction(tx).catch(() => {});
  res.json({ success: true, data: { _id: String(tx._id), status: tx.status, amount: tx.amount, method: tx.method, failureReason: tx.failureReason || "" } });
});

exports.requestWithdrawal = asyncHandler(async (req, res) => {
  const { amount } = req.body || {};
  const num = Number(amount);
  if (!num || num <= 0) { res.status(400); throw new Error("Valid withdrawal amount is required"); }
  const MIN_WITHDRAWAL = await minWithdrawal();
  if (num < MIN_WITHDRAWAL) { res.status(400); throw new Error(`Minimum withdrawal amount is ${MIN_WITHDRAWAL.toLocaleString()} RWF`); }

  // Only money in the wallet can be withdrawn, and the debt must be paid first.
  const money = await S.driverMoney(req.user.id);
  if (money.cashDebt > 0) { res.status(400); throw new Error(`Pay your debt (${money.cashDebt.toLocaleString()} RWF) before withdrawing.`); }
  if (num > money.walletBalance) { res.status(400); throw new Error(`You can withdraw up to ${money.walletBalance.toLocaleString()} RWF (your wallet balance).`); }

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
  const w = await require("../models/Withdrawal").create({ driver: req.user.id, amount: num, status: "pending", method: String(req.body?.method || "mobile_money").slice(0, 30), account: String(req.body?.account || "").slice(0, 40) });
  return res.json({ success: true, data: w, minWithdrawal: MIN_WITHDRAWAL });
});

exports.getWithdrawals = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const list = (state.withdrawals || []).filter((w) => String(w.driver) === String(req.user.id));
    return res.json({ success: true, data: list });
  }
  const list = await require("../models/Withdrawal").find({ driver: req.user.id }).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});
