// Ride dispatch in the background: runs every SWEEP_SECONDS while the server is up.
//   1. A driver matched automatically who has not accepted by `acceptBy` is skipped: the ride goes
//      to the next driver (same rules as a new booking), or back to the administrators.
//   2. Bookings still waiting for a driver are matched again as drivers come online.
//   3. A driver assigned by an administrator who has not accepted after ADMIN_ALERT_MINUTES:
//      the administrators are told, once.
//   4. Bookings made ahead of time: the passenger and the driver get a reminder REMIND_MINUTES
//      before the pickup time.
const mongoose = require("mongoose");
const Ride = require("../models/Ride");
const { state, persistState } = require("./fallbackStore");
const ops = require("./rideOps");

const SWEEP_SECONDS = 30;
const ADMIN_ALERT_MINUTES = 10;
const REMIND_MINUTES = 30;
const RETRY_WINDOW_MINUTES = 120; // waiting bookings without a pickup time are retried this long
const LATE_PICKUP_MINUTES = 30; // ...and bookings whose pickup time passed this long ago are not

const dbReady = () => mongoose.connection.readyState === 1;
const ms = (v) => { const t = new Date(v || 0).getTime(); return Number.isFinite(t) ? t : 0; };
const refOf = (ride) => String(ride._id || "").slice(-6).toUpperCase();
const idOf = (v) => (v && typeof v === "object" ? String(v._id || "") : v ? String(v) : "");
const stamp = (ride) => (dbReady() ? new Date() : new Date().toISOString());

// The pickup time of a booking: "YYYY-MM-DD HH:MM", or "HH:MM" on the day it was booked (local time).
function pickupTime(ride) {
  const v = String(ride.requestedTime || ride.scheduledTime || "").trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(v);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime();
  m = /^(\d{1,2}):(\d{2})$/.exec(v);
  if (m && ride.createdAt) {
    const d = new Date(ride.createdAt);
    d.setHours(+m[1], +m[2], 0, 0);
    return d.getTime();
  }
  return null;
}

const lastAssignedAt = (ride) => {
  const h = (ride.statusHistory || []).filter((x) => x.status === "assigned").pop();
  return h ? ms(h.at || h.createdAt) : 0;
};

async function loadRides(statuses) {
  if (dbReady()) return Ride.find({ status: mongoose.trusted({ $in: statuses }) });
  return (state.rides || []).filter((r) => statuses.includes(r.status));
}
const save = async (ride) => { if (typeof ride.save === "function") await ride.save(); };

// 1. The matched driver did not answer in time: next driver, or the administrators.
async function passOnUnanswered(ride, now) {
  if (ride.status !== "assigned" || ride.assignedByAdmin || !ride.acceptBy || ms(ride.acceptBy) > now) return false;
  const silent = idOf(ride.driver);
  ops.skipDriver(ride, silent);
  if (silent) ops.pushNotification(silent, "Ride passed on", `You did not accept trip #${refOf(ride)} in time, so it was given to another driver.`, ride._id);
  const alt = await ops.autoMatch(ride); // none while manual assignment is on
  ride.statusHistory = ride.statusHistory || [];
  if (alt) {
    ride.driver = alt._id;
    ops.applyMatchedVehicle(ride, alt);
    ops.setAcceptBy(ride, alt);
    ride.statusHistory.push({ status: "assigned", at: stamp(), by: "system", note: `${ops.matchNote(alt, "Reassigned to")}: the previous driver did not answer` });
    await save(ride);
    ops.announceMatch(ride, alt, { reassigned: true });
    return true;
  }
  ride.driver = null;
  ride.acceptBy = undefined;
  ride.status = "requested";
  ride.adminAlertedAt = stamp();
  ride.statusHistory.push({ status: "requested", at: stamp(), by: "system", note: "The driver did not answer and no other driver is available. Waiting for an administrator to assign a driver." });
  await save(ride);
  ops.pushNotification(idOf(ride.passenger), "Finding another driver", "Your driver did not answer. We are finding you another driver.", ride._id);
  await ops.notifyAdminsToAssign(ride, !dbReady(), `the driver did not answer${await ops.noOtherNote()}.`);
  return true;
}

// 2. A booking still waiting for a driver: try again (a driver may have come online).
async function retryWaiting(ride, now) {
  if (ride.status !== "requested" || idOf(ride.driver)) return false;
  const at = pickupTime(ride);
  if (at != null ? at < now - LATE_PICKUP_MINUTES * 60000 : ms(ride.createdAt) < now - RETRY_WINDOW_MINUTES * 60000) return false;
  const { assigned, driver } = await ops.autoAssign(ride, !dbReady());
  if (!assigned) return false;
  const admins = dbReady() ? await require("../models/User").find({ role: "admin" }).select("_id").lean() : (state.users || []).filter((u) => u.role === "admin");
  admins.forEach((a) => ops.pushNotification(a._id, "Ride auto-assigned", `Trip #${refOf(ride)} was waiting for a driver: ${ops.matchNote(driver)}.`, ride._id));
  return true;
}

// 3. An administrator's choice has not accepted: tell the administrators once.
async function alertAdminAssigned(ride, now) {
  if (ride.status !== "assigned" || !ride.assignedByAdmin || ride.adminAlertedAt) return false;
  const since = lastAssignedAt(ride);
  if (!since || since > now - ADMIN_ALERT_MINUTES * 60000) return false;
  ride.adminAlertedAt = stamp();
  await save(ride);
  await ops.notifyAdminsToAssign(ride, !dbReady(), `the driver you assigned has not accepted after ${ADMIN_ALERT_MINUTES} minutes.`);
  return true;
}

// 4. Pickup reminder for bookings made ahead of time.
async function remindPickup(ride, now) {
  if (ride.remindedAt || !["assigned", "accepted"].includes(ride.status)) return false;
  const at = pickupTime(ride);
  if (at == null || at <= now || at - now > REMIND_MINUTES * 60000) return false;
  if (at - ms(ride.createdAt) < (REMIND_MINUTES + 15) * 60000) return false; // booked for "now": no reminder
  ride.remindedAt = stamp();
  await save(ride);
  const hhmm = new Date(at).toTimeString().slice(0, 5);
  const mins = Math.max(1, Math.round((at - now) / 60000));
  const route = `${ride.pickup?.address || "-"} -> ${ride.dropoff?.address || "-"}`;
  ops.pushNotification(idOf(ride.passenger), "Ride reminder", `Your ride is at ${hhmm} (in about ${mins} min): ${route}.`, ride._id);
  if (idOf(ride.driver)) ops.pushNotification(idOf(ride.driver), "Pickup reminder", `Pickup at ${hhmm} (in about ${mins} min): ${route}.${ride.status === "assigned" ? " Please accept the ride." : ""}`, ride._id);
  return true;
}

let running = false;
// One pass over the open bookings. Returns how many were changed. Safe to call at any time.
// `rideIds` limits the pass to those bookings (tests).
async function sweep(now = Date.now(), { rideIds } = {}) {
  if (running) return 0;
  running = true;
  let changed = 0;
  try {
    const only = rideIds ? new Set(rideIds.map(String)) : null;
    const rides = (await loadRides(["requested", "assigned", "accepted"])).filter((r) => !only || only.has(String(r._id)));
    for (const ride of rides) {
      try {
        if (await passOnUnanswered(ride, now)) changed++;
        else if (await retryWaiting(ride, now)) changed++;
        else if (await alertAdminAssigned(ride, now)) changed++;
        if (await remindPickup(ride, now)) changed++;
      } catch (e) {
        console.error(`Ride sweep #${refOf(ride)}:`, e.message);
      }
    }
    if (changed && !dbReady()) persistState();
  } finally {
    running = false;
  }
  return changed;
}

let timer = null;
function startRideSweeper() {
  if (timer) return;
  timer = setInterval(() => { sweep().catch((e) => console.error("Ride sweep:", e.message)); }, SWEEP_SECONDS * 1000);
  if (timer.unref) timer.unref();
}
function stopRideSweeper() { if (timer) clearInterval(timer); timer = null; }

module.exports = { sweep, startRideSweeper, stopRideSweeper, pickupTime, SWEEP_SECONDS, ADMIN_ALERT_MINUTES, REMIND_MINUTES };
