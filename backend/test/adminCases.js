// Admin mobile sections: vouchers, withdrawals, support, notifications, settings.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomPassword, registerVerified } = require("./helpers");

function registerAdminTests(ctx) {
  const T = {};
  const login = async (role) => {
    const r = await ctx.api.post("/auth/login", { identifier: ctx.creds[role].email, password: ctx.creds[role].password });
    assert.equal(r.status, 200, `${role} login: ${JSON.stringify(r.body)}`);
    return r.body.data.token;
  };

  test("admin sections: only admins reach them; admins can read payment availability", async () => {
    T.admin = await login("admin");
    // Earlier tests lock or change the seeded passenger and driver, so use a new passenger.
    const reg = await registerVerified(ctx.api, { name: "Admin Check", email: "admin.check@test.local", phone: "0788400100", password: randomPassword() });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    T.passenger = reg.body.data.token;
    for (const url of ["/admin/settings", "/admin/promotions", "/admin/complaints", "/admin/withdrawals", "/admin/audit-logs"]) {
      assert.equal((await ctx.api.get(url, { token: T.passenger })).status, 403, url);
      assert.equal((await ctx.api.get(url, { token: T.admin })).status, 200, url);
    }
    const cfg = await ctx.api.get("/payments/config", { token: T.admin });
    assert.equal(cfg.status, 200);
    assert.ok(Array.isArray(cfg.body.data.methods));
    assert.equal((await ctx.api.get("/payments/wallet", { token: T.admin })).status, 403, "admins still have no wallet");
  });

  test("admin vouchers: validated, upper-cased and unique", async () => {
    const code = `adm${Date.now().toString().slice(-6)}`;
    assert.equal((await ctx.api.post("/admin/promotions", { code: "x", discountValue: 10 }, { token: T.admin })).status, 400);
    assert.equal((await ctx.api.post("/admin/promotions", { code, discountType: "percent", discountValue: 150 }, { token: T.admin })).status, 400);
    assert.equal((await ctx.api.post("/admin/promotions", { code, discountValue: 10, expiresAt: "not a date" }, { token: T.admin })).status, 400);
    const ok = await ctx.api.post("/admin/promotions", { code, discountType: "amount", discountValue: 500, maxUses: 3 }, { token: T.admin });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.data.code, code.toUpperCase());
    assert.equal(ok.body.data.discountType, "amount");
    assert.equal((await ctx.api.post("/admin/promotions", { code, discountValue: 10 }, { token: T.admin })).status, 409);
    const list = await ctx.api.get("/payments/vouchers", { token: T.passenger });
    assert.ok(list.body.data.some((v) => v.code === code.toUpperCase()), "passengers see the new voucher");
  });

  test("admin withdrawals and complaints: bad status values are refused", async () => {
    assert.equal((await ctx.api.put("/admin/withdrawals/does-not-exist", { status: "paid-twice" }, { token: T.admin })).status, 400);
    assert.equal((await ctx.api.put("/admin/withdrawals/000000000000000000000000", { status: "approved" }, { token: T.admin })).status, 404);
    assert.equal((await ctx.api.put("/admin/complaints/000000000000000000000000", { status: "deleted" }, { token: T.admin })).status, 400);
  });

  test("admin pricing settings: validated before saving", async () => {
    const cur = await ctx.api.get("/admin/settings", { token: T.admin });
    assert.equal(cur.status, 200);
    assert.ok(cur.body.data.categories.length);
    assert.equal((await ctx.api.put("/admin/settings", { commissionRate: 5, categories: cur.body.data.categories }, { token: T.admin })).status, 400);
    assert.equal((await ctx.api.put("/admin/settings", { commissionRate: 0.2, categories: [{ category: "car", baseFare: -1 }] }, { token: T.admin })).status, 400);
    assert.equal((await ctx.api.put("/admin/settings", { $where: "1" }, { token: T.admin })).status, 400);
    const saved = await ctx.api.put("/admin/settings", cur.body.data, { token: T.admin });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.data.categories.map((c) => c.category), cur.body.data.categories.map((c) => c.category));
  });

  test("admin notifications: sent to the chosen group and shown to its members", async () => {
    assert.equal((await ctx.api.post("/admin/notifications", { title: "", message: "x" }, { token: T.admin })).status, 400);
    const title = `Passenger notice ${Date.now()}`;
    const r = await ctx.api.post("/admin/notifications", { title, message: "Hello passengers", audience: "passengers" }, { token: T.admin });
    assert.equal(r.status, 200);
    assert.ok(r.body.data.recipients >= 1);
    const users = (await ctx.api.get("/admin/users", { token: T.admin })).body.data;
    assert.equal(r.body.data.recipients, users.filter((u) => u.role === "passenger").length);
    const mine = await ctx.api.get("/rides/notifications", { token: T.passenger });
    assert.ok(JSON.stringify(mine.body).includes(title), "passenger received it");
    const theirs = await ctx.api.get("/rides/notifications", { token: T.admin });
    assert.ok(!JSON.stringify(theirs.body).includes(title), "admin did not");
    const ids = users.map((u) => String(u._id));
    assert.equal(new Set(ids).size, ids.length, "each account listed once");
  });
}

module.exports = { registerAdminTests };
