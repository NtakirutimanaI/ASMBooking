const mongoose = require("mongoose");
const Ride = require("../models/Ride");
const User = require("../models/User");
const Driver = require("../models/Driver");
const { state, makeId } = require("./fallbackStore");
const VC = require("./vehicleCategories");

const dbReady = () => mongoose.connection.readyState === 1;
const COMMISSION = 0.2;
const PRICE_PER_KM = 2100;
const DEFAULT_RADIUS_KM = 25;

const toCoordArray = (loc) => {
  if (!loc) return null;
  if (Array.isArray(loc.coordinates) && loc.coordinates.length >= 2) return [Number(loc.coordinates[0]), Number(loc.coordinates[1])];
  if (loc.latitude != null && loc.longitude != null) return [Number(loc.longitude), Number(loc.latitude)];
  return null;
};

const haversineKm = (a, b) => {
  const c1 = toCoordArray(a);
  const c2 = toCoordArray(b);
  if (!c1 || !c2) return null;
  const R = 6371;
  const lat1 = (c1[1] * Math.PI) / 180;
  const lat2 = (c2[1] * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLng = ((c2[0] - c1[0]) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

const isVerified = (u) => u.isVerified === true || u.verificationStatus === "approved";

// Saved notification (database or offline file), also pushed live to the user's apps.
const pushNotification = (userId, title, message, rideId) => require("./notify").notifyUser(userId, title, message, rideId);

const toDriverCard = (u) => ({
  _id: String(u._id),
  name: u.name,
  phone: u.phone,
  plateNumber: u.plateNumber || "",
  vehicleModel: u.vehicleModel || "",
  isOnline: !!u.isOnline,
  rating: u.rating || 0,
  verificationStatus: u.verificationStatus || (isVerified(u) ? "approved" : "pending"),
  lastLocation: u.lastLocation || null,
});

const findAvailableDriver = async ({ pickup, vehicleCategory, vehicleCategoryId, passengers, excludeDriverId, maxDistanceKm = DEFAULT_RADIUS_KM } = {}) => {
  // Bookings with a vehicle category are matched only to drivers eligible for that category.
  if (vehicleCategory) {
    const category = await VC.getCategory(vehicleCategoryId || vehicleCategory);
    if (category) return VC.findDriverForCategory({ pickup, category, passengers: Number(passengers) || 1, excludeDriverId, maxDistanceKm });
  }
  if (dbReady()) {
    let docs = [];
    try { docs = await Driver.find({ isVerified: true }).populate("user", "name phone profileImage plateNumber vehicleModel rating isOnline lastLocation"); } catch (e) { docs = []; }
    let best = null;
    let bestDist = Infinity;
    for (const d of docs) {
      const uid = String(d.user?._id || d._id);
      if (excludeDriverId && String(excludeDriverId) === uid) continue;
      if (!(d.isOnline || d.user?.isOnline)) continue;
      const cats = d.serviceCategories || [];
      if (vehicleCategory && !cats.includes(vehicleCategory) && !cats.includes("car")) continue;
      // Drivers report their position on the user account; the profile location is the older field.
      const userLoc = toCoordArray(d.user?.lastLocation);
      const loc = userLoc && (userLoc[0] || userLoc[1]) ? d.user.lastLocation : d.currentLocation;
      const dist = haversineKm(pickup, loc);
      if (dist == null || dist > maxDistanceKm) continue;
      if (dist < bestDist) { bestDist = dist; best = { _id: uid, name: d.user?.name, phone: d.user?.phone, plateNumber: d.vehicleNumber || "", vehicleModel: d.vehicleModel || "", isOnline: true, rating: d.user?.rating || d.rating || 0, verificationStatus: "approved", lastLocation: loc || null }; }
    }
    if (best) return best;
    return null;
  }
  const cands = state.users.filter((u) => u.role === "driver" && u.isOnline && isVerified(u) && String(u._id) !== String(excludeDriverId || ""));
  let best = null;
  let bestDist = Infinity;
  for (const u of cands) {
    const cats = u.serviceCategories || (u.vehicleModel ? ["car"] : []);
    if (vehicleCategory && !cats.includes(vehicleCategory) && !cats.includes("car")) continue;
    const dist = haversineKm(pickup, u.lastLocation);
    if (dist == null) continue;
    if (dist <= maxDistanceKm && dist < bestDist) { bestDist = dist; best = toDriverCard(u); }
  }
  if (best) return best;
  const any = cands.find((u) => !u.lastLocation);
  return any ? toDriverCard(any) : null;
};

// Trip fare from the prices saved with the booking (vehicle category snapshot); bookings made
// without a category keep the original distance x PRICE_PER_KM rule.
const fareForRide = (ride) => {
  // Priced by the pricing engine: the confirmed fare stays as agreed.
  if (ride.pricing && ride.pricing.confirmedFare != null) return Number(ride.pricing.confirmedFare);
  const km = Number(ride.distance) || 0;
  const snap = ride.categorySnapshot;
  if (snap && snap.pricePerKm !== undefined && snap.pricePerKm !== null) return VC.fareFor(snap, km, ride.duration) || 0;
  return Math.round(km * PRICE_PER_KM);
};

// Puts the matched driver's registered vehicle (if any) on the ride.
const applyMatchedVehicle = (ride, driver) => {
  if (driver?.vehicleId) { ride.vehicle = String(driver.vehicleId); ride.assignedPlateNumber = driver.plateNumber || ride.assignedPlateNumber; }
};

const matchArgs = (ride, extra = {}) => ({ pickup: ride.pickup, vehicleCategory: ride.vehicleCategory, vehicleCategoryId: ride.vehicleCategoryId, passengers: ride.passengers, ...extra });

const computeFinalFare = (ride) => {
  const calculated = fareForRide(ride);
  if (ride.priceOnConfirmation) {
    return calculated;
  }
  return Number(ride.fare || calculated);
};

const enrichFallbackRide = (ride) => {
  const copy = { ...ride, statusHistory: ride.statusHistory ? [...ride.statusHistory] : [] };
  const pid = ride.passenger?._id || ride.passenger;
  const did = ride.driver?._id || ride.driver;
  const p = state.users.find((u) => String(u._id) === String(pid));
  const d = state.users.find((u) => String(u._id) === String(did));
  if (p) copy.passenger = { _id: p._id, name: p.name, phone: p.phone, email: p.email, profileImage: p.profileImage || "", role: p.role, allowDriverCalls: p.allowDriverCalls !== false };
  if (d) copy.driver = { ...toDriverCard(d), vehicleType: d.vehicleType || "", serviceCategories: d.serviceCategories || ["car"] };
  return copy;
};

const autoAssign = async (ride, isFallback) => {
  const driver = await findAvailableDriver(matchArgs(ride));
  if (!driver) return { assigned: false, driver: null };
  if (!ride.priceOnConfirmation) ride.fare = fareForRide(ride);
  applyMatchedVehicle(ride, driver);
  if (isFallback) {
    ride.driver = driver._id;
    ride.status = "assigned";
    ride.assignedByAdmin = false;
    ride.statusHistory = ride.statusHistory || [];
    ride.statusHistory.push({ status: "assigned", at: new Date().toISOString(), by: "system", note: `Auto-matched to ${driver.name}` });
  } else {
    ride.driver = driver._id;
    ride.status = "assigned";
    ride.assignedByAdmin = false;
    ride.statusHistory.push({ status: "assigned", at: new Date(), by: "system", note: `Auto-matched to ${driver.name}` });
    await ride.save();
  }
  pushNotification(driver._id, "New ride request", `New ride: ${ride.pickup?.address || "-"} -> ${ride.dropoff?.address || "-"}. Accept to start.`, ride._id);
  pushNotification(ride.passenger?._id || ride.passenger, "Driver matched", `Driver ${driver.name} is being assigned to your ride.`, ride._id);
  return { assigned: true, driver };
};

// Driver's share of a fare: parking is paid back in full (the driver paid it), the rest after commission.
const driverShare = (fare, parking = 0) => Math.round((Math.max(0, fare - parking)) * (1 - COMMISSION) + parking);

// Ends the fare: the agreed price plus waiting and parking (utils/tripCharges.js).
const finalizeRide = async (ride, isFallback) => {
  const calculated = fareForRide(ride);
  let base;
  if (ride.pricing && ride.pricing.confirmedFare != null && !ride.priceOnConfirmation) base = Number(ride.pricing.confirmedFare);
  else if (!ride.priceOnConfirmation && ride.fare && ride.fare > 0) base = Number(ride.fare);
  else base = calculated;

  const now = isFallback ? new Date().toISOString() : new Date();
  // A stop still open when the trip ends is closed now.
  (ride.waitStops || []).forEach((st) => { if (!st.endedAt) st.endedAt = now; });
  const TC = require("./tripCharges");
  const policy = await TC.policyOf(ride);
  if (!ride.chargePolicy) ride.chargePolicy = policy;
  const charges = TC.computeWith(policy, ride);
  const extras = { ...charges, at: new Date().toISOString() };
  ride.baseFare = base;
  ride.extraCharges = extras;
  ride.fare = base + charges.total;
  if (ride.pricing && ride.pricing.confirmedFare != null) {
    ride.pricing = { ...ride.pricing, final: {
      waitingMinutes: charges.pickupWaiting.minutes, chargedWaitingMinutes: charges.pickupWaiting.chargedMinutes, waitingFee: charges.pickupWaiting.fee,
      stopWaitingFee: charges.stopWaiting.fee, parkingFee: charges.parking.fee, total: ride.fare, at: extras.at,
    } };
  }
  if (typeof ride.markModified === "function") ["pricing", "extraCharges", "chargePolicy"].forEach((k) => ride.markModified(k));

  // Paid before the extra charges were known: keep that payment and ask for the difference.
  let balance = 0;
  if (ride.paymentStatus === "paid" && charges.total > 0) {
    const paid = Number(ride.amountPaid || 0) + Number(ride.discount || 0);
    balance = ride.fare - paid;
    if (balance > 0) {
      ride.prepaid = { amount: Number(ride.amountPaid || 0), discount: Number(ride.discount || 0), method: ride.paymentMethod, reference: ride.paymentReference || "", voucherCode: ride.voucherCode || "", paidAt: ride.paidAt || null };
      ride.paymentStatus = "pending";
    } else balance = 0;
  }
  if (!ride.paymentStatus) ride.paymentStatus = "pending";

  const driverId = ride.driver?._id || ride.driver;
  const share = driverShare(ride.fare, charges.parking.fee);
  if (driverId) {
    if (isFallback) {
      const d = state.users.find((u) => String(u._id) === String(driverId));
      if (d) { d.totalRides = (d.totalRides || 0) + 1; d.earnings = (d.earnings || 0) + share; }
    } else {
      try { await Driver.updateOne({ user: driverId }, { $inc: { totalRides: 1, earnings: share } }); } catch (e) {}
    }
  }
  if (!isFallback) await ride.save();
  const rwf = (n) => `${Math.round(n).toLocaleString()} RWF`;
  const parts = [];
  if (charges.pickupWaiting.fee) parts.push(`waiting at pickup ${charges.pickupWaiting.chargedMinutes} min: ${rwf(charges.pickupWaiting.fee)}`);
  if (charges.stopWaiting.fee) parts.push(`waiting at stops ${charges.stopWaiting.chargedMinutes} min: ${rwf(charges.stopWaiting.fee)}`);
  if (charges.parking.fee) parts.push(`parking: ${rwf(charges.parking.fee)}`);
  const detail = parts.length ? ` Trip ${rwf(base)} + ${parts.join(", ")}.` : "";
  const passengerId = ride.passenger?._id || ride.passenger;
  if (balance > 0) pushNotification(passengerId, "Trip completed: amount to pay", `Your trip is completed. Total ${rwf(ride.fare)}.${detail} You already paid ${rwf(ride.fare - balance)}; please pay the remaining ${rwf(balance)}.`, ride._id);
  else pushNotification(passengerId, "Trip completed", `Your trip is completed. Fare: ${rwf(ride.fare)}.${detail}${ride.paymentStatus === "paid" ? "" : " Please confirm payment."}`, ride._id);
  return ride.fare;
};

const recomputeDriverStatsFallback = (userId) => {
  const d = state.users.find((u) => String(u._id) === String(userId));
  if (!d) return;
  const ratings = (state.ratings || []).filter((r) => String(r.toUser) === String(userId));
  d.rating = ratings.length ? Number((ratings.reduce((s, r) => s + r.stars, 0) / ratings.length).toFixed(2)) : 0;
  d.totalRides = (state.rides || []).filter((r) => String(r.driver?._id || r.driver) === String(userId) && r.status === "completed").length;
};

const reassignOrCancel = async ({ rideId, rejectingDriverId, reason, byRole = "driver", expectedDriverId } = {}) => {
  const rejectable = ["requested", "assigned", "time_proposed"];
  if (dbReady()) {
    const ride = await Ride.findById(rideId);
    if (!ride) return { ride: null, error: "Ride not found", status: 404 };
    if (expectedDriverId && String(ride.driver?._id || ride.driver) !== String(expectedDriverId)) return { ride: null, error: "Not your assigned ride", status: 403 };
    if (!rejectable.includes(ride.status)) return { ride: null, error: "Ride cannot be rejected in current status", status: 400 };
    const alt = await findAvailableDriver(matchArgs(ride, { excludeDriverId: rejectingDriverId }));
    if (alt) {
      ride.driver = alt._id;
      applyMatchedVehicle(ride, alt);
      ride.status = "assigned";
      ride.assignedByAdmin = false;
      ride.statusHistory.push({ status: "assigned", at: new Date(), by: "system", note: `Reassigned to ${alt.name} after rejection` });
      await ride.save();
      pushNotification(alt._id, "New ride assigned", `Reassigned ride: ${ride.pickup?.address} -> ${ride.dropoff?.address}`, ride._id);
      pushNotification(String(ride.passenger), "Driver reassigned", `Another driver (${alt.name}) is on the way.`, ride._id);
      return { ride: await Ride.findById(ride._id).populate("passenger driver", "name phone allowDriverCalls"), reassigned: true };
    }
    ride.status = "cancelled";
    ride.cancelledBy = byRole;
    ride.cancellationReason = reason;
    ride.statusHistory.push({ status: "cancelled", at: new Date(), by: byRole, note: reason });
    await ride.save();
    pushNotification(String(ride.passenger), "Ride cancelled", `No driver available: ${reason}`, ride._id);
    return { ride, reassigned: false };
  }
  const ride = state.rides.find((r) => String(r._id) === String(rideId));
  if (!ride) return { ride: null, error: "Ride not found", status: 404 };
  if (expectedDriverId && String(ride.driver?._id || ride.driver) !== String(expectedDriverId)) return { ride: null, error: "Not your assigned ride", status: 403 };
  if (!rejectable.includes(ride.status)) return { ride: null, error: "Ride cannot be rejected in current status", status: 400 };
  const alt = await findAvailableDriver(matchArgs(ride, { excludeDriverId: rejectingDriverId }));
  if (alt) {
    ride.driver = alt._id;
    applyMatchedVehicle(ride, alt);
    ride.status = "assigned";
    ride.assignedByAdmin = false;
    ride.statusHistory = ride.statusHistory || [];
    ride.statusHistory.push({ status: "assigned", at: new Date().toISOString(), by: "system", note: `Reassigned to ${alt.name} after rejection` });
    pushNotification(alt._id, "New ride assigned", `Reassigned ride: ${ride.pickup?.address} -> ${ride.dropoff?.address}`, ride._id);
    pushNotification(ride.passenger?._id || ride.passenger, "Driver reassigned", `Another driver (${alt.name}) is on the way.`, ride._id);
    return { ride: enrichFallbackRide(ride), reassigned: true };
  }
  ride.status = "cancelled";
  ride.cancelledBy = byRole;
  ride.cancellationReason = reason;
  ride.statusHistory = ride.statusHistory || [];
  ride.statusHistory.push({ status: "cancelled", at: new Date().toISOString(), by: byRole, note: reason });
  pushNotification(ride.passenger?._id || ride.passenger, "Ride cancelled", `No driver available: ${reason}`, ride._id);
  return { ride: enrichFallbackRide(ride), reassigned: false };
};

// ---- Access control helpers -------------------------------------------------

const idOf = (v) => (v && typeof v === "object" ? String(v._id || "") : v ? String(v) : "");
const passengerIdOf = (ride) => idOf(ride?.passenger);
const driverIdOf = (ride) => idOf(ride?.driver);

const isRidePassenger = (user, ride) => !!user && passengerIdOf(ride) === String(user.id);
const isRideDriver = (user, ride) => !!user && !!driverIdOf(ride) && driverIdOf(ride) === String(user.id);
const canViewRide = (user, ride) => !!user && (user.role === "admin" || isRidePassenger(user, ride) || isRideDriver(user, ride));

// The trip code is shown only to the ride's passenger, and only while it is useful.
const OTP_VISIBLE_STATUSES = ["accepted", "arrived", "picked_up"];

// Returns a plain copy of a ride that is safe to send to `viewer`.
const sanitizeRide = (ride, viewer) => {
  if (!ride) return ride;
  const plain = typeof ride.toObject === "function" ? ride.toObject() : { ...ride };
  const showOtp = viewer && isRidePassenger(viewer, plain) && OTP_VISIBLE_STATUSES.includes(plain.status);
  if (!showOtp) delete plain.otp;
  // "Allow drivers to call me" off: only the passenger and administrators see the number.
  if (plain.passenger && typeof plain.passenger === "object") {
    const pass = { ...plain.passenger };
    const own = viewer && (viewer.role === "admin" || isRidePassenger(viewer, plain));
    if (pass.allowDriverCalls === false && !own) { delete pass.phone; pass.phoneHidden = true; }
    delete pass.allowDriverCalls;
    plain.passenger = pass;
  }
  // Parking receipts are private files: lists say only whether one exists (GET /rides/:id/charges links them).
  if (Array.isArray(plain.parkingFees)) plain.parkingFees = plain.parkingFees.map((e) => { const { receipt, ...rest } = e; return { ...rest, hasReceipt: !!receipt }; });
  // Waiting and parking so far, for the clocks in the apps while the trip runs.
  if (plain.chargePolicy && ["accepted", "arrived", "picked_up", "in_progress"].includes(plain.status)) {
    try { plain.liveCharges = require("./tripCharges").computeWith(plain.chargePolicy, plain); } catch { /* never block the ride */ }
  }
  return plain;
};
const sanitizeRides = (rides, viewer) => (rides || []).map((r) => sanitizeRide(r, viewer));

module.exports = {
  idOf, passengerIdOf, driverIdOf, isRidePassenger, isRideDriver, canViewRide,
  OTP_VISIBLE_STATUSES, sanitizeRide, sanitizeRides,
  dbReady, COMMISSION, PRICE_PER_KM, DEFAULT_RADIUS_KM,
  toCoordArray, haversineKm, isVerified, pushNotification, toDriverCard,
  findAvailableDriver, computeFinalFare, fareForRide, enrichFallbackRide, autoAssign,
  finalizeRide, recomputeDriverStatsFallback, reassignOrCancel, driverShare,
};
