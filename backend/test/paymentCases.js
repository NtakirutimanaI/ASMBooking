// Payments and wallet: MTN MoMo, Airtel Money, Cash, in-app Wallet and discount vouchers.
// Mobile money runs against a local stand-in for the MTN and Airtel APIs (no real money,
// no internet): it answers like the real APIs and lets each test decide the outcome.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const { randomPassword, registerVerified } = require("./helpers");

// ---------- stand-in for the providers ----------
const startFakeProviders = async () => {
  const fake = { mtn: {}, airtel: {}, outcome: "SUCCESSFUL", polls: 0, requests: [] };
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      const send = (code, obj) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(obj === undefined ? "" : JSON.stringify(obj)); };
      const body = raw ? JSON.parse(raw) : {};
      const url = req.url;
      // MTN MoMo
      if (req.method === "POST" && url === "/collection/token/") {
        if (!/^Basic /.test(req.headers.authorization || "") || !req.headers["ocp-apim-subscription-key"]) return send(401, {});
        return send(200, { access_token: "mtn-token", expires_in: 3600 });
      }
      if (req.method === "POST" && url === "/collection/v1_0/requesttopay") {
        if (req.headers.authorization !== "Bearer mtn-token") return send(401, {});
        fake.requests.push({ provider: "mtn", body, ref: req.headers["x-reference-id"] });
        fake.mtn[req.headers["x-reference-id"]] = "PENDING";
        return send(202);
      }
      let m = /^\/collection\/v1_0\/requesttopay\/(.+)$/.exec(url);
      if (req.method === "GET" && m) {
        fake.polls++;
        const ref = decodeURIComponent(m[1]);
        if (!fake.mtn[ref]) return send(404, {});
        return send(200, { status: fake.mtn[ref], ...(fake.mtn[ref] === "FAILED" ? { reason: "APPROVAL_REJECTED" } : {}) });
      }
      // Airtel Money
      if (req.method === "POST" && url === "/auth/oauth2/token") return send(200, { access_token: "airtel-token", expires_in: 3600 });
      if (req.method === "POST" && url === "/merchant/v1/payments/") {
        if (req.headers.authorization !== "Bearer airtel-token" || req.headers["x-country"] !== "RW") return send(401, {});
        fake.requests.push({ provider: "airtel", body });
        fake.airtel[body.transaction.id] = "TIP";
        return send(200, { data: { transaction: { id: body.transaction.id, status: "Success." } }, status: { success: true, code: "200" } });
      }
      m = /^\/standard\/v1\/payments\/(.+)$/.exec(url);
      if (req.method === "GET" && m) {
        fake.polls++;
        return send(200, { data: { transaction: { id: m[1], status: fake.airtel[decodeURIComponent(m[1])] || "TF" } }, status: { success: true } });
      }
      return send(404, {});
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  fake.url = `http://127.0.0.1:${server.address().port}`;
  fake.close = () => new Promise((r) => server.close(r));
  // The next status every pending request will get when polled.
  fake.settleAll = (mtnStatus, airtelStatus) => {
    Object.keys(fake.mtn).forEach((k) => { if (fake.mtn[k] === "PENDING") fake.mtn[k] = mtnStatus; });
    Object.keys(fake.airtel).forEach((k) => { if (fake.airtel[k] === "TIP") fake.airtel[k] = airtelStatus; });
  };
  return fake;
};

const PROVIDER_ENV = ["MTN_MOMO_SUBSCRIPTION_KEY", "MTN_MOMO_API_USER", "MTN_MOMO_API_KEY", "MTN_MOMO_BASE_URL", "MTN_MOMO_TARGET_ENV", "AIRTEL_CLIENT_ID", "AIRTEL_CLIENT_SECRET", "AIRTEL_BASE_URL"];

function registerPaymentTests(ctx) {
  const P = {};
  let fake;
  const book = (token, extra = {}) => ctx.api.post("/rides", {
    pickup: { address: "Kigali Heights", coordinates: [30.062, -1.944] },
    dropoff: { address: "Kimironko", coordinates: [30.12, -1.95] },
    distance: 3,
    ...extra,
  }, { token });
  const pay = (rideId, body, token = P.pax.token) => ctx.api.put(`/rides/${rideId}/pay`, body, { token });
  const enableProviders = () => {
    const { resetTokens } = require("../src/utils/mobileMoney");
    resetTokens();
    Object.assign(process.env, {
      MTN_MOMO_SUBSCRIPTION_KEY: "test-sub-key", MTN_MOMO_API_USER: "test-user", MTN_MOMO_API_KEY: "test-key",
      MTN_MOMO_BASE_URL: fake.url, MTN_MOMO_TARGET_ENV: "sandbox",
      AIRTEL_CLIENT_ID: "test-client", AIRTEL_CLIENT_SECRET: "test-secret", AIRTEL_BASE_URL: fake.url,
    });
  };

  before(async () => {
    fake = await startFakeProviders();
    PROVIDER_ENV.forEach((k) => { process.env[k] = ""; });
  });
  after(async () => {
    PROVIDER_ENV.forEach((k) => { process.env[k] = ""; });
    await fake.close();
  });

  test("payments: only MTN MoMo, Airtel Money, Cash and Wallet are offered", async () => {
    const pw = randomPassword();
    const r = await registerVerified(ctx.api, { name: "Pay Passenger", email: "pay.passenger@test.local", phone: "0788300100", password: pw });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    P.pax = { token: r.body.data.token, id: String(r.body.data._id) };
    const admin = await ctx.api.post("/auth/login", { identifier: ctx.creds.admin.email, password: ctx.creds.admin.password });
    P.admin = admin.body.data.token;

    const cfg = await ctx.api.get("/payments/config", { token: P.pax.token });
    assert.equal(cfg.status, 200);
    assert.deepEqual(cfg.body.data.methods.map((m) => m.key), ["mtn_momo", "airtel_money", "cash", "wallet"]);
    const avail = Object.fromEntries(cfg.body.data.methods.map((m) => [m.key, m.available]));
    assert.deepEqual(avail, { mtn_momo: false, airtel_money: false, cash: true, wallet: true }, "mobile money is off until its keys are set");

    assert.equal((await book(P.pax.token, { paymentMethod: "card" })).status, 400, "card is not accepted");
    const momo = await book(P.pax.token, { paymentMethod: "mtn_momo" });
    assert.equal(momo.status, 400, "MTN MoMo cannot be chosen while it is not set up");
    assert.match(momo.body.error, /not available yet/);
    const cash = await book(P.pax.token, { paymentMethod: "cash" });
    assert.equal(cash.status, 201, JSON.stringify(cash.body));
    assert.equal(cash.body.data.paymentMethod, "cash");
    P.cashRide = String(cash.body.data._id);
    P.fare = cash.body.data.fare;
    assert.ok(P.fare > 0);
    // Drivers and admins have no passenger wallet.
    assert.equal((await ctx.api.get("/payments/wallet", { token: P.admin })).status, 403);
  });

  test("payments: cash marks the ride paid once; others cannot pay it", async () => {
    assert.equal((await pay(P.cashRide, { paymentMethod: "card" })).status, 400);
    const other = await registerVerified(ctx.api, { name: "Other Payer", email: "other.payer@test.local", phone: "0788300101", password: randomPassword() });
    P.other = { token: other.body.data.token };
    assert.equal((await pay(P.cashRide, { paymentMethod: "cash" }, P.other.token)).status, 403);
    const r = await pay(P.cashRide, { paymentMethod: "cash" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.paymentStatus, "paid");
    assert.equal(r.body.data.amountPaid, P.fare);
    assert.equal(r.body.transaction.status, "completed");
    assert.equal((await pay(P.cashRide, { paymentMethod: "cash" })).status, 400, "cannot pay twice");
  });

  test("receipts: a passenger gets a PDF receipt for a paid ride, nobody else does", async () => {
    const file = (rideId, token) => fetch(`${ctx.baseUrl}/api/documents/mine/receipts/${rideId}/file`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const ok = await file(P.cashRide, P.pax.token);
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get("content-type") || "", /pdf/);
    assert.equal((await ok.arrayBuffer()).byteLength > 500, true);
    assert.equal((await file(P.cashRide, P.other.token)).status, 404, "another passenger");
    assert.equal((await file(P.cashRide)).status, 401, "signed out");
    assert.equal((await file("nope", P.pax.token)).status, 404);
    const unpaid = await book(P.pax.token, { paymentMethod: "cash" });
    if (unpaid.status === 201) assert.equal((await file(unpaid.body.data._id, P.pax.token)).status, 400, "not paid yet");
  });

  test("vouchers: real discount, once per passenger, expired and unknown codes refused", async () => {
    const mk = (body) => ctx.api.post("/admin/promotions", body, { token: P.admin });
    assert.equal((await mk({ code: "RIDE20", discountType: "percent", discountValue: 20, maxUses: 100, title: "20% off" })).status, 201);
    assert.equal((await mk({ code: "OLD500", discountType: "amount", discountValue: 500, expiresAt: "2020-01-01" })).status, 201);
    assert.equal((await mk({ code: "FREE", discountType: "amount", discountValue: 1000000 })).status, 201);

    const list = await ctx.api.get("/payments/vouchers", { token: P.pax.token });
    const codes = list.body.data.map((v) => v.code);
    assert.ok(codes.includes("RIDE20") && codes.includes("FREE"));
    assert.ok(!codes.includes("OLD500"), "expired vouchers are not listed");

    const chk = await ctx.api.post("/payments/vouchers/check", { code: "ride20", fare: 10000 }, { token: P.pax.token });
    assert.equal(chk.status, 200, JSON.stringify(chk.body));
    assert.equal(chk.body.data.discount, 2000);
    assert.equal((await ctx.api.post("/payments/vouchers/check", { code: "NOPE" }, { token: P.pax.token })).status, 400);
    const old = await ctx.api.post("/payments/vouchers/check", { code: "OLD500" }, { token: P.pax.token });
    assert.equal(old.status, 400);
    assert.match(old.body.error, /expired/);
    assert.equal((await book(P.pax.token, { voucherCode: "NOPE" })).status, 400, "booking refuses an invalid voucher");

    const ride = await book(P.pax.token, { paymentMethod: "cash", voucherCode: "RIDE20" });
    assert.equal(ride.status, 201, JSON.stringify(ride.body));
    assert.equal(ride.body.data.voucherCode, "RIDE20");
    const paid = await pay(String(ride.body.data._id), { paymentMethod: "cash" });
    assert.equal(paid.status, 200, JSON.stringify(paid.body));
    const fare = paid.body.data.fare;
    assert.equal(paid.body.data.discount, Math.round(fare * 0.2));
    assert.equal(paid.body.data.amountPaid, fare - Math.round(fare * 0.2));

    const again = await ctx.api.post("/payments/vouchers/check", { code: "RIDE20" }, { token: P.pax.token });
    assert.equal(again.status, 400);
    assert.match(again.body.error, /already used/);
    assert.ok(!(await ctx.api.get("/payments/vouchers", { token: P.pax.token })).body.data.some((v) => v.code === "RIDE20"));
    // Another passenger can still use it.
    assert.equal((await ctx.api.post("/payments/vouchers/check", { code: "RIDE20" }, { token: P.other.token })).status, 200);

    // A voucher larger than the fare makes the ride free (never negative).
    const freeRide = await book(P.pax.token, {});
    const free = await pay(String(freeRide.body.data._id), { paymentMethod: "wallet", voucherCode: "FREE" });
    assert.equal(free.status, 200, JSON.stringify(free.body));
    assert.equal(free.body.data.amountPaid, 0);
    assert.equal(free.body.data.discount, free.body.data.fare);
  });

  test("wallet: starts empty, cannot go below zero, top-up needs a configured provider", async () => {
    const w = await ctx.api.get("/payments/wallet", { token: P.pax.token });
    assert.equal(w.status, 200);
    assert.equal(w.body.data.balance, 0);
    const ride = await book(P.pax.token, {});
    P.walletRide = String(ride.body.data._id);
    const r = await pay(P.walletRide, { paymentMethod: "wallet" });
    assert.equal(r.status, 400);
    assert.match(r.body.error, /not enough/);
    const back = await ctx.api.get(`/rides/${P.walletRide}`, { token: P.pax.token });
    assert.equal(back.body.data.paymentStatus, "pending", "a failed attempt leaves the ride payable");
    const top = await ctx.api.post("/payments/wallet/topup", { amount: 5000, method: "mtn_momo" }, { token: P.pax.token });
    assert.equal(top.status, 503);
    assert.match(top.body.error, /not available yet/);
  });

  test("MTN MoMo: top-up is credited only after approval, exactly once", async () => {
    enableProviders();
    const cfg = await ctx.api.get("/payments/config", { token: P.pax.token });
    assert.ok(cfg.body.data.methods.every((m) => m.available));

    const wrongNet = await ctx.api.post("/payments/wallet/topup", { amount: 5000, method: "mtn_momo", phone: "0731234567" }, { token: P.pax.token });
    assert.equal(wrongNet.status, 400);
    assert.match(wrongNet.body.error, /not an MTN MoMo number/);
    assert.equal((await ctx.api.post("/payments/wallet/topup", { amount: 100, method: "mtn_momo" }, { token: P.pax.token })).status, 400, "minimum top-up");
    assert.equal((await ctx.api.post("/payments/wallet/topup", { amount: 5000, method: "cash" }, { token: P.pax.token })).status, 400);

    const top = await ctx.api.post("/payments/wallet/topup", { amount: 5000, method: "mtn_momo" }, { token: P.pax.token });
    assert.equal(top.status, 202, JSON.stringify(top.body));
    assert.equal(top.body.data.status, "pending");
    const sent = fake.requests[fake.requests.length - 1];
    assert.equal(sent.body.payer.partyId, "250788300100", "prompt goes to the account's MTN number");
    assert.equal(sent.body.amount, "5000");

    const id = top.body.data._id;
    let t = await ctx.api.get(`/payments/transactions/${id}`, { token: P.pax.token });
    assert.equal(t.body.data.status, "pending");
    assert.equal(t.body.data.walletBalance, 0, "nothing is credited before approval");

    fake.settleAll("SUCCESSFUL", "TS");
    t = await ctx.api.get(`/payments/transactions/${id}`, { token: P.pax.token });
    assert.equal(t.body.data.status, "completed");
    assert.equal(t.body.data.walletBalance, 5000);
    t = await ctx.api.get(`/payments/transactions/${id}`, { token: P.pax.token });
    assert.equal(t.body.data.walletBalance, 5000, "checking again does not credit twice");
    assert.equal((await ctx.api.get(`/payments/transactions/${id}`, { token: P.other.token })).status, 404, "other passengers cannot see it");

    const w = await ctx.api.get("/payments/wallet", { token: P.pax.token });
    assert.equal(w.body.data.balance, 5000);
    assert.equal(w.body.data.transactions[0].type, "topup");
    assert.equal(w.body.data.transactions[0].status, "completed");
  });

  test("wallet: pays a ride and keeps the balance correct", async () => {
    // A short trip (about 1 km): the fare is calculated by the server from the route.
    const ride = await book(P.pax.token, { dropoff: { address: "Kigali Heights annex", coordinates: [30.07, -1.946] } });
    assert.equal(ride.status, 201, JSON.stringify(ride.body));
    const fare = ride.body.data.fare;
    assert.ok(fare > 0 && fare <= 5000, `fare ${fare}`);
    const r = await pay(String(ride.body.data._id), { paymentMethod: "wallet" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.paymentStatus, "paid");
    assert.equal(r.body.transaction.balanceAfter, 5000 - fare);
    const w = await ctx.api.get("/payments/wallet", { token: P.pax.token });
    assert.equal(w.body.data.balance, 5000 - fare);
  });

  test("Airtel Money: declined payment leaves the ride payable, approved payment marks it paid", async () => {
    const ride = await book(P.pax.token, { paymentMethod: "airtel_money" });
    assert.equal(ride.status, 201, JSON.stringify(ride.body));
    const rideId = String(ride.body.data._id);
    assert.equal((await pay(rideId, { paymentMethod: "airtel_money" })).status, 400, "account phone is MTN, so Airtel needs an Airtel number");

    const first = await pay(rideId, { paymentMethod: "airtel_money", phone: "0731234567" });
    assert.equal(first.status, 202, JSON.stringify(first.body));
    assert.equal(first.body.data.paymentStatus, "processing");
    assert.equal(fake.requests[fake.requests.length - 1].body.subscriber.msisdn, "731234567");
    assert.equal((await pay(rideId, { paymentMethod: "cash" })).status, 409, "no second payment while one is waiting");

    fake.settleAll("FAILED", "TF");
    const declined = await ctx.api.get(`/payments/transactions/${first.body.transaction._id}`, { token: P.pax.token });
    assert.equal(declined.body.data.status, "failed");
    let r = await ctx.api.get(`/rides/${rideId}`, { token: P.pax.token });
    assert.equal(r.body.data.paymentStatus, "pending");

    const second = await pay(rideId, { paymentMethod: "airtel_money", phone: "0731234567" });
    assert.equal(second.status, 202);
    fake.settleAll("SUCCESSFUL", "TS");
    const ok = await ctx.api.get(`/payments/transactions/${second.body.transaction._id}`, { token: P.pax.token });
    assert.equal(ok.body.data.status, "completed");
    r = await ctx.api.get(`/rides/${rideId}`, { token: P.pax.token });
    assert.equal(r.body.data.paymentStatus, "paid");
    assert.equal(r.body.data.paymentMethod, "airtel_money");
    assert.equal(r.body.data.amountPaid, r.body.data.fare);
  });

  test("MTN MoMo: ride payment with a declined prompt shows the reason", async () => {
    const ride = await book(P.pax.token, { paymentMethod: "mtn_momo" });
    const rideId = String(ride.body.data._id);
    const p = await pay(rideId, { paymentMethod: "mtn_momo" });
    assert.equal(p.status, 202, JSON.stringify(p.body));
    fake.settleAll("FAILED", "TF");
    const t = await ctx.api.get(`/payments/transactions/${p.body.transaction._id}`, { token: P.pax.token });
    assert.equal(t.body.data.status, "failed");
    assert.match(t.body.data.failureReason, /declined/);
    const r = await ctx.api.get(`/rides/${rideId}`, { token: P.pax.token });
    assert.equal(r.body.data.paymentStatus, "pending");
    assert.match(r.body.data.paymentError, /declined/);
  });

  test("wallet: an approved top-up is credited when the wallet is opened, even if nobody polled it", async () => {
    enableProviders();
    const before = (await ctx.api.get("/payments/wallet", { token: P.pax.token })).body.data.balance;
    const t = await ctx.api.post("/payments/wallet/topup", { amount: 2000, method: "mtn_momo" }, { token: P.pax.token });
    assert.equal(t.status, 202, JSON.stringify(t.body));
    fake.settleAll("SUCCESSFUL", "TS");
    const w = await ctx.api.get("/payments/wallet", { token: P.pax.token });
    assert.equal(w.body.data.balance, before + 2000);
    assert.equal(w.body.data.transactions.find((x) => x._id === t.body.data._id).status, "completed");
    const again = await ctx.api.get("/payments/wallet", { token: P.pax.token });
    assert.equal(again.body.data.balance, before + 2000, "credited once");
  });

  test("mobile money: a prompt left open blocks double payment and is settled on the next attempt", async () => {
    const ride = await book(P.pax.token, { paymentMethod: "mtn_momo" });
    const rideId = String(ride.body.data._id);
    const p = await pay(rideId, { paymentMethod: "mtn_momo" });
    assert.equal(p.status, 202, JSON.stringify(p.body));
    const r1 = await ctx.api.get(`/rides/${rideId}`, { token: P.pax.token });
    assert.equal(r1.body.data.paymentStatus, "processing");
    assert.equal(String(r1.body.data.paymentReference), String(p.body.transaction._id));
    // Still waiting on the phone: a second payment (any method) is refused.
    const again = await pay(rideId, { paymentMethod: "cash" });
    assert.equal(again.status, 409, JSON.stringify(again.body));
    // The passenger declined on the phone and never reopened the app: the next attempt notices it.
    fake.settleAll("FAILED", "TF");
    const cash = await pay(rideId, { paymentMethod: "cash" });
    assert.equal(cash.status, 200, JSON.stringify(cash.body));
    assert.equal(cash.body.data.paymentStatus, "paid");
    assert.equal(cash.body.data.paymentMethod, "cash");
    const t = await ctx.api.get(`/payments/transactions/${p.body.transaction._id}`, { token: P.pax.token });
    assert.equal(t.body.data.status, "failed");
  });
}

module.exports = { registerPaymentTests };
