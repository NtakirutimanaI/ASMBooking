// Privacy policy, terms and rules: admin publishing, versions and user acceptance.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomPassword, registerVerified } = require("./helpers");

function registerPolicyTests(ctx) {
  const T = {};
  const TEXT = "These terms explain how DIRECT RIDE works for passengers and drivers.";

  test("policies: only admins write them; drafts are private and validated", async () => {
    T.admin = (await ctx.api.post("/auth/login", { identifier: ctx.creds.admin.email, password: ctx.creds.admin.password })).body.data.token;
    const reg = await registerVerified(ctx.api, { name: "Policy Reader", email: "policy.reader@test.local", phone: "0788500100", password: randomPassword() });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    T.user = reg.body.data.token;

    assert.equal((await ctx.api.post("/admin/policies", { type: "terms", title: "Terms", body: TEXT }, { token: T.user })).status, 403);
    assert.equal((await ctx.api.post("/admin/policies", { type: "cookies", title: "Terms", body: TEXT }, { token: T.admin })).status, 400);
    assert.equal((await ctx.api.post("/admin/policies", { type: "terms", title: "T", body: TEXT }, { token: T.admin })).status, 400);
    assert.equal((await ctx.api.post("/admin/policies", { type: "terms", title: "Terms", body: "short" }, { token: T.admin })).status, 400);

    const d = await ctx.api.post("/admin/policies", { type: "terms", title: "Terms & Conditions", body: TEXT, audience: "all" }, { token: T.admin });
    assert.equal(d.status, 201, JSON.stringify(d.body));
    T.draft = d.body.data._id;
    assert.equal(d.body.data.status, "draft");
    const pub = await ctx.api.get("/policies");
    assert.ok(!pub.body.data.some((p) => p._id === T.draft), "drafts are not public");
    const edit = await ctx.api.put(`/admin/policies/${T.draft}`, { title: "Terms and Conditions", body: `${TEXT} Version one.` }, { token: T.admin });
    assert.equal(edit.status, 200);
    assert.equal(edit.body.data.title, "Terms and Conditions");
  });

  test("policies: publishing freezes the text as version 1 and makes it public", async () => {
    const r = await ctx.api.post(`/admin/policies/${T.draft}/publish`, {}, { token: T.admin });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.version, 1);
    T.v1 = T.draft;
    assert.equal((await ctx.api.put(`/admin/policies/${T.v1}`, { title: "Changed" }, { token: T.admin })).status, 400);
    assert.equal((await ctx.api.del(`/admin/policies/${T.v1}`, { token: T.admin })).status, 400);
    const list = await ctx.api.get("/policies?audience=passenger");
    const p = list.body.data.find((x) => x._id === T.v1);
    assert.ok(p && p.body.includes("Version one."));
    assert.equal(p.createdBy, undefined, "author ids are not public");
    assert.equal((await ctx.api.get("/policies/terms")).body.data.version, 1);
  });

  test("registration: the current policies must be accepted, and acceptance is recorded", async () => {
    // The terms step is on by default (an administrator can switch it off).
    assert.equal((await ctx.api.put("/admin/signup-settings", { askTerms: true }, { token: T.admin })).status, 200);
    const base = { name: "New Rider", email: "new.rider@test.local", phone: "0788500200", password: randomPassword() };
    const none = await registerVerified(ctx.api, { ...base, phone: "0788500201" });
    assert.equal(none.status, 400);
    assert.equal(none.body.code, "POLICY_REQUIRED");
    const stale = await registerVerified(ctx.api, { ...base, phone: "0788500202", acceptedPolicies: ["not-a-policy"] });
    assert.equal(stale.status, 409);
    const ok = await registerVerified(ctx.api, { ...base, acceptedPolicies: [T.v1] });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    const pending = await ctx.api.get("/policies/me/pending", { token: ok.body.data.token });
    assert.deepEqual(pending.body.data, []);
    const stats = await ctx.api.get(`/admin/policies/${T.v1}/acceptances`, { token: T.admin });
    assert.ok(stats.body.data.recent.some((a) => a.user === String(ok.body.data._id) && a.version === 1 && a.channel === "registration"));
  });

  test("existing users: asked once, then again only when a new version is published", async () => {
    let pending = await ctx.api.get("/policies/me/pending", { token: T.user });
    assert.deepEqual(pending.body.data.map((p) => p._id), [T.v1]);
    const acc = await ctx.api.post("/policies/accept", { policyIds: [T.v1] }, { token: T.user });
    assert.equal(acc.status, 200);
    assert.deepEqual(acc.body.data.pending, []);

    const dup = await ctx.api.post(`/admin/policies/${T.v1}/duplicate`, {}, { token: T.admin });
    assert.equal(dup.status, 201);
    await ctx.api.put(`/admin/policies/${dup.body.data._id}`, { body: `${TEXT} Version two.` }, { token: T.admin });
    const v2 = await ctx.api.post(`/admin/policies/${dup.body.data._id}/publish`, {}, { token: T.admin });
    assert.equal(v2.body.data.version, 2);

    pending = await ctx.api.get("/policies/me/pending", { token: T.user });
    assert.deepEqual(pending.body.data.map((p) => p.version), [2]);
    assert.equal((await ctx.api.post("/policies/accept", { policyIds: [T.v1] }, { token: T.user })).status, 409, "an old version cannot be accepted");
    assert.equal((await ctx.api.post("/policies/accept", { policyIds: [v2.body.data._id] }, { token: T.user })).status, 200);

    const all = (await ctx.api.get("/admin/policies", { token: T.admin })).body.data.filter((p) => p.type === "terms");
    assert.equal(all.find((p) => p._id === T.v1).status, "archived");
    assert.equal(all.filter((p) => p.status === "published").length, 1);
  });

  test("policies: driver-only rules are not asked of passengers; admins are never blocked", async () => {
    const d = await ctx.api.post("/admin/policies", { type: "rules", title: "Driver rules", body: `${TEXT} Drivers only.`, audience: "driver" }, { token: T.admin });
    await ctx.api.post(`/admin/policies/${d.body.data._id}/publish`, {}, { token: T.admin });
    const pending = await ctx.api.get("/policies/me/pending", { token: T.user });
    assert.deepEqual(pending.body.data, []);
    assert.deepEqual((await ctx.api.get("/policies/me/pending", { token: T.admin })).body.data, []);
  });

  test("admin audit log: policy actions are recorded and only admins can read it", async () => {
    assert.equal((await ctx.api.get("/admin/audit", { token: T.user })).status, 403);
    const log = await ctx.api.get("/admin/audit?targetType=policy", { token: T.admin });
    assert.equal(log.status, 200);
    const actions = log.body.data.map((l) => l.action);
    assert.ok(actions.includes("policy.create") && actions.includes("policy.publish") && actions.includes("policy.update"));
    assert.ok(log.body.data.every((l) => l.actorRole === "admin"));
  });
}

module.exports = { registerPolicyTests };
