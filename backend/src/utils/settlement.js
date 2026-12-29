// Ending a trip and sharing its money (MongoDB and offline mode).
//
// Every fare is split three ways, with percentages the administrator sets (Settings > Payment split):
//   driver share · system owner income · payment provider fee (MTN / Airtel / gateway cost).
// Parking is the driver's own expense: it goes back to the driver in full and is not split.
//
// End Trip (driver):
//   - Paid through the system (wallet, MTN MoMo, Airtel Money): the driver's share goes to the
//     driver's wallet at once.
//   - Paid in cash: the driver holds all the money, so the driver owes the system the rest
//     (cashDebt). The driver pays it from their phone (MTN MoMo / Airtel prompt to the
//     system number), from their wallet, or an administrator confirms money sent outside the app.
const mongoose = require("mongoose");
const Setting = require("../models/Setting");
const User = require("../models/User");
const Ride = require("../models/Ride");
const WalletTransaction = require("../models/WalletTransaction");
const { state, makeId } = require("./fallbackStore");
const { notifyUser } = require("./notify");
const { LABELS, MOBILE_MONEY, normalizeMethod, mobileMoneyNumber } = require("./payments");
const { requestPayment } = require("./mobileMoney");

const dbReady = () => mongoose.connection.readyState === 1;
const httpError = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const idOf = (v) => String(v?._id || v || "");
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const rwf = (n) => `${Math.round(num(n)).toLocaleString("en-US")} RWF`;
const nowIso = () => new Date().toISOString();
const SYSTEM_PAID = ["wallet", "mtn_momo", "airtel_money"];

// ---------- payment split (admin setting) ----------
const KEY = "payment_split";
const DEFAULTS = Object.freeze({ driverPercent: 80, systemPercent: 18, providerPercent: 2, systemNumber: "+250796290938", systemNumberName: "DIRECT RIDE", minWithdrawal: 1000 });

const cleanSplit = (v = {}) => ({
  driverPercent: Math.round(num(v.driverPercent) * 100) / 100,
  systemPercent: Math.round(num(v.systemPercent) * 100) / 100,
  providerPercent: Math.round(num(v.providerPercent) * 100) / 100,
  systemNumber: String(v.systemNumber || "").replace(/[\s()-]/g, "").slice(0, 16),
  systemNumberName: String(v.systemNumberName || "").trim().slice(0, 60),
  minWithdrawal: Math.round(num(v.minWithdrawal)),
});
// Reports, bills and earnings use the platform share of the split as the commission rate.
const remember = (v) => { require("./money").setCommissionRate((v.systemPercent + v.providerPercent) / 100); return v; };

async function getSplit() {
  if (!dbReady()) return remember(cleanSplit({ ...DEFAULTS, ...(state.settings?.[KEY] || {}) }));
  const doc = await Setting.findOne({ key: KEY }).lean();
  return remember(cleanSplit({ ...DEFAULTS, ...(doc?.value || {}) }));
}

async function saveSplit(input) {
  const value = cleanSplit({ ...(await getSplit()), ...(input || {}) });
  const parts = [value.driverPercent, value.systemPercent, value.providerPercent];
  if (parts.some((p) => p < 0 || p > 100)) throw httpError("Each share must be between 0% and 100%.");
  if (Math.abs(parts.reduce((a, b) => a + b, 0) - 100) > 0.001) throw httpError("Driver, system owner and payment provider shares must add up to 100%.");
  if (value.systemNumber && !/^\+?[0-9]{9,15}$/.test(value.systemNumber)) throw httpError("Enter a valid system mobile money number, e.g. +250788000000.");
  if (value.minWithdrawal < 0 || value.minWithdrawal > 1000000) throw httpError("The minimum withdrawal must be from 0 to 1,000,000 RWF.");
  if (!dbReady()) { state.settings = { ...(state.settings || {}), [KEY]: value }; return remember(value); }
  await Setting.findOneAndUpdate({ key: KEY }, { value }, { upsert: true, new: true });
  return remember(value);
}

// The three shares of one finished trip. Parking goes back to the driver in full.
function shareOf(ride, split) {
  const fare = Math.max(0, Math.round(num(ride.fare)));
  const parking = Math.min(fare, Math.max(0, Math.round(num(ride.extraCharges?.parking?.fee))));
  const base = fare - parking;
  const providerFee = Math.round((base * split.providerPercent) / 100);
  const driverShare = Math.round((base * split.driverPercent) / 100) + parking;
  const systemShare = fare - driverShare - providerFee;
  const discount = Math.min(fare, Math.max(0, Math.round(num(ride.discount))));
  // What the passenger actually paid (a voucher lowers it; the system covers the voucher).
  const charged = ride.paymentStatus === "paid" && ride.amountPaid != null ? Math.round(num(ride.amountPaid)) : fare - discount;
  return {
    fare, parking, discount, charged, driverShare, systemShare, providerFee,
    rates: { driver: split.driverPercent, system: split.systemPercent, provider: split.providerPercent },
  };
}

// ---------- accounts and the money log ----------
const findUser = async (id) => (dbReady()
  ? (mongoose.isValidObjectId(id) ? User.findById(id) : null)
  : state.users.find((u) => String(u._id) === String(id)) || null);

// Adds (or with a negative amount takes) money from the wallet and the cash debt, never below 0.
async function moveMoney(userId, { wallet = 0, debt = 0 }) {
  if (!dbReady()) {
    const u = state.users.find((x) => String(x._id) === String(userId));
    if (!u) throw httpError("Account not found", 404);
    u.walletBalance = Math.max(0, Math.round(num(u.walletBalance) + wallet));
    u.cashDebt = Math.max(0, Math.round(num(u.cashDebt) + debt));
    return { walletBalance: u.walletBalance, cashDebt: u.cashDebt };
  }
  const filter = { _id: userId };
  if (wallet < 0) filter.walletBalance = mongoose.trusted({ $gte: -wallet });
  if (debt < 0) filter.cashDebt = mongoose.trusted({ $gte: -debt });
  const u = await User.findOneAndUpdate(filter, { $inc: { walletBalance: wallet, cashDebt: debt } }, { new: true });
  if (!u) throw httpError("The balance changed. Please refresh and try again.", 409);
  return { walletBalance: u.walletBalance, cashDebt: u.cashDebt };
}

async function logEntry(fields) {
  if (!dbReady()) {
    const tx = { _id: makeId("wtx"), status: "completed", discount: 0, ...fields, createdAt: nowIso(), updatedAt: nowIso(), completedAt: fields.status === "pending" ? null : nowIso() };
    state.walletTransactions = state.walletTransactions || [];
    state.walletTransactions.unshift(tx);
    return tx;
  }
  return WalletTransaction.create({ status: "completed", completedAt: fields.status === "pending" ? undefined : new Date(), ...fields });
}

const notifyAdmins = async (title, message, rideId = null) => {
  const admins = dbReady() ? await User.find({ role: "admin" }).select("_id").lean() : state.users.filter((u) => u.role === "admin");
  admins.forEach((a) => notifyUser(a._id, title, message, rideId));
};

// ---------- End Trip ----------
// The driver ends a trip that reached its destination (status "completed").
// cashReceived: the driver confirms the passenger paid in cash.
async function endTrip({ rideId, driverId, cashReceived = false }) {
  const paymentService = require("./paymentService");
  const ride = dbReady() ? (mongoose.isValidObjectId(rideId) ? await Ride.findById(rideId) : null) : state.rides.find((r) => String(r._id) === String(rideId));
  if (!ride) throw httpError("Ride not found", 404);
  if (idOf(ride.driver) !== String(driverId)) throw httpError("Not your assigned ride", 403);
  if (ride.settledAt) throw httpError("This trip is already ended.", 409);
  if (ride.status !== "completed") throw httpError("Tap \"Arrived at destination\" first, then ask the passenger to pay.");

  const method = String(ride.paymentMethod || "cash");
  if (ride.paymentStatus !== "paid") {
    if (method === "cash" || cashReceived) {
      if (!cashReceived) throw httpError("Confirm that you received the cash from the passenger.");
      if (ride.paymentStatus === "processing") throw httpError("The passenger is paying with mobile money. Wait for the payment to finish.", 409);
      await paymentService.recordCashPayment(ride);
    } else {
      throw httpError("The passenger has not paid yet. End Trip opens once the payment is received.", 409);
    }
  }

  const split = await getSplit();
  const s = shareOf(ride, split);
  const paidMethod = String(ride.paymentMethod || "cash");
  const cash = !SYSTEM_PAID.includes(paidMethod);
  // Cash: the driver kept what the passenger paid; the driver owes the rest of the system's money.
  const owed = cash ? s.charged - s.driverShare : 0;
  const walletIn = cash ? Math.max(0, -owed) : s.driverShare;
  const debtIn = cash ? Math.max(0, owed) : 0;
  const settlement = { ...s, method: paidMethod, cash, walletCredit: walletIn, cashDebt: debtIn, at: nowIso() };

  // Claim the trip once (two taps never pay twice).
  if (dbReady()) {
    const claimed = await Ride.findOneAndUpdate({ _id: ride._id, settledAt: mongoose.trusted({ $exists: false }) }, { settledAt: new Date(), settlement }, { new: true });
    if (!claimed) throw httpError("This trip is already ended.", 409);
    Object.assign(ride, { settledAt: claimed.settledAt, settlement });
  } else {
    ride.settledAt = settlement.at;
    ride.settlement = settlement;
  }

  const after = await moveMoney(driverId, { wallet: walletIn, debt: debtIn });
  const ref = idOf(ride).slice(-6).toUpperCase();
  if (walletIn > 0) await logEntry({ user: driverId, type: "ride_share", method: paidMethod, amount: walletIn, ride: idOf(ride), balanceAfter: after.walletBalance, note: `Trip #${ref}: your share` });
  if (debtIn > 0) await logEntry({ user: driverId, type: "cash_debt", method: "cash", amount: debtIn, ride: idOf(ride), balanceAfter: after.walletBalance, debtAfter: after.cashDebt, note: `Trip #${ref}: cash kept, system share owed` });

  // Separate messages: the trip ended, then each money movement on its own.
  notifyUser(driverId, "Trip ended", `Trip #${ref} has ended.${cash ? ` Cash received: ${rwf(s.charged)}.` : ""}`, idOf(ride));
  if (walletIn > 0) notifyUser(driverId, "Income added to wallet", `${rwf(walletIn)} (your share of trip #${ref}) was added to your wallet. Wallet balance: ${rwf(after.walletBalance)}.`, null);
  if (debtIn > 0) {
    notifyUser(driverId, "Debt added", `For cash trip #${ref} you owe DIRECT RIDE ${rwf(debtIn)} (your share is ${rwf(s.driverShare)}). Total debt: ${rwf(after.cashDebt)}. Pay it in Earnings.`, null);
    notifyAdmins("Driver debt", `A driver ended cash trip #${ref}: ${rwf(debtIn)} owed (debt total ${rwf(after.cashDebt)}).`, idOf(ride));
  }
  notifyUser(idOf(ride.passenger), "Trip ended", "Your trip has ended. Thank you for riding with DIRECT RIDE.", idOf(ride));
  return { ride, settlement, wallet: after };
}

// ---------- driver wallet and debt ----------
async function driverMoney(driverId) {
  const u = await findUser(driverId);
  if (!u) throw httpError("Account not found", 404);
  const split = await getSplit();
  const log = dbReady()
    ? await WalletTransaction.find({ user: driverId }).sort({ createdAt: -1 }).limit(40).lean()
    : (state.walletTransactions || []).filter((t) => String(t.user) === String(driverId)).slice(0, 40);
  return {
    walletBalance: Math.round(num(u.walletBalance)),
    cashDebt: Math.round(num(u.cashDebt)),
    split,
    systemNumber: split.systemNumber,
    systemNumberName: split.systemNumberName,
    entries: log.map((t) => ({
      _id: String(t._id), type: t.type, method: t.method, methodLabel: LABELS[t.method] || t.method, amount: t.amount,
      status: t.status, ride: t.ride ? String(t.ride) : null, note: t.note || "", balanceAfter: t.balanceAfter ?? null,
      debtAfter: t.debtAfter ?? null, failureReason: t.failureReason || "", createdAt: t.createdAt,
    })),
  };
}

const debtAmount = (requested, debt) => {
  const want = requested == null || requested === "" ? debt : Math.round(num(requested));
  if (!(debt > 0)) throw httpError("You have no debt to pay.");
  if (!(want > 0)) throw httpError("Enter the amount to pay.");
  return Math.min(want, debt);
};

// Pays the debt with money already in the driver's wallet.
async function payDebtFromWallet({ driverId, amount }) {
  const u = await findUser(driverId);
  const debt = Math.round(num(u?.cashDebt));
  const pay = Math.min(debtAmount(amount, debt), Math.round(num(u?.walletBalance)));
  if (!(pay > 0)) throw httpError("Your wallet is empty. Pay the debt with mobile money instead.");
  const after = await moveMoney(driverId, { wallet: -pay, debt: -pay });
  await logEntry({ user: driverId, type: "debt_payment", method: "wallet", amount: pay, balanceAfter: after.walletBalance, debtAfter: after.cashDebt, note: "Debt paid from wallet" });
  notifyUser(driverId, "Debt paid", `${rwf(pay)} was paid from your wallet. Debt left: ${rwf(after.cashDebt)}.`, null);
  return after;
}

// Sends an MTN MoMo / Airtel Money prompt to the driver's phone to pay the debt to the system.
async function startDebtPayment({ driverId, method: rawMethod, phone, amount }) {
  const method = normalizeMethod(rawMethod);
  if (!MOBILE_MONEY.includes(method)) throw httpError("Pay the debt with MTN MoMo or Airtel Money.");
  const u = await findUser(driverId);
  const pay = debtAmount(amount, Math.round(num(u?.cashDebt)));
  const payPhone = mobileMoneyNumber(method, phone || u?.phone);
  const tx = await logEntry({ user: driverId, type: "debt_payment", method, amount: pay, phone: payPhone, status: "pending", note: "Debt payment" });
  try {
    const ref = await requestPayment(method, { amount: pay, phone: payPhone, externalId: idOf(tx), note: "DIRECT RIDE debt payment" });
    tx.providerRef = ref;
    if (dbReady()) await tx.save();
  } catch (e) {
    tx.status = "failed";
    tx.failureReason = String(e.message || "").slice(0, 200);
    if (dbReady()) await tx.save();
    const split = await getSplit();
    if (e.statusCode === 503 || /not (set up|available|configured)/i.test(e.message || "")) {
      throw Object.assign(httpError(`Mobile money payments are not available in the app yet. Send ${rwf(pay)} to ${split.systemNumber}${split.systemNumberName ? ` (${split.systemNumberName})` : ""}, then ask DIRECT RIDE to confirm it.`, 503), { code: "MOBILE_MONEY_UNAVAILABLE" });
    }
    throw e;
  }
  return tx;
}

// Called once a debt payment prompt is approved (paymentService.refreshTransaction).
async function applyDebtPayment(tx) {
  const pay = Math.round(num(tx.amount));
  const after = await moveMoney(tx.user, { debt: -Math.min(pay, Math.round(num((await findUser(tx.user))?.cashDebt))) });
  tx.debtAfter = after.cashDebt;
  if (dbReady() && typeof tx.save === "function") await tx.save();
  notifyUser(String(tx.user), "Debt paid", `${rwf(pay)} was received with ${LABELS[tx.method] || tx.method}. Debt left: ${rwf(after.cashDebt)}.`, null);
  return after;
}

// An administrator confirms debt money the driver sent outside the app.
async function confirmDebtPayment({ driverId, amount, reference, adminId }) {
  const u = await findUser(driverId);
  if (!u || u.role !== "driver") throw httpError("Driver not found", 404);
  const pay = debtAmount(amount, Math.round(num(u.cashDebt)));
  const after = await moveMoney(driverId, { debt: -pay });
  await logEntry({ user: driverId, type: "debt_payment", method: "manual", amount: pay, balanceAfter: after.walletBalance, debtAfter: after.cashDebt, note: `Confirmed by DIRECT RIDE${reference ? ` · ref ${String(reference).slice(0, 60)}` : ""}`, confirmedBy: adminId ? String(adminId) : undefined });
  notifyUser(driverId, "Debt payment confirmed", `DIRECT RIDE confirmed ${rwf(pay)}. Debt left: ${rwf(after.cashDebt)}.`, null);
  return after;
}

// Drivers with debt or money in their wallet (administrators).
async function driverBalances() {
  const list = dbReady()
    ? await User.find({ role: "driver", $or: [{ cashDebt: mongoose.trusted({ $gt: 0 }) }, { walletBalance: mongoose.trusted({ $gt: 0 }) }] }).select("name phone email driverCode plateNumber walletBalance cashDebt").lean()
    : state.users.filter((u) => u.role === "driver" && (num(u.cashDebt) > 0 || num(u.walletBalance) > 0));
  return list
    .map((u) => ({ _id: String(u._id), name: u.name, phone: u.phone || "", email: u.email || "", driverCode: u.driverCode || "", plateNumber: u.plateNumber || "", walletBalance: Math.round(num(u.walletBalance)), cashDebt: Math.round(num(u.cashDebt)) }))
    .sort((a, b) => b.cashDebt - a.cashDebt || b.walletBalance - a.walletBalance);
}

module.exports = {
  DEFAULTS, getSplit, saveSplit, shareOf, endTrip, driverMoney, payDebtFromWallet, startDebtPayment,
  applyDebtPayment, confirmDebtPayment, driverBalances, moveMoney, logEntry, SYSTEM_PAID,
};
