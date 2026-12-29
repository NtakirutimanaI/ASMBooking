// Extra trip charges: waiting at pickup, waiting at stops during the trip, and parking fees.
//
// Administrators set the rules (Pricing > Waiting & parking). The rules in force when a ride is
// booked are saved on the ride (ride.chargePolicy), so the passenger pays what was shown at
// booking even if the settings change later. A price rule with its own waiting fee (pricing
// engine) takes precedence for waiting at pickup.
//
// Charges are worked out from times recorded on the ride:
//   - pickup waiting: from "arrived" to "picked_up"/"in_progress" in the status history,
//   - stop waiting: ride.waitStops [{ startedAt, endedAt }], started and ended by the driver,
//   - parking: ride.parkingFees [{ amount, note, receipt, placeId }], added by the driver (paid at
//     cost). Known places (e.g. the airport) have a fee set by administrators: the driver picks
//     the place and its fee is used. Another amount is allowed only if administrators allow it.
const mongoose = require("mongoose");
const Setting = require("../models/Setting");
const { state } = require("./fallbackStore");

const dbReady = () => mongoose.connection.readyState === 1;
const KEY = "tripCharges";
const httpError = (status, message, code) => Object.assign(new Error(message), { statusCode: status, code });

const DEFAULTS = () => ({
  pickupWaiting: { enabled: false, freeMinutes: 5, feePerMinute: 100, maxMinutes: 60 },
  stopWaiting: { enabled: false, freeMinutes: 3, feePerMinute: 100, maxMinutes: 120 },
  parking: {
    enabled: false, maxPerTrip: 10000, maxEntries: 5, receiptRequiredAbove: 2000,
    // Drivers may also type an amount for a place not on the list (with the receipt rule).
    allowOther: false,
    // Known parking places and their fee. A place with fee 0 is not offered to drivers yet.
    places: [{ id: "airport", name: "Kigali International Airport", fee: 0, airport: true }],
  },
  // Optional per vehicle category (by key): { pickupFeePerMinute, stopFeePerMinute }. Empty = default.
  categories: {},
});

const num = (v, label, min, max, { integer = false } = {}) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    throw httpError(400, `${label} must be ${integer ? "a whole number" : "a number"} from ${min} to ${max.toLocaleString("en-US")}.`);
  }
  return n;
};

const slug = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "place";
function cleanPlaces(list) {
  if (!Array.isArray(list)) throw httpError(400, "Parking places must be a list.");
  if (list.length > 50) throw httpError(400, "At most 50 parking places.");
  const seen = new Set();
  return list.map((p, i) => {
    const name = String(p?.name || "").replace(/[<>]/g, "").trim().slice(0, 80);
    if (name.length < 2) throw httpError(400, `Parking place ${i + 1}: enter its name.`);
    const fee = num(p?.fee, `Parking fee for ${name}`, 0, 1000000, { integer: true });
    let id = /^[a-z0-9-]{1,40}$/.test(String(p?.id || "")) ? String(p.id) : slug(name);
    while (seen.has(id)) id = `${id.slice(0, 34)}-${Math.random().toString(36).slice(2, 6)}`;
    seen.add(id);
    return { id, name, fee, airport: !!p?.airport };
  });
}

// The parking places drivers can pick (fee set), for the trip screen.
async function parkingPlaces() {
  const pk = (await getSettings()).parking;
  return { places: (pk.places || []).filter((p) => p.fee > 0), allowOther: !!pk.allowOther };
}

function clean(input = {}, current = DEFAULTS()) {
  const src = { ...current, ...input };
  const w = (part, label, base) => {
    const p = { ...base, ...(src[part] || {}) };
    return {
      enabled: !!p.enabled,
      freeMinutes: num(p.freeMinutes, `${label}: free minutes`, 0, 120, { integer: true }),
      feePerMinute: num(p.feePerMinute, `${label}: fee per minute`, 0, 100000),
      maxMinutes: num(p.maxMinutes, `${label}: maximum charged minutes`, 1, 600, { integer: true }),
    };
  };
  const pk = { ...current.parking, ...(src.parking || {}) };
  const categories = {};
  for (const [key, c] of Object.entries(src.categories || {})) {
    if (!/^[a-z0-9-]{1,40}$/.test(key) || !c || typeof c !== "object") continue;
    const row = {};
    for (const f of ["pickupFeePerMinute", "stopFeePerMinute"]) {
      if (c[f] === "" || c[f] === null || c[f] === undefined) continue;
      row[f] = num(c[f], `Category fee per minute`, 0, 100000);
    }
    if (Object.keys(row).length) categories[key] = row;
  }
  return {
    pickupWaiting: w("pickupWaiting", "Waiting at pickup", current.pickupWaiting),
    stopWaiting: w("stopWaiting", "Waiting at stops", current.stopWaiting),
    parking: {
      enabled: !!pk.enabled,
      maxPerTrip: num(pk.maxPerTrip, "Parking: maximum per trip", 0, 1000000),
      maxEntries: num(pk.maxEntries, "Parking: maximum entries per trip", 1, 20, { integer: true }),
      receiptRequiredAbove: num(pk.receiptRequiredAbove, "Parking: receipt required above", 0, 1000000),
      allowOther: !!pk.allowOther,
      places: cleanPlaces(pk.places),
    },
    categories,
  };
}

async function getSettings() {
  const base = DEFAULTS();
  const merge = (v) => ({ ...base, ...v, pickupWaiting: { ...base.pickupWaiting, ...(v?.pickupWaiting || {}) }, stopWaiting: { ...base.stopWaiting, ...(v?.stopWaiting || {}) }, parking: { ...base.parking, ...(v?.parking || {}) }, categories: v?.categories || {} });
  if (!dbReady()) return merge(state.settings?.[KEY] || {});
  const doc = await Setting.findOne({ key: KEY }).lean();
  return merge(doc?.value || {});
}

async function saveSettings(input) {
  const value = clean(input, await getSettings());
  if (!dbReady()) { state.settings = { ...(state.settings || {}), [KEY]: value }; return value; }
  await Setting.findOneAndUpdate({ key: KEY }, { value }, { upsert: true, new: true });
  return value;
}

// The rules for one ride, saved at booking. pricingWaiting: a price rule's waiting values.
function policyFor(settings, categoryKey, pricingWaiting) {
  const cat = (categoryKey && settings.categories?.[categoryKey]) || {};
  const pw = settings.pickupWaiting;
  const sw = settings.stopWaiting;
  const ruleFee = Number(pricingWaiting?.feePerMinute || 0);
  return {
    pickupWaiting: ruleFee > 0
      ? { enabled: true, feePerMinute: ruleFee, freeMinutes: Number(pricingWaiting.freeMinutes || 0), maxMinutes: pw.maxMinutes, source: "price rule" }
      : { enabled: !!pw.enabled, feePerMinute: cat.pickupFeePerMinute ?? pw.feePerMinute, freeMinutes: pw.freeMinutes, maxMinutes: pw.maxMinutes },
    stopWaiting: { enabled: !!sw.enabled, feePerMinute: cat.stopFeePerMinute ?? sw.feePerMinute, freeMinutes: sw.freeMinutes, maxMinutes: sw.maxMinutes },
    parking: { ...settings.parking },
    setAt: new Date().toISOString(),
  };
}

async function policyForBooking(categoryKey, pricingWaiting) {
  return policyFor(await getSettings(), categoryKey, pricingWaiting);
}

// Rides booked before these settings existed use today's settings (or their price rule).
async function policyOf(ride) {
  if (ride.chargePolicy) return ride.chargePolicy;
  return policyFor(await getSettings(), ride.vehicleCategory, ride.pricing?.waiting);
}

const round10 = (n) => Math.round(n / 10) * 10;
const minutesBetween = (a, b) => Math.max(0, (new Date(b) - new Date(a)) / 60000);

function pickupWindow(ride) {
  const h = ride.statusHistory || [];
  const arrived = h.find((x) => x.status === "arrived");
  if (!arrived) return null;
  const picked = h.find((x) => x.status === "picked_up" || x.status === "in_progress");
  return { from: arrived.at, to: picked ? picked.at : null };
}

// What the extra charges come to now (live while the trip runs, final when it ends).
function computeWith(policy, ride, now = new Date()) {
  const out = { pickupWaiting: null, stopWaiting: null, parking: null, total: 0 };
  const pw = policy.pickupWaiting || {};
  const win = pickupWindow(ride);
  const pickupEnd = win ? (win.to || (["completed", "cancelled"].includes(ride.status) ? null : now)) : null;
  const pMin = win && pickupEnd ? minutesBetween(win.from, pickupEnd) : 0;
  const pCharged = pw.enabled && pw.feePerMinute > 0 ? Math.min(Math.max(0, Math.floor(pMin - (pw.freeMinutes || 0))), pw.maxMinutes || 600) : 0;
  out.pickupWaiting = {
    enabled: !!pw.enabled && pw.feePerMinute > 0, minutes: Math.floor(pMin), running: !!(win && !win.to && ride.status === "arrived"),
    since: win?.from || null, freeMinutes: pw.freeMinutes || 0, feePerMinute: pw.feePerMinute || 0,
    chargedMinutes: pCharged, fee: round10(pCharged * (pw.feePerMinute || 0)),
  };

  const sw = policy.stopWaiting || {};
  const stops = (ride.waitStops || []).map((s) => {
    const end = s.endedAt || (ride.status === "in_progress" ? now : s.startedAt);
    const minutes = minutesBetween(s.startedAt, end);
    return { minutes, charged: Math.max(0, Math.floor(minutes - (sw.freeMinutes || 0))) };
  });
  const sMin = stops.reduce((a, s) => a + s.minutes, 0);
  const sCharged = sw.enabled && sw.feePerMinute > 0 ? Math.min(stops.reduce((a, s) => a + s.charged, 0), sw.maxMinutes || 600) : 0;
  const open = (ride.waitStops || []).find((s) => !s.endedAt);
  out.stopWaiting = {
    enabled: !!sw.enabled && sw.feePerMinute > 0, stops: stops.length, minutes: Math.floor(sMin), running: !!open && ride.status === "in_progress",
    since: open?.startedAt || null, freeMinutes: sw.freeMinutes || 0, feePerMinute: sw.feePerMinute || 0,
    chargedMinutes: sCharged, fee: round10(sCharged * (sw.feePerMinute || 0)),
  };

  const pk = policy.parking || {};
  const entries = (ride.parkingFees || []).filter((e) => e.status !== "removed");
  const raw = entries.reduce((a, e) => a + Number(e.amount || 0), 0);
  const capped = pk.enabled ? Math.min(raw, Number(pk.maxPerTrip || 0) || raw) : 0;
  out.parking = { enabled: !!pk.enabled, entries: entries.length, recorded: raw, fee: Math.round(capped), maxPerTrip: pk.maxPerTrip || 0 };

  out.total = out.pickupWaiting.fee + out.stopWaiting.fee + out.parking.fee;
  return out;
}

async function compute(ride, now) { return computeWith(await policyOf(ride), ride, now); }

module.exports = { parkingPlaces, DEFAULTS, getSettings, saveSettings, policyFor, policyForBooking, policyOf, computeWith, compute, httpError };
