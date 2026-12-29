// Ride payments and the in-app wallet, for MongoDB and offline mode.
//
// - Cash: the passenger confirms they paid the driver in cash.
// - Wallet: the fare is taken from the wallet balance at once (never below zero).
// - MTN MoMo / Airtel Money: a payment prompt is sent to the phone; the ride (or top-up)
//   is completed only when the provider reports success (see refreshTransaction).
// - A voucher lowers the amount; it is counted as used once the ride is paid.
const mongoose = require("mongoose");
const User = require("../models/User");
const Ride = require("../models/Ride");
const WalletTransaction = require("../models/WalletTransaction");
const { state, makeId } = require("./fallbackStore");
const { pushNotification } = require("./rideOps");
const { LABELS, MOBILE_MONEY, normalizeMethod, mobileMoneyNumber, TOPUP_MIN, TOPUP_MAX } = require("./payments");
const { requestPayment, paymentStatus } = require("./mobileMoney");
const vouchers = require("./vouchers");

const dbReady = () => mongoose.connection.readyState === 1;
const httpError = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const rwf = (n) => `${Math.round(Number(n) || 0).toLocaleString("en-US")} RWF`;
const idOf = (v) => String(v?._id || v || "");
const nowIso = () => new Date().toISOString();

// ---------- users and wallet ----------
const findUser = async (id) => (dbReady()
  ? (mongoose.isValidObjectId(id) ? User.findById(id) : null)
  : state.users.find((u) => String(u._id) === String(id)) || null);

const walletBalance = async (userId) => Math.max(0, Math.round(Number((await findUser(userId))?.walletBalance) || 0));

const creditWallet = async (userId, amount) => {
  if (!dbReady()) {
    const u = state.users.find((x) => String(x._id) === String(userId));
    if (!u) throw httpError("Account not found", 404);
    u.walletBalance = Math.round((Number(u.walletBalance) || 0) + amount);
    return u.walletBalance;
  }
  const u = await User.findByIdAndUpdate(userId, { $inc: { walletBalance: amount } }, { new: true });
  return u.walletBalance;
};

// Takes money only if the balance is enough (atomic in MongoDB).
const debitWallet = async (userId, amount) => {
  const short = (have) => httpError(`Your wallet balance (${rwf(have)}) is not enough for ${rwf(amount)}. Top up your wallet or choose another payment method.`);
  if (!dbReady()) {
    const u = state.users.find((x) => String(x._id) === String(userId));
    const have = Number(u?.walletBalance) || 0;
    if (have < amount) throw short(have);
    u.walletBalance = Math.round(have - amount);
    return u.walletBalance;
  }
  const u = await User.findOneAndUpdate(
    { _id: userId, walletBalance: mongoose.trusted({ $gte: amount }) },
    { $inc: { walletBalance: -amount } },
    { new: true }
  );
  if (!u) throw short(await walletBalance(userId));
  return u.walletBalance;
};

// ---------- transactions ----------
const createTx = async (fields) => {
  if (!dbReady()) {
    const tx = { _id: makeId("wtx"), status: "pending", discount: 0, ...fields, createdAt: nowIso(), updatedAt: nowIso() };
    state.walletTransactions = state.walletTransactions || [];
    state.walletTransactions.unshift(tx);
    return tx;
  }
  return WalletTransaction.create(fields);
};

const saveTx = async (tx, fields) => {
  Object.assign(tx, fields);
  if (dbReady()) await tx.save();
  else tx.updatedAt = nowIso();
  return tx;
};

const findTx = async (id, userId) => {
  if (!dbReady()) return (state.walletTransactions || []).find((t) => String(t._id) === String(id) && String(t.user) === String(userId)) || null;
  if (!mongoose.isValidObjectId(id)) return null;
  return WalletTransaction.findOne({ _id: id, user: userId });
};

const listTx = async (userId, limit = 30) => {
  if (!dbReady()) return (state.walletTransactions || []).filter((t) => String(t.user) === String(userId)).slice(0, limit);
  return WalletTransaction.find({ user: userId }).sort({ createdAt: -1 }).limit(limit);
};

// Moves a pending transaction to completed/failed exactly once. Returns false if it was not pending.
const claimTx = async (tx, status, extra = {}) => {
  if (!dbReady()) {
    if (tx.status !== "pending") return false;
    Object.assign(tx, { status, ...extra, updatedAt: nowIso() });
    return true;
  }
  const updated = await WalletTransaction.findOneAndUpdate({ _id: tx._id, status: "pending" }, { status, ...extra }, { new: true });
  if (!updated) return false;
  Object.assign(tx, updated.toObject());
  return true;
};

const publicTx = (t) => {
  const p = typeof t.toObject === "function" ? t.toObject() : { ...t };
  return {
    _id: String(p._id), type: p.type, method: p.method, methodLabel: LABELS[p.method] || p.method,
    amount: p.amount, status: p.status, ride: p.ride ? String(p.ride) : null, phone: p.phone || "",
    balanceAfter: p.balanceAfter ?? null, discount: p.discount || 0, voucherCode: p.voucherCode || "",
    failureReason: p.failureReason || "", createdAt: p.createdAt, completedAt: p.completedAt || null,
  };
};

// ---------- rides ----------
const findRide = async (id) => {
  if (!dbReady()) return state.rides.find((r) => String(r._id) === String(id)) || null;
  return mongoose.isValidObjectId(id) ? Ride.findById(id) : null;
};
const saveRide = async (ride) => { if (dbReady()) await ride.save(); };

// Reserves the ride for one payment at a time (stops double payments).
const lockRide = async (ride) => {
  if (!dbReady()) {
    if (!["pending", "failed", undefined, null, ""].includes(ride.paymentStatus)) return false;
    ride.paymentStatus = "processing";
    return true;
  }
  const locked = await Ride.findOneAndUpdate(
    { _id: ride._id, paymentStatus: mongoose.trusted({ $in: ["pending", "failed"] }) },
    { paymentStatus: "processing" },
    { new: true }
  );
  if (!locked) return false;
  ride.paymentStatus = "processing";
  return true;
};
const unlockRide = async (ride, error = "") => {
  ride.paymentStatus = "pending";
  ride.paymentError = error || undefined;
  if (dbReady()) await Ride.updateOne({ _id: ride._id }, { paymentStatus: "pending", ...(error ? { paymentError: error } : { $unset: { paymentError: 1 } }) });
};

const markRidePaid = async (ride, { method, discount, amountPaid, voucherCode, reference }) => {
  const balancePayment = !!ride.prepaid;
  // Paying the rest after waiting/parking were added: totals include the earlier payment.
  if (ride.prepaid) {
    const pre = ride.prepaid;
    amountPaid = Number(pre.amount || 0) + Number(amountPaid || 0);
    discount = Number(pre.discount || 0);
    voucherCode = pre.voucherCode || ""; // kept on the ride; already redeemed with the first payment
    ride.prepaid = { ...pre, balancePaid: true };
    if (typeof ride.markModified === "function") ride.markModified("prepaid");
  }
  Object.assign(ride, {
    paymentStatus: "paid", paymentMethod: method, discount, amountPaid,
    voucherCode: voucherCode || undefined, paymentReference: reference || undefined,
    paymentError: undefined, paidAt: dbReady() ? new Date() : nowIso(),
  });
  await saveRide(ride);
  const passengerId = idOf(ride.passenger);
  if (voucherCode && !balancePayment && passengerId) await vouchers.redeem(voucherCode, passengerId);
  const how = LABELS[method] || method;
  const saved = discount ? ` (voucher ${voucherCode}: −${rwf(discount)})` : "";
  if (passengerId) pushNotification(passengerId, "Payment received", `You paid ${rwf(amountPaid)} with ${how}${saved}.`, idOf(ride));
  if (ride.driver) pushNotification(idOf(ride.driver), "Ride paid", `The passenger paid ${rwf(amountPaid)} with ${how}.`, idOf(ride));
};

// Amount after the voucher. The voucher may be new (typed now) or chosen when booking.
const priceRide = async (ride, userId, voucherCode) => {
  const fare = Math.round(Number(ride.fare) || 0);
  if (!(fare > 0)) throw httpError("The fare for this ride is not set yet. You can pay once the driver confirms the price.");
  // Paid before waiting or parking were added: only the difference is due (no new voucher).
  if (ride.prepaid) {
    const already = Math.round(Number(ride.prepaid.amount || 0) + Number(ride.prepaid.discount || 0));
    return { fare, discount: 0, amount: Math.max(0, fare - already), voucherCode: "", balance: true };
  }
  const code = vouchers.cleanCode(voucherCode || ride.voucherCode);
  if (!code) return { fare, discount: 0, amount: fare, voucherCode: "" };
  const v = await vouchers.usableVoucher(code, userId);
  const discount = vouchers.discountFor(v, fare);
  return { fare, discount, amount: fare - discount, voucherCode: code };
};

// Pays a ride. Returns { ride, transaction } — transaction.status is "pending" for mobile money
// (the passenger must approve on the phone) and "completed" otherwise.
const payRide = async ({ rideId, userId, method: rawMethod, voucherCode, phone }) => {
  const method = normalizeMethod(rawMethod);
  if (!method) throw httpError("Choose MTN MoMo, Airtel Money, Cash or Wallet.");
  const ride = await findRide(rideId);
  if (!ride) throw httpError("Ride not found", 404);
  if (idOf(ride.passenger) !== String(userId)) throw httpError("Not authorized", 403);
  if (ride.status === "cancelled") throw httpError("Cannot pay for a cancelled ride");
  if (ride.paymentStatus === "paid") throw httpError("This ride is already paid");
  if (ride.paymentStatus === "processing") {
    // The passenger may have left while a mobile money prompt was open: settle it first.
    await settleWaitingPayment(ride, userId);
    if (ride.paymentStatus === "paid") throw httpError("This ride is already paid");
    if (ride.paymentStatus === "processing") throw httpError("A payment for this ride is waiting for approval. Approve it on your phone or wait a moment.", 409);
  }

  const price = await priceRide(ride, userId, voucherCode);
  let payPhone = "";
  if (MOBILE_MONEY.includes(method) && price.amount > 0) {
    const user = await findUser(userId);
    payPhone = mobileMoneyNumber(method, phone || user?.phone);
  }
  if (!(await lockRide(ride))) throw httpError("A payment for this ride is already in progress.", 409);

  try {
    const base = { user: userId, type: "ride_payment", ride: idOf(ride), discount: price.discount, voucherCode: price.voucherCode || undefined };
    // Fully covered by the voucher, cash or wallet: completed now.
    if (price.amount === 0 || method === "cash" || method === "wallet") {
      const balanceAfter = method === "wallet" && price.amount > 0 ? await debitWallet(userId, price.amount) : undefined;
      const tx = await createTx({ ...base, method, amount: price.amount, status: "completed", completedAt: new Date(), ...(balanceAfter !== undefined ? { balanceAfter } : {}) });
      await markRidePaid(ride, { method, discount: price.discount, amountPaid: price.amount, voucherCode: price.voucherCode, reference: idOf(tx) });
      return { ride, transaction: tx };
    }
    // Mobile money: send the prompt and wait for approval.
    const tx = await createTx({ ...base, method, amount: price.amount, phone: payPhone, status: "pending" });
    // Link the ride to this request before sending it, so a second attempt sees it.
    ride.paymentMethod = method;
    ride.paymentReference = idOf(tx);
    if (dbReady()) await Ride.updateOne({ _id: ride._id }, { paymentMethod: method, paymentReference: idOf(tx) });
    try {
      const ref = await requestPayment(method, { amount: price.amount, phone: payPhone, externalId: idOf(tx), note: `DIRECT RIDE trip ${idOf(ride).slice(-6)}` });
      await saveTx(tx, { providerRef: ref });
    } catch (e) {
      await claimTx(tx, "failed", { failureReason: e.message.slice(0, 200) });
      throw e;
    }
    return { ride, transaction: tx };
  } catch (e) {
    if (ride.paymentStatus === "processing") await unlockRide(ride, e.statusCode >= 500 ? "" : e.message);
    throw e;
  }
};

// Checks the earlier mobile money request of a ride stuck in "processing" and copies the
// outcome to `ride`: paid, back to pending (declined / never sent), or still processing.
const settleWaitingPayment = async (ride, userId) => {
  const prev = ride.paymentReference ? await findTx(ride.paymentReference, userId) : null;
  // A request that never reached the provider (server stopped mid-way) cannot be approved.
  const age = prev ? Date.now() - new Date(prev.createdAt || 0).getTime() : 0;
  if (prev && prev.status === "pending" && !prev.providerRef && age > 2 * 60 * 1000) {
    await claimTx(prev, "failed", { failureReason: "The payment request was not sent. Please try again." });
  }
  if (prev && prev.status === "pending" && prev.providerRef) {
    try {
      await refreshTransaction(prev);
    } catch {
      return; // provider unreachable: leave it waiting
    }
  }
  const latest = dbReady() ? await findRide(idOf(ride)) : ride;
  if (latest && latest !== ride) Object.assign(ride, { paymentStatus: latest.paymentStatus, paymentError: latest.paymentError });
  // No open request behind the lock (it failed or was never created): release it.
  if (ride.paymentStatus === "processing" && (!prev || prev.status === "failed")) await unlockRide(ride, prev?.failureReason || "");
};

// Starts a wallet top-up with mobile money.
const startTopUp = async ({ userId, amount: rawAmount, method: rawMethod, phone }) => {
  const method = normalizeMethod(rawMethod);
  if (!MOBILE_MONEY.includes(method)) throw httpError("Top up with MTN MoMo or Airtel Money.");
  const amount = Math.round(Number(rawAmount));
  if (!Number.isFinite(amount) || amount < TOPUP_MIN || amount > TOPUP_MAX) {
    throw httpError(`Enter an amount between ${rwf(TOPUP_MIN)} and ${rwf(TOPUP_MAX)}.`);
  }
  const user = await findUser(userId);
  const payPhone = mobileMoneyNumber(method, phone || user?.phone);
  const tx = await createTx({ user: userId, type: "topup", method, amount, phone: payPhone, status: "pending" });
  try {
    const ref = await requestPayment(method, { amount, phone: payPhone, externalId: idOf(tx), note: "DIRECT RIDE wallet top-up" });
    await saveTx(tx, { providerRef: ref });
  } catch (e) {
    await claimTx(tx, "failed", { failureReason: e.message.slice(0, 200) });
    throw e;
  }
  return tx;
};

// Asks the provider about a pending mobile money transaction and applies the result once.
const refreshTransaction = async (tx) => {
  if (tx.status !== "pending" || !MOBILE_MONEY.includes(tx.method) || !tx.providerRef) return tx;
  const result = await paymentStatus(tx.method, tx.providerRef);
  if (result.status === "pending") return tx;

  if (result.status === "failed") {
    if (await claimTx(tx, "failed", { failureReason: result.reason })) {
      if (tx.type === "ride_payment") {
        const ride = await findRide(tx.ride);
        if (ride && ride.paymentStatus === "processing") await unlockRide(ride, result.reason);
      }
      pushNotification(String(tx.user), "Payment not completed", `${LABELS[tx.method]}: ${result.reason}`, tx.ride ? String(tx.ride) : null);
    }
    return tx;
  }

  // successful
  if (!(await claimTx(tx, "completed", { completedAt: new Date() }))) return tx;
  if (tx.type === "debt_payment") {
    // A driver paid their cash debt to the system.
    await require("./settlement").applyDebtPayment(tx);
  } else if (tx.type === "topup") {
    const balanceAfter = await creditWallet(tx.user, tx.amount);
    await saveTx(tx, { balanceAfter });
    pushNotification(String(tx.user), "Wallet topped up", `${rwf(tx.amount)} was added with ${LABELS[tx.method]}. New balance: ${rwf(balanceAfter)}.`, null);
  } else {
    const ride = await findRide(tx.ride);
    if (ride && ride.paymentStatus !== "paid") {
      await markRidePaid(ride, { method: tx.method, discount: tx.discount || 0, amountPaid: tx.amount, voucherCode: tx.voucherCode, reference: idOf(tx) });
    }
  }
  return tx;
};

// The driver confirms (End Trip) that the passenger paid the fare in cash.
const recordCashPayment = async (ride) => {
  const passengerId = idOf(ride.passenger);
  let price;
  try { price = await priceRide(ride, passengerId, ride.voucherCode); } catch (e) {
    // A voucher that can no longer be used: the passenger paid the full fare in cash.
    const fare = Math.round(Number(ride.fare) || 0);
    if (!(fare > 0)) throw e;
    price = { fare, discount: 0, amount: fare, voucherCode: "" };
  }
  // A street ride's passenger has no account: the payment is recorded on the ride only.
  const who = passengerId ? { user: passengerId } : { streetRide: true };
  const tx = await createTx({ ...who, type: "ride_payment", ride: idOf(ride), method: "cash", amount: price.amount, discount: price.discount, voucherCode: price.voucherCode || undefined, status: "completed", completedAt: new Date() });
  await markRidePaid(ride, { method: "cash", discount: price.discount, amountPaid: price.amount, voucherCode: price.voucherCode, reference: idOf(tx) });
  return tx;
};

module.exports = {
  walletBalance, listTx, findTx, publicTx, payRide, startTopUp, refreshTransaction, findRide, recordCashPayment,
};
