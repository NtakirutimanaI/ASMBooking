// Passenger Settings page: favourite places, "Allow drivers to call me", and the
// "Reach us" contact details that administrators set.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomPassword, registerVerified } = require("./helpers");
// Server code is loaded inside the tests, after the suite has pointed the data store at a
// temporary file. Loading it here would open the real .fallback-state.json.
const sanitizeRide = (...args) => require("../src/utils/rideOps").sanitizeRide(...args);

function registerSettingsTests(ctx) {
  const U = {};

  test("settings: favourite places are saved on the account and can be cleared", async () => {
    const published = (await ctx.api.get("/policies?audience=passenger")).body.data || [];
    const acceptedPolicies = published.filter((p) => p.requiresAcceptance !== false).map((p) => p._id);
    const reg = await registerVerified(ctx.api, { name: "Settings Passenger", email: "settings.p@test.local", phone: "+250788000123", password: randomPassword(), acceptedPolicies });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    U.p = reg.body.data.token;
    assert.deepEqual(reg.body.data.favoritePlaces, { home: null, work: null, school: null });
    assert.equal(reg.body.data.allowDriverCalls, true, "drivers may call by default");

    const home = { address: "KG 11 Ave, Kigali", latitude: -1.95, longitude: 30.1, district: "Gasabo" };
    const saved = await ctx.api.put("/auth/profile", { favoritePlaces: { home } }, { token: U.p });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.data.favoritePlaces.home.address, "KG 11 Ave, Kigali");
    assert.equal(saved.body.data.favoritePlaces.work, null);

    const work = await ctx.api.put("/auth/profile", { favoritePlaces: { work: { address: "KN 3 Rd", latitude: -1.94, longitude: 30.06 } } }, { token: U.p });
    assert.ok(work.body.data.favoritePlaces.home, "saving work keeps home");
    assert.ok(work.body.data.favoritePlaces.work);

    for (const bad of [{ gym: home }, { home: { address: "x", latitude: 200, longitude: 0 } }, { home: { latitude: 1, longitude: 1 } }, "nope"]) {
      assert.equal((await ctx.api.put("/auth/profile", { favoritePlaces: bad }, { token: U.p })).status, 400, JSON.stringify(bad));
    }
    const cleared = await ctx.api.put("/auth/profile", { favoritePlaces: { home: null } }, { token: U.p });
    assert.equal(cleared.body.data.favoritePlaces.home, null);
    assert.equal((await ctx.api.get("/auth/profile", { token: U.p })).body.data.favoritePlaces.home, null);
  });

  test("settings: 'Allow drivers to call me' off hides the number from drivers only", async () => {
    assert.equal((await ctx.api.put("/auth/profile", { allowDriverCalls: "maybe" }, { token: U.p })).status, 400);
    const off = await ctx.api.put("/auth/profile", { allowDriverCalls: false }, { token: U.p });
    assert.equal(off.body.data.allowDriverCalls, false);

    const ride = { _id: "r1", status: "accepted", passenger: { _id: "p1", name: "P", phone: "+250788000123", allowDriverCalls: false }, driver: "d1" };
    const forDriver = sanitizeRide(ride, { id: "d1", role: "driver" });
    assert.equal(forDriver.passenger.phone, undefined);
    assert.equal(forDriver.passenger.phoneHidden, true);
    assert.equal(sanitizeRide(ride, { id: "p1", role: "passenger" }).passenger.phone, "+250788000123", "the passenger still sees it");
    assert.equal(sanitizeRide(ride, { id: "a1", role: "admin" }).passenger.phone, "+250788000123", "administrators still see it");
    const on = sanitizeRide({ ...ride, passenger: { ...ride.passenger, allowDriverCalls: true } }, { id: "d1", role: "driver" });
    assert.equal(on.passenger.phone, "+250788000123");
    assert.equal(on.passenger.allowDriverCalls, undefined, "the setting itself is not sent");
    await ctx.api.put("/auth/profile", { allowDriverCalls: true }, { token: U.p });
  });

  test("airport shuttle: flight details are kept on the ride (max 250 characters)", async () => {
    const trip = { pickup: { address: "Kigali International Airport", coordinates: [30.13945, -1.96863] }, dropoff: { address: "KN 3 Rd", coordinates: [30.06, -1.94] }, requestedTime: "12:16" };
    const long = await ctx.api.post("/rides", { ...trip, flightDetails: "x".repeat(251) }, { token: U.p });
    assert.equal(long.status, 400, JSON.stringify(long.body));
    const ok = await ctx.api.post("/rides", { ...trip, flightDetails: "  RwandAir WB 101, lands 12:05  " }, { token: U.p });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.data.flightDetails, "RwandAir WB 101, lands 12:05");
    const mine = (await ctx.api.get("/rides/my", { token: U.p })).body.data || [];
    assert.equal(mine.find((r) => String(r._id) === String(ok.body.data._id))?.flightDetails, "RwandAir WB 101, lands 12:05");
    await ctx.api.put(`/rides/${ok.body.data._id}/cancel`, {}, { token: U.p });
  });

  test("settings: contact details are set by administrators and shown to the app", async () => {
    const admin = (await ctx.api.post("/auth/login", ctx.creds.admin)).body.data.token;
    assert.deepEqual((await ctx.api.get("/auth/config")).body.data.contact, { website: "", email: "", phone: "+250796290938" }, "the DIRECT RIDE support line by default");
    assert.equal((await ctx.api.put("/admin/contact-settings", { website: "https://directride.rw" }, { token: U.p })).status, 403);
    for (const bad of [{ website: "directride.rw" }, { email: "nope" }, { phone: "call me" }]) {
      assert.equal((await ctx.api.put("/admin/contact-settings", bad, { token: admin })).status, 400, JSON.stringify(bad));
    }
    const ok = await ctx.api.put("/admin/contact-settings", { website: "https://directride.rw", email: "Help@DirectRide.rw", phone: "+250 788 000 000" }, { token: admin });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.deepEqual((await ctx.api.get("/auth/config")).body.data.contact, { website: "https://directride.rw", email: "help@directride.rw", phone: "+250788000000" });
    await ctx.api.put("/admin/contact-settings", { website: "", email: "", phone: "" }, { token: admin });
  });

  test("messages: passengers email support, administrators email a user", async () => {
    const { outbox } = require("../src/utils/mailer");
    const admin = (await ctx.api.post("/auth/login", ctx.creds.admin)).body.data.token;
    const mail = { subject: "Lost phone", message: "I left my phone in the car this morning." };
    // No support address yet: nothing is sent.
    assert.equal((await ctx.api.post("/chat/email", mail, { token: U.p })).status, 503);
    assert.equal((await ctx.api.post("/chat/email", { subject: "", message: "x" }, { token: U.p })).status, 400);
    assert.equal((await ctx.api.post("/chat/email", { subject: "x", message: "y".repeat(3001) }, { token: U.p })).status, 400);

    await ctx.api.put("/admin/contact-settings", { email: "help@directride.rw" }, { token: admin });
    const sent = await ctx.api.post("/chat/email", { ...mail, subject: "Lost phone\r\nBcc: x@y.z" }, { token: U.p });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    const got = [...outbox].reverse().find((m) => m.to === "help@directride.rw");
    assert.ok(got, "support received the email");
    assert.ok(!/[\r\n]/.test(got.subject), "no line breaks in the subject");
    assert.match(got.message, /settings\.p@test\.local/);
    assert.match(got.message, /I left my phone/);

    // Administrators write to one user; others cannot choose who receives it.
    const me = (await ctx.api.get("/auth/profile", { token: U.p })).body.data;
    const reply = await ctx.api.post("/chat/email", { subject: "Your phone", message: "We found it.", userId: String(me._id || me.id) }, { token: admin });
    assert.equal(reply.status, 200, JSON.stringify(reply.body));
    assert.ok([...outbox].some((m) => m.to === "settings.p@test.local" && /We found it/.test(m.message)));
    const before = outbox.length;
    await ctx.api.post("/chat/email", { ...mail, userId: String(me._id || me.id) }, { token: U.p });
    assert.ok(!outbox.slice(before).some((m) => m.to === "settings.p@test.local"), "a passenger's email always goes to support");

    // A few emails per hour each.
    let last;
    for (let i = 0; i < 4; i++) last = await ctx.api.post("/chat/email", mail, { token: U.p });
    assert.equal(last.status, 429);
    await ctx.api.put("/admin/contact-settings", { website: "", email: "", phone: "" }, { token: admin });
  });

  test("settings: administrators choose the notification tone for each kind of account", async () => {
    const admin = (await ctx.api.post("/auth/login", ctx.creds.admin)).body.data.token;
    assert.deepEqual((await ctx.api.get("/auth/config")).body.data.sounds, { passenger: "classic", driver: "classic", admin: "classic" }, "Classic for everyone by default");
    assert.equal((await ctx.api.put("/admin/sound-settings", { driver: "bell" }, { token: U.p })).status, 403, "passengers cannot change them");
    assert.equal((await ctx.api.put("/admin/sound-settings", { driver: "trumpet" }, { token: admin })).status, 400, "unknown tone");
    assert.equal((await ctx.api.put("/admin/sound-settings", { guest: "bell" }, { token: admin })).status, 400, "unknown kind of account");
    const ok = await ctx.api.put("/admin/sound-settings", { driver: "bell", passenger: "dingdong" }, { token: admin });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.deepEqual(ok.body.data, { passenger: "dingdong", driver: "bell", admin: "classic" });
    assert.deepEqual((await ctx.api.get("/auth/config")).body.data.sounds, ok.body.data, "the apps get the saved tones");
    await ctx.api.put("/admin/sound-settings", { admin: "off" }, { token: admin });
    assert.equal((await ctx.api.get("/admin/sound-settings", { token: admin })).body.data.admin, "off", "a tone can be switched off");
    await ctx.api.put("/admin/sound-settings", { passenger: "classic", driver: "classic", admin: "classic" }, { token: admin });
  });
}

module.exports = { registerSettingsTests };
