const Ride = require("../models/Ride");
const User = require("../models/User");
const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const { state, makeId } = require("../utils/fallbackStore");
const { normalizeMethod, MOBILE_MONEY, LABELS } = require("../utils/payments");
const { isConfigured } = require("../utils/mobileMoney");
const vouchers = require("../utils/vouchers");
const paymentService = require("../utils/paymentService");
const VC = require("../utils/vehicleCategories");
const PE = require("../utils/pricingEngine");
const { autoAssign, matchNote, enrichFallbackRide, haversineKm, canViewRide, isRidePassenger, sanitizeRide, sanitizeRides } = require("../utils/rideOps");

// Statuses in which a passenger may still cancel (not once the trip has started or ended).
const PASSENGER_CANCELLABLE = ["requested", "assigned", "time_proposed", "accepted", "arrived"];
const dbReady = () => mongoose.connection.readyState === 1;
// A driver who stopped sending positions this long ago is not shown on the passenger map.
const LIVE_POSITION_MAX_AGE_MS = 10 * 60 * 1000;

// Saved notification (database or offline file), also pushed live to the user's apps.
const pushNotification = (userId, title, message, rideId) => require("../utils/notify").notifyUser(userId, title, message, rideId);

const notifyAdmins = async (title, message, rideId) => {
  if (!dbReady()) {
    state.users.filter((u) => u.role === "admin").forEach((a) => pushNotification(a._id, title, message, rideId));
    return;
  }
  const admins = await User.find({ role: "admin" }).select("_id");
  admins.forEach((a) => pushNotification(a._id, title, message, rideId));
};

const addHistory = (ride, status, by, note) => {
  const entry = { status, at: new Date(), by: by || "system", note: note || "" };
  if (!ride.statusHistory) ride.statusHistory = [];
  ride.statusHistory.push(entry);
};

const addHistoryFallback = (ride, status, by, note) => {
  if (!ride.statusHistory) ride.statusHistory = [];
  ride.statusHistory.push({ status, at: new Date().toISOString(), by: by || "system", note: note || "" });
};

exports.requestRide = asyncHandler(async (req, res) => {
  try {
    return await requestRideInner(req, res);
  } catch (e) {
    if (e && e.statusCode) res.status(e.statusCode);
    throw e;
  }
});

// Default category used to price bookings sent without one (older app versions).
async function defaultCategory() {
  const list = await VC.publishedCategories();
  return list.find((c) => c.key === "4seats" && c.isAvailable !== false) || list.find((c) => c.isAvailable !== false) || null;
}

async function requestRideInner(req, res) {
  const { pickup, dropoff, requestedTime, priceOnConfirmation, scheduledTime } = req.body;
  const paymentMethod = normalizeMethod(req.body.paymentMethod || "cash");
  if (!paymentMethod) { res.status(400); throw new Error("Choose MTN MoMo, Airtel Money, Cash or Wallet."); }
  if (MOBILE_MONEY.includes(paymentMethod) && !isConfigured(paymentMethod)) {
    res.status(400); throw new Error(`${LABELS[paymentMethod]} payments are not available yet. Please choose another payment method.`);
  }
  // A voucher chosen now is checked now and applied to the final fare when paying.
  const voucherCode = req.body.voucherCode ? (await vouchers.usableVoucher(req.body.voucherCode, req.user.id)).code : undefined;
  // Vehicle category: must be published and available, and hold the passengers. The fare is
  // always calculated here from the category's prices; a fare sent by the app is ignored.
  const passengers = req.body.passengers === undefined || req.body.passengers === null || req.body.passengers === "" ? 1 : Number(req.body.passengers);
  if (!Number.isInteger(passengers) || passengers < 1 || passengers > 60) { res.status(400); throw new Error("Number of passengers is not valid."); }
  let category = null;
  if (req.body.vehicleCategory) {
    category = await VC.getCategory(String(req.body.vehicleCategory));
    if (!category || category.status !== "published") { res.status(400); throw new Error("This vehicle category is not available. Please choose another one."); }
    if (category.isAvailable === false) { res.status(400); throw new Error(`${category.name} is temporarily unavailable. Please choose another category.`); }
    if (passengers > category.capacity) { res.status(400); throw new Error(`${category.name} carries up to ${category.capacity} passenger${category.capacity === 1 ? "" : "s"}. Choose a larger vehicle.`); }
  }
  // The fare always comes from the pricing engine (real route, published prices), never from the app:
  // either the price the passenger was shown (quoteId, same trip) or calculated now.
  let pricing = null;
  let calculatedFare = 0;
  let km = 0;
  let duration;
  if (!priceOnConfirmation) {
    const pricingCategory = category || (await defaultCategory());
    if (!pricingCategory) { res.status(400); throw new Error("No vehicle category is available for booking right now."); }
    let quote; let quoted;
    if (req.body.quoteId) {
      quote = await PE.loadQuote(req.user.id, req.body.quoteId);
      quoted = (quote.fares || []).find((f) => f.category?.key === pricingCategory.key);
      if (!quoted) { res.status(409); throw new Error("The price shown was for another vehicle category. Please check the fare again."); }
      if (!PE.close(PE.pointOf(pickup), quote.pickup) || !PE.close(PE.pointOf(dropoff), quote.dropoff)) {
        res.status(409); throw Object.assign(new Error("The pickup point or destination changed. Please check the fare again."), { code: "LOCATION_CHANGED" });
      }
    } else {
      const travelAt = req.body.travelAt && !Number.isNaN(new Date(req.body.travelAt).getTime()) ? req.body.travelAt : null;
      quote = await PE.calculate({ pickup, dropoff, at: travelAt, categories: [pricingCategory], passengers });
      quoted = quote.fares[0];
    }
    pricing = PE.snapshotFor(quote, quoted);
    calculatedFare = quoted.total;
    km = quote.route.distanceKm;
    duration = quote.route.durationMin;
  }
  const distance = km || undefined;
  const categoryFields = category
    ? { vehicleCategory: category.key, vehicleCategoryId: String(category._id), categorySnapshot: VC.snapshotOf(category), passengers }
    : { passengers };
  // BOOK FOR LATER sends the time ("HH:MM") and the date with it ("YYYY-MM-DD HH:MM"): keep the one with the date.
  const dated = (v) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(v || "").trim());
  const reqTime = String((dated(scheduledTime) ? scheduledTime : requestedTime || scheduledTime) || "").trim();
  const flightDetails = String(req.body.flightDetails || "").trim().slice(0, 250) || undefined;
  // RENT: a pickup date and time and a return date and time are both needed.
  let rentalUntil;
  if (category && VC.serviceOf(category) === "rent") {
    const at = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(String(v || "").trim()); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : null; };
    const from = at(reqTime); const until = at(req.body.rentalUntil);
    if (!from || !until) { res.status(400); throw new Error("Choose the pickup and return date and time for your rental."); }
    if (until.getTime() <= from.getTime()) { res.status(400); throw new Error("The return time must be after the pickup time."); }
    if (until.getTime() - from.getTime() > 60 * 24 * 3600000) { res.status(400); throw new Error("A rental can be at most 60 days."); }
    rentalUntil = String(req.body.rentalUntil).trim();
  }
  // Fixed prices: RENT is the price per day times the days started (from pickup to return);
  // OUTSIDE KIGALI with a return trip is charged twice (there and back).
  let rentalDays; let returnTrip = false;
  const fixedQuote = pricing && pricing.breakdown?.[0]?.key === "fixed";
  if (fixedQuote && rentalUntil && category && VC.serviceOf(category) === "rent") {
    const at = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(String(v || "").trim()); return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]); };
    rentalDays = Math.max(1, Math.ceil((at(rentalUntil).getTime() - at(reqTime).getTime()) / 86400000));
    const daily = calculatedFare;
    calculatedFare = daily * rentalDays;
    pricing.breakdown = [{ ...pricing.breakdown[0], detail: `${daily.toLocaleString("en-US")} RWF × ${rentalDays} day${rentalDays === 1 ? "" : "s"}`, amount: calculatedFare }];
  }
  const wantsReturn = req.body.returnTrip === true || req.body.returnTrip === "true";
  if (wantsReturn) {
    if (!category || VC.serviceOf(category) !== "outside_kigali") { res.status(400); throw new Error("A return trip can be added to OUTSIDE KIGALI rides only."); }
    if (!priceOnConfirmation) {
      returnTrip = true;
      const oneWay = calculatedFare;
      calculatedFare = oneWay * 2;
      if (pricing) pricing.breakdown = [...(pricing.breakdown || []), { key: "return_trip", label: "Return trip", amount: oneWay }];
    }
  }
  if (pricing) { pricing.estimatedFare = calculatedFare; pricing.confirmedFare = calculatedFare; }
  // Waiting and parking rules shown to the passenger now; they apply to this ride even if changed later.
  const chargePolicy = await require("../utils/tripCharges").policyForBooking(pricing?.category?.key || category?.key, pricing?.waiting);
  const normalizedFare = priceOnConfirmation ? 0 : calculatedFare;
  const ride = {
    _id: makeId("ride"),
    passenger: { _id: req.user.id, name: req.user.name || "Passenger" },
    pickup,
    dropoff,
    fare: normalizedFare,
    priceOnConfirmation: !!priceOnConfirmation,
    distance,
    duration,
    paymentMethod,
    voucherCode,
    ...(flightDetails ? { flightDetails } : {}),
    ...(rentalUntil ? { rentalUntil } : {}),
    ...(rentalDays ? { rentalDays } : {}),
    ...(returnTrip ? { returnTrip } : {}),
    ...categoryFields,
    ...(pricing ? { pricing } : {}),
    chargePolicy,
    requestedTime: reqTime,
    status: "requested",
    paymentStatus: "pending",
    statusHistory: [{ status: "requested", at: new Date().toISOString(), by: "passenger", note: category ? `Ride requested (${category.name})` : "Ride requested" }],
    createdAt: new Date().toISOString(),
  };

  // Every booking: the passenger is told it was received (then "Driver matched" or "No drivers available").
  const received = () => pushNotification(
    req.user.id,
    "Booking received",
    `Your ${category?.name ? `${category.name} ` : ""}ride from ${pickup?.address || "your pickup"} to ${dropoff?.address || "your destination"} was booked${reqTime ? ` for ${reqTime}` : ""}.${normalizedFare ? ` Fare: ${Number(normalizedFare).toLocaleString()} RWF.` : ""}`,
    ride._id
  );

  if (!dbReady()) {
    state.rides.unshift(ride);
    received();
    const { assigned, driver, manual } = await autoAssign(ride, true);
    if (assigned) {
      await notifyAdmins("Ride auto-assigned", `${req.user.name || "Passenger"} requested a ${km ? `${km} km` : "ride"}. ${matchNote(driver)}.${reqTime ? ` Requested: ${reqTime}.` : ""}`, ride._id);
    } else if (manual) {
      pushNotification(req.user.id, "Finding your driver", `We are choosing a driver for your ride${reqTime ? ` (${reqTime})` : ""}. You will be told as soon as one is assigned.`, ride._id);
      await notifyAdmins("Ride needs a driver", `${req.user.name || "Passenger"} requested a ride (${km ? `${km} km` : "distance pending"}).${reqTime ? ` Requested time: ${reqTime}.` : ""} Manual assignment is on: assign a driver.`, ride._id);
    } else {
      pushNotification(req.user.id, "No drivers available", `No driver is currently available${km ? ` within ${km} km` : ""}. Your request is pending admin assignment.${reqTime ? ` Requested: ${reqTime}.` : ""}`, ride._id);
      await notifyAdmins("New ride request", `${req.user.name || "Passenger"} requested a ride (${km ? `${km} km` : "distance pending"}).${reqTime ? ` Requested time: ${reqTime}.` : ""} No driver is currently available.`, ride._id);
    }
    return res.status(201).json({ success: true, data: sanitizeRide(enrichFallbackRide(ride), req.user), source: "fallback" });
  }

  const created = await Ride.create({
    passenger: req.user.id,
    pickup,
    dropoff,
    fare: normalizedFare,
    priceOnConfirmation: !!priceOnConfirmation,
    distance,
    duration,
    paymentMethod,
    voucherCode,
    ...(flightDetails ? { flightDetails } : {}),
    ...(rentalUntil ? { rentalUntil } : {}),
    ...(rentalDays ? { rentalDays } : {}),
    ...(returnTrip ? { returnTrip } : {}),
    ...categoryFields,
    ...(pricing ? { pricing } : {}),
    chargePolicy,
    requestedTime: reqTime,
    status: "requested",
    statusHistory: [{ status: "requested", at: new Date(), by: "passenger", note: category ? `Ride requested (${category.name})` : "Ride requested" }],
  });
  pushNotification(req.user.id, "Booking received", `Your ${category?.name ? `${category.name} ` : ""}ride from ${pickup?.address || "your pickup"} to ${dropoff?.address || "your destination"} was booked${reqTime ? ` for ${reqTime}` : ""}.${normalizedFare ? ` Fare: ${Number(normalizedFare).toLocaleString()} RWF.` : ""}`, created._id);
  const { assigned, driver, manual } = await autoAssign(created, false);
  if (assigned) {
    await notifyAdmins("Ride auto-assigned", `${req.user.name || "Passenger"} requested a ${km ? `${km} km` : "ride"}. ${matchNote(driver)}.${reqTime ? ` Requested: ${reqTime}.` : ""}`, created._id);
  } else if (manual) {
    pushNotification(req.user.id, "Finding your driver", `We are choosing a driver for your ride${reqTime ? ` (${reqTime})` : ""}. You will be told as soon as one is assigned.`, created._id);
    await notifyAdmins("Ride needs a driver", `${req.user.name || "Passenger"} requested a ride (${km ? `${km} km` : "distance pending"}).${reqTime ? ` Requested time: ${reqTime}.` : ""} Manual assignment is on: assign a driver.`, created._id);
  } else {
    pushNotification(req.user.id, "No drivers available", `No driver is currently available${km ? ` within ${km} km` : ""}. Your request is pending admin assignment.${reqTime ? ` Requested: ${reqTime}.` : ""}`, created._id);
    await notifyAdmins("New ride request", `${req.user.name || "Passenger"} requested a ride (${km ? `${km} km` : "distance pending"}).${reqTime ? ` Requested time: ${reqTime}.` : ""} No driver is currently available.`, created._id);
  }
  const populated = await Ride.findById(created._id).populate("driver passenger", "name phone email role profileImage plateNumber vehicleModel rating isOnline allowDriverCalls");
  res.status(201).json({ success: true, data: sanitizeRide(populated, req.user) });
}

exports.getMyRides = asyncHandler(async (req, res) => {
if (!dbReady()) {
    const data = state.rides
      .filter((r) => String(r.passenger?._id || r.passenger) === String(req.user.id))
      .map(enrichFallbackRide);
    return res.json({ success: true, data: sanitizeRides(data, req.user) });
  }
  const rides = await Ride.find({ passenger: req.user.id }).select("+otp").populate("driver", "name phone profileImage plateNumber vehicleModel lastLocation isOnline rating").sort({ createdAt: -1 });
  res.json({ success: true, data: sanitizeRides(rides, req.user) });
});

exports.getRideById = asyncHandler(async (req, res) => {
if (!dbReady()) {
    const ride = state.rides.find((r) => String(r._id) === String(req.params.id));
    if (!ride || !canViewRide(req.user, ride)) { res.status(404); throw new Error("Ride not found"); }
    return res.json({ success: true, data: sanitizeRide(enrichFallbackRide(ride), req.user) });
  }
  if (!mongoose.isValidObjectId(req.params.id)) { res.status(404); throw new Error("Ride not found"); }
  const ride = await Ride.findById(req.params.id).select("+otp").populate("passenger driver", "name phone email role profileImage plateNumber vehicleModel rating allowDriverCalls");
  if (!ride || !canViewRide(req.user, ride)) { res.status(404); throw new Error("Ride not found"); }
  res.json({ success: true, data: sanitizeRide(ride, req.user) });
});

exports.getNearbyDrivers = asyncHandler(async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const radiusKm = Number(req.query.radius) || 3;
  if (!lat || !lng) { res.status(400); throw new Error("lat and lng are required"); }

  const drivers = [];
  // Only cars that can take a ride now: online, with a position sent in the last few minutes.
  const freshSince = Date.now() - LIVE_POSITION_MAX_AGE_MS;
  const live = (u) => !!u.isOnline && (!u.lastLocation?.updatedAt || new Date(u.lastLocation.updatedAt).getTime() >= freshSince);
  const where = (loc, coordinates) => ({ type: "Point", coordinates, ...(loc.heading != null ? { heading: loc.heading } : {}) });
  if (!dbReady()) {
    state.users.forEach((u) => {
      if (u.role !== "driver" || !u.isVerified || !u.lastLocation || !live(u)) return;
      const coords = u.lastLocation.coordinates || [u.lastLocation.longitude, u.lastLocation.latitude];
      const d = haversineKm({ latitude: lat, longitude: lng }, { latitude: coords[1], longitude: coords[0] });
      if (d <= radiusKm) {
        drivers.push({
          _id: u._id,
          name: u.name,
          vehicleType: u.vehicleType || "car",
          plateNumber: u.plateNumber || "N/A",
          rating: u.rating || 0,
          distance: Math.round(d * 10) / 10,
          isOnline: !!u.isOnline,
          lastLocation: where(u.lastLocation, coords),
        });
      }
    });
    return res.json({ success: true, data: drivers, source: "fallback" });
  }

  const allDrivers = await User.find({ role: "driver", isVerified: true, isOnline: true }).select("name plateNumber vehicleType rating lastLocation isOnline");
  allDrivers.forEach((d) => {
    const coords = d.lastLocation?.coordinates || [d.lastLocation?.longitude, d.lastLocation?.latitude];
    if (!coords || coords.length < 2 || !live(d)) return;
    if (coords[0] === 0 && coords[1] === 0) return; // never sent a position
    const dist = haversineKm({ latitude: lat, longitude: lng }, { latitude: coords[1], longitude: coords[0] });
    if (dist <= radiusKm) {
      drivers.push({
        _id: d._id,
        name: d.name,
        vehicleType: d.vehicleType || "car",
        plateNumber: d.plateNumber || "N/A",
        rating: d.rating || 0,
        distance: Math.round(dist * 10) / 10,
        isOnline: !!d.isOnline,
        lastLocation: where(d.lastLocation, coords),
      });
    }
  });
  res.json({ success: true, data: drivers, source: "mongodb" });
});

exports.cancelRide = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const ride = state.rides.find((r) => r._id === req.params.id);
    if (!ride || !isRidePassenger(req.user, ride)) { res.status(404); throw new Error("Ride not found"); }
    if (!PASSENGER_CANCELLABLE.includes(ride.status)) { res.status(400); throw new Error("This ride can no longer be cancelled"); }
    ride.status = "cancelled";
    ride.cancelledBy = "passenger";
    ride.cancellationReason = req.body?.reason || "Cancelled by passenger";
    addHistoryFallback(ride, "cancelled", "passenger", ride.cancellationReason);
    pushNotification(ride.passenger?._id || ride.passenger, "Ride cancelled", "Your ride request was cancelled.", ride._id);
    if (ride.driver) pushNotification(ride.driver?._id || ride.driver, "Ride cancelled", "A ride assigned to you was cancelled by the passenger.", ride._id);
    return res.json({ success: true, data: sanitizeRide(ride, req.user) });
  }
  const ride = mongoose.isValidObjectId(req.params.id) ? await Ride.findById(req.params.id) : null;
  if (!ride || !isRidePassenger(req.user, ride)) { res.status(404); throw new Error("Ride not found"); }
  if (!PASSENGER_CANCELLABLE.includes(ride.status)) { res.status(400); throw new Error("This ride can no longer be cancelled"); }
  ride.status = "cancelled";
  ride.cancelledBy = "passenger";
  ride.cancellationReason = req.body?.reason || "Cancelled by passenger";
  addHistory(ride, "cancelled", "passenger", ride.cancellationReason);
  await ride.save();
  pushNotification(String(ride.passenger), "Ride cancelled", "Your ride request was cancelled.", ride._id);
  if (ride.driver) pushNotification(String(ride.driver), "Ride cancelled", "A ride assigned to you was cancelled by the passenger.", ride._id);
  res.json({ success: true, data: sanitizeRide(ride, req.user) });
});

// Pays a ride with cash, the wallet, MTN MoMo or Airtel Money (optionally with a voucher).
// Mobile money answers 202 with a pending transaction: the passenger approves the prompt on
// their phone and the app follows GET /api/payments/transactions/:id until it completes.
exports.confirmPayment = asyncHandler(async (req, res) => {
  const { ride, transaction } = await paymentService.payRide({
    rideId: req.params.id,
    userId: req.user.id,
    method: req.body?.paymentMethod,
    voucherCode: req.body?.voucherCode,
    phone: req.body?.phone,
  });
  const pending = transaction.status === "pending";
  res.status(pending ? 202 : 200).json({
    success: true,
    message: pending ? `Approve the payment of ${Number(transaction.amount).toLocaleString("en-US")} RWF on ${transaction.phone}.` : "Payment completed.",
    data: dbReady() ? sanitizeRide(ride, req.user) : sanitizeRide(enrichFallbackRide(ride), req.user),
    transaction: paymentService.publicTx(transaction),
  });
});

exports.getNotifications = asyncHandler(async (req, res) => {
  const data = await require("../utils/notify").listNotifications(req.user.id, req.query.limit || 30);
  res.json({ success: true, data });
});

exports.markNotificationsRead = asyncHandler(async (req, res) => {
  await require("../utils/notify").markAllRead(req.user.id);
  res.json({ success: true });
});

exports.rebookRide = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const ride = state.rides.find((r) => r._id === req.params.id);
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    if (String(ride.passenger?._id || ride.passenger) !== String(req.user.id)) { res.status(403); throw new Error("Not authorized"); }
    const newRide = {
      _id: makeId("ride"),
      passenger: { _id: req.user.id, name: req.user.name || "Passenger" },
      pickup: ride.pickup,
      dropoff: ride.dropoff,
      fare: ride.priceOnConfirmation ? 0 : ride.fare,
      priceOnConfirmation: !!ride.priceOnConfirmation,
      distance: ride.distance,
      duration: ride.duration,
      paymentMethod: ride.paymentMethod,
      requestedTime: "",
      status: "requested",
      paymentStatus: "pending",
      statusHistory: [{ status: "requested", at: new Date().toISOString(), by: "passenger", note: "Re-booked same journey" }],
      createdAt: new Date().toISOString(),
      rebookedFrom: ride._id,
    };
    state.rides.unshift(newRide);
    const { assigned, driver } = await autoAssign(newRide, true);
    return res.status(201).json({ success: true, data: enrichFallbackRide(newRide), source: "fallback" });
  }
  const ride = mongoose.isValidObjectId(req.params.id) ? await Ride.findById(req.params.id) : null;
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  if (String(ride.passenger) !== String(req.user.id)) { res.status(403); throw new Error("Not authorized"); }
  const created = await Ride.create({
    passenger: req.user.id,
    pickup: ride.pickup,
    dropoff: ride.dropoff,
    fare: ride.priceOnConfirmation ? 0 : ride.fare,
    priceOnConfirmation: !!ride.priceOnConfirmation,
    distance: ride.distance,
    duration: ride.duration,
    paymentMethod: ride.paymentMethod,
    requestedTime: "",
    status: "requested",
    paymentStatus: "pending",
    statusHistory: [{ status: "requested", at: new Date(), by: "passenger", note: "Re-booked same journey" }],
  });
  const populated = await Ride.findById(created._id).populate("driver passenger", "name phone email role profileImage plateNumber vehicleModel rating isOnline allowDriverCalls");
  res.status(201).json({ success: true, data: populated });
});

exports.rescheduleRide = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const ride = state.rides.find((r) => r._id === req.params.id);
    if (!ride) { res.status(404); throw new Error("Ride not found"); }
    if (String(ride.passenger?._id || ride.passenger) !== String(req.user.id)) { res.status(403); throw new Error("Not authorized"); }
    if (!["requested", "accepted", "assigned", "time_proposed"].includes(ride.status)) { res.status(400); throw new Error("Cannot reschedule a ride in current status"); }
    if (ride.rentalUntil && !(String(req.body.requestedTime || "") < ride.rentalUntil)) { res.status(400); throw new Error("The pickup time must be before the return time of your rental."); }
    ride.requestedTime = req.body.requestedTime;
    addHistoryFallback(ride, "time_proposed", "passenger", `Rescheduled to ${req.body.requestedTime}`);
    return res.json({ success: true, data: sanitizeRide(enrichFallbackRide(ride), req.user) });
  }
  const ride = mongoose.isValidObjectId(req.params.id) ? await Ride.findById(req.params.id) : null;
  if (!ride) { res.status(404); throw new Error("Ride not found"); }
  if (String(ride.passenger) !== String(req.user.id)) { res.status(403); throw new Error("Not authorized"); }
  if (!["requested", "accepted", "assigned", "time_proposed"].includes(ride.status)) { res.status(400); throw new Error("Cannot reschedule a ride in current status"); }
  if (ride.rentalUntil && !(String(req.body.requestedTime || "") < ride.rentalUntil)) { res.status(400); throw new Error("The pickup time must be before the return time of your rental."); }
  ride.requestedTime = req.body.requestedTime;
  ride.status = "time_proposed";
  ride.statusHistory.push({ status: "time_proposed", at: new Date(), by: "passenger", note: `Rescheduled to ${req.body.requestedTime}` });
  await ride.save();
  res.json({ success: true, data: sanitizeRide(ride, req.user) });
});
