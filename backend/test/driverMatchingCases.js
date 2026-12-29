// Automatic driver matching (utils/vehicleCategories.findDriverForCategory, offline store):
// favourite drivers first, then nearby best-rated, then the nearest; drivers finishing a nearby
// trip only when nobody is free; nobody -> the booking waits for an administrator.
const { test } = require("node:test");
const assert = require("node:assert/strict");

function registerDriverMatchingTests() {
  const { state } = require("../src/utils/fallbackStore");
  const VC = require("../src/utils/vehicleCategories");
  const { reassignOrCancel } = require("../src/utils/rideOps");

  // Far from the seeded data, so only the drivers made here are within reach.
  const P = { lat: -1.4999, lng: 29.6345 };
  const at = (dLatKm, dLngKm = 0) => ({ type: "Point", coordinates: [P.lng + dLngKm / 111, P.lat + dLatKm / 111] });
  const pickup = { address: "Test pickup", ...at(0) };
  const category = { _id: "cat-match-test", key: "match-test", eligibleVehicleTypes: ["car"], capacity: 4 };
  const PASSENGER = "match-passenger";
  const made = { users: [], rides: [], ratings: [] };

  const driver = (id, { km = 1, rating = 4, online = true } = {}) => {
    const u = { _id: id, name: id, role: "driver", phone: `+2507${String(made.users.length).padStart(8, "0")}`, isVerified: true, verificationStatus: "approved", isOnline: online, vehicleType: "car", rating, lastLocation: at(km) };
    state.users.push(u); made.users.push(u);
    return u;
  };
  const ride = (fields) => {
    const r = { _id: `ride-match-${made.rides.length}-${Date.now()}`, passenger: "someone-else", pickup: { address: "A", ...at(20) }, dropoff: { address: "B", ...at(0.5) }, statusHistory: [], ...fields };
    state.rides.push(r); made.rides.push(r);
    return r;
  };
  const rate = (toUser, stars) => { const r = { _id: `rat-match-${made.ratings.length}`, ride: "x", fromUser: PASSENGER, toUser, fromRole: "passenger", stars }; state.ratings = state.ratings || []; state.ratings.push(r); made.ratings.push(r); };
  const match = (extra = {}) => VC.findDriverForCategory({ pickup, category, passengers: 1, passengerId: PASSENGER, ...extra });

  // Every other driver goes offline for the duration of a test, and comes back after.
  const isolated = (fn) => async () => {
    const others = state.users.filter((u) => u.role === "driver" && !made.users.includes(u));
    const saved = others.map((u) => [u, u.isOnline, state.online?.[u._id]]);
    others.forEach((u) => { u.isOnline = false; if (state.online) delete state.online[u._id]; });
    try { await fn(); } finally {
      saved.forEach(([u, on, live]) => { u.isOnline = on; if (live !== undefined) state.online[u._id] = live; });
      state.users = state.users.filter((u) => !made.users.includes(u));
      state.rides = state.rides.filter((r) => !made.rides.includes(r));
      state.ratings = (state.ratings || []).filter((r) => !made.ratings.includes(r));
      made.users = []; made.rides = []; made.ratings = [];
      require("../src/utils/fallbackStore").persistState(); // the data file no longer holds the test drivers
    }
  };

  test("matching: a driver the passenger rated 4-5 stars comes before a nearer driver", isolated(async () => {
    driver("near-unknown", { km: 0.5, rating: 5 });
    driver("fav-further", { km: 6, rating: 3.5 });
    rate("fav-further", 5);
    const d = await match();
    assert.equal(d._id, "fav-further");
    assert.equal(d.favourite, true);
  }));

  test("matching: a low rating (1-3 stars) does not make a favourite", isolated(async () => {
    driver("near", { km: 0.5 });
    driver("rated-low", { km: 2 });
    rate("rated-low", 3);
    assert.equal((await match())._id, "near");
  }));

  test("matching: without favourites, the best-rated driver close to the pickup, then the nearest", isolated(async () => {
    driver("closest-ok", { km: 0.3, rating: 4.1 });
    driver("close-best", { km: 3, rating: 4.9 });
    driver("far-best", { km: 12, rating: 5 });
    const d = await match();
    assert.equal(d._id, "close-best");
    assert.equal(d.favourite, false);
    assert.equal(d.endingSoonMinutes, null);
  }));

  test("matching: a free driver always comes before one finishing a trip", isolated(async () => {
    driver("free-far", { km: 15 });
    const busy = driver("busy-near", { km: 0.5 });
    ride({ driver: busy._id, status: "in_progress", dropoff: { address: "B", ...at(0.6) } });
    assert.equal((await match())._id, "free-far");
  }));

  test("matching: nobody free -> a driver finishing a nearby trip within about 10 minutes", isolated(async () => {
    const soon = driver("ending-soon", { km: 1 });               // 1 km from their drop-off: ~3 min left
    ride({ driver: soon._id, status: "in_progress", dropoff: { address: "Near the pickup", ...at(0) } });
    const long = driver("ending-late", { km: 15 });              // 15 km from their drop-off: ~47 min left
    ride({ driver: long._id, status: "in_progress", dropoff: { address: "Near the pickup", ...at(0) } });
    const d = await match();
    assert.equal(d._id, "ending-soon");
    assert.ok(d.endingSoonMinutes >= 1 && d.endingSoonMinutes <= 10, `minutes left: ${d.endingSoonMinutes}`);
  }));

  test("matching: drivers finishing a trip are skipped when far from the pickup, or already booked next", isolated(async () => {
    const away = driver("ends-far-away", { km: 40 });             // drop-off 40 km from the pickup
    ride({ driver: away._id, status: "in_progress", dropoff: { address: "Far", ...at(40.5) } });
    const queued = driver("already-queued", { km: 0.5 });
    ride({ driver: queued._id, status: "in_progress", dropoff: { address: "B", ...at(0.6) } });
    ride({ driver: queued._id, status: "assigned" });            // a next booking already waits for them
    assert.equal(await match(), null);
  }));

  test("matching: a declined ride with no other driver goes back to the administrators, not cancelled", isolated(async () => {
    const d = driver("decliner", { km: 1 });
    const r = ride({ driver: d._id, passenger: PASSENGER, status: "assigned", vehicleCategory: null, pickup });
    const out = await reassignOrCancel({ rideId: r._id, rejectingDriverId: d._id, reason: "Car broke down", expectedDriverId: d._id });
    assert.equal(out.reassigned, false);
    assert.equal(out.needsAdmin, true);
    assert.equal(r.status, "requested");
    assert.equal(r.driver, null);
    assert.match(r.statusHistory.at(-1).note, /Waiting for an administrator/);
    const admins = state.users.filter((u) => u.role === "admin").map((u) => String(u._id));
    const ref = String(r._id).slice(-6).toUpperCase();
    assert.ok((state.notifications || []).some((n) => admins.includes(String(n.user)) && n.title === "Ride needs a driver" && n.message.includes(ref)), "an administrator is told to assign a driver");
    assert.deepEqual(r.skippedDrivers, ["decliner"]);
  }));

  // ---- background dispatch (utils/rideSweeper.js) ----
  const { sweep, pickupTime } = require("../src/utils/rideSweeper");
  const MIN = 60000;
  const iso = (t) => new Date(t).toISOString();
  const adminTold = (title, ride) => {
    const admins = state.users.filter((u) => u.role === "admin").map((u) => String(u._id));
    const ref = String(ride._id).slice(-6).toUpperCase();
    return (state.notifications || []).filter((n) => admins.includes(String(n.user)) && n.title === title && n.message.includes(ref)).length;
  };
  const toldUser = (userId, title, ride) => (state.notifications || []).some((n) => String(n.user) === String(userId) && n.title === title && String(n.ride || "") === String(ride._id));
  const localStamp = (t) => { const d = new Date(t); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };

  test("dispatch: a matched driver who does not accept in time is skipped; the next driver gets the ride", isolated(async () => {
    const silent = driver("silent", { km: 0.5 });
    driver("next-one", { km: 2 });
    const now = Date.now();
    const r = ride({ driver: silent._id, passenger: PASSENGER, status: "assigned", assignedByAdmin: false, pickup, acceptBy: iso(now - 1000), createdAt: iso(now - 5 * MIN) });
    assert.equal(await sweep(now, { rideIds: [r._id] }), 1);
    assert.equal(r.status, "assigned");
    assert.equal(String(r.driver), "next-one");
    assert.deepEqual(r.skippedDrivers, ["silent"]);
    assert.ok(new Date(r.acceptBy).getTime() > now, "the new driver gets a fresh deadline");
    assert.ok(toldUser("silent", "Ride passed on", r));
    assert.equal(await sweep(now, { rideIds: [r._id] }), 0, "nothing more to do before the new deadline");
  }));

  test("dispatch: nobody else answers -> back to the administrators, told once", isolated(async () => {
    const silent = driver("silent-only", { km: 0.5 });
    const now = Date.now();
    const r = ride({ driver: silent._id, passenger: PASSENGER, status: "assigned", assignedByAdmin: false, pickup, acceptBy: iso(now - 1000), createdAt: iso(now - 5 * MIN) });
    await sweep(now, { rideIds: [r._id] });
    assert.equal(r.status, "requested");
    assert.equal(r.driver, null);
    assert.equal(adminTold("Ride needs a driver", r), 1);
    assert.ok(toldUser(PASSENGER, "Finding another driver", r));
  }));

  test("dispatch: a waiting booking is matched when a driver comes online (not the one who was skipped)", isolated(async () => {
    const now = Date.now();
    const skipped = driver("was-skipped", { km: 0.3 });
    const r = ride({ driver: null, passenger: PASSENGER, status: "requested", pickup, skippedDrivers: [skipped._id], createdAt: iso(now - 10 * MIN) });
    assert.equal(await sweep(now, { rideIds: [r._id] }), 0, "only the skipped driver is online");
    driver("came-online", { km: 3 });
    assert.equal(await sweep(now, { rideIds: [r._id] }), 1);
    assert.equal(r.status, "assigned");
    assert.equal(String(r.driver), "came-online");
    assert.equal(adminTold("Ride auto-assigned", r), 1);
  }));

  test("dispatch: old waiting bookings are left alone", isolated(async () => {
    driver("free", { km: 0.3 });
    const now = Date.now();
    const old = ride({ driver: null, status: "requested", pickup, createdAt: iso(now - 5 * 60 * MIN), requestedTime: "" });
    const missed = ride({ driver: null, status: "requested", pickup, createdAt: iso(now - 3 * 60 * MIN), requestedTime: localStamp(now - 60 * MIN) });
    assert.equal(await sweep(now, { rideIds: [old._id, missed._id] }), 0);
    assert.equal(old.status, "requested");
    assert.equal(missed.status, "requested");
  }));

  test("dispatch: an administrator's driver who has not accepted after 10 minutes -> administrators told once", isolated(async () => {
    const d = driver("admin-pick", { km: 1 });
    const now = Date.now();
    const r = ride({ driver: d._id, status: "assigned", assignedByAdmin: true, pickup, createdAt: iso(now - 30 * MIN), statusHistory: [{ status: "assigned", at: iso(now - 11 * MIN), by: "admin" }] });
    assert.equal(await sweep(now, { rideIds: [r._id] }), 1);
    assert.equal(await sweep(now, { rideIds: [r._id] }), 0);
    assert.equal(adminTold("Ride needs a driver", r), 1);
    assert.equal(String(r.driver), "admin-pick", "the administrator's choice is kept");
  }));

  test("dispatch: a booking made ahead gets one reminder about 30 minutes before pickup", isolated(async () => {
    const d = driver("booked-ahead", { km: 1 });
    const now = Date.now();
    const r = ride({ driver: d._id, passenger: PASSENGER, status: "accepted", pickup, createdAt: iso(now - 3 * 60 * MIN), requestedTime: localStamp(now + 20 * MIN) });
    const soonBooked = ride({ driver: d._id, passenger: PASSENGER, status: "accepted", pickup, createdAt: iso(now - 5 * MIN), requestedTime: localStamp(now + 20 * MIN) });
    assert.equal(await sweep(now, { rideIds: [r._id, soonBooked._id] }), 1);
    assert.ok(toldUser(PASSENGER, "Ride reminder", r));
    assert.ok(toldUser("booked-ahead", "Pickup reminder", r));
    assert.ok(!toldUser(PASSENGER, "Ride reminder", soonBooked), "a ride booked for now gets no reminder");
    assert.equal(await sweep(now, { rideIds: [r._id] }), 0, "only one reminder");
  }));

  test("dispatch: pickup time is read from 'YYYY-MM-DD HH:MM' and from 'HH:MM' on the booking day", () => {
    assert.equal(pickupTime({ requestedTime: "2027-01-05 08:30" }), new Date(2027, 0, 5, 8, 30).getTime());
    const created = new Date(2027, 0, 5, 7, 0).toISOString();
    assert.equal(pickupTime({ requestedTime: "09:15", createdAt: created }), new Date(2027, 0, 5, 9, 15).getTime());
    assert.equal(pickupTime({ requestedTime: "" }), null);
  });

  // ---- Settings > Driver assignment: auto (the system picks) or manual (administrators assign) ----
  const AS = require("../src/utils/assignmentSettings");
  const { autoAssign } = require("../src/utils/rideOps");
  const manualMode = (fn) => isolated(async () => {
    const before = state.settings?.assignment;
    await AS.saveAssignmentSettings({ mode: "manual" });
    try { await fn(); } finally {
      if (before === undefined) { if (state.settings) delete state.settings.assignment; } else state.settings.assignment = before;
    }
  });

  test("assignment setting: auto by default; only 'auto' or 'manual' can be saved", async () => {
    const before = state.settings?.assignment;
    if (state.settings) delete state.settings.assignment;
    try {
      assert.equal((await AS.getAssignmentSettings()).mode, "auto");
      await assert.rejects(AS.saveAssignmentSettings({ mode: "sometimes" }), (e) => e.statusCode === 400);
      assert.equal((await AS.saveAssignmentSettings({ mode: "manual" })).mode, "manual");
      assert.equal(await AS.isAutoAssignOn(), false);
    } finally { if (before === undefined) delete state.settings.assignment; else state.settings.assignment = before; }
  });

  test("manual assignment: a new booking is not given to a free driver; it waits for an administrator", manualMode(async () => {
    driver("free-but-manual", { km: 0.3 });
    const r = ride({ driver: null, passenger: PASSENGER, status: "requested", pickup, vehicleCategory: "car", createdAt: iso(Date.now()) });
    const out = await autoAssign(r, true);
    assert.equal(out.assigned, false);
    assert.equal(out.manual, true);
    assert.equal(r.status, "requested");
    assert.ok(!r.driver);
  }));

  test("manual assignment: the background job does not match waiting bookings", manualMode(async () => {
    driver("online-now", { km: 0.3 });
    const now = Date.now();
    const r = ride({ driver: null, passenger: PASSENGER, status: "requested", pickup, createdAt: iso(now - 5 * MIN) });
    assert.equal(await sweep(now, { rideIds: [r._id] }), 0);
    assert.equal(r.status, "requested");
    assert.ok(!r.driver);
  }));

  test("manual assignment: a declined or unanswered ride goes to the administrators, not to the next driver", manualMode(async () => {
    const first = driver("declines", { km: 0.5 });
    driver("would-be-next", { km: 1 });
    const now = Date.now();
    const declined = ride({ driver: first._id, passenger: PASSENGER, status: "assigned", assignedByAdmin: true, pickup, createdAt: iso(now) });
    const out = await reassignOrCancel({ rideId: declined._id, rejectingDriverId: first._id, reason: "Car problem" });
    assert.equal(out.needsAdmin, true);
    assert.equal(declined.status, "requested");
    const silent = driver("silent-manual", { km: 0.5 });
    const unanswered = ride({ driver: silent._id, passenger: PASSENGER, status: "assigned", assignedByAdmin: false, pickup, acceptBy: iso(now - 1000), createdAt: iso(now - 5 * MIN) });
    await sweep(now, { rideIds: [unanswered._id] });
    assert.equal(unanswered.status, "requested");
    assert.ok(!unanswered.driver);
    const admins = state.users.filter((u) => u.role === "admin").map((u) => String(u._id));
    const alerts = (state.notifications || []).filter((n) => admins.includes(String(n.user)) && n.title === "Ride needs a driver" && String(n.ride) === String(unanswered._id));
    assert.equal(alerts.length, 1, "the administrators are told once");
    assert.match(alerts[0].message, /manual assignment is on/);
  }));
}

module.exports = { registerDriverMatchingTests };
