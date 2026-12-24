// Sign-up, login, password reset, account management and driver application,
// shared by the offline and MongoDB test runs.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomPassword, registerVerified, applyDriver, lastCodeFor, DOC_KEYS } = require("./helpers");

const registerAccountTests = (ctx) => {
  const A = {};
  const pw = () => `Pass${Math.floor(Math.random() * 1e6)}word`;

  test("auth config tells the app what is available", async () => {
    const r = await ctx.api.get("/auth/config");
    assert.equal(r.status, 200);
    assert.equal(r.body.data.googleEnabled, false);
    assert.equal(r.body.data.phoneVerificationRequired, true);
    assert.equal(r.body.data.smsDelivery, "test");
  });

  test("sign-up needs a verified phone: no token, wrong code and used code are refused", async () => {
    const base = { name: "Alice Uwase", email: "alice@test.local", phone: "0788100200", password: pw() };
    assert.equal((await ctx.api.post("/auth/register", base)).status, 400, "no phone token");
    assert.equal((await ctx.api.post("/auth/phone/send-code", { phone: "12" })).status, 400, "invalid phone");

    const sent = await ctx.api.post("/auth/phone/send-code", { phone: base.phone });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(sent.body.data.phone, "+250788100200", "local numbers become international");
    assert.equal(sent.body.data.code, undefined, "the code is never returned by the API");
    const code = lastCodeFor("+250788100200");
    const wrong = code === "000000" ? "111111" : "000000";
    assert.equal((await ctx.api.post("/auth/phone/verify", { phone: base.phone, code: wrong })).status, 400);
    assert.equal((await ctx.api.post("/auth/phone/send-code", { phone: base.phone })).status, 429, "resend cooldown");

    const ok = await ctx.api.post("/auth/phone/verify", { phone: base.phone, code });
    assert.equal(ok.status, 200);
    assert.equal((await ctx.api.post("/auth/phone/verify", { phone: base.phone, code })).status, 400, "codes work only once");

    // A token for one number cannot be used for another.
    assert.equal((await ctx.api.post("/auth/register", { ...base, phone: "0788100201", phoneToken: ok.body.data.phoneToken })).status, 400);
    assert.equal((await ctx.api.post("/auth/register", { ...base, password: "short", phoneToken: ok.body.data.phoneToken })).status, 400, "weak password");

    const reg = await ctx.api.post("/auth/register", { ...base, phoneToken: ok.body.data.phoneToken });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    assert.equal(reg.body.data.role, "passenger");
    assert.equal(reg.body.data.phoneVerified, true);
    A.alice = { ...base, token: reg.body.data.token, id: String(reg.body.data._id) };
  });

  test("a phone number or email can only belong to one account", async () => {
    assert.equal((await ctx.api.post("/auth/phone/send-code", { phone: "+250788100200" })).status, 409);
    const dup = await registerVerified(ctx.api, { name: "Copy", email: "alice@test.local", phone: "0788100300", password: pw() });
    assert.equal(dup.status, 400);
  });

  test("login works with email or phone number", async () => {
    const byEmail = await ctx.api.post("/auth/login", { identifier: "ALICE@test.local", password: A.alice.password });
    assert.equal(byEmail.status, 200, JSON.stringify(byEmail.body));
    const byPhone = await ctx.api.post("/auth/login", { identifier: "0788 100 200", password: A.alice.password });
    assert.equal(byPhone.status, 200, JSON.stringify(byPhone.body));
    const legacyField = await ctx.api.post("/auth/login", { email: "alice@test.local", password: A.alice.password });
    assert.equal(legacyField.status, 200, "the web admin's `email` field still works");
    assert.equal((await ctx.api.post("/auth/login", { identifier: "+250788100200", password: "Wrong12345" })).status, 401);
  });

  test("forgot password: same answer for unknown accounts, reset needs the SMS code", async () => {
    const unknown = await ctx.api.post("/auth/password/forgot", { identifier: "nobody@test.local" });
    const known = await ctx.api.post("/auth/password/forgot", { identifier: "alice@test.local" });
    assert.equal(unknown.status, 200);
    assert.equal(known.status, 200);
    assert.equal(unknown.body.message, known.body.message, "does not reveal whether an account exists");

    const code = lastCodeFor("+250788100200");
    const newPw = pw();
    assert.equal((await ctx.api.post("/auth/password/reset", { identifier: "alice@test.local", code: code === "123456" ? "654321" : "123456", newPassword: newPw })).status, 400);
    const reset = await ctx.api.post("/auth/password/reset", { identifier: "alice@test.local", code, newPassword: newPw });
    assert.equal(reset.status, 200, JSON.stringify(reset.body));
    assert.equal((await ctx.api.post("/auth/password/reset", { identifier: "alice@test.local", code, newPassword: pw() })).status, 400, "code used up");
    assert.equal((await ctx.api.post("/auth/login", { identifier: "alice@test.local", password: A.alice.password })).status, 401, "old password stops working");
    assert.equal((await ctx.api.post("/auth/login", { identifier: "alice@test.local", password: newPw })).status, 200);
    A.alice.password = newPw;
  });

  test("profile: language and notification preferences are saved", async () => {
    const r = await ctx.api.put("/auth/profile", { language: "rw", notificationPrefs: { promotions: false, sms: true } }, { token: A.alice.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const me = await ctx.api.get("/auth/profile", { token: A.alice.token });
    assert.equal(me.body.data.language, "rw");
    assert.equal(me.body.data.notificationPrefs.promotions, false);
    assert.equal(me.body.data.notificationPrefs.rideUpdates, true);
    assert.equal((await ctx.api.put("/auth/profile", { language: "de" }, { token: A.alice.token })).status, 400);
  });

  test("profile: a new phone number must be verified first", async () => {
    assert.equal((await ctx.api.put("/auth/profile", { phone: "0788100999" }, { token: A.alice.token })).status, 400);
    const sent = await ctx.api.post("/auth/phone/send-code", { phone: "0788100999" }, { token: A.alice.token });
    assert.equal(sent.status, 200);
    const v = await ctx.api.post("/auth/phone/verify", { phone: "0788100999", code: lastCodeFor("+250788100999") });
    const r = await ctx.api.put("/auth/profile", { phone: "0788100999", phoneToken: v.body.data.phoneToken }, { token: A.alice.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.phone, "+250788100999");
    assert.equal(r.body.data.phoneVerified, true);
    // The account's own current number can be confirmed again (used to verify older accounts).
    const again = await ctx.api.post("/auth/phone/send-code", { phone: "+250788100999" }, { token: A.alice.token });
    assert.notEqual(again.status, 409, "own number is not 'already registered'");
  });

  test("profile picture upload stores a real image and refuses other files", async () => {
    const { PNG } = require("./helpers");
    const send = async (content, type) => {
      const form = new FormData();
      form.append("profileImage", new Blob([content], { type }), "me.png");
      const res = await fetch(`${ctx.baseUrl}/api/auth/profile`, { method: "PUT", headers: { Authorization: `Bearer ${A.alice.token}` }, body: form });
      return { status: res.status, body: await res.json() };
    };
    const fake = await send(Buffer.from("not really an image"), "image/png");
    assert.equal(fake.status, 400, "content is checked, not only the file type");
    const ok = await send(PNG, "image/png");
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.match(ok.body.data.profileImage, /\/uploads\/profiles\/[a-f0-9]{32}\.png$/);
    const img = await fetch(ok.body.data.profileImage.replace(/^https?:\/\/[^/]+/, ctx.baseUrl));
    assert.equal(img.status, 200);
  });

  test("deactivate: needs the password, signs out, and can be reactivated at login", async () => {
    assert.equal((await ctx.api.post("/auth/account/deactivate", { password: "Wrong12345" }, { token: A.alice.token })).status, 401);
    const r = await ctx.api.post("/auth/account/deactivate", { password: A.alice.password }, { token: A.alice.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await ctx.api.get("/auth/profile", { token: A.alice.token })).status, 401, "old sessions stop working");
    const blocked = await ctx.api.post("/auth/login", { identifier: "alice@test.local", password: A.alice.password });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, "ACCOUNT_DEACTIVATED");
    const back = await ctx.api.post("/auth/login", { identifier: "alice@test.local", password: A.alice.password, reactivate: true });
    assert.equal(back.status, 200);
    A.alice.token = back.body.data.token;
    assert.equal((await ctx.api.get("/auth/profile", { token: A.alice.token })).status, 200);
  });

  test("delete account: needs confirmation, removes personal data and frees the email", async () => {
    assert.equal((await ctx.api.del("/auth/account", { token: A.alice.token })).status, 400, "confirmation required");
    const r = await fetch(`${ctx.baseUrl}/api/auth/account`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${A.alice.token}` },
      body: JSON.stringify({ confirm: "DELETE", password: A.alice.password }),
    });
    assert.equal(r.status, 200);
    assert.equal((await ctx.api.get("/auth/profile", { token: A.alice.token })).status, 401);
    assert.equal((await ctx.api.post("/auth/login", { identifier: "alice@test.local", password: A.alice.password })).status, 401);
    const again = await registerVerified(ctx.api, { name: "Alice New", email: "alice@test.local", phone: "0788100211", password: pw() });
    assert.equal(again.status, 201, "the email can be used again");
  });

  test("Google sign-in is refused when not configured", async () => {
    assert.equal((await ctx.api.post("/auth/google", { idToken: "x" })).status, 503);
  });

  test("driver application: every document is required and must be a real photo", async () => {
    const password = pw();
    const reg = await registerVerified(ctx.api, { name: "Jean Driver", email: "jean@test.local", phone: "0788200300", password });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    A.jean = { token: reg.body.data.token, id: String(reg.body.data._id), password };
    const fields = { licenseNumber: "RW-DL-1234", nationalId: "1199080012345678", vehicleType: "car", vehicleModel: "Toyota Corolla", vehicleNumber: "rad 123 a", vehicleColor: "White", serviceCategories: ["car", "bike", "rocket"] };

    const noDocs = await applyDriver(ctx.baseUrl, A.jean.token, fields, { files: ["profileImage"] });
    assert.equal(noDocs.status, 400);
    assert.match(noDocs.body.error, /driving licence.*national ID.*registration.*insurance.*inspection/);
    const fake = await applyDriver(ctx.baseUrl, A.jean.token, fields, { fileContent: Buffer.from("plain text") });
    assert.equal(fake.status, 400);
    assert.equal((await ctx.api.get("/auth/profile", { token: A.jean.token })).body.data.role, "passenger", "failed applications change nothing");

    const ok = await applyDriver(ctx.baseUrl, A.jean.token, fields);
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.match(ok.body.data.driverCode, /^DR-[0-9A-F]{6}$/);
    const status = await ctx.api.get("/drivers/verification-status", { token: A.jean.token });
    assert.equal(status.body.data.verificationStatus, "pending");
    // The profile photo is public; licences, IDs and vehicle papers are private (signed, expiring links).
    for (const k of DOC_KEYS) assert.match(String(status.body.data.documents[k]), k === "profileImage" ? /\/uploads\/profiles\// : /\/api\/files\//, `${k} stored`);
    const licence = await fetch(status.body.data.documents.licenseImage);
    assert.equal(licence.status, 200);
    assert.equal(licence.headers.get("content-type"), "image/png");
    const me = await ctx.api.get("/auth/profile", { token: A.jean.token });
    assert.equal(me.body.data.role, "driver");
    assert.equal(me.body.data.verificationStatus, "pending");
  });

  test("drivers cannot go online or take rides until an admin approves them", async () => {
    assert.equal((await ctx.api.put("/drivers/availability", { isOnline: true }, { token: A.jean.token })).status, 403);
    assert.equal((await ctx.api.put("/drivers/location", { latitude: -1.94, longitude: 30.06 }, { token: A.jean.token })).status, 403);
    assert.equal((await ctx.api.get("/drivers/my-rides", { token: A.jean.token })).status, 200, "can still see own data");

    const admin = await ctx.api.post("/auth/login", ctx.creds.admin);
    const adminToken = admin.body.data.token;
    // Rejection: the driver is told why.
    assert.equal((await ctx.api.put(`/admin/drivers/${A.jean.id}/reject`, { reason: "Insurance photo is unreadable" }, { token: adminToken })).status, 200);
    let notes = (await ctx.api.get("/rides/notifications", { token: A.jean.token })).body.data || [];
    assert.ok(notes.some((n) => /not approved/i.test(n.title) && /Insurance photo is unreadable/.test(n.message)), JSON.stringify(notes));
    const st = await ctx.api.get("/drivers/verification-status", { token: A.jean.token });
    assert.equal(st.body.data.verificationStatus, "rejected");

    // Resubmitting only a new insurance photo is enough: the other documents are kept.
    const again = await applyDriver(ctx.baseUrl, A.jean.token, { licenseNumber: "RW-DL-1234", nationalId: "1199080012345678", vehicleType: "car", vehicleModel: "Toyota Corolla", vehicleNumber: "RAD 123 A", vehicleColor: "White" }, { files: ["insurance"] });
    assert.equal(again.status, 201, JSON.stringify(again.body));

    assert.equal((await ctx.api.put(`/admin/drivers/${A.jean.id}/approve`, {}, { token: adminToken })).status, 200);
    notes = (await ctx.api.get("/rides/notifications", { token: A.jean.token })).body.data || [];
    assert.ok(notes.some((n) => /approved/i.test(n.title) && !/not/i.test(n.title)), JSON.stringify(notes));
    assert.equal((await ctx.api.put("/drivers/availability", { isOnline: true }, { token: A.jean.token })).status, 200, "approved drivers can go online");

    // Preferred service categories are kept on the account; anything not sent stays as it is.
    assert.deepEqual((await ctx.api.get("/drivers/availability", { token: A.jean.token })).body.data.categories, ["car"], "car until chosen");
    assert.equal((await ctx.api.put("/drivers/availability", { categories: [] }, { token: A.jean.token })).status, 400, "at least one");
    assert.equal((await ctx.api.put("/drivers/availability", { categories: ["boat"] }, { token: A.jean.token })).status, 400, "known ones only");
    const picked = await ctx.api.put("/drivers/availability", { categories: ["van", "bike", "van"] }, { token: A.jean.token });
    assert.equal(picked.status, 200, JSON.stringify(picked.body));
    const now = (await ctx.api.get("/drivers/availability", { token: A.jean.token })).body.data;
    assert.deepEqual(now.categories, ["van", "bike"]);
    assert.equal(now.isOnline, true, "saving categories does not change the online status");
    assert.equal((await applyDriver(ctx.baseUrl, A.jean.token, { licenseNumber: "X", nationalId: "1", vehicleType: "car", vehicleModel: "M", vehicleNumber: "N", vehicleColor: "C" })).status, 409, "approved drivers do not re-apply");
  });

  test("passwords in sign-up are checked for strength", async () => {
    const weak = await registerVerified(ctx.api, { name: "Weak Pw", email: "weak@test.local", phone: "0788300400", password: "abcdefgh" });
    assert.equal(weak.status, 400);
    assert.ok(randomPassword().length >= 8);
  });
};

module.exports = { registerAccountTests };
