// Waiting time and parking fees: driver actions during a trip, the charges view for the ride's
// passenger, driver and admins, and the admin settings. Rules and maths: utils/tripCharges.js.
const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const Ride = require("../models/Ride");
const TC = require("../utils/tripCharges");
const { state, makeId } = require("../utils/fallbackStore");
const { canViewRide, isRideDriver, passengerIdOf, pushNotification, sanitizeRide, enrichFallbackRide, driverShare } = require("../utils/rideOps");
const { storePrivate, fileLink } = require("../utils/privateFiles");
const { audit } = require("../utils/audit");

const dbReady = () => mongoose.connection.readyState === 1;
const fail = (res, code, message) => { res.status(code); throw new Error(message); };
const rwf = (n) => `${Math.round(Number(n) || 0).toLocaleString("en-US")} RWF`;
const baseUrl = (req) => `${req.protocol}://${req.get("host")}`;

async function loadRide(id) {
  if (dbReady()) return mongoose.isValidObjectId(id) ? Ride.findById(id) : null;
  return (state.rides || []).find((r) => String(r._id) === String(id)) || null;
}
const save = async (ride) => { if (dbReady()) await ride.save(); };
const now = () => (dbReady() ? new Date() : new Date().toISOString());
const out = (req, ride) => sanitizeRide(dbReady() ? ride : enrichFallbackRide(ride), req.user);

// Everything about the ride's extra charges, with links to parking receipts.
async function chargesView(req, ride) {
  const policy = await TC.policyOf(ride);
  const charges = ride.status === "completed" && ride.extraCharges ? ride.extraCharges : TC.computeWith(policy, ride);
  return {
    rideId: String(ride._id), status: ride.status, policy, charges,
    baseFare: ride.baseFare ?? null, fare: ride.fare,
    waitStops: (ride.waitStops || []).map((s) => ({ _id: String(s._id || ""), startedAt: s.startedAt, endedAt: s.endedAt || null })),
    parkingFees: (ride.parkingFees || []).map((e) => ({
      _id: String(e._id), amount: e.amount, note: e.note || "", addedAt: e.addedAt, status: e.status || "added",
      removedReason: e.removedReason || "", placeId: e.placeId || "", airport: !!e.airport, receiptUrl: e.receipt ? fileLink(e.receipt, baseUrl(req)) : "",
    })),
  };
}

// ---- everyone on the ride -------------------------------------------------------------------
exports.getRideCharges = asyncHandler(async (req, res) => {
  const ride = await loadRide(req.params.id);
  if (!ride) fail(res, 404, "Ride not found");
  if (!canViewRide(req.user, ride)) fail(res, 403, "Not authorized");
  res.json({ success: true, data: await chargesView(req, ride) });
});

// The rules a passenger sees before booking (a category's own price rule may set pickup waiting).
exports.getPolicy = asyncHandler(async (req, res) => {
  const settings = await TC.getSettings();
  res.json({ success: true, data: TC.policyFor(settings, String(req.query.category || "").toLowerCase() || null, null) });
});

// ---- driver ---------------------------------------------------------------------------------
async function driverRide(req, res) {
  const ride = await loadRide(req.params.id);
  if (!ride) fail(res, 404, "Ride not found");
  if (!isRideDriver(req.user, ride)) fail(res, 403, "Not your assigned ride");
  return ride;
}

// body: { action: "start" | "end" }
exports.waitStop = asyncHandler(async (req, res) => {
  const ride = await driverRide(req, res);
  const action = String(req.body?.action || "");
  if (!["start", "end"].includes(action)) fail(res, 400, "Action must be start or end.");
  if (ride.status !== "in_progress") fail(res, 400, "Waiting at a stop can be recorded only during the trip.");
  const policy = await TC.policyOf(ride);
  if (!ride.chargePolicy) ride.chargePolicy = policy;
  ride.waitStops = ride.waitStops || [];
  const open = ride.waitStops.find((s) => !s.endedAt);
  if (action === "start") {
    if (open) fail(res, 409, "A stop is already being timed.");
    if (ride.waitStops.length >= 20) fail(res, 400, "This trip already has the maximum number of stops.");
    ride.waitStops.push(dbReady() ? { startedAt: new Date() } : { _id: makeId("stop"), startedAt: now() });
    const sw = policy.stopWaiting;
    const rule = sw.enabled && sw.feePerMinute > 0 ? ` Waiting is free for ${sw.freeMinutes} min, then ${rwf(sw.feePerMinute)} per minute.` : "";
    pushNotification(passengerIdOf(ride), "Stop started", `Your driver is waiting for you at a stop.${rule}`, ride._id);
  } else {
    if (!open) fail(res, 409, "No stop is being timed.");
    open.endedAt = now();
  }
  if (typeof ride.markModified === "function") ride.markModified("chargePolicy");
  await save(ride);
  res.json({ success: true, data: out(req, ride) });
});

// multipart: amount, note, receipt (photo, optional unless above the set amount)
// Parking can be added from arrival at pickup, and after "Arrived at destination" until the
// passenger pays (or the driver ends the trip).
const PARKING_OPEN = ["arrived", "picked_up", "in_progress"];
const parkingOpen = (ride) => PARKING_OPEN.includes(ride.status)
  || (ride.status === "completed" && !ride.settledAt && !["paid", "processing"].includes(ride.paymentStatus));

// A finished, unpaid ride whose parking changed: the fare is worked out again.
async function refreshFinishedFare(ride) {
  if (ride.status !== "completed" || ride.baseFare == null) return;
  const charges = TC.computeWith(await TC.policyOf(ride), ride);
  const oldShare = driverShare(Number(ride.fare), Number(ride.extraCharges?.parking?.fee || 0));
  ride.extraCharges = { ...charges, at: new Date().toISOString(), adjusted: true };
  ride.fare = Number(ride.baseFare) + charges.total;
  if (ride.pricing?.final) { ride.pricing.final = { ...ride.pricing.final, parkingFee: charges.parking.fee, total: ride.fare }; if (typeof ride.markModified === "function") ride.markModified("pricing"); }
  if (typeof ride.markModified === "function") ride.markModified("extraCharges");
  // The driver's running total follows the change.
  const diff = driverShare(ride.fare, charges.parking.fee) - oldShare;
  const driverId = String(ride.driver?._id || ride.driver || "");
  if (driverId && diff) {
    if (dbReady()) await require("../models/Driver").updateOne({ user: driverId }, { $inc: { earnings: diff } }).catch(() => {});
    else { const d = (state.users || []).find((u) => String(u._id) === driverId); if (d) d.earnings = Math.max(0, (d.earnings || 0) + diff); }
  }
}

// The known parking places (fees set by administrators), for the driver's trip screen.
exports.getParkingPlaces = asyncHandler(async (req, res) => res.json({ success: true, data: await TC.parkingPlaces() }));

exports.addParking = asyncHandler(async (req, res) => {
  const ride = await driverRide(req, res);
  if (!parkingOpen(ride)) fail(res, 400, ride.status === "completed" ? "This trip is already paid: parking can no longer be added." : "Parking can be added from arrival at pickup until the passenger pays.");
  const policy = await TC.policyOf(ride);
  const pk = policy.parking;
  if (!pk.enabled) fail(res, 400, "Parking fees are not charged to passengers. Ask an administrator to switch them on.");
  const { places, allowOther } = await TC.parkingPlaces();
  const placeId = String(req.body?.placeId || "");
  const place = placeId ? places.find((p) => p.id === placeId) : null;
  if (placeId && !place) fail(res, 400, "This parking place is not on the list. Choose another one.");
  if (!place && !allowOther) fail(res, 400, "Choose the parking place from the list: its fee is set by DIRECT RIDE.");
  const amount = place ? place.fee : Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000 || Math.round(amount) !== amount) fail(res, 400, "Enter the parking amount in RWF (a whole number).");
  const active = (ride.parkingFees || []).filter((e) => e.status !== "removed");
  if (active.length >= pk.maxEntries) fail(res, 400, `A trip can have at most ${pk.maxEntries} parking fees.`);
  const total = active.reduce((s, e) => s + Number(e.amount || 0), 0);
  if (pk.maxPerTrip > 0 && total + amount > pk.maxPerTrip) fail(res, 400, `Parking for one trip is limited to ${rwf(pk.maxPerTrip)} (already ${rwf(total)}).`);
  // A listed place has a known fee: no receipt is needed.
  if (!place && pk.receiptRequiredAbove > 0 && amount > pk.receiptRequiredAbove && !req.file) fail(res, 400, `Add a photo of the parking receipt for amounts above ${rwf(pk.receiptRequiredAbove)}.`);
  const note = place ? place.name : String(req.body?.note || "").replace(/[<>]/g, "").trim().slice(0, 120);
  const receipt = req.file ? await storePrivate(req.file, "parking", "parking receipt", { allowPdf: false }) : undefined;
  const entry = { amount, note, receipt, addedAt: now(), addedBy: String(req.user.id), status: "added", ...(place ? { placeId: place.id, airport: !!place.airport } : {}) };
  if (!dbReady()) entry._id = makeId("prk");
  ride.parkingFees = ride.parkingFees || [];
  ride.parkingFees.push(entry);
  if (!ride.chargePolicy) ride.chargePolicy = policy;
  await refreshFinishedFare(ride);
  await save(ride);
  pushNotification(passengerIdOf(ride), "Parking fee added", `${rwf(amount)} parking${note ? ` (${note})` : ""} was added to your fare.${ride.status === "completed" ? ` New total: ${rwf(ride.fare)}.` : ""}`, ride._id);
  res.status(201).json({ success: true, data: out(req, ride) });
});

function removeEntry(ride, entryId, by, reason) {
  const e = (ride.parkingFees || []).find((x) => String(x._id) === String(entryId));
  if (!e || e.status === "removed") return null;
  e.status = "removed"; e.removedBy = String(by); e.removedReason = reason;
  return e;
}

exports.removeParking = asyncHandler(async (req, res) => {
  const ride = await driverRide(req, res);
  if (!parkingOpen(ride)) fail(res, 400, "Parking fees can be changed only until the passenger pays.");
  const e = removeEntry(ride, req.params.entryId, req.user.id, "Removed by the driver");
  if (!e) fail(res, 404, "Parking fee not found");
  await refreshFinishedFare(ride);
  await save(ride);
  pushNotification(passengerIdOf(ride), "Parking fee removed", `The parking fee of ${rwf(e.amount)} was removed from your trip.`, ride._id);
  res.json({ success: true, data: out(req, ride) });
});

// ---- admin ----------------------------------------------------------------------------------
exports.getSettings = asyncHandler(async (req, res) => res.json({ success: true, data: await TC.getSettings() }));

exports.saveSettings = asyncHandler(async (req, res) => {
  const v = await TC.saveSettings(req.body || {});
  const on = (x) => (x.enabled ? `on (${x.freeMinutes} min free, ${rwf(x.feePerMinute)}/min)` : "off");
  await audit(req, "pricing.trip_charges", "pricing_settings", "trip_charges",
    `Waiting & parking: pickup waiting ${on(v.pickupWaiting)}, stop waiting ${on(v.stopWaiting)}, parking ${v.parking.enabled ? `on (max ${rwf(v.parking.maxPerTrip)})` : "off"}`, v);
  res.json({ success: true, data: v });
});

// Removes a parking fee from a ride (e.g. no valid receipt). A finished, unpaid ride's fare is updated.
exports.adminRemoveParking = asyncHandler(async (req, res) => {
  const ride = await loadRide(req.params.id);
  if (!ride) fail(res, 404, "Ride not found");
  if (ride.paymentStatus === "paid" || ride.paymentStatus === "processing") fail(res, 409, "This ride is already paid. Refund the passenger instead.");
  const reason = String(req.body?.reason || "").replace(/[<>]/g, "").trim().slice(0, 200);
  if (reason.length < 3) fail(res, 400, "Give a reason (sent to the passenger and the driver).");
  const e = removeEntry(ride, req.params.entryId, req.user.id, reason);
  if (!e) fail(res, 404, "Parking fee not found");
  if (ride.settledAt) fail(res, 409, "The driver already ended this trip.");
  await refreshFinishedFare(ride);
  await save(ride);
  const msg = `A parking fee of ${rwf(e.amount)} was removed from the trip. Reason: ${reason}.${ride.status === "completed" ? ` New fare: ${rwf(ride.fare)}.` : ""}`;
  pushNotification(passengerIdOf(ride), "Parking fee removed", msg, ride._id);
  if (ride.driver) pushNotification(String(ride.driver?._id || ride.driver), "Parking fee removed", msg, ride._id);
  await audit(req, "ride.parking_removed", "ride", ride._id, `Parking fee ${rwf(e.amount)} removed: ${reason}`);
  res.json({ success: true, data: await chargesView(req, ride) });
});
