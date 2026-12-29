const User = require("../models/User");
const Ride = require("../models/Ride");
const Driver = require("../models/Driver");
const Setting = require("../models/Setting");
const Promotion = require("../models/Promotion");
const Complaint = require("../models/Complaint");
const Withdrawal = require("../models/Withdrawal");
const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const { state, makeId } = require("../utils/fallbackStore");
const { enrichFallbackRide, sanitizeRide, sanitizeRides } = require("../utils/rideOps");
const VC = require("../utils/vehicleCategories");
const { commissionOf } = require("../utils/money");
const { summarizeRatings } = require("../utils/ratingStats");
const { issueTripCode } = require("../utils/rideOps");

// For a ride booked in a vehicle category, the driver must be eligible for it. Returns the
// driver's registered vehicle for that category (or null), or answers 409 and returns false.
const checkCategoryEligibility = async (res, ride, driverId) => {
  if (!ride.vehicleCategory) return { vehicle: null };
  const category = await VC.getCategory(ride.vehicleCategoryId || ride.vehicleCategory);
  if (!category) return { vehicle: null };
  const [drivers, byDriver] = await Promise.all([VC.loadDrivers(), VC.vehiclesByDriver()]);
  const d = drivers.find((x) => x.userId === String(driverId));
  const el = d ? VC.eligibility(category, d, byDriver, Number(ride.passengers) || 1) : { ok: false };
  if (!el.ok) {
    res.status(409).json({ success: false, code: "CATEGORY_MISMATCH", error: `${d?.name || "This driver"} has no vehicle for ${category.name}${ride.passengers > 1 ? ` with ${ride.passengers} seats` : ""}. Register a vehicle for this driver in Vehicle Categories, or choose another driver.` });
    return false;
  }
  return { vehicle: el.vehicle };
};

// Category names each driver can serve (for the live map and driver lists).
const driverCategoryNames = async () => {
  const [categories, drivers, byDriver] = await Promise.all([VC.publishedCategories(), VC.loadDrivers(), VC.vehiclesByDriver()]);
  const map = {};
  drivers.forEach((d) => { map[d.userId] = categories.filter((c) => VC.eligibility(c, d, byDriver, 1).ok).map((c) => c.name); });
  return map;
};

const dbReady = () => mongoose.connection.readyState === 1;

// Saved notification (database or offline file), also pushed live to the user's apps.
const notify = (userId, title, message, rideId) => require("../utils/notify").notifyUser(userId, title, message, rideId);

const safeUser = (u) => ({
  _id: u._id,
  name: u.name,
  email: u.email,
  phone: u.phone,
  role: u.role,
  profileImage: u.profileImage || "",
  plateNumber: u.plateNumber || "",
  vehicleModel: u.vehicleModel || "",
isOnline: !!u.isOnline,
  isVerified: !!u.isVerified,
  verificationStatus: u.verificationStatus || "pending",
  availabilityFrom: u.availabilityFrom || "08:00",
  availabilityTo: u.availabilityTo || "18:00",
  lastLocation: u.lastLocation || null,
  createdAt: u.createdAt,
rating: u.rating || 0,
  totalRides: u.totalRides || 0,
  earnings: u.earnings || 0,
});

exports.getDashboardStats = asyncHandler(async (req, res) => {
  const enrich = (rides) => {
    const completed = rides.filter((r) => r.status === "completed");
    const revenue = completed.reduce((s, r) => s + Number(r.fare || 0), 0);
    const commission = completed.reduce((s, r) => s + commissionOf(r), 0);
    return { revenue, commission, driverEarnings: revenue - commission };
  };
  if (!dbReady()) {
    const users = state.users;
    const rides = state.rides;
    const drivers = users.filter((u) => u.role === "driver");
    const completed = rides.filter((r) => r.status === "completed");
    const cancelled = rides.filter((r) => r.status === "cancelled");
    const active = rides.filter((r) => ["accepted", "arrived", "picked_up", "in_progress"].includes(r.status));
    const revenue = completed.reduce((s, r) => s + Number(r.fare || 0), 0);
    const pendingWithdrawals = (state.withdrawals || []).filter((w) => w.status === "pending");
    const complaints = (state.complaints || []).filter((c) => c.status === "open");

    // Monthly revenue: group completed rides by year-month
    const monthlyMap = {};
    completed.forEach((r) => {
      const d = new Date(r.rideEndTime || r.createdAt);
      if (isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      monthlyMap[key] = (monthlyMap[key] || 0) + Number(r.fare || 0);
    });
    const monthlyRevenue = Object.entries(monthlyMap)
      .map(([label, value]) => ({ label, revenue: Math.round(value) }))
      .sort((a, b) => a.label.localeCompare(b.label));

    // Only safe, non-secret driver fields (never password hashes or documents).
    const onlineDriverLocations = drivers
      .filter((d) => d.isOnline && d.lastLocation)
      .map((d) => ({ _id: d._id, name: d.name, plateNumber: d.plateNumber || "", vehicleModel: d.vehicleModel || "", lastLocation: d.lastLocation }));
    const activeTrips = sanitizeRides(active, req.user);
    return res.json({ success: true, data: {
      source: "local",
      totalPassengers: users.filter((u) => u.role === "passenger").length,
      totalDrivers: drivers.length,
      verifiedDrivers: drivers.filter((d) => d.isVerified).length,
      pendingApplications: drivers.filter((d) => d.verificationStatus === "pending").length,
      activeDrivers: drivers.filter((d) => d.isOnline).length,
      onlineDrivers: drivers.filter((d) => d.isOnline).length,
      offlineDrivers: drivers.filter((d) => !d.isOnline).length,
      onlineDriverLocations,
      activeTrips,
      totalBookings: rides.length,
      activeRides: active.length,
      completedRides: completed.length,
      cancelledRides: cancelled.length,
      totalRevenue: revenue,
      driverEarnings: revenue - completed.reduce((s, r) => s + commissionOf(r), 0),
      platformCommissions: completed.reduce((s, r) => s + commissionOf(r), 0),
      platformRevenue: completed.reduce((s, r) => s + commissionOf(r), 0),
      pendingWithdrawals: pendingWithdrawals.reduce((s, w) => s + Number(w.amount || 0), 0),
      complaints: complaints.length,
      totalUsers: users.length,
      monthlyRevenue,
      ratings: summarizeRatings({ ratings: state.ratings || [], users, completedTrips: completed.length }),
      recentRides: sanitizeRides(rides.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 50), req.user),
    }});
  }
  const [users, rides, drivers, withdrawals, complaints] = await Promise.all([
    User.find().select("role isOnline isVerified verificationStatus"),
    Ride.find(),
    Driver.find(),
    Withdrawal.find({ status: "pending" }),
    Complaint.find({ status: "open" }),
  ]);
  const passengerCount = users.filter((u) => u.role === "passenger").length;
  const driverList = users.filter((u) => u.role === "driver");
  const driverDocs = drivers;
  const completed = rides.filter((r) => r.status === "completed");
  const cancelled = rides.filter((r) => r.status === "cancelled");
  const active = rides.filter((r) => ["accepted", "arrived", "picked_up", "in_progress"].includes(r.status));
  const revenue = completed.reduce((s, r) => s + Number(r.fare || 0), 0);
  const commission = completed.reduce((s, r) => s + commissionOf(r), 0); // parking excluded

  // Monthly revenue: group completed rides by year-month
  const monthlyMap = {};
  completed.forEach((r) => {
    const d = new Date(r.rideEndTime || r.createdAt);
    if (isNaN(d.getTime())) return;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    monthlyMap[key] = (monthlyMap[key] || 0) + Number(r.fare || 0);
  });
  const monthlyRevenue = Object.entries(monthlyMap)
    .map(([label, value]) => ({ label, revenue: Math.round(value) }))
    .sort((a, b) => a.label.localeCompare(b.label));

  res.json({ success: true, data: {
    source: "database",
    totalPassengers: passengerCount,
    totalDrivers: driverList.length,
    verifiedDrivers: driverList.filter((d) => d.isVerified).length,
    pendingApplications: driverList.filter((d) => d.verificationStatus === "pending").length,
    activeDrivers: driverList.filter((d) => d.isOnline).length,
    onlineDrivers: driverList.filter((d) => d.isOnline).length,
    offlineDrivers: driverList.filter((d) => !d.isOnline).length,
    totalBookings: rides.length,
    activeRides: active.length,
    completedRides: completed.length,
    cancelledRides: cancelled.length,
    totalRevenue: revenue,
    driverEarnings: revenue - commission,
    platformCommissions: commission,
    platformRevenue: commission,
    pendingWithdrawals: withdrawals.reduce((s, w) => s + Number(w.amount || 0), 0),
    complaints: complaints.length,
    totalUsers: users.length,
    monthlyRevenue,
    ratings: await (async () => {
      const list = await require("../models/Rating").find({ fromRole: "passenger" }).select("ride fromUser toUser fromRole stars tags comment createdAt").lean();
      const ids = [...new Set(list.flatMap((r) => [String(r.toUser), String(r.fromUser)]))];
      const people = ids.length ? await User.find({ _id: mongoose.trusted({ $in: ids }) }).select("name plateNumber role").lean() : [];
      return summarizeRatings({ ratings: list, users: people, completedTrips: completed.length });
    })(),
    recentRides: rides.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 50),
  }});
});

exports.getLiveDrivers = asyncHandler(async (req, res) => {
  const cats = await driverCategoryNames();
  if (!dbReady()) {
    const drivers = state.users.filter((u) => u.role === "driver").map((u) => ({ _id: u._id, name: u.name, isOnline: !!u.isOnline, isVerified: u.isVerified, lastLocation: u.lastLocation || null, plateNumber: u.plateNumber || "", vehicleModel: u.vehicleModel || "", categories: cats[String(u._id)] || [] }));
    return res.json({ success: true, data: drivers });
  }
  const drivers = await User.find({ role: "driver" }).select("name isOnline isVerified verificationStatus lastLocation plateNumber vehicleModel rating").lean();
  res.json({ success: true, data: drivers.map((d) => ({ ...d, categories: cats[String(d._id)] || [] })) });
});

exports.getAdminWithdrawals = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const list = (state.withdrawals || []).map((w) => ({ ...w, driverName: (state.users.find((u) => String(u._id) === String(w.driver)) || {}).name || "" }));
    return res.json({ success: true, data: list });
  }
  const list = await Withdrawal.find().sort({ createdAt: -1 }).populate("driver", "name phone");
  res.json({ success: true, data: list });
});

// An approved withdrawal is paid out of the driver's wallet (it cannot take more than is there).
const payOutWithdrawal = async (res, w, adminId) => {
  const S = require("../utils/settlement");
  const driverId = String(w.driver?._id || w.driver);
  const amount = Math.round(Number(w.amount) || 0);
  const money = await S.driverMoney(driverId);
  if (amount > money.walletBalance) { res.status(400); throw new Error(`The driver's wallet has only ${money.walletBalance.toLocaleString()} RWF.`); }
  const after = await S.moveMoney(driverId, { wallet: -amount }).catch((e) => { res.status(e.statusCode || 500); throw e; });
  await S.logEntry({ user: driverId, type: "withdrawal", method: "manual", amount, balanceAfter: after.walletBalance, debtAfter: after.cashDebt, note: "Withdrawal paid out", confirmedBy: String(adminId || "") });
};

exports.approveWithdrawal = asyncHandler(async (req, res) => {
  const status = req.body?.status || "approved";
  if (!["approved", "rejected"].includes(status)) { res.status(400); throw new Error("Status must be approved or rejected"); }
  if (!dbReady()) {
    const w = (state.withdrawals || []).find((x) => String(x._id) === String(req.params.id));
    if (!w) { res.status(404); throw new Error("Withdrawal not found"); }
    if (w.status !== "pending") { res.status(400); throw new Error("This withdrawal was already decided"); }
    if (status === "approved") await payOutWithdrawal(res, w, req.user.id);
    w.status = status;
    w.decidedAt = new Date().toISOString();
    notify(w.driver, status === "approved" ? "Withdrawal approved" : "Withdrawal rejected", `Your withdrawal of ${Number(w.amount || 0).toLocaleString()} RWF was ${status}.`, null);
    return res.json({ success: true, data: w });
  }
  const w = await Withdrawal.findById(req.params.id);
  if (!w) { res.status(404); throw new Error("Withdrawal not found"); }
  if (w.status !== "pending") { res.status(400); throw new Error("This withdrawal was already decided"); }
  if (status === "approved") await payOutWithdrawal(res, w, req.user.id);
  w.status = status;
  await w.save();
  notify(w.driver, status === "approved" ? "Withdrawal approved" : "Withdrawal rejected", `Your withdrawal of ${Number(w.amount || 0).toLocaleString()} RWF was ${status}.`, null);
  res.json({ success: true, data: w });
});

// Pricing settings. Offline mode keeps them in the development data file.
const cleanPricing = (value) => {
  const rate = Number(value?.commissionRate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) return null;
  if (!Array.isArray(value?.categories) || !value.categories.length) return null;
  const fields = ["baseFare", "pricePerKm", "pricePerMinute", "minimumFare", "waitingFeePerMinute", "airportSurcharge"];
  const categories = [];
  for (const c of value.categories.slice(0, 10)) {
    const category = String(c?.category || "").trim().toLowerCase();
    if (!/^[a-z]{2,20}$/.test(category)) return null;
    const row = { category };
    for (const f of fields) {
      const n = Number(c?.[f] ?? 0);
      if (!Number.isFinite(n) || n < 0 || n > 1000000) return null;
      row[f] = n;
    }
    categories.push(row);
  }
  return { commissionRate: rate, categories };
};

// The commission shown with the pricing settings is the platform share of the fare split
// (system owner + payment provider fee), which is changed in Payments > Fare split.
const withSplitRate = async (value) => {
  const split = await require("../utils/settlement").getSplit();
  return { ...value, commissionRate: Math.round(split.systemPercent + split.providerPercent) / 100, driverPercent: split.driverPercent };
};

exports.getSettings = asyncHandler(async (req, res) => {
  if (!dbReady()) return res.json({ success: true, data: await withSplitRate(state.settings?.pricing || Setting.PRICING_DEFAULT) });
  let doc = await Setting.findOne({ key: "pricing" });
  if (!doc) {
    doc = await Setting.create({ key: "pricing", value: Setting.PRICING_DEFAULT });
  }
  res.json({ success: true, data: await withSplitRate(doc.value) });
});

exports.updateSettings = asyncHandler(async (req, res) => {
  // A commission sent here is checked, but the one used is the fare split's (Payments > Fare split).
  if (req.body?.commissionRate !== undefined && !cleanPricing({ ...req.body })) { res.status(400); throw new Error("Invalid pricing settings"); }
  const current = await withSplitRate({});
  const value = cleanPricing({ ...req.body, commissionRate: current.commissionRate });
  if (!value) { res.status(400); throw new Error("Invalid pricing settings"); }
  if (!dbReady()) {
    state.settings = { ...(state.settings || {}), pricing: value };
    return res.json({ success: true, data: await withSplitRate(value) });
  }
  const doc = await Setting.findOneAndUpdate({ key: "pricing" }, { value }, { upsert: true, new: true });
  res.json({ success: true, data: await withSplitRate(doc.value) });
});

exports.getPromotions = asyncHandler(async (req, res) => {
  if (!dbReady()) return res.json({ success: true, data: (state.promotions || []) });
  const list = await Promotion.find().sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

exports.createPromotion = asyncHandler(async (req, res) => {
  const { code, title, discountType, discountValue, expiresAt, maxUses, campaign, active } = req.body || {};
  const clean = String(code || "").trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,20}$/.test(clean)) { res.status(400); throw new Error("Voucher code must be 3-20 letters or numbers"); }
  const type = discountType === "amount" ? "amount" : "percent";
  const value = Number(discountValue);
  if (!Number.isFinite(value) || value <= 0 || (type === "percent" && value > 100) || value > 1000000) { res.status(400); throw new Error("Enter a valid discount"); }
  const expiry = expiresAt ? new Date(expiresAt) : null;
  if (expiry && Number.isNaN(expiry.getTime())) { res.status(400); throw new Error("Invalid expiry date"); }
  const limit = maxUses ? Math.floor(Number(maxUses)) : null;
  if (limit !== null && (!Number.isFinite(limit) || limit < 1)) { res.status(400); throw new Error("Maximum uses must be 1 or more"); }
  const fields = { code: clean, title: String(title || "").trim().slice(0, 80), discountType: type, discountValue: value, campaign: String(campaign || "").trim().slice(0, 80), active: active !== false };
  if (!dbReady()) {
    if ((state.promotions || []).some((p) => p.code === clean)) { res.status(409); throw new Error("This voucher code already exists"); }
    const p = { _id: makeId("prm"), ...fields, expiresAt: expiry ? expiry.toISOString() : null, maxUses: limit, uses: 0, redeemedBy: [], createdAt: new Date().toISOString() };
    state.promotions = (state.promotions || []).concat(p);
    return res.status(201).json({ success: true, data: p });
  }
  if (await Promotion.exists({ code: clean })) { res.status(409); throw new Error("This voucher code already exists"); }
  const p = await Promotion.create({ ...fields, expiresAt: expiry || undefined, maxUses: limit || undefined });
  res.status(201).json({ success: true, data: p });
});

exports.getComplaints = asyncHandler(async (req, res) => {
  if (!dbReady()) return res.json({ success: true, data: (state.complaints || []) });
  const list = await Complaint.find().sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

exports.updateComplaint = asyncHandler(async (req, res) => {
  const { status, resolution, assignedTo, escalated } = req.body || {};
  if (status !== undefined && !["open", "investigating", "resolved", "escalated"].includes(status)) { res.status(400); throw new Error("Invalid complaint status"); }
  if (!dbReady()) {
    const c = (state.complaints || []).find((x) => String(x._id) === String(req.params.id));
    if (!c) { res.status(404); throw new Error("Complaint not found"); }
    if (status) c.status = status;
    if (resolution !== undefined) c.resolution = resolution;
    if (assignedTo !== undefined) c.assignedTo = assignedTo;
    if (escalated !== undefined) c.escalated = escalated;
    return res.json({ success: true, data: c });
  }
  const c = await Complaint.findByIdAndUpdate(req.params.id, { status, resolution, assignedTo, escalated }, { new: true });
  if (!c) { res.status(404); throw new Error("Complaint not found"); }
  res.json({ success: true, data: c });
});

exports.getAllUsers = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    // Older offline data files can hold the same account twice; list each account once.
    const seen = new Set();
    const users = state.users.filter((u) => { const k = String(u._id); if (seen.has(k)) return false; seen.add(k); return true; });
    return res.json({ success: true, data: users.map(safeUser) });
  }
  const users = await User.find().select("-password").sort({ createdAt: -1 });
  res.json({ success: true, data: users });
});

exports.getAllRides = asyncHandler(async (req, res) => {
  // ?category=<key> limits the list to one vehicle category; ?category=none to rides without one.
  const category = String(req.query.category || "").trim().toLowerCase();
  const byCategory = (r) => !category || (category === "none" ? !r.vehicleCategory : r.vehicleCategory === category);
  if (!dbReady()) {
    const data = state.rides.filter(byCategory).map((r) => {
      const passenger = state.users.find((u) => String(u._id) === String(r.passenger?._id || r.passenger));
      const driver = state.users.find((u) => String(u._id) === String(r.driver?._id || r.driver));
      return {
        ...r,
        passenger: passenger ? safeUser(passenger) : r.passenger,
        driver: driver ? safeUser(driver) : r.driver || null,
      };
    });
    return res.json({ success: true, data: sanitizeRides(data, req.user) });
  }
  const filter = !category ? {} : category === "none" ? { vehicleCategory: mongoose.trusted({ $in: [null, ""] }) } : { vehicleCategory: category };
  const rides = await Ride.find(filter).populate("passenger driver", "name email phone role profileImage plateNumber vehicleModel isOnline lastLocation rating").sort({ createdAt: -1 });
  res.json({ success: true, data: rides });
});

const isProtectedAdmin = (u, reqUserId) =>
  u.role === "admin" || String(u._id) === String(reqUserId) || String(u.email || "").toLowerCase() === "info@arrivalstayandmove.com";

// A driver can be assigned or changed only before pickup: never on a trip that is under way,
// completed or cancelled (that would undo a finished, possibly paid, trip).
const ASSIGNABLE = ["requested", "assigned", "time_proposed", "accepted", "arrived"];
const refuseAssign = (res, ride) => {
  if (ASSIGNABLE.includes(ride.status)) return false;
  res.status(409);
  throw new Error(ride.status === "completed" ? "This trip is completed: its driver cannot be changed"
    : ride.status === "cancelled" ? "This trip is cancelled: its driver cannot be changed"
      : "This trip is under way: its driver cannot be changed now");
};

// The pickup time of an assignment is always the date and time the passenger requested
// ("YYYY-MM-DD HH:MM" for a later booking, "HH:MM" for now); a time sent by the admin app is ignored.
const requestedWhen = (ride) => String(ride.requestedTime || "").trim() || "now";

exports.assignRide = asyncHandler(async (req, res) => {
  const { driverId, plateNumber } = req.body || {};
  if (!driverId) { res.status(400); throw new Error("driverId is required"); }

  if (!dbReady()) {
    const ride = state.rides.find((r) => String(r._id) === String(req.params.id));
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    refuseAssign(res, ride);
    const scheduledTime = requestedWhen(ride);
    const driver = state.users.find((u) => String(u._id) === String(driverId) && u.role === "driver");
    if (!driver) { res.status(404); throw new Error("Driver not found"); }
    const fit = await checkCategoryEligibility(res, ride, driver._id);
    if (!fit) return;
    if (fit.vehicle) ride.vehicle = fit.vehicle._id;
const passengerId = ride.passenger?._id || ride.passenger;
    const passenger = state.users.find((u) => String(u._id) === String(passengerId));
    ride.driver = driver._id;
    ride.status = "assigned";
    ride.scheduledTime = scheduledTime;
    ride.assignedPlateNumber = plateNumber || fit.vehicle?.plateNumber || driver.plateNumber || "";
    ride.assignedByAdmin = true;
    ride.driverNote = `Assigned by admin for ${scheduledTime}`;
    if (!ride.statusHistory) ride.statusHistory = [];
    ride.statusHistory.push({ status: "assigned", at: new Date().toISOString(), by: "admin", note: `Assigned to ${driver.name}` });
    notify(passengerId, "Driver assigned", `Driver ${driver.name} (${ride.assignedPlateNumber || "plate pending"}) is assigned. Pickup time: ${scheduledTime}. Track driver location in My Rides.`, ride._id);
notify(driver._id, "New mission assigned", `Admin assigned you a ride for ${passenger?.name || "passenger"}. Pickup: ${ride.pickup?.address || "-"} -> ${ride.dropoff?.address || "-"}. Time: ${scheduledTime}.`, ride._id);
    await issueTripCode(ride, true);
    return res.json({ success: true, data: sanitizeRide(enrichFallbackRide(ride), req.user) });
  }

  const ride = await Ride.findById(req.params.id);
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  refuseAssign(res, ride);
  const scheduledTime = requestedWhen(ride);
  const driver = await User.findById(driverId);
  if (!driver || driver.role !== "driver") { res.status(404); throw new Error("Driver not found"); }
  const fit = await checkCategoryEligibility(res, ride, driver._id);
  if (!fit) return;
  if (fit.vehicle) ride.vehicle = fit.vehicle._id;
  ride.driver = driver._id;
  ride.status = "assigned";
  ride.scheduledTime = scheduledTime;
  ride.assignedPlateNumber = plateNumber || fit.vehicle?.plateNumber || driver.plateNumber || "";
  ride.assignedByAdmin = true;
  ride.driverNote = `Assigned by admin for ${scheduledTime}`;
  if (!ride.statusHistory) ride.statusHistory = [];
  ride.statusHistory.push({ status: "assigned", at: new Date(), by: "admin", note: `Assigned to ${driver.name}` });
  await ride.save();
  const populated = await Ride.findById(ride._id).populate("passenger driver", "name email phone role profileImage plateNumber vehicleModel isOnline lastLocation rating");
  notify(String(ride.passenger), "Driver assigned", `Driver ${driver.name} (${ride.assignedPlateNumber || "plate pending"}) is assigned. Pickup time: ${scheduledTime}. Track driver location in My Rides.`, ride._id);
  notify(String(driver._id), "New mission assigned", `Admin assigned you a ride. Pickup: ${ride.pickup?.address || "-"} -> ${ride.dropoff?.address || "-"}. Time: ${scheduledTime}.`, ride._id);
  await issueTripCode(ride, false);
  res.json({ success: true, data: populated });
});

exports.updateUserRole = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const u = state.users.find((x) => String(x._id) === String(req.params.id));
    if (!u) { res.status(404); throw new Error("User not found"); }
    if (isProtectedAdmin(u, req.user.id)) { res.status(403); throw new Error("Admin account cannot be changed"); }
    u.role = req.body.role;
    return res.json({ success: true, data: safeUser(u) });
  }
  const user = await User.findById(req.params.id);
  if (!user) { res.status(404); throw new Error("User not found"); }
  if (isProtectedAdmin(user, req.user.id)) { res.status(403); throw new Error("Admin account cannot be changed"); }
  user.role = req.body.role;
  await user.save();
  res.json({ success: true, data: safeUser(user) });
});

exports.updateUser = asyncHandler(async (req, res) => {
  const { name, email, phone, role } = req.body;
  if (!dbReady()) {
    const u = state.users.find((x) => String(x._id) === String(req.params.id));
    if (!u) { res.status(404); throw new Error("User not found"); }
    if (isProtectedAdmin(u, req.user.id)) { res.status(403); throw new Error("Admin account cannot be changed"); }
    if (email && state.users.some((x) => String(x._id) !== String(u._id) && String(x.email).toLowerCase() === String(email).toLowerCase())) {
      res.status(400);
      throw new Error("Email is already in use");
    }
    if (name !== undefined) u.name = name;
    if (email !== undefined) u.email = String(email).toLowerCase();
    if (phone !== undefined) u.phone = phone;
    if (role !== undefined) u.role = role;
    return res.json({ success: true, data: safeUser(u) });
  }
  const user = await User.findById(req.params.id);
  if (!user) { res.status(404); throw new Error("User not found"); }
  if (isProtectedAdmin(user, req.user.id)) { res.status(403); throw new Error("Admin account cannot be changed"); }
  if (email && email.toLowerCase() !== user.email.toLowerCase()) {
    const exists = await User.findOne({ email: email.toLowerCase() });
    if (exists) { res.status(400); throw new Error("Email is already in use"); }
    user.email = email.toLowerCase();
  }
  if (name !== undefined) user.name = name;
  if (phone !== undefined) user.phone = phone;
  if (role !== undefined) user.role = role;
  await user.save();
  res.json({ success: true, data: safeUser(user) });
});

exports.deleteUser = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const idx = state.users.findIndex((x) => String(x._id) === String(req.params.id));
    if (idx === -1) { res.status(404); throw new Error("User not found"); }
    if (isProtectedAdmin(state.users[idx], req.user.id)) { res.status(403); throw new Error("Admin account cannot be changed"); }
    const [removed] = state.users.splice(idx, 1);
    return res.json({ success: true, data: { id: removed._id } });
  }
  const user = await User.findById(req.params.id);
  if (!user) { res.status(404); throw new Error("User not found"); }
  if (isProtectedAdmin(user, req.user.id)) { res.status(403); throw new Error("Admin account cannot be changed"); }
  await User.deleteOne({ _id: user._id });
  res.json({ success: true, data: { id: String(user._id) } });
});

exports.cancelRideAdmin = asyncHandler(async (req, res) => {
  const { reason } = req.body || {};
  if (!dbReady()) {
    const ride = state.rides.find((r) => String(r._id) === String(req.params.id));
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    ride.status = "cancelled"; ride.cancelledBy = "admin"; if (reason) ride.cancellationReason = reason;
    return res.json({ success: true, data: sanitizeRide(ride, req.user) });
  }
  const ride = await Ride.findById(req.params.id);
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  ride.status = "cancelled"; ride.cancelledBy = "admin"; if (reason) ride.cancellationReason = reason;
  await ride.save();
  res.json({ success: true, data: ride });
});

exports.sendNotification = asyncHandler(async (req, res) => {
  const { userId, title, message, type, audience } = req.body || {};
  const cleanTitle = String(title || "").trim().slice(0, 120);
  const cleanMessage = String(message || "").trim().slice(0, 1000);
  if (!cleanTitle || !cleanMessage) { res.status(400); throw new Error("title and message are required"); }
  const roles = { passengers: ["passenger"], drivers: ["driver"], admins: ["admin"] }[audience] || ["passenger", "driver", "admin"];
  let recipients = [];
  if (userId) recipients = [String(userId)];
  else if (dbReady()) recipients = (await User.find({ role: mongoose.trusted({ $in: roles }) }).select("_id")).map((u) => String(u._id));
  else recipients = (state.users || []).filter((u) => roles.includes(u.role)).map((u) => String(u._id));
  recipients.forEach((uid) => notify(uid, cleanTitle, cleanMessage, null));
  res.json({ success: true, data: { recipients: recipients.length, type: type || "push" } });
});

exports.getAuditLogs = asyncHandler(async (req, res) => {
  if (!dbReady()) return res.json({ success: true, data: (state.rides || []).slice(0, 100).map((r) => ({ _id: r._id, status: r.status, by: r.statusHistory?.[0]?.by || "system", at: r.createdAt })) });
  const rides = await Ride.find().sort({ updatedAt: -1 }).limit(100).select("status statusHistory createdAt updatedAt");
  res.json({ success: true, data: rides });
});
