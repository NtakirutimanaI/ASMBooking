// Real platform records for bills and reports, read the same way in MongoDB and offline mode.
const mongoose = require("mongoose");
const Ride = require("../models/Ride");
const User = require("../models/User");
const Driver = require("../models/Driver");
const Withdrawal = require("../models/Withdrawal");
const WalletTransaction = require("../models/WalletTransaction");
const Rating = require("../models/Rating");
const Complaint = require("../models/Complaint");
const SafetyReport = require("../models/SafetyReport");
const Promotion = require("../models/Promotion");
const AuditLog = require("../models/AuditLog");
const { state } = require("./fallbackStore");
const { commissionRate, rideMoney, num } = require("./money");

const dbReady = () => mongoose.connection.readyState === 1;
const idOf = (x) => String(x?._id || x?.id || x || "");
const MAX_ROWS = 20000;

const METHOD = { mtn_momo: "MTN MoMo", airtel_money: "Airtel Money", cash: "Cash", wallet: "Wallet", card: "Card", mobile_money: "Mobile money" };
const methodLabel = (m) => METHOD[m] || (m ? String(m) : "Cash");
const bookingRef = (r) => idOf(r).slice(-8).toUpperCase();
const maskAccount = (v) => { const s = String(v || ""); return s.length > 4 ? `${"•".repeat(Math.max(0, s.length - 3))}${s.slice(-3)}` : s; };

// ---------- people ----------
async function usersById(ids) {
  const list = [...new Set(ids.filter(Boolean).map(String))];
  const map = new Map();
  if (!list.length) return map;
  if (dbReady()) {
    const valid = list.filter((x) => mongoose.isValidObjectId(x));
    const [users, drivers] = await Promise.all([
      User.find({ _id: mongoose.trusted({ $in: valid }) }).select("name email phone role plateNumber vehicleModel").lean(),
      Driver.find({ user: mongoose.trusted({ $in: valid }) }).select("user vehicleType vehicleModel vehicleNumber vehicleColor").lean(),
    ]);
    const veh = new Map(drivers.map((d) => [idOf(d.user), d]));
    users.forEach((u) => {
      const d = veh.get(idOf(u)) || {};
      map.set(idOf(u), { _id: idOf(u), name: u.name, email: u.email, phone: u.phone, role: u.role, vehicleType: d.vehicleType || "", vehicleModel: u.vehicleModel || d.vehicleModel || "", plateNumber: u.plateNumber || d.vehicleNumber || "", vehicleColor: d.vehicleColor || "" });
    });
    return map;
  }
  (state.users || []).forEach((u) => {
    if (list.includes(idOf(u))) map.set(idOf(u), { _id: idOf(u), name: u.name, email: u.email, phone: u.phone, role: u.role, vehicleType: u.vehicleType || "", vehicleModel: u.vehicleModel || "", plateNumber: u.plateNumber || "", vehicleColor: u.vehicleColor || "" });
  });
  return map;
}

async function peopleForFilters() {
  const pick = (u) => ({ _id: idOf(u), name: u.name || u.email || "", role: u.role, plateNumber: u.plateNumber || "" });
  const list = dbReady()
    ? await User.find({ role: mongoose.trusted({ $in: ["passenger", "driver"] }) }).select("name email role plateNumber").sort({ name: 1 }).limit(5000).lean()
    : (state.users || []).filter((u) => u.role === "passenger" || u.role === "driver");
  const seen = new Set();
  const rows = list.filter((u) => !seen.has(idOf(u)) && seen.add(idOf(u))).map(pick);
  return { passengers: rows.filter((u) => u.role === "passenger"), drivers: rows.filter((u) => u.role === "driver") };
}

// ---------- rides ----------
const dayStart = (s) => { const d = new Date(`${s}T00:00:00`); return Number.isNaN(d.getTime()) ? null : d; };
const dayEnd = (s) => { const d = new Date(`${s}T23:59:59.999`); return Number.isNaN(d.getTime()) ? null : d; };
const cleanText = (v, n = 80) => String(v ?? "").trim().slice(0, n);

// Filters accepted by every report (unknown keys are ignored).
function cleanFilters(f = {}) {
  const out = {};
  const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
  if (date(f.from)) out.from = date(f.from);
  if (date(f.to)) out.to = date(f.to);
  if (out.from && out.to && out.from > out.to) return { error: "The start date must be before the end date" };
  for (const k of ["passenger", "driver", "booking", "vehicle", "location"]) if (cleanText(f[k])) out[k] = cleanText(f[k]);
  if (["pending", "processing", "paid", "failed"].includes(f.paymentStatus)) out.paymentStatus = f.paymentStatus;
  if (["active", "deactivated", "suspended"].includes(f.accountStatus)) out.accountStatus = f.accountStatus;
  if (["pending", "approved", "rejected", "corrections_requested", "draft"].includes(f.verification)) out.verification = f.verification;
  if (["1", "2", "3", "4", "5"].includes(String(f.stars || ""))) out.stars = String(f.stars);
  if (["open", "investigating", "resolved", "escalated", "active", "inactive", "expired", "sos", "share_trip", "incident"].includes(f.recordStatus)) out.recordStatus = f.recordStatus;
  if (cleanText(f.search)) out.search = cleanText(f.search);
  if (Object.keys(METHOD).includes(f.paymentMethod)) out.paymentMethod = f.paymentMethod;
  if (["requested", "assigned", "time_proposed", "accepted", "arrived", "picked_up", "in_progress", "completed", "cancelled"].includes(f.status)) out.status = f.status;
  // Vehicle category code, or "none" for bookings made without a category.
  const cat = String(f.category || "").trim().toLowerCase();
  if (/^[a-z0-9][a-z0-9-]{1,39}$/.test(cat)) out.category = cat;
  return { value: out };
}

const inRange = (when, f) => {
  const t = new Date(when || 0);
  if (f.from && t < dayStart(f.from)) return false;
  if (f.to && t > dayEnd(f.to)) return false;
  return true;
};

async function loadRides(f = {}) {
  let rides;
  if (dbReady()) {
    const q = {};
    if (f.from || f.to) {
      const range = {};
      if (f.from) range.$gte = dayStart(f.from);
      if (f.to) range.$lte = dayEnd(f.to);
      q.createdAt = mongoose.trusted(range);
    }
    if (f.passenger && mongoose.isValidObjectId(f.passenger)) q.passenger = f.passenger;
    if (f.driver && mongoose.isValidObjectId(f.driver)) q.driver = f.driver;
    if (f.booking && /^[a-f0-9]{24}$/i.test(f.booking)) q._id = f.booking;
    rides = await Ride.find(q).sort({ createdAt: -1 }).limit(MAX_ROWS + 1).lean();
  } else {
    rides = (state.rides || []).filter((r) => inRange(r.createdAt, f)).slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }
  const people = await usersById(rides.flatMap((r) => [idOf(r.passenger), r.driver ? idOf(r.driver) : ""]));
  let rows = rides.map((r) => {
    const passenger = people.get(idOf(r.passenger)) || { _id: idOf(r.passenger), name: r.passenger?.name || r.streetPassenger?.name || "", phone: r.streetPassenger?.phone || "" };
    const driver = r.driver ? people.get(idOf(r.driver)) || { _id: idOf(r.driver), name: r.driver?.name || "" } : null;
    return { ride: r, ref: bookingRef(r), passenger, driver, money: rideMoney(r) };
  });
  const like = (hay, needle) => String(hay || "").toLowerCase().includes(String(needle).toLowerCase());
  rows = rows.filter(({ ride: r, ref, passenger, driver }) => {
    if (f.passenger && passenger._id !== f.passenger) return false;
    if (f.driver && (!driver || driver._id !== f.driver)) return false;
    if (f.booking && !(idOf(r).toLowerCase() === f.booking.toLowerCase() || ref === f.booking.toUpperCase().replace(/^#/, ""))) return false;
    if (f.vehicle && !(driver && [driver.plateNumber, driver.vehicleModel, driver.vehicleType, r.assignedPlateNumber].some((v) => like(v, f.vehicle)))) return false;
    if (f.location && ![r.pickup, r.dropoff].some((p) => p && [p.address, p.district, p.province, p.village].some((v) => like(v, f.location)))) return false;
    if (f.paymentStatus && (r.paymentStatus || "pending") !== f.paymentStatus) return false;
    if (f.paymentMethod && (r.paymentMethod || "cash") !== f.paymentMethod) return false;
    if (f.status && r.status !== f.status) return false;
    if (f.category && (f.category === "none" ? !!r.vehicleCategory : r.vehicleCategory !== f.category)) return false;
    return true;
  });
  return rows;
}

async function findRide(id) {
  const key = String(id || "").trim();
  if (!key) return null;
  const rows = await loadRides({ booking: key });
  return rows[0] || null;
}

// ---------- other money records ----------
async function loadWithdrawals(f = {}) {
  const list = dbReady() ? await Withdrawal.find().sort({ createdAt: -1 }).limit(MAX_ROWS).lean() : (state.withdrawals || []).slice();
  const people = await usersById(list.map((w) => idOf(w.driver)));
  return list.filter((w) => inRange(w.createdAt, f) && (!f.driver || idOf(w.driver) === f.driver))
    .map((w) => ({ w, driver: people.get(idOf(w.driver)) || { name: w.driverName || "" } }))
    .sort((a, b) => String(b.w.createdAt).localeCompare(String(a.w.createdAt)));
}

async function loadWallet(f = {}) {
  const list = dbReady() ? await WalletTransaction.find().sort({ createdAt: -1 }).limit(MAX_ROWS).lean() : (state.walletTransactions || []).slice();
  const people = await usersById(list.map((t) => idOf(t.user)));
  return list.filter((t) => inRange(t.createdAt, f) && (!f.passenger || idOf(t.user) === f.passenger) && (!f.paymentMethod || t.method === f.paymentMethod))
    .map((t) => ({ t, user: people.get(idOf(t.user)) || { name: "" } }))
    .sort((a, b) => String(b.t.createdAt).localeCompare(String(a.t.createdAt)));
}

// ---------- accounts and other records ----------
// Passenger or driver accounts (no passwords), with the driver profile merged in.
async function loadAccounts(role) {
  if (dbReady()) {
    const users = await User.find({ role }).select("-password -fcmToken -socketId -googleId").limit(MAX_ROWS + 1).lean();
    if (role !== "driver") return users;
    const profiles = await Driver.find({ user: mongoose.trusted({ $in: users.map((u) => u._id) }) }).lean();
    const byUser = new Map(profiles.map((p) => [idOf(p.user), p]));
    return users.map((u) => ({ ...byUser.get(idOf(u)), ...u, profile: byUser.get(idOf(u)) || {} }));
  }
  const seen = new Set();
  return (state.users || []).filter((u) => u.role === role && !seen.has(idOf(u)) && seen.add(idOf(u))).map(({ password, ...u }) => ({ ...u, profile: u }));
}

const MODELS = { ratings: Rating, complaints: Complaint, safetyReports: SafetyReport, promotions: Promotion, auditLogs: AuditLog };
// Any stored collection, newest first, limited to the date range when one is given.
async function loadRecords(key, f = {}, { dated = true } = {}) {
  let list;
  if (dbReady()) {
    const q = {};
    if (dated && (f.from || f.to)) {
      const range = {};
      if (f.from) range.$gte = dayStart(f.from);
      if (f.to) range.$lte = dayEnd(f.to);
      q.createdAt = mongoose.trusted(range);
    }
    list = await MODELS[key].find(q).sort({ createdAt: -1 }).limit(MAX_ROWS + 1).lean();
  } else {
    list = (state[key] || []).filter((x) => !dated || inRange(x.createdAt, f));
  }
  return list.slice().sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
}

module.exports = {
  loadAccounts, loadRecords,
  commissionRate, MAX_ROWS, METHOD, methodLabel, bookingRef, maskAccount, idOf, num, dbReady,
  cleanFilters, loadRides, findRide, loadWithdrawals, loadWallet, usersById, peopleForFilters, inRange,
};
