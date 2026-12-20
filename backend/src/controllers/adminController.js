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

const dbReady = () => mongoose.connection.readyState === 1;
const notify = (userId, title, message, rideId) => {
  if (!userId) return;
  state.notifications.unshift({ _id: makeId("ntf"), user: String(userId), title, message, ride: rideId ? String(rideId) : null, read: false, createdAt: new Date().toISOString() });
  state.notifications = state.notifications.slice(0, 100);
};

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
  const COMMISSION = 0.2;
  const enrich = (rides) => {
    const completed = rides.filter((r) => r.status === "completed");
    const revenue = completed.reduce((s, r) => s + Number(r.fare || 0), 0);
    const commission = Math.round(revenue * COMMISSION);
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
      driverEarnings: Math.round(revenue * (1 - COMMISSION)),
      platformCommissions: Math.round(revenue * COMMISSION),
      platformRevenue: Math.round(revenue * COMMISSION),
      pendingWithdrawals: pendingWithdrawals.reduce((s, w) => s + Number(w.amount || 0), 0),
      complaints: complaints.length,
      totalUsers: users.length,
      monthlyRevenue,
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
  const commission = Math.round(revenue * COMMISSION);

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
    recentRides: rides.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 50),
  }});
});

exports.getLiveDrivers = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const drivers = state.users.filter((u) => u.role === "driver").map((u) => ({ _id: u._id, name: u.name, isOnline: !!u.isOnline, isVerified: u.isVerified, lastLocation: u.lastLocation || null, plateNumber: u.plateNumber || "", vehicleModel: u.vehicleModel || "" }));
    return res.json({ success: true, data: drivers });
  }
  const drivers = await User.find({ role: "driver" }).select("name isOnline isVerified verificationStatus lastLocation plateNumber vehicleModel rating");
  res.json({ success: true, data: drivers });
});

exports.getAdminWithdrawals = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const list = (state.withdrawals || []).map((w) => ({ ...w, driverName: (state.users.find((u) => String(u._id) === String(w.driver)) || {}).name || "" }));
    return res.json({ success: true, data: list });
  }
  const list = await Withdrawal.find().sort({ createdAt: -1 }).populate("driver", "name phone");
  res.json({ success: true, data: list });
});

exports.approveWithdrawal = asyncHandler(async (req, res) => {
  const w = await Withdrawal.findById(req.params.id);
  if (!w) { res.status(404); throw new Error("Withdrawal not found"); }
  w.status = req.body?.status || "approved";
  await w.save();
  res.json({ success: true, data: w });
});

exports.getSettings = asyncHandler(async (req, res) => {
  let doc = await Setting.findOne({ key: "pricing" });
  if (!doc) {
    doc = await Setting.create({ key: "pricing", value: Setting.PRICING_DEFAULT });
  }
  res.json({ success: true, data: doc.value });
});

exports.updateSettings = asyncHandler(async (req, res) => {
  const value = req.body;
  if (!value) { res.status(400); throw new Error("Settings value is required"); }
  const doc = await Setting.findOneAndUpdate({ key: "pricing" }, { value }, { upsert: true, new: true });
  res.json({ success: true, data: doc.value });
});

exports.getPromotions = asyncHandler(async (req, res) => {
  if (!dbReady()) return res.json({ success: true, data: (state.promotions || []) });
  const list = await Promotion.find().sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

exports.createPromotion = asyncHandler(async (req, res) => {
  const { code, discountType, discountValue, expiresAt, maxUses, campaign, active } = req.body || {};
  if (!code) { res.status(400); throw new Error("Promo code is required"); }
  if (!dbReady()) {
    const p = { _id: makeId("prm"), code: String(code).toUpperCase(), discountType: discountType || "percent", discountValue: Number(discountValue || 0), expiresAt: expiresAt || null, maxUses: maxUses ? Number(maxUses) : null, uses: 0, active: active !== false, campaign: campaign || "" };
    state.promotions = (state.promotions || []).concat(p);
    return res.status(201).json({ success: true, data: p });
  }
  const p = await Promotion.create({ code: String(code).toUpperCase(), discountType: discountType || "percent", discountValue: Number(discountValue || 0), expiresAt: expiresAt || undefined, maxUses: maxUses ? Number(maxUses) : undefined, campaign: campaign || "", active: active !== false });
  res.status(201).json({ success: true, data: p });
});

exports.getComplaints = asyncHandler(async (req, res) => {
  if (!dbReady()) return res.json({ success: true, data: (state.complaints || []) });
  const list = await Complaint.find().sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

exports.updateComplaint = asyncHandler(async (req, res) => {
  const { status, resolution, assignedTo, escalated } = req.body || {};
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
  if (!dbReady()) return res.json({ success: true, data: state.users.map(safeUser) });
  const users = await User.find().select("-password").sort({ createdAt: -1 });
  res.json({ success: true, data: users });
});

exports.getAllRides = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const data = state.rides.map((r) => {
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
  const rides = await Ride.find().populate("passenger driver", "name email phone role profileImage plateNumber vehicleModel isOnline lastLocation rating").sort({ createdAt: -1 });
  res.json({ success: true, data: rides });
});

exports.getAllDrivers = asyncHandler(async (req, res) => {
  if (!dbReady()) return res.json({ success: true, data: state.users.filter((u) => u.role === "driver").map(safeUser) });
  const drivers = await User.find({ role: "driver" }).select("-password");
  res.json({ success: true, data: drivers });
});

const isProtectedAdmin = (u, reqUserId) =>
  u.role === "admin" || String(u._id) === String(reqUserId) || String(u.email || "").toLowerCase() === "info@arrivalstayandmove.com";

exports.assignRide = asyncHandler(async (req, res) => {
  const { driverId, scheduledTime, plateNumber } = req.body || {};
  if (!driverId) { res.status(400); throw new Error("driverId is required"); }
  if (!scheduledTime) { res.status(400); throw new Error("scheduledTime is required"); }

  if (!dbReady()) {
    const ride = state.rides.find((r) => String(r._id) === String(req.params.id));
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    const driver = state.users.find((u) => String(u._id) === String(driverId) && u.role === "driver");
    if (!driver) { res.status(404); throw new Error("Driver not found"); }
const passengerId = ride.passenger?._id || ride.passenger;
    const passenger = state.users.find((u) => String(u._id) === String(passengerId));
    ride.driver = driver._id;
    ride.status = "assigned";
    ride.scheduledTime = scheduledTime;
    ride.assignedPlateNumber = plateNumber || driver.plateNumber || "";
    ride.assignedByAdmin = true;
    ride.driverNote = `Assigned by admin for ${scheduledTime}`;
    if (!ride.statusHistory) ride.statusHistory = [];
    ride.statusHistory.push({ status: "assigned", at: new Date().toISOString(), by: "admin", note: `Assigned to ${driver.name}` });
    notify(passengerId, "Driver assigned", `Driver ${driver.name} (${ride.assignedPlateNumber || "plate pending"}) is assigned. Pickup time: ${scheduledTime}. Track driver location in My Rides.`, ride._id);
notify(driver._id, "New mission assigned", `Admin assigned you a ride for ${passenger?.name || "passenger"}. Pickup: ${ride.pickup?.address || "-"} -> ${ride.dropoff?.address || "-"}. Time: ${scheduledTime}.`, ride._id);
    return res.json({ success: true, data: sanitizeRide(enrichFallbackRide(ride), req.user) });
  }

  const ride = await Ride.findById(req.params.id);
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  const driver = await User.findById(driverId);
  if (!driver || driver.role !== "driver") { res.status(404); throw new Error("Driver not found"); }
  ride.driver = driver._id;
  ride.status = "assigned";
  ride.scheduledTime = scheduledTime;
  ride.assignedPlateNumber = plateNumber || driver.plateNumber || "";
  ride.assignedByAdmin = true;
  ride.driverNote = `Assigned by admin for ${scheduledTime}`;
  if (!ride.statusHistory) ride.statusHistory = [];
  ride.statusHistory.push({ status: "assigned", at: new Date(), by: "admin", note: `Assigned to ${driver.name}` });
  await ride.save();
  const populated = await Ride.findById(ride._id).populate("passenger driver", "name email phone role profileImage plateNumber vehicleModel isOnline lastLocation rating");
  notify(String(ride.passenger), "Driver assigned", `Driver ${driver.name} (${ride.assignedPlateNumber || "plate pending"}) is assigned. Pickup time: ${scheduledTime}. Track driver location in My Rides.`, ride._id);
  notify(String(driver._id), "New mission assigned", `Admin assigned you a ride. Pickup: ${ride.pickup?.address || "-"} -> ${ride.dropoff?.address || "-"}. Time: ${scheduledTime}.`, ride._id);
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
  const { userId, title, message, type } = req.body || {};
  if (!title || !message) { res.status(400); throw new Error("title and message are required"); }
  const recipients = [];
  if (userId) recipients.push(String(userId));
  else (state.users || []).forEach((u) => recipients.push(String(u._id)));
  recipients.forEach((uid) => notify(uid, title, message, null));
  res.json({ success: true, data: { recipients: recipients.length, type: type || "push" } });
});

exports.getAuditLogs = asyncHandler(async (req, res) => {
  if (!dbReady()) return res.json({ success: true, data: (state.rides || []).slice(0, 100).map((r) => ({ _id: r._id, status: r.status, by: r.statusHistory?.[0]?.by || "system", at: r.createdAt })) });
  const rides = await Ride.find().sort({ updatedAt: -1 }).limit(100).select("status statusHistory createdAt updatedAt");
  res.json({ success: true, data: rides });
});

exports.approveDriver = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const u = state.users.find((x) => String(x._id) === String(req.params.id));
    if (!u || u.role !== "driver") { res.status(404); throw new Error("Driver not found"); }
    u.isVerified = true; u.verificationStatus = "approved"; u.rejectionReason = undefined;
    return res.json({ success: true, data: { verificationStatus: "approved" }, source: "fallback" });
  }
  const driver = await Driver.findOne({ user: req.params.id });
  if (!driver) { res.status(404); throw new Error("Driver not found"); }
  driver.isVerified = true; driver.verificationStatus = "approved"; driver.rejectionReason = undefined;
  await driver.save();
  const user = await User.findById(req.params.id);
  if (user) { user.isVerified = true; user.verificationStatus = "approved"; await user.save(); }
  res.json({ success: true, data: { verificationStatus: "approved" } });
});

exports.rejectDriver = asyncHandler(async (req, res) => {
  const { reason } = req.body || {};
  if (!reason) { res.status(400); throw new Error("Rejection reason is required"); }
  if (!dbReady()) {
    const u = state.users.find((x) => String(x._id) === String(req.params.id));
    if (!u || u.role !== "driver") { res.status(404); throw new Error("Driver not found"); }
    u.isVerified = false; u.verificationStatus = "rejected"; u.rejectionReason = reason;
    return res.json({ success: true, data: { verificationStatus: "rejected", rejectionReason: reason }, source: "fallback" });
  }
  const driver = await Driver.findOne({ user: req.params.id });
  if (!driver) { res.status(404); throw new Error("Driver not found"); }
  driver.isVerified = false; driver.verificationStatus = "rejected"; driver.rejectionReason = reason;
  await driver.save();
  const user = await User.findById(req.params.id);
  if (user) { user.isVerified = false; user.verificationStatus = "rejected"; user.rejectionReason = reason; await user.save(); }
  res.json({ success: true, data: { verificationStatus: "rejected", rejectionReason: reason } });
});
