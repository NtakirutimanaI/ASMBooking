// Security and integration cases shared by the offline and MongoDB test runs.
// `ctx` is filled in by the mode-specific test file before these run.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { randomPassword, registerVerified, applyDriver } = require("./helpers");

const registerSecurityTests = (ctx) => {
  const S = {}; // shared state between sequential tests

  test("logins work for seeded admin, passenger and driver", async () => {
    for (const role of ["admin", "passenger", "driver"]) {
      const r = await ctx.api.post("/auth/login", ctx.creds[role]);
      assert.equal(r.status, 200, `${role} login: ${JSON.stringify(r.body)}`);
      assert.equal(r.body.data.role, role);
      assert.equal(r.body.data.password, undefined, "password must never be returned");
      S[role] = { token: r.body.data.token, id: String(r.body.data._id) };
    }
  });

  test("self-registration always creates a passenger (role cannot be chosen)", async () => {
    const r = await registerVerified(ctx.api, { name: "Second Passenger", email: "p2@test.local", phone: "+250700000099", password: randomPassword(), role: "admin" });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.role, "passenger");
    S.p2 = { token: r.body.data.token, id: String(r.body.data._id) };
  });

  test("XSS in text fields is escaped", async () => {
    const r = await registerVerified(ctx.api, { name: "<script>alert(1)</script>Eve", email: "eve@test.local", phone: "+250700000098", password: randomPassword() });
    assert.equal(r.status, 201);
    assert.ok(!r.body.data.name.includes("<script>"), r.body.data.name);
  });

  test("JWT: missing, tampered, wrong-secret and alg=none tokens are rejected", async () => {
    assert.equal((await ctx.api.get("/auth/profile")).status, 401);
    const t = S.passenger.token;
    const tampered = t.slice(0, -3) + (t.endsWith("aaa") ? "bbb" : "aaa");
    assert.equal((await ctx.api.get("/auth/profile", { token: tampered })).status, 401);
    const wrong = jwt.sign({ id: S.passenger.id, role: "admin" }, "not-the-secret");
    assert.equal((await ctx.api.get("/auth/profile", { token: wrong })).status, 401);
    const none = `${Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ id: S.admin.id, role: "admin" })).toString("base64url")}.`;
    assert.equal((await ctx.api.get("/admin/stats", { token: none })).status, 401);
  });

  test("role comes from the account, not the token: a forged admin claim gets 403", async () => {
    const forged = jwt.sign({ id: S.passenger.id, role: "admin" }, process.env.JWT_SECRET, { expiresIn: "1h" });
    assert.equal((await ctx.api.get("/admin/users", { token: forged })).status, 403);
  });

  test("admin routes reject passengers and drivers", async () => {
    assert.equal((await ctx.api.get("/admin/users", { token: S.passenger.token })).status, 403);
    assert.equal((await ctx.api.get("/admin/users", { token: S.driver.token })).status, 403);
    assert.equal((await ctx.api.get("/admin/users", { token: S.admin.token })).status, 200);
  });

  test("NoSQL injection in login is rejected", async () => {
    const r1 = await ctx.api.post("/auth/login", { email: ctx.creds.admin.email, password: { $gt: "" } });
    assert.equal(r1.status, 400);
    const r2 = await ctx.api.post("/auth/login", { email: { $ne: null }, password: "x" });
    assert.equal(r2.status, 400);
  });

  test("driver registration requires login and cannot take over another account", async () => {
    const payload = { name: "Hijack", email: ctx.creds.admin.email, phone: "+250700000097", licenseNumber: "L1", nationalId: "1199080012345678", vehicleType: "car", vehicleModel: "M", vehicleNumber: "RAA 001A", vehicleColor: "Blue" };
    assert.equal((await applyDriver(ctx.baseUrl, null, payload)).status, 401, "unauthenticated");
    assert.equal((await applyDriver(ctx.baseUrl, S.admin.token, payload)).status, 403, "admins cannot apply");
    // An invalid application must not change the applicant's role.
    if (ctx.mode === "mongo") {
      const bad = await applyDriver(ctx.baseUrl, S.p2.token, { licenseNumber: "L1", vehicleModel: "M", vehicleNumber: "X" });
      assert.equal(bad.status, 400);
      assert.equal((await ctx.api.get("/auth/profile", { token: S.p2.token })).body.data.role, "passenger");
    }
    // Admin account must be untouched.
    const adminLogin = await ctx.api.post("/auth/login", ctx.creds.admin);
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.body.data.role, "admin");
    // A passenger applying (even naming the admin's email) only changes their own account.
    const r = await applyDriver(ctx.baseUrl, S.p2.token, payload);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(String(r.body.data.verificationStatus), "pending");
    const me = await ctx.api.get("/auth/profile", { token: S.p2.token });
    assert.equal(me.body.data.role, "driver");
    assert.equal(me.body.data.email, "p2@test.local");
    const adminAgain = await ctx.api.get("/auth/profile", { token: S.admin.token });
    assert.equal(adminAgain.body.data.role, "admin");
    S.driver2 = S.p2; // now an unverified driver with the same token (role read from account)
  });

  test("driver routes reject passengers", async () => {
    assert.equal((await ctx.api.get("/drivers/my-rides", { token: S.passenger.token })).status, 403);
    assert.equal((await ctx.api.put("/drivers/availability", { isOnline: true }, { token: S.passenger.token })).status, 403);
  });

  test("maps proxy requires login", async () => {
    assert.equal((await ctx.api.get("/maps/villages?q=ki")).status, 401);
  });

  test("passenger books a ride; nearby drivers do not expose phone numbers", async () => {
    await ctx.api.put("/drivers/availability", { isOnline: true }, { token: S.driver.token });
    await ctx.api.put("/drivers/location", { latitude: -1.944, longitude: 30.062 }, { token: S.driver.token });
    const near = await ctx.api.get("/rides/nearby-drivers?lat=-1.944&lng=30.062&radius=5", { token: S.passenger.token });
    assert.equal(near.status, 200);
    for (const d of near.body.data) assert.equal(d.phone, undefined, "driver phone must not be exposed");

    // Live cars on the passenger map: position and direction, online drivers only.
    assert.equal((await ctx.api.put("/drivers/location", { latitude: -1.944, longitude: 30.062, heading: 400 }, { token: S.driver.token })).status, 400);
    assert.equal((await ctx.api.put("/drivers/location", { latitude: -1.944, longitude: 30.062, heading: 90 }, { token: S.driver.token })).status, 200);
    const findMe = async () => (await ctx.api.get("/rides/nearby-drivers?lat=-1.944&lng=30.062&radius=5", { token: S.passenger.token })).body.data.find((d) => String(d._id) === String(S.driver.id));
    const car = await findMe();
    assert.ok(car, "an online driver nearby is listed");
    assert.deepEqual(car.lastLocation.coordinates, [30.062, -1.944]);
    assert.equal(car.lastLocation.heading, 90);
    await ctx.api.put("/drivers/availability", { isOnline: false }, { token: S.driver.token });
    assert.equal(await findMe(), undefined, "an offline driver is not shown");
    await ctx.api.put("/drivers/availability", { isOnline: true }, { token: S.driver.token });

    const r = await ctx.api.post("/rides", { pickup: { address: "Kigali Heights", coordinates: [30.062, -1.944] }, dropoff: { address: "Kimironko", coordinates: [30.12, -1.95] }, distance: 5 }, { token: S.passenger.token });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    S.rideId = String(r.body.data._id);
    // Drivers cannot book rides.
    assert.equal((await ctx.api.post("/rides", { pickup: { address: "a", coordinates: [30, -1.9] }, dropoff: { address: "b", coordinates: [30.1, -1.9] } }, { token: S.driver.token })).status, 403);
  });

  test("other users cannot read, cancel or pay for someone else's ride", async () => {
    const eve = await registerVerified(ctx.api, { name: "Other Passenger", email: "p3@test.local", phone: "+250700000096", password: randomPassword() });
    S.p3 = { token: eve.body.data.token, id: String(eve.body.data._id) };
    assert.equal((await ctx.api.get(`/rides/${S.rideId}`, { token: S.p3.token })).status, 404);
    assert.equal((await ctx.api.put(`/rides/${S.rideId}/cancel`, {}, { token: S.p3.token })).status, 404);
    assert.equal((await ctx.api.put(`/rides/${S.rideId}/pay`, { paymentMethod: "cash" }, { token: S.p3.token })).status, 403);
    assert.equal((await ctx.api.put(`/rides/${S.rideId}/cancel`, {}, { token: S.driver2.token })).status, 403, "drivers cannot use passenger cancel");
    assert.equal((await ctx.api.get(`/rides/${S.rideId}`, { token: S.passenger.token })).status, 200);
    assert.equal((await ctx.api.get(`/rides/${S.rideId}`, { token: S.admin.token })).status, 200);
  });

  test("admin assigns the ride; only the assigned driver can act on it", async () => {
    const a = await ctx.api.put(`/admin/rides/${S.rideId}/assign`, { driverId: S.driver.id, scheduledTime: "now" }, { token: S.admin.token });
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.equal((await ctx.api.put(`/drivers/rides/${S.rideId}/propose-time`, { proposedTime: "10:00" }, { token: S.driver2.token })).status, 403);
    assert.equal((await ctx.api.put(`/drivers/rides/${S.rideId}/accept`, {}, { token: S.driver2.token })).status, 403);
    assert.equal((await ctx.api.get(`/rides/${S.rideId}`, { token: S.driver2.token })).status, 404);
  });

  test("trip code (OTP): hidden from driver and admin, shown to the passenger", async () => {
    const acc = await ctx.api.put(`/drivers/rides/${S.rideId}/accept`, {}, { token: S.driver.token });
    assert.equal(acc.status, 200, JSON.stringify(acc.body));
    assert.equal(acc.body.data.otp, undefined, "accept response must not include OTP");
    const mine = await ctx.api.get("/drivers/my-rides", { token: S.driver.token });
    assert.ok(mine.body.data.every((r) => r.otp === undefined), "driver ride list must not include OTP");
    const adminRides = await ctx.api.get("/admin/rides", { token: S.admin.token });
    assert.ok(adminRides.body.data.every((r) => r.otp === undefined), "admin ride list must not include OTP");
    const stats = await ctx.api.get("/admin/stats", { token: S.admin.token });
    assert.equal(stats.status, 200, JSON.stringify(stats.body));
    assert.ok((stats.body.data.recentRides || []).every((r) => r.otp === undefined));
    assert.ok((stats.body.data.activeTrips || []).every((r) => r.otp === undefined));
    const p = await ctx.api.get(`/rides/${S.rideId}`, { token: S.passenger.token });
    assert.match(String(p.body.data.otp), /^\d{6}$/, "passenger sees the trip code");
    const list = await ctx.api.get("/rides/my", { token: S.passenger.token });
    assert.match(String(list.body.data.find((r) => String(r._id) === S.rideId).otp), /^\d{6}$/);
    S.otp = p.body.data.otp;
  });

  test("chat and SOS are limited to ride participants", async () => {
    assert.ok([403, 404].includes((await ctx.api.get(`/chat/ride/${S.rideId}`, { token: S.p3.token })).status));
    assert.ok([403, 404].includes((await ctx.api.post(`/chat/ride/${S.rideId}`, { text: "hi" }, { token: S.p3.token })).status));
    assert.equal((await ctx.api.post(`/chat/ride/${S.rideId}`, { text: "On my way" }, { token: S.driver.token })).status, 201);
    assert.equal((await ctx.api.get(`/chat/ride/${S.rideId}`, { token: S.passenger.token })).status, 200);
    assert.equal((await ctx.api.post("/safety/sos", { rideId: S.rideId, message: "test" }, { token: S.p3.token })).status, 404);
  });

  test("trip start requires the correct trip code", async () => {
    assert.equal((await ctx.api.put(`/drivers/rides/${S.rideId}/confirm-pickup`, {}, { token: S.driver.token })).status, 200);
    const wrong = String((Number(S.otp) + 1) % 1000000).padStart(6, "0");
    assert.equal((await ctx.api.put(`/drivers/rides/${S.rideId}/start`, { otp: wrong }, { token: S.driver.token })).status, 400);
    const ok = await ctx.api.put(`/drivers/rides/${S.rideId}/start`, { otp: S.otp }, { token: S.driver.token });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.data.otp, undefined);
    const done = await ctx.api.put(`/drivers/rides/${S.rideId}/complete`, {}, { token: S.driver.token });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    // Later suites (bills and reports) reuse this real completed trip.
    ctx.completedTrip = { rideId: S.rideId, passenger: S.passenger, driver: S.driver };
    const p = await ctx.api.get(`/rides/${S.rideId}`, { token: S.passenger.token });
    assert.equal(p.body.data.otp, undefined, "trip code hidden once the trip has started");
  });

  test("completed rides cannot be cancelled; ratings only go to the counterpart", async () => {
    assert.equal((await ctx.api.put(`/rides/${S.rideId}/cancel`, {}, { token: S.passenger.token })).status, 400);
    assert.equal((await ctx.api.post("/ratings", { rideId: S.rideId, toUserId: S.p3.id, stars: 1 }, { token: S.passenger.token })).status, 400);
    assert.equal((await ctx.api.post("/ratings", { rideId: S.rideId, toUserId: S.driver.id, stars: 5 }, { token: S.passenger.token })).status, 201);
  });

  test("password change requires the current password", async () => {
    const newPw = randomPassword();
    assert.equal((await ctx.api.put("/auth/profile", { password: newPw }, { token: S.p3.token })).status, 400);
    assert.equal((await ctx.api.put("/auth/profile", { password: newPw, currentPassword: "wrong-password" }, { token: S.p3.token })).status, 401);
    // p3 registered with a random password we did not keep, so check with a fresh account.
    const pw = randomPassword();
    const reg = await registerVerified(ctx.api, { name: "Pw User", email: "pw@test.local", phone: "+250700000095", password: pw });
    const tok = reg.body.data.token;
    assert.equal((await ctx.api.put("/auth/profile", { password: newPw, currentPassword: pw }, { token: tok })).status, 200);
    assert.equal((await ctx.api.post("/auth/login", { email: "pw@test.local", password: pw })).status, 401);
    assert.equal((await ctx.api.post("/auth/login", { email: "pw@test.local", password: newPw })).status, 200);
  });

  test("deleted accounts lose access immediately", async () => {
    const d = await ctx.api.del(`/admin/users/${S.p3.id}`, { token: S.admin.token });
    assert.equal(d.status, 200, JSON.stringify(d.body));
    assert.equal((await ctx.api.get("/auth/profile", { token: S.p3.token })).status, 401);
  });

  test("socket ride rooms: only participants receive driver location, only the driver can send it", async () => {
    const { io } = require("socket.io-client");
    // New ride for passenger, assigned to driver.
    const r = await ctx.api.post("/rides", { pickup: { address: "A", coordinates: [30.06, -1.94] }, dropoff: { address: "B", coordinates: [30.1, -1.95] }, distance: 3 }, { token: S.passenger.token });
    const rideId = String(r.body.data._id);
    await ctx.api.put(`/admin/rides/${rideId}/assign`, { driverId: S.driver.id, scheduledTime: "now" }, { token: S.admin.token });
    const outsider = await registerVerified(ctx.api, { name: "Outsider", email: "out@test.local", phone: "+250700000094", password: randomPassword() });

    const connect = (token) => new Promise((resolve, reject) => {
      const s = io(ctx.baseUrl, { auth: { token }, transports: ["websocket"], forceNew: true });
      s.on("connect", () => resolve(s));
      s.on("connect_error", reject);
    });
    await assert.rejects(connect("bad-token"));
    const [drv, pas, out] = await Promise.all([connect(S.driver.token), connect(S.passenger.token), connect(outsider.body.data.token)]);
    const got = { pas: [], out: [] };
    pas.on("driver-location", (l) => got.pas.push(l));
    out.on("driver-location", (l) => got.out.push(l));
    [drv, pas, out].forEach((s) => s.emit("join-ride-room", rideId));
    await new Promise((r2) => setTimeout(r2, 300));
    out.emit("driver-location-update", { rideId, location: { fake: true } });
    drv.emit("driver-location-update", { rideId, location: { lat: 1 } });
    await new Promise((r2) => setTimeout(r2, 400));
    [drv, pas, out].forEach((s) => s.close());
    assert.deepEqual(got.pas, [{ lat: 1 }], "passenger gets only the real driver's update");
    assert.deepEqual(got.out, [], "outsider cannot join the room");
  });

  test("admin cannot assign a driver to a cancelled trip (a finished trip keeps its status)", async () => {
    const r = await ctx.api.post("/rides", { pickup: { address: "A", coordinates: [30.06, -1.94] }, dropoff: { address: "B", coordinates: [30.1, -1.95] }, distance: 3 }, { token: S.passenger.token });
    const rideId = String(r.body.data._id);
    const c = await ctx.api.put(`/admin/rides/${rideId}/cancel`, { reason: "Passenger asked by phone" }, { token: S.admin.token });
    assert.equal(c.status, 200, JSON.stringify(c.body));
    const a = await ctx.api.put(`/admin/rides/${rideId}/assign`, { driverId: S.driver.id, scheduledTime: "now" }, { token: S.admin.token });
    assert.equal(a.status, 409, JSON.stringify(a.body));
    const list = await ctx.api.get("/admin/rides", { token: S.admin.token });
    assert.equal(list.body.data.find((x) => String(x._id) === rideId).status, "cancelled");
  });

  test("live map: a driver's new position reaches admins at once, not passengers", async () => {
    const { io } = require("socket.io-client");
    const connect = (token) => new Promise((resolve, reject) => {
      const sock = io(ctx.baseUrl, { auth: { token }, transports: ["websocket"], forceNew: true });
      sock.on("connect", () => resolve(sock));
      sock.on("connect_error", reject);
    });
    const [adm, pas] = await Promise.all([connect(S.admin.token), connect(S.passenger.token)]);
    const got = { adm: [], pas: [] };
    adm.on("driver:location", (p) => got.adm.push(p));
    pas.on("driver:location", (p) => got.pas.push(p));
    await new Promise((r2) => setTimeout(r2, 200));
    const u = await ctx.api.put("/drivers/location", { latitude: -1.95, longitude: 30.06, heading: 90 }, { token: S.driver.token });
    assert.equal(u.status, 200, JSON.stringify(u.body));
    await new Promise((r2) => setTimeout(r2, 400));
    [adm, pas].forEach((sock) => sock.close());
    assert.equal(got.adm.length, 1, "admin gets the position");
    assert.equal(got.adm[0].driverId, String(S.driver.id));
    assert.deepEqual(got.adm[0].lastLocation.coordinates, [30.06, -1.95]);
    assert.deepEqual(got.pas, [], "passengers do not get other drivers' positions");
  });

  test("login brute force is throttled after repeated failures", async () => {
    const max = Number(process.env.LOGIN_MAX_ATTEMPTS);
    for (let i = 0; i < max; i += 1) {
      assert.equal((await ctx.api.post("/auth/login", { email: ctx.creds.driver.email, password: "wrong-password" })).status, 401);
    }
    const blocked = await ctx.api.post("/auth/login", ctx.creds.driver);
    assert.equal(blocked.status, 429, "correct password is still blocked during lockout");
  });

  test("no admin or ride response leaks password fields or hashes", async () => {
    const urls = ["/admin/stats", "/admin/users", "/admin/drivers", "/admin/rides", "/admin/live-drivers"];
    for (const u of urls) {
      const r = await ctx.api.get(u, { token: S.admin.token });
      assert.equal(r.status, 200, `${u}: ${JSON.stringify(r.body).slice(0, 200)}`);
      const text = JSON.stringify(r.body);
      assert.ok(!/"password"\s*:/.test(text), `${u} contains a password field`);
      assert.ok(!/\$2[aby]\$\d{2}\$/.test(text), `${u} contains a bcrypt hash`);
    }
    for (const u of ["/rides/my", `/rides/${S.rideId}`]) {
      const text = JSON.stringify((await ctx.api.get(u, { token: S.passenger.token })).body);
      assert.ok(!/\$2[aby]\$\d{2}\$/.test(text) && !/"password"\s*:/.test(text), u);
    }
    const text = JSON.stringify((await ctx.api.get("/drivers/my-rides", { token: S.driver.token })).body);
    assert.ok(!/\$2[aby]\$\d{2}\$/.test(text) && !/"password"\s*:/.test(text));
  });

  test("unknown routes and bad ids return 404, not 500", async () => {
    assert.equal((await ctx.api.get("/nope")).status, 404);
    assert.equal((await ctx.api.get("/rides/not-a-real-id", { token: S.passenger.token })).status, 404);
  });

  return S;
};

module.exports = { registerSecurityTests };
