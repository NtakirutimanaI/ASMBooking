const mongoose = require("mongoose");
const Ride = require("../models/Ride");
const User = require("../models/User");
const Driver = require("../models/Driver");
const { state, makeId } = require("./fallbackStore");
const VC = require("./vehicleCategories");

const dbReady = () => mongoose.connection.readyState === 1;
// The platform share (fare split, set by administrators): see utils/money.js.
const COMMISSION = 0.2; // fallback only; driverShare uses the current rate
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
  profileImage: u.profileImage || u.documents?.profileImage || "",
  plateNumber: u.plateNumber || "",
  vehicleModel: u.vehicleModel || "",
  isOnline: !!u.isOnline,
  rating: u.rating || 0,
  verificationStatus: u.verificationStatus || (isVerified(u) ? "approved" : "pending"),
  lastLocation: u.lastLocation || null,
});

const findAvailableDriver = async ({ pickup, vehicleCategory, vehicleCategoryId, passengers, excludeDriverId, passengerId, maxDistanceKm = DEFAULT_RADIUS_KM } = {}) => {
  // Bookings with a vehicle category are matched only to drivers eligible for that category.
  if (vehicleCategory) {
    const category = await VC.getCategory(vehicleCategoryId || vehicleCategory);
    if (category) return VC.findDriverForCategory({ pickup, category, passengers: Number(passengers) || 1, excludeDriverId, passengerId, maxDistanceKm });
  }
  if (dbReady()) {
    let docs = [];
    try { docs = await Driver.find({ isVerified: true }).populate("user", "name phone profileImage plateNumber vehicleModel rating isOnline lastLocation"); } catch (e) { docs = []; }
    let best = null;
    let bestDist = Infinity;
    const excluded = new Set([].concat(excludeDriverId || []).filter(Boolean).map(String));
    for (const d of docs) {
      const uid = String(d.user?._id || d._id);
      if (excluded.has(uid)) continue;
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
  const skip = new Set([].concat(excludeDriverId || []).filter(Boolean).map(String));
  const cands = state.users.filter((u) => u.role === "driver" && u.isOnline && isVerified(u) && !skip.has(String(u._id)));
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

const matchArgs = (ride, extra = {}) => ({ pickup: ride.pickup, vehicleCategory: ride.vehicleCategory, vehicleCategoryId: ride.vehicleCategoryId, passengers: ride.passengers, passengerId: String(ride.passenger?._id || ride.passenger || ""), excludeDriverId: [...(ride.skippedDrivers || [])], ...extra });

// How long a matched driver has to accept: ACCEPT_MINUTES, plus the rest of their current trip
// when they are finishing one. The sweeper passes the ride on after that (utils/rideSweeper.js).
const ACCEPT_MINUTES = 3;
const setAcceptBy = (ride, driver) => {
  const mins = ACCEPT_MINUTES + (Number(driver?.endingSoonMinutes) || 0);
  ride.acceptBy = new Date(Date.now() + mins * 60000);
  if (!(ride instanceof mongoose.Model)) ride.acceptBy = ride.acceptBy.toISOString();
  ride.adminAlertedAt = undefined;
};
// Remembers a driver who declined or did not answer, so the ride is not offered to them again.
const skipDriver = (ride, driverId) => {
  if (!driverId) return;
  const list = [...(ride.skippedDrivers || [])].map(String);
  if (!list.includes(String(driverId))) list.push(String(driverId));
  ride.skippedDrivers = list;
};

// Why the system chose this driver, for the trip history and the administrators.
const matchNote = (driver, verb = "Auto-matched to") => `${verb} ${driver.name}${driver.favourite ? " (a driver the passenger rated highly)" : ""}${driver.endingSoonMinutes ? ` (finishing a nearby trip in about ${driver.endingSoonMinutes} min)` : ""}`;
// The driver and passenger messages for a new match.
const announceMatch = (ride, driver, { reassigned = false } = {}) => {
  const route = `${ride.pickup?.address || "-"} -> ${ride.dropoff?.address || "-"}`;
  const passengerId = ride.passenger?._id || ride.passenger;
  if (driver.endingSoonMinutes) {
    pushNotification(driver._id, "Next ride after this trip", `Your next ride, right after the current trip: ${route}. Accept it when you are ready.`, ride._id);
    pushNotification(passengerId, reassigned ? "Driver reassigned" : "Driver matched", `${driver.name} will come for you right after finishing a nearby trip (about ${driver.endingSoonMinutes} min).`, ride._id);
    return;
  }
  if (reassigned) {
    pushNotification(driver._id, "New ride assigned", `Reassigned ride: ${route}`, ride._id);
    pushNotification(passengerId, "Driver reassigned", `Another driver (${driver.name}) is on the way.`, ride._id);
    return;
  }
  pushNotification(driver._id, "New ride request", `New ride: ${route}. Accept to start.`, ride._id);
  pushNotification(passengerId, "Driver matched", `Driver ${driver.name} is being assigned to your ride.`, ride._id);
};

// Tells every administrator that a booking is waiting for them to assign a driver.
const notifyAdminsToAssign = async (ride, isFallback, why) => {
  const ref = String(ride._id || "").slice(-6).toUpperCase();
  const admins = isFallback ? state.users.filter((u) => u.role === "admin") : await User.find({ role: "admin" }).select("_id").lean();
  admins.forEach((a) => pushNotification(a._id, "Ride needs a driver", `Trip #${ref} (${ride.pickup?.address || "-"} -> ${ride.dropoff?.address || "-"}): ${why} Please assign a driver.`, ride._id));
};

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

// The passenger's trip code (security code): created once a driver is assigned, sent to the
// passenger and the administrators. The passenger gives it to the driver, who needs it to start
// the trip. It stays the same if the trip is reassigned to another driver.
const issueTripCode = async (ride, isFallback) => {
  let code = ride.otp;
  if (!code && !isFallback && ride._id) code = (await Ride.findById(ride._id).select("+otp").lean())?.otp;
  if (code) { ride.otp = code; return code; }
  code = String(require("crypto").randomInt(100000, 1000000));
  ride.otp = code;
  if (!isFallback) await Ride.updateOne({ _id: ride._id }, { otp: code });
  const ref = String(ride._id || "").slice(-6).toUpperCase();
  const passengerId = ride.passenger?._id || ride.passenger;
  pushNotification(passengerId, "Your trip code", `Your trip code is ${code}. Give it to your driver when you get in the car: the trip cannot start without it. Keep it private.`, ride._id);
  const admins = isFallback ? state.users.filter((u) => u.role === "admin") : await User.find({ role: "admin" }).select("_id").lean();
  admins.forEach((a) => pushNotification(a._id, "Trip code issued", `Trip #${ref}: the passenger's trip code is ${code}.`, ride._id));
  return code;
};

// The system picks a driver only while administrators have automatic assignment on (Settings).
const { isAutoAssignOn } = require("./assignmentSettings");
// Why nobody else was picked: told to the administrators.
const noOtherNote = async () => ((await isAutoAssignOn()) ? " and no other driver is available" : "; manual assignment is on, so please assign a driver");
const autoMatch = async (ride) => ((await isAutoAssignOn()) ? findAvailableDriver(matchArgs(ride)) : null);

const autoAssign = async (ride, isFallback) => {
  if (!(await isAutoAssignOn())) return { assigned: false, driver: null, manual: true };
  const driver = await findAvailableDriver(matchArgs(ride));
  if (!driver) return { assigned: false, driver: null };
  if (!ride.priceOnConfirmation) ride.fare = fareForRide(ride);
  applyMatchedVehicle(ride, driver);
  setAcceptBy(ride, driver);
  if (isFallback) {
    ride.driver = driver._id;
    ride.status = "assigned";
    ride.assignedByAdmin = false;
    ride.statusHistory = ride.statusHistory || [];
    ride.statusHistory.push({ status: "assigned", at: new Date().toISOString(), by: "system", note: matchNote(driver) });
  } else {
    ride.driver = driver._id;
    ride.status = "assigned";
    ride.assignedByAdmin = false;
    ride.statusHistory.push({ status: "assigned", at: new Date(), by: "system", note: matchNote(driver) });
    await ride.save();
  }
  announceMatch(ride, driver);
  await issueTripCode(ride, isFallback);
  return { assigned: true, driver };
};

// Driver's share of a fare: parking is paid back in full (the driver paid it), the rest after commission.
const driverShare = (fare, parking = 0) => Math.round((Math.max(0, fare - parking)) * (1 - require("./money").commissionRate()) + parking);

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
  const rwf = (n) => `${Math.round(n).toLocaleString("en-US")} RWF`;
  const parts = [];
  if (charges.pickupWaiting.fee) parts.push(`waiting at pickup ${charges.pickupWaiting.chargedMinutes} min: ${rwf(charges.pickupWaiting.fee)}`);
  if (charges.stopWaiting.fee) parts.push(`waiting at stops ${charges.stopWaiting.chargedMinutes} min: ${rwf(charges.stopWaiting.fee)}`);
  if (charges.parking.fee) parts.push(`parking: ${rwf(charges.parking.fee)}`);
  const detail = parts.length ? ` Trip ${rwf(base)} + ${parts.join(", ")}.` : "";
  const passengerId = ride.passenger?._id || ride.passenger;
  // Two separate messages: the trip itself, then what there is to pay.
  pushNotification(passengerId, "Trip completed", `You have arrived. Your trip is completed. Total fare: ${rwf(ride.fare)}.${detail}`, ride._id);
  if (balance > 0) pushNotification(passengerId, "Payment due", `You already paid ${rwf(ride.fare - balance)}. Please pay the remaining ${rwf(balance)}.`, ride._id);
  else if (ride.paymentStatus !== "paid") pushNotification(passengerId, "Payment due", `Please pay ${rwf(ride.fare)} for your trip: wallet, MTN MoMo, Airtel Money or cash to the driver.`, ride._id);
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
    skipDriver(ride, rejectingDriverId);
    const alt = await autoMatch(ride);
    if (alt) {
      ride.driver = alt._id;
      applyMatchedVehicle(ride, alt);
      setAcceptBy(ride, alt);
      ride.status = "assigned";
      ride.assignedByAdmin = false;
      ride.statusHistory.push({ status: "assigned", at: new Date(), by: "system", note: `${matchNote(alt, "Reassigned to")} after rejection` });
      await ride.save();
      announceMatch(ride, alt, { reassigned: true });
      await issueTripCode(ride, false);
      return { ride: await Ride.findById(ride._id).populate("passenger driver", "name phone allowDriverCalls"), reassigned: true };
    }
    // Nobody else can take it: back to the administrators to assign by hand (not cancelled).
    ride.driver = null;
    ride.assignedByAdmin = false;
    ride.status = "requested";
    ride.statusHistory.push({ status: "requested", at: new Date(), by: byRole, note: `Driver declined: ${reason}. Waiting for an administrator to assign a driver.` });
    await ride.save();
    pushNotification(String(ride.passenger), "Finding another driver", "Your driver could not take this ride. We are finding you another driver.", ride._id);
    ride.adminAlertedAt = new Date();
    await ride.save();
    await notifyAdminsToAssign(ride, false, `the driver declined (${reason})${await noOtherNote()}.`);
    return { ride, reassigned: false, needsAdmin: true };
  }
  const ride = state.rides.find((r) => String(r._id) === String(rideId));
  if (!ride) return { ride: null, error: "Ride not found", status: 404 };
  if (expectedDriverId && String(ride.driver?._id || ride.driver) !== String(expectedDriverId)) return { ride: null, error: "Not your assigned ride", status: 403 };
  if (!rejectable.includes(ride.status)) return { ride: null, error: "Ride cannot be rejected in current status", status: 400 };
  skipDriver(ride, rejectingDriverId);
  const alt = await autoMatch(ride);
  if (alt) {
    ride.driver = alt._id;
    applyMatchedVehicle(ride, alt);
    setAcceptBy(ride, alt);
    ride.status = "assigned";
    ride.assignedByAdmin = false;
    ride.statusHistory = ride.statusHistory || [];
    ride.statusHistory.push({ status: "assigned", at: new Date().toISOString(), by: "system", note: `${matchNote(alt, "Reassigned to")} after rejection` });
    announceMatch(ride, alt, { reassigned: true });
    await issueTripCode(ride, true);
    return { ride: enrichFallbackRide(ride), reassigned: true };
  }
  // Nobody else can take it: back to the administrators to assign by hand (not cancelled).
  ride.driver = null;
  ride.assignedByAdmin = false;
  ride.status = "requested";
  ride.statusHistory = ride.statusHistory || [];
  ride.statusHistory.push({ status: "requested", at: new Date().toISOString(), by: byRole, note: `Driver declined: ${reason}. Waiting for an administrator to assign a driver.` });
  pushNotification(ride.passenger?._id || ride.passenger, "Finding another driver", "Your driver could not take this ride. We are finding you another driver.", ride._id);
  ride.adminAlertedAt = new Date().toISOString();
  await notifyAdminsToAssign(ride, true, `the driver declined (${reason})${await noOtherNote()}.`);
  return { ride: enrichFallbackRide(ride), reassigned: false, needsAdmin: true };
};

// ---- Access control helpers -------------------------------------------------

const idOf = (v) => (v && typeof v === "object" ? String(v._id || "") : v ? String(v) : "");
const passengerIdOf = (ride) => idOf(ride?.passenger);
const driverIdOf = (ride) => idOf(ride?.driver);

const isRidePassenger = (user, ride) => !!user && passengerIdOf(ride) === String(user.id);
const isRideDriver = (user, ride) => !!user && !!driverIdOf(ride) && driverIdOf(ride) === String(user.id);
const canViewRide = (user, ride) => !!user && (user.role === "admin" || isRidePassenger(user, ride) || isRideDriver(user, ride));

// The trip code is shown only to the ride's passenger, and only while it is useful.
const OTP_VISIBLE_STATUSES = ["assigned", "time_proposed", "accepted", "arrived", "picked_up"];

// Returns a plain copy of a ride that is safe to send to `viewer`.
const sanitizeRide = (ride, viewer) => {
  if (!ride) return ride;
  const plain = typeof ride.toObject === "function" ? ride.toObject() : { ...ride };
  const showOtp = viewer && isRidePassenger(viewer, plain) && OTP_VISIBLE_STATUSES.includes(plain.status);
  if (!showOtp) delete plain.otp;
  // Dispatch bookkeeping is for administrators only; drivers keep their answer deadline (acceptBy).
  if (!viewer || viewer.role !== "admin") { delete plain.skippedDrivers; delete plain.adminAlertedAt; delete plain.remindedAt; }
  // Street ride: no passenger account; show the name and phone the driver typed.
  if (plain.streetRide && !plain.passenger) {
    const sp = plain.streetPassenger || {};
    plain.passenger = { _id: "", name: sp.name || "Street passenger", phone: sp.phone || "", street: true };
  }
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
  finalizeRide, recomputeDriverStatsFallback, reassignOrCancel, driverShare, issueTripCode, matchNote, autoMatch, noOtherNote,
  matchArgs, setAcceptBy, skipDriver, announceMatch, notifyAdminsToAssign, applyMatchedVehicle, ACCEPT_MINUTES,
};
