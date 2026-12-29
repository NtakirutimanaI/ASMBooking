// Trip code at assignment, End Trip and the fare split, cash debt and its payment.
const { test } = require("node:test");
const assert = require("node:assert/strict");

function registerSettlementTests(ctx) {
  const T = {};
  const offline = () => ctx.mode === "offline";
  const setMoney = async (userId, fields) => {
    if (offline()) Object.assign(require("../src/utils/fallbackStore").state.users.find((u) => String(u._id) === String(userId)), fields);
    else await require("../src/models/User").updateOne({ _id: userId }, fields);
  };
  // Books, assigns, accepts and drives a trip to "completed" (Arrived at destination).
  const completedTrip = async (paymentMethod) => {
    const r = await ctx.api.post("/rides", { pickup: { address: "Kigali Heights", coordinates: [30.062, -1.944] }, dropoff: { address: "Kimironko", coordinates: [30.12, -1.95] }, distance: 4, paymentMethod }, { token: T.pax });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const id = String(r.body.data._id);
    assert.equal((await ctx.api.put(`/admin/rides/${id}/assign`, { driverId: T.drvId, scheduledTime: "now" }, { token: T.admin })).status, 200);
    // The code exists as soon as the driver is assigned, and the passenger sees it.
    const code = (await ctx.api.get(`/rides/${id}`, { token: T.pax })).body.data.otp;
    assert.match(String(code), /^\d{6}$/, "trip code issued at assignment");
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/accept`, {}, { token: T.drv })).status, 200);
    assert.equal((await ctx.api.get(`/rides/${id}`, { token: T.pax })).body.data.otp, code, "accepting keeps the same code");
    for (const step of ["arrive", "confirm-pickup"]) assert.equal((await ctx.api.put(`/drivers/rides/${id}/${step}`, {}, { token: T.drv })).status, 200, step);
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/start`, { otp: "000000" === code ? "111111" : "000000" }, { token: T.drv })).status, 400, "a wrong code cannot start the trip");
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/start`, { otp: code }, { token: T.drv })).status, 200);
    const done = await ctx.api.put(`/drivers/rides/${id}/complete`, {}, { token: T.drv });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    return { id, fare: Number(done.body.data.fare) };
  };
  const money = async () => (await ctx.api.get("/earnings/wallet", { token: T.drv })).body.data;

  test("settlement: fare split is set by administrators only and must add up to 100%", async () => {
    T.admin = (await ctx.api.post("/auth/login", ctx.creds.admin)).body.data.token;
    assert.ok(ctx.completedTrip?.driver?.token, "accounts from the security tests");
    T.pax = ctx.completedTrip.passenger.token;
    T.drv = ctx.completedTrip.driver.token;
    T.drvId = ctx.completedTrip.driver.id;
    assert.equal((await ctx.api.get("/admin/payment-split", { token: T.drv })).status, 403);
    const def = await ctx.api.get("/admin/payment-split", { token: T.admin });
    assert.equal(def.status, 200);
    assert.equal(def.body.data.driverPercent + def.body.data.systemPercent + def.body.data.providerPercent, 100);
    assert.equal((await ctx.api.put("/admin/payment-split", { driverPercent: 80, systemPercent: 30, providerPercent: 2 }, { token: T.admin })).status, 400);
    const ok = await ctx.api.put("/admin/payment-split", { driverPercent: 80, systemPercent: 18, providerPercent: 2, systemNumber: "+250796290938", systemNumberName: "DIRECT RIDE" }, { token: T.admin });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    // The fare split is the one commission: pricing settings, reports and bills follow it.
    assert.equal((await ctx.api.put("/admin/payment-split", { driverPercent: 75, systemPercent: 23, providerPercent: 2, minWithdrawal: 1500 }, { token: T.admin })).status, 200);
    const st = await ctx.api.get("/admin/settings", { token: T.admin });
    assert.equal(st.body.data.commissionRate, 0.25);
    assert.equal(require("../src/utils/money").commissionRate(), 0.25);
    assert.equal(require("../src/utils/money").rideMoney({ status: "completed", fare: 10000 }).commission, 2500);
    assert.equal((await ctx.api.post("/earnings/withdraw", { amount: 1200 }, { token: T.drv })).status, 400, "below the minimum set by administrators");
    // Any split adding up to 100% is allowed, even a driver share below half; pricing still saves.
    const low = await ctx.api.put("/admin/payment-split", { driverPercent: 30, systemPercent: 68, providerPercent: 2 }, { token: T.admin });
    assert.equal(low.status, 200, JSON.stringify(low.body));
    assert.equal(require("../src/utils/money").commissionRate(), 0.7);
    const st2 = await ctx.api.get("/admin/settings", { token: T.admin });
    assert.equal((await ctx.api.put("/admin/settings", { categories: st2.body.data.categories }, { token: T.admin })).status, 200, "pricing saves with a 70% commission");
    assert.equal((await ctx.api.put("/admin/payment-split", { driverPercent: 80, systemPercent: 18, providerPercent: 2, minWithdrawal: 1000 }, { token: T.admin })).status, 200);
    assert.equal(require("../src/utils/money").commissionRate(), 0.2);
    await setMoney(T.drvId, { walletBalance: 0, cashDebt: 0 });
  });

  test("settlement: End Trip after a system payment credits the driver's share to the wallet once", async () => {
    const { id, fare } = await completedTrip("wallet");
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/end`, {}, { token: T.drv })).status, 409, "not before the passenger pays");
    await setMoney(ctx.completedTrip.passenger.id, { walletBalance: fare + 1000 });
    const pay = await ctx.api.put(`/rides/${id}/pay`, { paymentMethod: "wallet" }, { token: T.pax });
    assert.ok([200, 201].includes(pay.status), JSON.stringify(pay.body));
    const end = await ctx.api.put(`/drivers/rides/${id}/end`, {}, { token: T.drv });
    assert.equal(end.status, 200, JSON.stringify(end.body));
    const share = end.body.settlement.driverShare;
    assert.equal(share, Math.round(fare * 0.8));
    assert.equal(end.body.settlement.driverShare + end.body.settlement.systemShare + end.body.settlement.providerFee, fare);
    assert.equal((await money()).walletBalance, share);
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/end`, {}, { token: T.drv })).status, 409, "ending twice pays nothing more");
    assert.equal((await money()).walletBalance, share);
    T.walletAfterFirst = share;
  });

  test("settlement: a cash trip leaves the driver an debt, paid from the wallet or confirmed by an administrator", async () => {
    const { id, fare } = await completedTrip("cash");
    assert.equal((await ctx.api.put(`/drivers/rides/${id}/end`, {}, { token: T.drv })).status, 400, "the cash must be confirmed");
    const end = await ctx.api.put(`/drivers/rides/${id}/end`, { cashReceived: true }, { token: T.drv });
    assert.equal(end.status, 200, JSON.stringify(end.body));
    const owed = fare - Math.round(fare * 0.8);
    let m = await money();
    assert.equal(m.cashDebt, owed);
    assert.equal(m.walletBalance, T.walletAfterFirst, "cash trips add nothing to the wallet");
    const ride = (await ctx.api.get(`/rides/${id}`, { token: T.pax })).body.data;
    assert.equal(ride.paymentStatus, "paid");
    // Withdrawals wait until the debt is paid.
    assert.equal((await ctx.api.post("/earnings/withdraw", { amount: 1000 }, { token: T.drv })).status, 400);
    // Part from the wallet...
    const part = Math.min(m.walletBalance, Math.floor(owed / 2));
    if (part > 0) {
      assert.equal((await ctx.api.post("/earnings/debt/wallet", { amount: part }, { token: T.drv })).status, 200);
      m = await money();
      assert.equal(m.cashDebt, owed - part);
    }
    // ...the rest sent to the system number and confirmed by an administrator.
    const list = await ctx.api.get("/admin/driver-balances", { token: T.admin });
    assert.ok(list.body.data.some((d) => d._id === String(T.drvId) && d.cashDebt === m.cashDebt));
    assert.equal((await ctx.api.post(`/admin/drivers/${T.drvId}/debt-payment`, { amount: 1 }, { token: T.drv })).status, 403);
    const conf = await ctx.api.post(`/admin/drivers/${T.drvId}/debt-payment`, { amount: m.cashDebt, reference: "TEST-REF" }, { token: T.admin });
    assert.equal(conf.status, 200, JSON.stringify(conf.body));
    assert.equal((await money()).cashDebt, 0);
    await setMoney(T.drvId, { walletBalance: 0, cashDebt: 0 });
  });

  test("settlement: debt by phone (no MTN/Airtel keys yet) explains the manual way; an approved prompt clears it once", async () => {
    await setMoney(T.drvId, { walletBalance: 0, cashDebt: 2500 });
    const r = await ctx.api.post("/earnings/debt/pay", { method: "mtn_momo", phone: "0781234567" }, { token: T.drv });
    if (r.status === 503) {
      assert.equal(r.body.code, "MOBILE_MONEY_UNAVAILABLE");
      assert.match(r.body.error, /\+250796290938/, "tells the driver where to send the money");
    } else {
      assert.equal(r.status, 202, JSON.stringify(r.body)); // keys configured in this environment
    }
    assert.equal((await ctx.api.post("/earnings/debt/pay", { method: "cash" }, { token: T.drv })).status, 400, "only mobile money");
    assert.equal((await ctx.api.post("/earnings/debt/pay", { method: "mtn_momo" }, { token: T.pax })).status, 403, "drivers only");
    // What the provider callback does once the driver approves the prompt.
    const S = require("../src/utils/settlement");
    const tx = await S.logEntry({ user: T.drvId, type: "debt_payment", method: "mtn_momo", amount: 1000, status: "completed", note: "test" });
    await S.applyDebtPayment(tx);
    assert.equal((await money()).cashDebt, 1500);
    const page = await ctx.api.get("/earnings/me", { token: T.drv });
    assert.equal(page.body.data.cashDebt, 1500, "the Earnings page shows the debt");
    await setMoney(T.drvId, { walletBalance: 0, cashDebt: 0 });
  });

  test("settlement: withdrawals come out of the wallet", async () => {
    await setMoney(T.drvId, { walletBalance: 3000, cashDebt: 0 });
    assert.equal((await ctx.api.post("/earnings/withdraw", { amount: 5000 }, { token: T.drv })).status, 400, "not more than the wallet");
    const w = await ctx.api.post("/earnings/withdraw", { amount: 2000 }, { token: T.drv });
    assert.equal(w.status, 200, JSON.stringify(w.body));
    const ok = await ctx.api.put(`/admin/withdrawals/${w.body.data._id}`, { status: "approved" }, { token: T.admin });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const m = await money();
    assert.equal(m.walletBalance, 1000);
    assert.ok(m.entries.some((e) => e.type === "withdrawal" && e.amount === 2000));
    await setMoney(T.drvId, { walletBalance: 0, cashDebt: 0 });
  });

  test("street ride: the driver starts a cash trip for a passenger without the app", async () => {
    const body = { pickup: { address: "Kigali Heights", latitude: -1.944, longitude: 30.062 }, dropoff: { address: "Kimironko", latitude: -1.95, longitude: 30.12 }, passengerName: "Jean", passengerPhone: "+250788000111", fare: 1 };
    assert.equal((await ctx.api.post("/drivers/street-rides", body, { token: T.pax })).status, 403, "drivers only");
    assert.equal((await ctx.api.post("/drivers/street-rides", { dropoff: { address: "" } }, { token: T.drv })).status, 400);
    const pre = await ctx.api.post("/drivers/street-rides/preview", body, { token: T.drv });
    assert.equal(pre.status, 200, JSON.stringify(pre.body));
    assert.ok(pre.body.data.fare > 1, "the fare comes from the server, not the app");
    const r = await ctx.api.post("/drivers/street-rides", body, { token: T.drv });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const ride = r.body.data;
    assert.equal(ride.status, "in_progress");
    assert.equal(ride.paymentMethod, "cash");
    assert.equal(ride.fare, pre.body.data.fare);
    assert.equal(ride.passenger.name, "Jean");
    assert.equal(ride.otp, undefined);
    assert.equal((await ctx.api.post("/drivers/street-rides", body, { token: T.drv })).status, 409, "one trip at a time");
    assert.ok([403, 404].includes((await ctx.api.get(`/rides/${ride._id}`, { token: T.pax })).status), "other accounts cannot see it");
    await setMoney(T.drvId, { walletBalance: 0, cashDebt: 0 });
    assert.equal((await ctx.api.put(`/drivers/rides/${ride._id}/complete`, {}, { token: T.drv })).status, 200);
    const end = await ctx.api.put(`/drivers/rides/${ride._id}/end`, { cashReceived: true }, { token: T.drv });
    assert.equal(end.status, 200, JSON.stringify(end.body));
    assert.equal(end.body.settlement.cash, true);
    assert.equal((await money()).cashDebt, end.body.settlement.cashDebt, "the system's share is the driver's cash debt");
    const admin = await ctx.api.get(`/rides/${ride._id}`, { token: T.admin });
    assert.equal(admin.status, 200);
    assert.equal(admin.body.data.passenger.name, "Jean");
    await setMoney(T.drvId, { walletBalance: 0, cashDebt: 0 });
  });

  test("assignment: the pickup time is the passenger's requested date and time, whatever the admin sends", async () => {
    const d = new Date(Date.now() + 86400000); const pad = (n) => String(n).padStart(2, "0");
    const when = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} 09:30`;
    const r = await ctx.api.post("/rides", { pickup: { address: "Kigali Heights", coordinates: [30.062, -1.944] }, dropoff: { address: "Kimironko", coordinates: [30.12, -1.95] }, requestedTime: "09:30", scheduledTime: when }, { token: T.pax });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const id = String(r.body.data._id);
    assert.equal(r.body.data.requestedTime, when);
    const a = await ctx.api.put(`/admin/rides/${id}/assign`, { driverId: T.drvId, scheduledTime: "2030-01-01 03:00" }, { token: T.admin });
    assert.equal(a.status, 200, JSON.stringify(a.body));
    const seen = (await ctx.api.get(`/rides/${id}`, { token: T.admin })).body.data;
    assert.equal(seen.scheduledTime, when, "the requested time is used");
    // No time sent at all: still assigned, for the requested time.
    const r2 = await ctx.api.post("/rides", { pickup: { address: "Kigali Heights", coordinates: [30.062, -1.944] }, dropoff: { address: "Kimironko", coordinates: [30.12, -1.95] }, requestedTime: "10:15" }, { token: T.pax });
    const a2 = await ctx.api.put(`/admin/rides/${r2.body.data._id}/assign`, { driverId: T.drvId }, { token: T.admin });
    assert.equal(a2.status, 200, JSON.stringify(a2.body));
    assert.equal((await ctx.api.get(`/rides/${r2.body.data._id}`, { token: T.admin })).body.data.scheduledTime, "10:15");
    for (const x of [id, String(r2.body.data._id)]) await ctx.api.put(`/rides/${x}/cancel`, { reason: "test" }, { token: T.pax });
  });

  test("fixed prices: categories carry editable fixed prices; rentals per day; return trips twice", async () => {
    assert.equal((await ctx.api.put("/pricing/admin/settings", { fixedFares: true }, { token: T.admin })).status, 200);
    try {
      const cats = (await ctx.api.get("/vehicle-categories", { token: T.pax })).body.data;
      const find = (service, tier) => cats.find((c) => c.service === service && c.tier === tier);
      for (const [sv, tr, fare] of [["request", "vip", 250000], ["outside_kigali", "ride", 100000], ["outside_kigali", "vip", 250000], ["rent", "ride", 60000], ["rent", "vip", 80000]]) {
        const c = find(sv, tr);
        assert.ok(c, `${sv}/${tr} category added`);
        assert.equal(c.fixedFare, fare, `${sv}/${tr} starting price`);
      }
      assert.equal(find("rent", "ride").priceUnit, "day");
      const pickup = { address: "Kigali Heights", coordinates: [30.062, -1.944] };
      const dropoff = { address: "Kimironko", coordinates: [30.12, -1.95] };
      // The administrator edits a price; the next estimate and booking use it.
      const vip = find("request", "vip");
      const edit = await ctx.api.put(`/vehicle-categories/admin/${vip._id}`, { fixedFare: 240000 }, { token: T.admin });
      assert.equal(edit.status, 200, JSON.stringify(edit.body));
      const est = await ctx.api.post("/vehicle-categories/estimate", { pickup: { ...pickup, latitude: -1.944, longitude: 30.062 }, dropoff: { ...dropoff, latitude: -1.95, longitude: 30.12 } }, { token: T.pax });
      assert.equal(est.status, 200, JSON.stringify(est.body));
      assert.equal(est.body.data.find((c) => c.key === vip.key).estimatedFare, 240000);
      const r1 = await ctx.api.post("/rides", { pickup, dropoff, vehicleCategory: vip.key }, { token: T.pax });
      assert.equal(r1.status, 201, JSON.stringify(r1.body));
      assert.equal(r1.body.data.fare, 240000);
      // OUTSIDE KIGALI with a return trip: twice the price. Other services refuse a return trip.
      const out = find("outside_kigali", "ride");
      const r2 = await ctx.api.post("/rides", { pickup, dropoff, vehicleCategory: out.key, returnTrip: true }, { token: T.pax });
      assert.equal(r2.status, 201, JSON.stringify(r2.body));
      assert.equal(r2.body.data.fare, 200000);
      assert.equal(r2.body.data.returnTrip, true);
      assert.equal((await ctx.api.post("/rides", { pickup, dropoff, vehicleCategory: vip.key, returnTrip: true }, { token: T.pax })).status, 400);
      // RENT: the price per day times the days started (2 days and 1 hour = 3 days).
      const rent = find("rent", "vip");
      const d = new Date(Date.now() + 2 * 86400000); const pad = (n) => String(n).padStart(2, "0");
      const fmt = (x) => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())} ${pad(x.getHours())}:${pad(x.getMinutes())}`;
      const until = new Date(d.getTime() + 2 * 86400000 + 3600000);
      const r3 = await ctx.api.post("/rides", { pickup, dropoff, vehicleCategory: rent.key, requestedTime: fmt(d).slice(11), scheduledTime: fmt(d), rentalUntil: fmt(until) }, { token: T.pax });
      assert.equal(r3.status, 201, JSON.stringify(r3.body));
      assert.equal(r3.body.data.fare, 240000);
      assert.equal(r3.body.data.rentalDays, 3);
      for (const r of [r1, r2, r3]) await ctx.api.put(`/rides/${r.body.data._id}/cancel`, { reason: "test" }, { token: T.pax });
    } finally {
      await ctx.api.put("/pricing/admin/settings", { fixedFares: false }, { token: T.admin });
    }
  });
}

module.exports = { registerSettlementTests };
