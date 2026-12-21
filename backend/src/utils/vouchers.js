// Discount vouchers (the admin "Promotions"). A passenger can use each voucher once;
// it is counted as used only when a ride is actually paid with it.
const mongoose = require("mongoose");
const Promotion = require("../models/Promotion");
const { state } = require("./fallbackStore");

const dbReady = () => mongoose.connection.readyState === 1;
const httpError = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const cleanCode = (code) => String(code || "").trim().toUpperCase().replace(/\s+/g, "").slice(0, 30);

const findVoucher = async (code) => {
  const c = cleanCode(code);
  if (!c) return null;
  if (!dbReady()) return (state.promotions || []).find((p) => String(p.code).toUpperCase() === c) || null;
  return Promotion.findOne({ code: c });
};

// Why a voucher cannot be used by this passenger, or "" if it can.
const voucherProblem = (p, userId) => {
  if (!p || p.active === false) return "This voucher code is not valid.";
  if (p.expiresAt && new Date(p.expiresAt) < new Date()) return "This voucher has expired.";
  if (p.maxUses && Number(p.uses || 0) >= Number(p.maxUses)) return "This voucher has been fully used.";
  if ((p.redeemedBy || []).map(String).includes(String(userId))) return "You have already used this voucher.";
  if (!(Number(p.discountValue) > 0)) return "This voucher code is not valid.";
  return "";
};

const discountFor = (p, fare) => {
  const amount = Math.max(0, Math.round(Number(fare) || 0));
  if (!p || !amount) return 0;
  const raw = p.discountType === "amount" ? Number(p.discountValue) : (amount * Math.min(100, Number(p.discountValue))) / 100;
  return Math.max(0, Math.min(amount, Math.round(raw)));
};

// Returns the voucher if this passenger may use it, otherwise throws a 400 with the reason.
const usableVoucher = async (code, userId) => {
  const p = await findVoucher(code);
  const problem = voucherProblem(p, userId);
  if (problem) throw httpError(problem);
  return p;
};

const redeem = async (code, userId) => {
  const c = cleanCode(code);
  if (!c) return;
  if (!dbReady()) {
    const p = (state.promotions || []).find((x) => String(x.code).toUpperCase() === c);
    if (p && !(p.redeemedBy || []).map(String).includes(String(userId))) {
      p.redeemedBy = [...(p.redeemedBy || []), String(userId)];
      p.uses = Number(p.uses || 0) + 1;
    }
    return;
  }
  await Promotion.updateOne({ code: c, redeemedBy: mongoose.trusted({ $ne: String(userId) }) }, { $addToSet: { redeemedBy: String(userId) }, $inc: { uses: 1 } });
};

const publicVoucher = (p) => ({
  code: p.code,
  title: p.title || p.campaign || "",
  discountType: p.discountType === "amount" ? "amount" : "percent",
  discountValue: Number(p.discountValue) || 0,
  expiresAt: p.expiresAt || null,
});

// Vouchers this passenger can still use.
const availableVouchers = async (userId) => {
  const all = dbReady() ? await Promotion.find({ active: true }).sort({ createdAt: -1 }).limit(50) : (state.promotions || []);
  return all.filter((p) => !voucherProblem(p, userId)).map(publicVoucher);
};

module.exports = { cleanCode, findVoucher, voucherProblem, discountFor, usableVoucher, redeem, publicVoucher, availableVouchers };
