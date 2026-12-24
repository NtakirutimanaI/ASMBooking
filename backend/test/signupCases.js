// Passenger sign-up by email: email -> code sent to the email -> one "Sign up" page (name,
// country, phone, password, terms). Administrators choose which of those the page asks.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomPassword, registerVerified } = require("./helpers");

function registerSignupTests(ctx) {
  const U = {};
  const lastEmailCode = (email) => {
    const { outbox } = require("../src/utils/mailer");
    const msg = [...outbox].reverse().find((m) => m.to === email);
    return msg ? (/(\d{6})/.exec(msg.message) || [])[1] : undefined;
  };
  const emailToken = async (email) => {
    const sent = await ctx.api.post("/auth/email/send-code", { email });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    const v = await ctx.api.post("/auth/email/verify", { email: sent.body.data.email, code: lastEmailCode(sent.body.data.email) });
    assert.equal(v.status, 200, JSON.stringify(v.body));
    return v.body.data.emailToken;
  };

  const DEFAULT_STEPS = { askName: true, askPhone: true, verifyPhone: false, askTerms: true };
  const setSteps = async (v) => {
    const r = await ctx.api.put("/admin/signup-settings", v, { token: U.admin });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.data;
  };

  test("sign-up: the page asks name, phone and terms by default, without an SMS step", async () => {
    U.admin = (await ctx.api.post("/auth/login", ctx.creds.admin)).body.data.token;
    const cfg = await ctx.api.get("/auth/config");
    assert.deepEqual(cfg.body.data.signup, DEFAULT_STEPS);
    assert.equal(cfg.body.data.emailDelivery, "test");
  });

  test("sign-up: the email code is checked and an existing email is refused", async () => {
    assert.equal((await ctx.api.post("/auth/email/send-code", { email: "not-an-email" })).status, 400);
    assert.equal((await ctx.api.post("/auth/email/send-code", { email: ctx.creds.admin.email })).status, 409, "registered email");
    const email = "wrong.code@test.local";
    assert.equal((await ctx.api.post("/auth/email/send-code", { email })).status, 200);
    const good = lastEmailCode(email);
    assert.match(good, /^\d{6}$/);
    const bad = String((Number(good) + 1) % 1000000).padStart(6, "0");
    assert.equal((await ctx.api.post("/auth/email/verify", { email, code: bad })).status, 400);
    assert.equal((await ctx.api.post("/auth/email/send-code", { email })).status, 429, "wait before asking again");
  });

  test("sign-up: the default page (name, country, phone, password, terms) needs no SMS code", async () => {
    const email = "default.page@test.local";
    const token = await emailToken(email);
    const policies = (await ctx.api.get("/policies?audience=passenger")).body.data || [];
    const accepted = policies.filter((p) => p.requiresAcceptance !== false).map((p) => p._id);
    const body = { email, password: randomPassword(), emailToken: token, name: "Default Page", country: "ug", phone: "+256 772 123456" };
    assert.equal((await ctx.api.post("/auth/register", { ...body, name: "" })).status, 400, "name asked");
    assert.equal((await ctx.api.post("/auth/register", { ...body, phone: "" })).status, 400, "phone asked");
    if (accepted.length) assert.equal((await ctx.api.post("/auth/register", body)).status, 400, "terms asked");
    const r = await ctx.api.post("/auth/register", { ...body, acceptedPolicies: accepted });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.phone, "+256772123456");
    assert.equal(r.body.data.country, "UG");
    assert.equal(r.body.data.phoneVerified, false, "confirmed later");
    assert.equal(r.body.data.emailVerified, true);
    // Without a proven email, a phone number still needs its SMS code.
    assert.equal((await ctx.api.post("/auth/register", { ...body, email: "no.token@test.local", emailToken: undefined, phone: "+256772123457", acceptedPolicies: accepted })).status, 400);
  });

  test("sign-up: email + code + password creates a passenger who can log in", async () => {
    await setSteps({ askName: false, askPhone: false, askTerms: false });
    const email = "aline.uwase@test.local";
    const password = randomPassword();
    // No proof of the email: refused.
    assert.equal((await ctx.api.post("/auth/register", { email, password })).status, 400);
    const token = await emailToken(email);
    // A token for another email does not work.
    assert.equal((await ctx.api.post("/auth/register", { email: "someone.else@test.local", password, emailToken: token })).status, 400);
    const r = await ctx.api.post("/auth/register", { email, password, emailToken: token });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.role, "passenger");
    assert.equal(r.body.data.name, "Aline Uwase", "name taken from the email");
    assert.equal(r.body.data.phone, "");
    assert.equal(r.body.data.emailVerified, true);
    const login = await ctx.api.post("/auth/login", { identifier: email, password });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    // "Save your way to pay" after sign-up: checked, then returned with the profile.
    const me = login.body.data.token;
    for (const bad of [{ method: "card" }, { method: "mtn_momo", phone: "0731234567" }, { method: "airtel_money", phone: "0781234567" }, { method: "mtn_momo", phone: "12" }]) {
      assert.equal((await ctx.api.put("/auth/profile", { paymentPrefs: bad }, { token: me })).status, 400, JSON.stringify(bad));
    }
    const saved = await ctx.api.put("/auth/profile", { paymentPrefs: { method: "mtn_momo", phone: "0788 123 456" } }, { token: me });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.data.paymentPrefs, { method: "mtn_momo", phone: "+250788123456" });
    const cash = await ctx.api.put("/auth/profile", { paymentPrefs: { method: "cash", phone: "0788 123 456" } }, { token: me });
    assert.deepEqual(cash.body.data.paymentPrefs, { method: "cash", phone: "" }, "no number kept for cash");
    assert.deepEqual((await ctx.api.get("/auth/profile", { token: me })).body.data.paymentPrefs, { method: "cash", phone: "" });
    // Policies are asked at first sign-in instead.
    const pending = await ctx.api.get("/policies/me/pending", { token: login.body.data.token });
    assert.equal(pending.status, 200);
    // The same email cannot sign up twice.
    assert.equal((await ctx.api.post("/auth/email/send-code", { email })).status, 409);
  });

  test("sign-up: administrators choose the steps, including the SMS code", async () => {
    for (const token of [ctx.completedTrip?.passenger?.token, ctx.completedTrip?.driver?.token].filter(Boolean)) {
      assert.equal((await ctx.api.put("/admin/signup-settings", { askName: true }, { token })).status, 403);
    }
    const on = await ctx.api.put("/admin/signup-settings", { askName: true, askPhone: true, verifyPhone: true }, { token: U.admin });
    assert.equal(on.status, 200);
    assert.deepEqual(on.body.data, { askName: true, askPhone: true, verifyPhone: true, askTerms: false });
    assert.deepEqual((await ctx.api.get("/auth/config")).body.data.signup, on.body.data);
    const logs = await require("../src/utils/audit").listAudit({ action: "settings.signup_steps" });
    assert.ok(logs.length >= 1, "change is logged");

    const email = "steps.on@test.local";
    const password = randomPassword();
    const token = await emailToken(email);
    assert.equal((await ctx.api.post("/auth/register", { email, password, emailToken: token, name: "Steps On" })).status, 400, "phone needed");
    assert.equal((await ctx.api.post("/auth/register", { email, password, emailToken: token, phone: "0788600601" })).status, 400, "phone must be verified");
    const full = await registerVerified(ctx.api, { email, password, emailToken: token, phone: "0788600601" });
    assert.equal(full.status, 400, "name needed");
    const ok = await registerVerified(ctx.api, { email, password, emailToken: token, phone: "0788600602", name: "Steps On" });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.data.phoneVerified, true);
    assert.equal(ok.body.data.name, "Steps On");

    // SMS step needs the phone step; back to the defaults for later suites.
    assert.equal((await setSteps({ askPhone: false, verifyPhone: true })).verifyPhone, false);
    assert.deepEqual(await setSteps(DEFAULT_STEPS), DEFAULT_STEPS);
  });
}

module.exports = { registerSignupTests };
