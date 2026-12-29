// Waiting time and parking fees: admin settings, the rules saved at booking, the driver's
// actions during a trip, the final fare, commission, payments made before the extra charges.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { PNG } = require("./helpers");

function registerTripChargesTests(ctx) {
  const T = {};
  const TC = require("../src/utils/tripCharges");
  const form = async (url, fields = {}, file, token = T.drv) => {
    const f = new FormData();
    Object.entries(fields).forEach(([k, v]) => f.append(k, String(v)));
    if (file) f.append("receipt", new Blob([file], { type: "image/png" }), "receipt.png");
    const res = await fetch(`${ctx.baseUrl}/api${url}`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: f });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  // Books a ride and takes it to "arrived" (pickup) with the shared test driver.
  const tripToArrived = async () => {
    const r = await ctx.api.post("/rides", { pickup: { address: "Kigali Heights", coordinates: [30.062, -1.944] }, dropoff: { address: "Kimironko", coordinates: [30.12, -1.95] }, distance: 4 }, { token: T.pax });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const id = String(r.body.data._id);
    const a = await ctx.api.put(`/admin/rides/${id}/assign`, { driverId: T.drvId, scheduledTime: "now" }, { token: T.admin });
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/accept`, {}, { token: T.drv })).status, 200);
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/arrive`, {}, { token: T.drv })).status, 200);
    return { id, chargePolicy: r.body.data.chargePolicy };
  };
  const start = async (id) => {
    const otp = (await ctx.api.get(`/rides/${id}`, { token: T.pax })).body.data.otp;
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/confirm-pickup`, {}, { token: T.drv })).status, 200);
    const ok = await ctx.api.put(`/drivers/rides/${id}/start`, { otp }, { token: T.drv });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
  };

  test("waiting & parking: the charge maths", () => {
    const policy = {
      pickupWaiting: { enabled: true, freeMinutes: 5, feePerMinute: 100, maxMinutes: 60 },
      stopWaiting: { enabled: true, freeMinutes: 3, feePerMinute: 50, maxMinutes: 120 },
      parking: { enabled: true, maxPerTrip: 3000, maxEntries: 5 },
    };
    const t0 = new Date("2026-01-01T08:00:00Z");
    const at = (m) => new Date(t0.getTime() + m * 60000).toISOString();
    const ride = {
      status: "completed",
      statusHistory: [{ status: "arrived", at: at(0) }, { status: "in_progress", at: at(12.5) }],
      waitStops: [{ startedAt: at(20), endedAt: at(30) }, { startedAt: at(40), endedAt: at(42) }],
      parkingFees: [{ amount: 1000 }, { amount: 2500 }, { amount: 900, status: "removed" }],
    };
    const c = TC.computeWith(policy, ride);
    assert.equal(c.pickupWaiting.minutes, 12);
    assert.equal(c.pickupWaiting.chargedMinutes, 7, "12.5 min waited, 5 free");
    assert.equal(c.pickupWaiting.fee, 700);
    assert.equal(c.stopWaiting.chargedMinutes, 7, "each stop has its own free minutes: (10-3) + 0");
    assert.equal(c.stopWaiting.fee, 350);
    assert.equal(c.parking.recorded, 3500, "removed entries do not count");
    assert.equal(c.parking.fee, 3000, "capped at the maximum per trip");
    assert.equal(c.total, 4050);
    // Switched off: nothing is charged.
    const off = TC.computeWith({ pickupWaiting: { enabled: false, feePerMinute: 100 }, stopWaiting: {}, parking: { enabled: false } }, ride);
    assert.equal(off.total, 0);
    // A long wait is capped.
    const capped = TC.computeWith(policy, { ...ride, statusHistory: [{ status: "arrived", at: at(0) }, { status: "in_progress", at: at(500) }], waitStops: [], parkingFees: [] });
    assert.equal(capped.pickupWaiting.chargedMinutes, 60);
  });

  test("waiting & parking: only administrators change the settings; input is checked and logged", async () => {
    T.admin = (await ctx.api.post("/auth/login", ctx.creds.admin)).body.data.token;
    assert.ok(ctx.completedTrip?.driver?.token, "accounts from the security tests");
    T.pax = ctx.completedTrip.passenger.token;
    T.drv = ctx.completedTrip.driver.token;
    T.drvId = ctx.completedTrip.driver.id;
    for (const token of [T.pax, T.drv]) {
      assert.equal((await ctx.api.get("/admin/trip-charges", { token })).status, 403);
      assert.equal((await ctx.api.put("/admin/trip-charges", { parking: { enabled: true } }, { token })).status, 403);
    }
    const def = await ctx.api.get("/admin/trip-charges", { token: T.admin });
    assert.equal(def.status, 200);
    assert.equal(def.body.data.parking.enabled, false, "off until an administrator switches it on");
    for (const bad of [{ pickupWaiting: { feePerMinute: -1 } }, { stopWaiting: { freeMinutes: 2.5 } }, { parking: { maxEntries: 0 } }, { pickupWaiting: { maxMinutes: "x" } }]) {
      assert.equal((await ctx.api.put("/admin/trip-charges", bad, { token: T.admin })).status, 400, JSON.stringify(bad));
    }
    const saved = await ctx.api.put("/admin/trip-charges", {
      pickupWaiting: { enabled: true, freeMinutes: 0, feePerMinute: 100, maxMinutes: 60 },
      stopWaiting: { enabled: true, freeMinutes: 0, feePerMinute: 100, maxMinutes: 60 },
      parking: { enabled: true, maxPerTrip: 5000, maxEntries: 2, receiptRequiredAbove: 2000, allowOther: true },
    }, { token: T.admin });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.data.parking.maxEntries, 2);
    const again = await ctx.api.get("/admin/trip-charges", { token: T.admin });
    assert.equal(again.body.data.stopWaiting.enabled, true, "saved");
    const logs = await require("../src/utils/audit").listAudit({ action: "pricing.trip_charges" });
    assert.ok(logs.length >= 1, "change is logged");
    // Passengers see the rules before booking.
    const pol = await ctx.api.get("/rides/charge-policy", { token: T.pax });
    assert.equal(pol.status, 200);
    assert.equal(pol.body.data.parking.enabled, true);
  });

  test("waiting & parking: the driver records stops and parking; the passenger pays them at the end", async () => {
    const { id, chargePolicy } = await tripToArrived();
    T.rideId = id;
    assert.equal(chargePolicy?.parking?.enabled, true, "rules saved on the ride at booking");
    // Only the ride's driver can add charges.
    assert.equal((await form(`/drivers/rides/${id}/parking`, { amount: 500 }, null, T.pax)).status, 403);
    // Stops only during the trip.
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/wait`, { action: "start" }, { token: T.drv })).status, 400);
    // Parking: amount checked, receipt needed above the set amount, limits enforced.
    assert.equal((await form(`/drivers/rides/${id}/parking`, { amount: -5 })).status, 400);
    assert.equal((await form(`/drivers/rides/${id}/parking`, { amount: 2500 })).status, 400, "receipt required above 2,000");
    const p1 = await form(`/drivers/rides/${id}/parking`, { amount: 2500, note: "Kigali Heights <b>parking</b>" }, PNG);
    assert.equal(p1.status, 201, JSON.stringify(p1.body));
    const entry = p1.body.data.parkingFees[0];
    assert.equal(entry.hasReceipt, true);
    assert.equal(entry.receipt, undefined, "receipt reference is not exposed");
    assert.ok(!entry.note.includes("<"), "note is cleaned");
    assert.equal(p1.body.data.liveCharges.parking.fee, 2500);
    const tooMuch = await form(`/drivers/rides/${id}/parking`, { amount: 3000 }, PNG);
    assert.equal(tooMuch.status, 400, "limited to 5,000 per trip");
    const p2 = await form(`/drivers/rides/${id}/parking`, { amount: 1000 });
    assert.equal(p2.status, 201);
    assert.equal((await form(`/drivers/rides/${id}/parking`, { amount: 100 })).status, 400, "at most 2 entries");
    // Remove one, add it again.
    const removed = await ctx.api.del(`/drivers/rides/${id}/parking/${p2.body.data.parkingFees[1]._id}`, { token: T.drv });
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    assert.equal(removed.body.data.liveCharges.parking.fee, 2500);
    assert.equal((await form(`/drivers/rides/${id}/parking`, { amount: 1500 })).status, 201);

    await start(id);
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/wait`, { action: "end" }, { token: T.drv })).status, 409, "no stop to end");
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/wait`, { action: "start" }, { token: T.drv })).status, 200);
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/wait`, { action: "start" }, { token: T.drv })).status, 409, "one stop at a time");
    const mid = await ctx.api.get(`/rides/${id}`, { token: T.pax });
    assert.equal(mid.body.data.liveCharges.stopWaiting.running, true, "passenger sees the stop clock");
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/wait`, { action: "end" }, { token: T.drv })).status, 200);

    // Everyone on the ride can see the charges with receipt links; others cannot.
    const view = await ctx.api.get(`/rides/${id}/charges`, { token: T.pax });
    assert.equal(view.status, 200);
    assert.match(view.body.data.parkingFees[0].receiptUrl, /\/api\/files\//);
    assert.equal(view.body.data.parkingFees.filter((e) => e.status !== "removed").length, 2);

    const done = await ctx.api.put(`/drivers/rides/${id}/complete`, {}, { token: T.drv });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    const ride = (await ctx.api.get(`/rides/${id}`, { token: T.pax })).body.data;
    assert.equal(ride.extraCharges.parking.fee, 4000);
    assert.equal(ride.fare, ride.baseFare + ride.extraCharges.total, "fare = trip fare + extra charges");
    assert.ok(ride.baseFare > 0);
    assert.equal(ride.liveCharges, undefined, "no live clock after the trip");
    assert.equal((await form(`/drivers/rides/${id}/parking`, { amount: 100 })).status, 400, "at most 2 entries, also after the trip");
    T.fare = ride.fare;
    T.base = ride.baseFare;
  });

  test("waiting & parking: no commission on parking; the passenger pays the full fare", async () => {
    const { rideMoney } = require("../src/utils/money");
    const m = rideMoney({ status: "completed", fare: T.fare, extraCharges: { parking: { fee: 4000 } } });
    assert.equal(m.commission, Math.round((T.fare - 4000) * 0.2));
    assert.equal(m.driverNet, T.fare - m.commission);
    const paid = await ctx.api.put(`/rides/${T.rideId}/pay`, { paymentMethod: "cash" }, { token: T.pax });
    assert.equal(paid.status, 200, JSON.stringify(paid.body));
    const ride = (await ctx.api.get(`/rides/${T.rideId}`, { token: T.pax })).body.data;
    assert.equal(ride.paymentStatus, "paid");
    assert.equal(ride.amountPaid, T.fare);
  });

  test("waiting & parking: paid before the trip ended, only the extra charges are due", async () => {
    const { id } = await tripToArrived();
    const before = await ctx.api.put(`/rides/${id}/pay`, { paymentMethod: "cash" }, { token: T.pax });
    assert.equal(before.status, 200, JSON.stringify(before.body));
    const first = (await ctx.api.get(`/rides/${id}`, { token: T.pax })).body.data.amountPaid;
    assert.equal((await form(`/drivers/rides/${id}/parking`, { amount: 1200 })).status, 201);
    await start(id);
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/complete`, {}, { token: T.drv })).status, 200);
    let ride = (await ctx.api.get(`/rides/${id}`, { token: T.pax })).body.data;
    assert.equal(ride.paymentStatus, "pending", "balance due");
    assert.equal(ride.prepaid.amount, first);
    assert.ok(ride.fare >= first + 1200);
    const bal = await ctx.api.put(`/rides/${id}/pay`, { paymentMethod: "cash" }, { token: T.pax });
    assert.equal(bal.status, 200, JSON.stringify(bal.body));
    ride = (await ctx.api.get(`/rides/${id}`, { token: T.pax })).body.data;
    assert.equal(ride.paymentStatus, "paid");
    assert.equal(ride.amountPaid, ride.fare, "both payments together");
  });

  test("waiting & parking: an administrator can remove a parking fee from an unpaid ride", async () => {
    const { id } = await tripToArrived();
    const add = await form(`/drivers/rides/${id}/parking`, { amount: 1000 });
    assert.equal(add.status, 201);
    await start(id);
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/complete`, {}, { token: T.drv })).status, 200);
    const fare = (await ctx.api.get(`/rides/${id}`, { token: T.pax })).body.data.fare;
    const entryId = add.body.data.parkingFees[0]._id;
    assert.equal((await ctx.api.post(`/admin/rides/${id}/parking/${entryId}/remove`, { reason: "x" }, { token: T.admin })).status, 400, "reason needed");
    assert.equal((await ctx.api.post(`/admin/rides/${id}/parking/${entryId}/remove`, { reason: "No receipt" }, { token: T.drv })).status, 403);
    const r = await ctx.api.post(`/admin/rides/${id}/parking/${entryId}/remove`, { reason: "No valid receipt" }, { token: T.admin });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.fare, fare - 1000);
  });

  test("waiting & parking: known places have a fee set by administrators (airport); parking can be added after arrival until paid", async () => {
    // Places: only administrators set them; names and fees are checked.
    for (const bad of [{ parking: { places: [{ name: "", fee: 100 }] } }, { parking: { places: [{ name: "Airport", fee: -1 }] } }, { parking: { places: "x" } }]) {
      assert.equal((await ctx.api.put("/admin/trip-charges", bad, { token: T.admin })).status, 400, JSON.stringify(bad));
    }
    const set = await ctx.api.put("/admin/trip-charges", { parking: { enabled: true, maxPerTrip: 20000, maxEntries: 5, receiptRequiredAbove: 2000, allowOther: false, places: [
      { id: "airport", name: "Kigali International Airport", fee: 3000, airport: true },
      { name: "Kigali Heights parking", fee: 500 },
      { name: "Not priced yet", fee: 0 },
    ] } }, { token: T.admin });
    assert.equal(set.status, 200, JSON.stringify(set.body));
    const list = await ctx.api.get("/drivers/parking-places", { token: T.drv });
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.data.places.map((p) => p.fee), [3000, 500], "places with no fee are not offered");
    assert.equal(list.body.data.allowOther, false);

    const { id } = await tripToArrived();
    assert.equal((await form(`/drivers/rides/${id}/parking`, { amount: 700 })).status, 400, "only listed places when other amounts are off");
    assert.equal((await form(`/drivers/rides/${id}/parking`, { placeId: "nope" })).status, 400);
    const air = await form(`/drivers/rides/${id}/parking`, { placeId: "airport", amount: 1 });
    assert.equal(air.status, 201, JSON.stringify(air.body));
    assert.equal(air.body.data.parkingFees[0].amount, 3000, "the airport fee set by administrators, not the driver's amount");
    assert.equal(air.body.data.parkingFees[0].airport, true);
    await start(id);
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/complete`, {}, { token: T.drv })).status, 200);
    const before = (await ctx.api.get(`/rides/${id}`, { token: T.pax })).body.data;
    // After "Arrived at destination", before payment: parking can still be added; the fare follows.
    const after = await form(`/drivers/rides/${id}/parking`, { placeId: list.body.data.places[1].id });
    assert.equal(after.status, 201, JSON.stringify(after.body));
    let ride = (await ctx.api.get(`/rides/${id}`, { token: T.pax })).body.data;
    assert.equal(ride.fare, before.fare + 500);
    assert.equal(ride.extraCharges.parking.fee, 3500);
    const rm = await ctx.api.del(`/drivers/rides/${id}/parking/${after.body.data.parkingFees[1]._id}`, { token: T.drv });
    assert.equal(rm.status, 200, JSON.stringify(rm.body));
    ride = (await ctx.api.get(`/rides/${id}`, { token: T.pax })).body.data;
    assert.equal(ride.fare, before.fare);
    // Once paid, it is closed.
    assert.equal((await ctx.api.put(`/rides/${id}/pay`, { paymentMethod: "cash" }, { token: T.pax })).status, 200);
    assert.equal((await form(`/drivers/rides/${id}/parking`, { placeId: "airport" })).status, 400, "closed once paid");
    // Switch everything off again for any later suite.
    await ctx.api.put("/admin/trip-charges", { pickupWaiting: { enabled: false }, stopWaiting: { enabled: false }, parking: { enabled: false } }, { token: T.admin });
  });
}

module.exports = { registerTripChargesTests };
