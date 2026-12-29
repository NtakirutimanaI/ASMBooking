// Street rides ("Initiate Ride" on the driver home): a passenger who stopped the driver on the
// street, without the app. The driver picks the destination; the fare comes from the pricing
// engine with the driver's own vehicle category (never from the app). The ride starts at once
// (status in_progress, no trip code: the passenger has no app to receive one) and then follows
// the normal end of a trip: "Arrived at destination", the passenger pays cash, End Trip (the
// system's share becomes the driver's cash debt, like any cash trip).
// There is no passenger account: `passenger` stays empty and `streetPassenger` keeps the name
// and phone the driver typed (both optional).
const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const Ride = require("../models/Ride");
const User = require("../models/User");
const { state, makeId } = require("../utils/fallbackStore");
const VC = require("../utils/vehicleCategories");
const PE = require("../utils/pricingEngine");
const { enrichFallbackRide, sanitizeRide } = require("../utils/rideOps");

const dbReady = () => mongoose.connection.readyState === 1;
const fail = (status, message) => Object.assign(new Error(message), { statusCode: status });
// A driver with one of these rides is busy: finish it (or answer the request) first.
const BUSY = ["assigned", "time_proposed", "accepted", "arrived", "picked_up", "in_progress"];
const notifyUser = (userId, title, message, rideId) => require("../utils/notify").notifyUser(userId, title, message, rideId);

// { address, latitude, longitude } or { address, coordinates: [lng, lat] } -> the ride's place.
function placeOf(raw, what) {
  const p = PE.pointOf(raw || {});
  if (!p) throw fail(400, `Choose the ${what}.`);
  const address = String(raw.address || "").trim().slice(0, 200) || (what === "pickup point" ? "Pickup point" : "");
  if (!address) throw fail(400, `Choose the ${what}.`);
  const text = (v) => String(v || "").trim().slice(0, 80);
  return { address, coordinates: [p.longitude, p.latitude], province: text(raw.province), district: text(raw.district), village: text(raw.village) };
}

// The category used for the price: the one asked for (if the driver may drive it), otherwise
// the driver's first everyday-ride category.
async function categoryFor(driverId, wanted) {
  const { categories } = await VC.driverCategories(driverId);
  const usable = categories.filter((c) => c.isAvailable !== false);
  if (!usable.length) throw fail(400, "Your vehicle has no vehicle category yet, so a fare cannot be calculated. Please contact support.");
  const pick = (wanted && usable.find((c) => c.key === String(wanted) || c._id === String(wanted)))
    || usable.find((c) => c.service === "request") || usable[0];
  const full = await VC.getCategory(pick._id);
  if (!full) throw fail(400, "This vehicle category is not available.");
  return full;
}

async function quoteFor(req) {
  const pickup = placeOf(req.body.pickup, "pickup point");
  const dropoff = placeOf(req.body.dropoff, "destination");
  const category = await categoryFor(req.user.id, req.body.vehicleCategory);
  const quote = await PE.calculate({ pickup, dropoff, categories: [category], passengers: 1 });
  const fare = quote.fares[0];
  return { pickup, dropoff, category, quote, fare };
}

async function hasBusyRide(driverId) {
  if (!dbReady()) return state.rides.some((r) => String(r.driver?._id || r.driver || "") === String(driverId) && BUSY.includes(r.status));
  return !!(await Ride.exists({ driver: driverId, status: mongoose.trusted({ $in: BUSY }) }));
}

// POST /drivers/street-rides/preview -> the fare, distance and time, nothing saved.
exports.previewStreetRide = asyncHandler(async (req, res) => {
  const { category, quote, fare } = await quoteFor(req).catch((e) => { res.status(e.statusCode || 500); throw e; });
  res.json({ success: true, data: { fare: fare.total, currency: fare.currency || "RWF", distanceKm: quote.route.distanceKm, durationMin: quote.route.durationMin, category: { key: category.key, name: category.name } } });
});

// POST /drivers/street-rides -> creates the ride, already started.
exports.startStreetRide = asyncHandler(async (req, res) => {
  try {
    if (await hasBusyRide(req.user.id)) throw fail(409, "Finish your current trip (or answer the ride request) first.");
    const { pickup, dropoff, category, quote, fare } = await quoteFor(req);
    const name = String(req.body.passengerName || "").trim().slice(0, 80);
    const phone = String(req.body.passengerPhone || "").trim().slice(0, 20);
    const now = new Date();
    const by = "driver";
    const history = [
      { status: "requested", at: now, by, note: `Street ride started by the driver (${category.name})` },
      { status: "accepted", at: now, by, note: "Driver took the street passenger" },
      { status: "picked_up", at: now, by, note: "Passenger picked up" },
      { status: "in_progress", at: now, by, note: "Trip started" },
    ];
    const fields = {
      streetRide: true,
      streetPassenger: { name: name || "Street passenger", phone },
      pickup, dropoff,
      fare: fare.total,
      distance: quote.route.distanceKm || undefined,
      duration: quote.route.durationMin,
      paymentMethod: "cash",
      paymentStatus: "pending",
      vehicleCategory: category.key, vehicleCategoryId: String(category._id), categorySnapshot: VC.snapshotOf(category), passengers: 1,
      pricing: PE.snapshotFor(quote, fare),
      chargePolicy: await require("../utils/tripCharges").policyForBooking(category.key, PE.snapshotFor(quote, fare)?.waiting),
      requestedTime: "",
      status: "in_progress",
      pickupConfirmed: true,
      rideStartTime: now,
    };
    const me = dbReady() ? await User.findById(req.user.id).select("name") : state.users.find((u) => String(u._id) === String(req.user.id));
    const note = `${me?.name || "A driver"} started a street ride to ${dropoff.address} (${Number(fare.total).toLocaleString()} RWF, cash).`;
    let ride;
    if (!dbReady()) {
      ride = { _id: makeId("ride"), passenger: null, driver: String(req.user.id), ...fields, rideStartTime: now.toISOString(), statusHistory: history.map((h) => ({ ...h, at: h.at.toISOString() })), createdAt: now.toISOString() };
      state.rides.unshift(ride);
      ride = enrichFallbackRide(ride);
    } else {
      const created = await Ride.create({ driver: req.user.id, ...fields, statusHistory: history });
      ride = await Ride.findById(created._id).populate("driver", "name phone profileImage plateNumber vehicleModel rating");
    }
    // Administrators see every street ride as it starts.
    const admins = dbReady() ? await User.find({ role: "admin" }).select("_id") : state.users.filter((u) => u.role === "admin");
    admins.forEach((a) => notifyUser(a._id, "Street ride started", note, ride._id));
    res.status(201).json({ success: true, data: sanitizeRide(ride, req.user) });
  } catch (e) {
    if (e && e.statusCode) res.status(e.statusCode);
    throw e;
  }
});
