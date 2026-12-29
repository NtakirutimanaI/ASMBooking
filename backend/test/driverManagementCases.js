// Driver management by administrators: create, edit, documents, verification, account status,
// notifications, private files, fleet registration, permissions and storage.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { PNG, DOC_KEYS } = require("./helpers");

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

function registerDriverManagementTests(ctx) {
  const M = {};
  const form = async (method, url, fields = {}, files = {}, token = M.admin) => {
    const f = new FormData();
    Object.entries(fields).forEach(([k, v]) => f.append(k, String(v)));
    Object.entries(files).forEach(([k, buf]) => {
      const pdf = buf.slice(0, 5).toString() === "%PDF-";
      f.append(k, new Blob([buf], { type: pdf ? "application/pdf" : "image/png" }), pdf ? `${k}.pdf` : `${k}.png`);
    });
    const res = await fetch(`${ctx.baseUrl}/api${url}`, { method, headers: { Authorization: `Bearer ${token}` }, body: f });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  const allDocs = () => ({ profileImage: PNG, licenseImage: PDF, nationalIdImage: PNG, vehicleRegistration: PNG, insurance: PDF, inspectionCertificate: PNG });

  test("driver management: only administrators can use it", async () => {
    M.admin = (await ctx.api.post("/auth/login", ctx.creds.admin)).body.data.token;
    assert.ok(ctx.completedTrip?.driver?.token, "accounts from the security tests");
    const passenger = ctx.completedTrip.passenger.token;
    const driver = ctx.completedTrip.driver.token;
    for (const token of [passenger, driver]) {
      assert.equal((await ctx.api.get("/admin/drivers", { token })).status, 403);
      assert.equal((await ctx.api.post("/admin/drivers", { name: "X" }, { token })).status, 403);
      assert.equal((await ctx.api.get("/admin/drivers/options", { token })).status, 403);
    }
    assert.equal((await ctx.api.get("/admin/drivers")).status, 401);
    const opts = await ctx.api.get("/admin/drivers/options", { token: M.admin });
    assert.equal(opts.status, 200);
    assert.equal(opts.body.data.documents.length, 6);
    M.category = opts.body.data.categories.find((c) => c.capacity <= 4) || opts.body.data.categories[0];
    assert.ok(M.category, "a published category");
  });

  test("driver management: create validates input and saves a draft with a unique driver code", async () => {
    const base = { name: "Alice Mukamana", email: "alice.driver@test.local", phone: "0788 410 410" };
    for (const bad of [{ email: "nope" }, { phone: "12" }, { name: "" }, { driverCode: "x" }, { licenseExpiry: "31/12/2030" }, { vehicleYear: 1800 }, { vehicleNumber: "!!" }]) {
      const r = await ctx.api.post("/admin/drivers", { ...base, ...bad }, { token: M.admin });
      assert.equal(r.status, 400, JSON.stringify(bad));
    }
    const fake = await form("POST", "/admin/drivers", base, { licenseImage: Buffer.from("this is not a document at all") });
    assert.equal(fake.status, 400, "file contents are checked");
    const unpublished = await ctx.api.post("/admin/drivers", { ...base, vehicleCategory: "000000000000000000000000" }, { token: M.admin });
    assert.equal(unpublished.status, 400);
    const incomplete = await ctx.api.post("/admin/drivers", { ...base, submit: true }, { token: M.admin });
    assert.equal(incomplete.status, 400);
    assert.equal(incomplete.body.code, "INCOMPLETE");
    assert.ok(incomplete.body.data.missing.includes("Driving licence"));

    const created = await ctx.api.post("/admin/drivers", { ...base, driverCode: "DR-ALICE1", address: "KG 11 Ave, Kigali", licenseNumber: "RW-DL-777", licenseExpiry: "2031-05-01" }, { token: M.admin });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    M.d = created.body.data;
    assert.equal(M.d.driverCode, "DR-ALICE1");
    assert.equal(M.d.verificationStatus, "draft");
    assert.equal(M.d.phone, "+250788410410");
    assert.equal(M.d.licenseExpiry, "2031-05-01");
    assert.equal(M.d.documentsUploaded, 0);
    assert.ok(created.body.temporaryPassword, "a temporary password is returned once");
    assert.equal(M.d.history[0].action, "created");
    const login = await ctx.api.post("/auth/login", { email: base.email, password: created.body.temporaryPassword });
    assert.equal(login.status, 200, "the new driver can sign in");
    M.driverToken = login.body.data.token;
    assert.equal(login.body.data.role, "driver");

    assert.equal((await ctx.api.post("/admin/drivers", { ...base, phone: "0788 999 111" }, { token: M.admin })).body.code, "EMAIL_TAKEN");
    assert.equal((await ctx.api.post("/admin/drivers", { ...base, email: "other@test.local" }, { token: M.admin })).body.code, "PHONE_TAKEN");
    assert.equal((await ctx.api.post("/admin/drivers", { name: "Other", email: "other@test.local", phone: "0788 999 111", driverCode: "dr-alice1" }, { token: M.admin })).body.code, "CODE_TAKEN");

    const list = await ctx.api.get("/admin/drivers", { token: M.admin });
    assert.ok(list.body.data.some((d) => d._id === M.d._id && d.driverCode === "DR-ALICE1"));
  });

  test("driver management: vehicle and documents are saved; documents are private", async () => {
    const upd = await form("PUT", `/admin/drivers/${M.d._id}`, {
      nationalId: "1199080012345678", vehicleCategory: M.category._id, vehicleMake: "Toyota", vehicleModel: "Corolla",
      vehicleNumber: "rae 410 b", vehicleColor: "White", vehicleYear: 2019, insuranceExpiry: "2030-01-31", inspectionExpiry: "2030-06-30",
    }, allDocs());
    assert.equal(upd.status, 200, JSON.stringify(upd.body));
    const d = upd.body.data;
    assert.equal(d.vehicleNumber, "RAE 410 B");
    assert.equal(d.vehicleCategoryName, M.category.name);
    assert.equal(d.documentsUploaded, 6);
    assert.equal(d.documents.licenseImage.kind, "pdf");
    assert.equal(d.documents.licenseImage.status, "pending");
    assert.ok(upd.body.changes.includes("Plate number"));
    assert.match(d.documents.licenseImage.url, /\/api\/files\//);
    assert.match(d.profileImage, /\/uploads\/profiles\//, "the profile photo stays public for passengers");

    const file = await fetch(d.documents.licenseImage.url);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get("content-type"), "application/pdf");
    assert.equal((await file.arrayBuffer()).byteLength, PDF.length);
    assert.equal((await fetch(d.documents.licenseImage.url.replace(/.$/, (c) => (c === "a" ? "b" : "a")))).status, 403, "a changed link is refused");
    assert.equal((await fetch(`${ctx.baseUrl}/api/files/not-a-token`)).status, 403);

    // The vehicle is registered in the fleet for this driver, in the chosen category.
    const fleet = await ctx.api.get(`/vehicle-categories/admin/vehicles?category=${M.category._id}`, { token: M.admin });
    const v = fleet.body.data.find((x) => x.plateNumber === "RAE 410 B");
    assert.ok(v, JSON.stringify(fleet.body).slice(0, 300));
    assert.equal(String(v.driver?._id || v.driver), M.d._id);
    assert.equal(v.make, "Toyota");

    // Another driver cannot use the same plate.
    const dup = await ctx.api.post("/admin/drivers", { name: "Plate Copy", email: "copy@test.local", phone: "0788 555 001", vehicleCategory: M.category._id, vehicleNumber: "RAE-410-B" }, { token: M.admin });
    assert.equal(dup.status, 409);
  });

  test("driver management: submit, request corrections, re-upload and approve", async () => {
    const sub = await ctx.api.post(`/admin/drivers/${M.d._id}/submit`, {}, { token: M.admin });
    assert.equal(sub.status, 200, JSON.stringify(sub.body));
    assert.equal(sub.body.data.verificationStatus, "pending");
    assert.equal((await ctx.api.post(`/admin/drivers/${M.d._id}/submit`, {}, { token: M.admin })).status, 409);

    assert.equal((await ctx.api.post(`/admin/drivers/${M.d._id}/review`, { decision: "corrections" }, { token: M.admin })).status, 400, "a note is required");
    assert.equal((await ctx.api.post(`/admin/drivers/${M.d._id}/review`, { decision: "maybe" }, { token: M.admin })).status, 400);
    const fix = await ctx.api.post(`/admin/drivers/${M.d._id}/review`, {
      decision: "corrections", reason: "The licence scan is blurry.",
      documents: { licenseImage: { status: "rejected", note: "Blurry" }, nationalIdImage: { status: "approved" } },
    }, { token: M.admin });
    assert.equal(fix.status, 200, JSON.stringify(fix.body));
    assert.equal(fix.body.data.verificationStatus, "corrections_requested");
    assert.equal(fix.body.data.documents.licenseImage.status, "rejected");
    assert.equal(fix.body.data.documents.licenseImage.note, "Blurry");

    // The driver app sees the same state and is told what to fix.
    const own = await ctx.api.get("/drivers/verification-status", { token: M.driverToken });
    assert.equal(own.body.data.verificationStatus, "corrections_requested");
    assert.equal(own.body.data.correctionNote, "The licence scan is blurry.");
    assert.equal(own.body.data.documentReviews.licenseImage.status, "rejected");
    assert.equal(own.body.data.driverCode, "DR-ALICE1");
    const notes = (await ctx.api.get("/rides/notifications", { token: M.driverToken })).body.data;
    assert.ok(notes.some((n) => /corrections/i.test(n.title) && /Driving licence/.test(n.message)), JSON.stringify(notes));

    const blocked = await ctx.api.post(`/admin/drivers/${M.d._id}/review`, { decision: "approve" }, { token: M.admin });
    assert.equal(blocked.status, 400);
    assert.equal(blocked.body.code, "DOCUMENT_REJECTED");

    const reup = await form("POST", `/admin/drivers/${M.d._id}/documents/licenseImage`, {}, { file: PNG });
    assert.equal(reup.status, 200, JSON.stringify(reup.body));
    assert.equal(reup.body.data.documents.licenseImage.status, "pending");
    assert.equal(reup.body.data.documents.licenseImage.kind, "image");
    assert.equal((await form("POST", `/admin/drivers/${M.d._id}/documents/passport`, {}, { file: PNG })).status, 400);

    const ok = await ctx.api.post(`/admin/drivers/${M.d._id}/review`, { decision: "approve" }, { token: M.admin });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.data.verificationStatus, "approved");
    assert.ok(DOC_KEYS.every((k) => ok.body.data.documents[k].status === "approved"));
    const actions = ok.body.data.history.map((h) => h.action);
    for (const a of ["created", "updated", "submitted", "corrections_requested", "approved"]) assert.ok(actions.includes(a), a);

    const me = await ctx.api.get("/auth/profile", { token: M.driverToken });
    assert.equal(me.body.data.verificationStatus, "approved");
    assert.equal((await ctx.api.put("/drivers/availability", { isOnline: true }, { token: M.driverToken })).status, 200, "approved drivers can go online");
  });

  test("documents: one document reviewed alone; the driver uploads a new file from Documents Center", async () => {
    const id = M.d._id;
    const rev = (key, body, token = M.admin) => ctx.api.put(`/admin/drivers/${id}/documents/${key}/review`, body, { token });
    assert.equal((await rev("insurance", { status: "approved" }, M.driverToken)).status, 403, "administrators only");
    assert.equal((await rev("insurance", { status: "rejected" })).status, 400, "a reason is needed to reject");
    assert.equal((await rev("passport", { status: "approved" })).status, 400);
    const no = await rev("insurance", { status: "rejected", note: "Expired policy" });
    assert.equal(no.status, 200, JSON.stringify(no.body));
    assert.equal(no.body.data.documents.insurance.status, "rejected");
    assert.equal(no.body.data.verificationStatus, "approved", "the driver stays approved");
    const own = await ctx.api.get("/drivers/verification-status", { token: M.driverToken });
    assert.equal(own.body.data.documentReviews.insurance.status, "rejected");
    assert.equal(own.body.data.documentReviews.insurance.note, "Expired policy");

    const up = (key, token = M.driverToken) => form("POST", `/drivers/documents/${key}`, {}, { file: PNG }, token);
    assert.equal((await up("insurance", ctx.completedTrip.passenger.token)).status, 403, "drivers only");
    assert.equal((await up("licenseImage")).status, 409, "an approved document is changed through support");
    assert.equal((await form("POST", "/drivers/documents/insurance", {}, { file: Buffer.from("not a file") }, M.driverToken)).status, 400);
    const sent = await up("insurance");
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(sent.body.data.documentReviews.insurance.status, "pending");
    assert.equal(sent.body.data.verificationStatus, "approved");
    assert.equal((await up("insurance")).status, 409, "already waiting for review");
    const notes = (await ctx.api.get("/rides/notifications", { token: M.admin })).body.data;
    assert.ok(notes.some((x) => /document to review/i.test(x.title)), "administrators are told");

    const yes = await rev("insurance", { status: "approved" });
    assert.equal(yes.status, 200, JSON.stringify(yes.body));
    assert.equal(yes.body.data.documents.insurance.status, "approved");
    const dn = (await ctx.api.get("/rides/notifications", { token: M.driverToken })).body.data;
    assert.ok(dn.some((x) => x.title === "Document approved"), "the driver is told");
  });

  test("driver management: edits keep history and the audit log", async () => {
    const r = await ctx.api.put(`/admin/drivers/${M.d._id}`, { vehicleColor: "Silver", emergencyContactName: "Jean Mukamana", emergencyContactPhone: "0788 000 222" }, { token: M.admin });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.changes.sort(), ["Emergency contact", "Emergency contact phone", "Vehicle colour"]);
    assert.equal(r.body.data.verificationStatus, "approved", "editing does not undo the approval");
    const same = await ctx.api.put(`/admin/drivers/${M.d._id}`, { vehicleColor: "Silver" }, { token: M.admin });
    assert.deepEqual(same.body.changes, [], "unchanged values are not recorded");
    const log = await ctx.api.get("/admin/audit?targetType=driver", { token: M.admin });
    assert.ok(log.body.data.some((l) => l.targetId === M.d._id && l.action === "driver.update" && /Vehicle colour/.test(l.summary)));
    const got = await ctx.api.get(`/admin/drivers/${M.d._id}`, { token: M.admin });
    assert.equal(got.body.data.vehicleColor, "Silver");
    assert.equal(got.body.data.history[0].action, "updated", "newest first");
  });

  test("driver management: suspending stops a driver going online; reactivating allows it", async () => {
    assert.equal((await ctx.api.put(`/admin/drivers/${M.d._id}/status`, { status: "suspended" }, { token: M.admin })).status, 400, "reason required");
    const s = await ctx.api.put(`/admin/drivers/${M.d._id}/status`, { status: "suspended", reason: "Expired insurance reported" }, { token: M.admin });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.equal(s.body.data.driverStatus, "suspended");
    assert.equal(s.body.data.isOnline, false);
    const online = await ctx.api.put("/drivers/availability", { isOnline: true }, { token: M.driverToken });
    assert.equal(online.status, 403);
    assert.match(online.body.error, /suspended/i);
    assert.equal((await ctx.api.put(`/admin/drivers/${M.d._id}/status`, { status: "suspended", reason: "again" }, { token: M.admin })).status, 409);
    const a = await ctx.api.put(`/admin/drivers/${M.d._id}/status`, { status: "active" }, { token: M.admin });
    assert.equal(a.status, 200);
    assert.equal((await ctx.api.put("/drivers/availability", { isOnline: true }, { token: M.driverToken })).status, 200);
    const notes = (await ctx.api.get("/rides/notifications", { token: M.driverToken })).body.data;
    assert.ok(notes.some((n) => /suspended/i.test(n.title)) && notes.some((n) => /reactivated/i.test(n.title)));
  });

  test("driver management: a full record can be created and submitted in one request", async () => {
    const r = await form("POST", "/admin/drivers", {
      name: "Eric Habimana", email: "eric.driver@test.local", phone: "0788 410 411", password: "Strong-pass-9", submit: "true",
      licenseNumber: "RW-DL-888", nationalId: "1199180012345678", vehicleCategory: M.category._id, vehicleModel: "Prius", vehicleNumber: "RAF 411 C", vehicleColor: "Grey",
    }, allDocs());
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.verificationStatus, "pending");
    assert.equal(r.body.temporaryPassword, undefined, "no temporary password when one was set");
    assert.equal((await ctx.api.post("/auth/login", { email: "eric.driver@test.local", password: "Strong-pass-9" })).status, 200);
    M.eric = r.body.data;
  });

  test("driver management: records are stored permanently", async () => {
    if (ctx.mode === "mongo") {
      const Driver = require("../src/models/Driver");
      const User = require("../src/models/User");
      const Notification = require("../src/models/Notification");
      const p = await Driver.findOne({ user: M.d._id }).lean();
      assert.equal(p.driverCode, "DR-ALICE1");
      assert.equal(p.vehicleColor, "Silver");
      assert.equal(p.verificationStatus, "approved");
      assert.match(p.documents.licenseImage, /^pf:local:drivers\//, "a private reference, not a public URL");
      assert.ok(p.history.length >= 6);
      const u = await User.findById(M.d._id).lean();
      assert.equal(u.plateNumber, "RAE 410 B");
      assert.equal(u.isVerified, true);
      assert.ok(await Notification.countDocuments({ user: M.d._id }) >= 4, "notifications are saved in the database");
    } else {
      const { state } = require("../src/utils/fallbackStore");
      const u = state.users.find((x) => x._id === M.d._id);
      assert.equal(u.vehicleColor, "Silver");
      assert.match(u.documents.licenseImage, /^pf:local:/);
    }
  });
}

module.exports = { registerDriverManagementTests };
