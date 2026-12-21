// Bills, reports (PDF and Excel), the archive, share links and permissions.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");

function registerDocumentTests(ctx) {
  const D = {};
  const raw = async (url, token) => {
    const res = await fetch(`${ctx.baseUrl}/api${url}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: res.status, type: res.headers.get("content-type") || "", disposition: res.headers.get("content-disposition") || "", buf: Buffer.from(await res.arrayBuffer()) };
  };

  test("documents: only administrators can generate or list documents", async () => {
    D.admin = (await ctx.api.post("/auth/login", { identifier: ctx.creds.admin.email, password: ctx.creds.admin.password })).body.data.token;
    D.trip = ctx.completedTrip;
    assert.ok(D.trip?.rideId, "a completed trip exists from the security tests");
    for (const [m, u] of [["get", "/documents"], ["get", "/documents/options"], ["post", "/documents/invoices"], ["post", "/documents/reports"], ["post", "/documents/reports/preview"]]) {
      assert.equal((await ctx.api[m](u, m === "get" ? { token: D.trip.passenger.token } : {}, { token: D.trip.passenger.token })).status, 403, `${m} ${u}`);
      assert.equal((await ctx.api[m](u, m === "get" ? {} : {}, {})).status, 401, `${m} ${u} without sign-in`);
    }
    const opt = await ctx.api.get("/documents/options", { token: D.admin });
    assert.equal(opt.status, 200);
    assert.ok(opt.body.data.categories.some((c) => c.value === "commission"));
    assert.ok(opt.body.data.drivers.length >= 1 && opt.body.data.passengers.length >= 1);
  });

  test("bills: a completed trip gets a numbered PDF invoice with the recorded amounts", async () => {
    const rides = (await ctx.api.get("/admin/rides", { token: D.admin })).body.data;
    const ride = rides.find((r) => String(r._id) === String(D.trip.rideId));
    D.fare = Number(ride.fare);
    const notDone = rides.find((r) => r.status !== "completed");
    if (notDone) assert.equal((await ctx.api.post("/documents/invoices", { rideId: String(notDone._id) }, { token: D.admin })).status, 400, "only completed trips");
    assert.equal((await ctx.api.post("/documents/invoices", { rideId: "000000000000000000000000" }, { token: D.admin })).status, 404);

    const inv = await ctx.api.post("/documents/invoices", { rideId: D.trip.rideId, recipientType: "passenger" }, { token: D.admin });
    assert.equal(inv.status, 201, JSON.stringify(inv.body));
    D.inv = inv.body.data;
    assert.match(D.inv.number, /^DR-INV-\d{4}-\d{6}$/);
    assert.equal(D.inv.total, D.fare - Number(ride.discount || 0));
    assert.equal(D.inv.summary.fare, D.fare);
    const file = await raw(`/documents/${D.inv._id}/file`, D.admin);
    assert.equal(file.status, 200);
    assert.equal(file.type, "application/pdf");
    assert.equal(file.buf.subarray(0, 5).toString(), "%PDF-");
    assert.ok(file.buf.length > 3000);

    const dup = await ctx.api.post("/documents/invoices", { rideId: D.trip.rideId, recipientType: "passenger" }, { token: D.admin });
    assert.equal(dup.status, 409, "one live invoice per trip and recipient");
    assert.equal(dup.body.code, "INVOICE_EXISTS");
  });

  test("bills: driver statement shows commission; other recipients are validated; reissue keeps history", async () => {
    const st = await ctx.api.post("/documents/invoices", { rideId: D.trip.rideId, recipientType: "driver" }, { token: D.admin });
    assert.equal(st.status, 201, JSON.stringify(st.body));
    assert.equal(st.body.data.summary.commission, Math.round(D.fare * 0.2));
    assert.equal(st.body.data.summary.driverNet, D.fare - Math.round(D.fare * 0.2));
    D.statement = st.body.data;
    assert.equal((await ctx.api.post("/documents/invoices", { rideId: D.trip.rideId, recipientType: "other", recipient: { name: "" } }, { token: D.admin })).status, 400);
    assert.equal((await ctx.api.post("/documents/invoices", { rideId: D.trip.rideId, recipientType: "other", recipient: { name: "Acme Ltd", email: "not-an-email" } }, { token: D.admin })).status, 400);
    const other = await ctx.api.post("/documents/invoices", { rideId: D.trip.rideId, recipientType: "other", recipient: { name: "Acme Travel Ltd", organization: "Acme", email: "accounts@acme.test" } }, { token: D.admin });
    assert.equal(other.status, 201);
    assert.equal(other.body.data.recipientUser, undefined);

    const re = await ctx.api.post("/documents/invoices", { rideId: D.trip.rideId, recipientType: "passenger", reissue: true }, { token: D.admin });
    assert.equal(re.status, 201);
    const old = (await ctx.api.get(`/documents/${D.inv._id}`, { token: D.admin })).body.data;
    assert.equal(old.status, "superseded", "the old invoice is kept, marked replaced");
    assert.equal(old.supersededBy, re.body.data._id);
    D.inv = re.body.data;
  });

  test("reports: preview totals match the PDF and Excel files, and filters apply", async () => {
    const all = await ctx.api.post("/documents/reports/preview", { category: "bookings", filters: {} }, { token: D.admin });
    assert.equal(all.status, 200, JSON.stringify(all.body));
    const rides = (await ctx.api.get("/admin/rides", { token: D.admin })).body.data;
    assert.equal(all.body.data.totalRows, rides.length);
    assert.equal(all.body.data.totals.fare, rides.reduce((n, r) => n + Number(r.fare || 0), 0));

    const done = await ctx.api.post("/documents/reports/preview", { category: "bookings", filters: { status: "completed", driver: "nobody" } }, { token: D.admin });
    assert.equal(done.body.data.totalRows, 0, "unknown driver matches nothing");
    const byBooking = await ctx.api.post("/documents/reports/preview", { category: "bookings", filters: { booking: String(D.trip.rideId).slice(-8) } }, { token: D.admin });
    assert.equal(byBooking.body.data.totalRows, 1);
    assert.equal((await ctx.api.post("/documents/reports/preview", { category: "bookings", filters: { from: "2030-01-02", to: "2030-01-01" } }, { token: D.admin })).status, 400);
    assert.equal((await ctx.api.post("/documents/reports/preview", { category: "nope" }, { token: D.admin })).status, 400);

    const com = await ctx.api.post("/documents/reports/preview", { category: "commission", filters: {} }, { token: D.admin });
    const completed = rides.filter((r) => r.status === "completed");
    assert.equal(com.body.data.totals.commission, completed.reduce((n, r) => n + Math.round(Number(r.fare || 0) * 0.2), 0));
    assert.equal(com.body.data.totals.fare - com.body.data.totals.commission, com.body.data.totals.driverNet);

    const pdf = await ctx.api.post("/documents/reports", { category: "bookings", format: "pdf", filters: {} }, { token: D.admin });
    assert.equal(pdf.status, 201, JSON.stringify(pdf.body));
    assert.match(pdf.body.data.number, /^DR-RPT-\d{4}-\d{6}$/);
    const pf = await raw(`/documents/${pdf.body.data._id}/file?download=1`, D.admin);
    assert.equal(pf.buf.subarray(0, 5).toString(), "%PDF-");
    assert.match(pf.disposition, /^attachment; filename="DR-RPT-/);

    const xl = await ctx.api.post("/documents/reports", { category: "commission", format: "xlsx", filters: {} }, { token: D.admin });
    assert.equal(xl.status, 201);
    const xf = await raw(`/documents/${xl.body.data._id}/file`, D.admin);
    assert.match(xf.type, /spreadsheetml/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xf.buf);
    const ws = wb.worksheets[0];
    assert.equal(ws.getRow(7).getCell(1).value, "Booking");
    const totalRow = ws.getRow(8 + completed.length);
    const commissionCell = totalRow.getCell(8).value;
    assert.match(commissionCell.formula, /^SUM\(H8:H\d+\)$/);
    assert.equal(commissionCell.result, com.body.data.totals.commission);
    assert.ok(wb.getWorksheet("Summary"));
    D.report = xl.body.data;

    for (const category of ["summary", "payments", "driver_earnings", "withdrawals", "wallet", "invoices"]) {
      const r = await ctx.api.post("/documents/reports", { category, format: category === "summary" ? "pdf" : "xlsx", filters: {} }, { token: D.admin });
      assert.equal(r.status, 201, `${category}: ${JSON.stringify(r.body)}`);
    }
    const inv = await ctx.api.post("/documents/reports/preview", { category: "invoices", filters: {} }, { token: D.admin });
    assert.ok(inv.body.data.totalRows >= 4);
    assert.equal(inv.body.data.totals.total, inv.body.data.rows.filter((r) => r.status === "issued").reduce((n, r) => n + r.total, 0));
  });

  test("archive: search and filters find saved documents", async () => {
    const all = await ctx.api.get("/documents?limit=200", { token: D.admin });
    assert.ok(all.body.meta.total >= 10);
    assert.ok(all.body.data.every((d) => d.data === undefined), "listing never includes file bytes");
    const byNumber = await ctx.api.get(`/documents?q=${D.inv.number}`, { token: D.admin });
    assert.deepEqual(byNumber.body.data.map((d) => d._id), [D.inv._id]);
    const xlsx = await ctx.api.get("/documents?format=xlsx", { token: D.admin });
    assert.ok(xlsx.body.data.length >= 1 && xlsx.body.data.every((d) => d.format === "xlsx"));
    const invoices = await ctx.api.get("/documents?kind=invoice&status=superseded", { token: D.admin });
    assert.equal(invoices.body.data.length, 1);
  });

  test("passengers and drivers download only bills addressed to them", async () => {
    const mine = await ctx.api.get("/documents/mine", { token: D.trip.passenger.token });
    assert.equal(mine.status, 200, JSON.stringify(mine.body));
    assert.ok(mine.body.data.some((d) => d._id === D.inv._id));
    assert.ok(!mine.body.data.some((d) => d._id === D.statement._id), "driver statement is not the passenger's");
    assert.equal((await raw(`/documents/mine/${D.inv._id}/file`, D.trip.passenger.token)).status, 200);
    assert.equal((await raw(`/documents/mine/${D.statement._id}/file`, D.trip.passenger.token)).status, 404);
    assert.equal((await raw(`/documents/mine/${D.report._id}/file`, D.trip.passenger.token)).status, 404, "reports are admin-only");
    assert.equal((await raw(`/documents/${D.inv._id}/file`, D.trip.passenger.token)).status, 403);
    const drv = await ctx.api.get("/documents/mine", { token: D.trip.driver.token });
    assert.ok(drv.body.data.some((d) => d._id === D.statement._id));
  });

  test("share links: expiring, revocable, and closed when an invoice is voided", async () => {
    assert.equal((await ctx.api.post(`/documents/${D.inv._id}/share`, { hours: 500 }, { token: D.admin })).status, 400);
    const sh = await ctx.api.post(`/documents/${D.inv._id}/share`, { hours: 24, note: "For the passenger" }, { token: D.admin });
    assert.equal(sh.status, 201);
    const path = new URL(sh.body.data.url).pathname.replace(/^\/api/, "");
    const open = await raw(path);
    assert.equal(open.status, 200, "opens without signing in");
    assert.equal(open.buf.subarray(0, 5).toString(), "%PDF-");
    assert.equal((await raw(path.replace(/.$/, (c) => (c === "A" ? "B" : "A")))).status, 404, "a changed token does not work");
    const list = await ctx.api.get(`/documents/${D.inv._id}/shares`, { token: D.admin });
    assert.equal(list.body.data[0].accessCount, 1);
    assert.equal(JSON.stringify(list.body.data).includes(path.split("/").pop()), false, "tokens are never listed");
    assert.equal((await ctx.api.del(`/documents/shares/${list.body.data[0]._id}`, { token: D.admin })).status, 200);
    assert.equal((await raw(path)).status, 404, "revoked link is closed");

    const sh2 = await ctx.api.post(`/documents/${D.inv._id}/share`, { hours: 1 }, { token: D.admin });
    const path2 = new URL(sh2.body.data.url).pathname.replace(/^\/api/, "");
    assert.equal((await ctx.api.post(`/documents/${D.inv._id}/void`, { reason: "x" }, { token: D.admin })).status, 400, "a reason is required");
    assert.equal((await ctx.api.post(`/documents/${D.report._id}/void`, { reason: "Wrong period" }, { token: D.admin })).status, 400, "reports cannot be voided");
    const v = await ctx.api.post(`/documents/${D.inv._id}/void`, { reason: "Issued to the wrong person" }, { token: D.admin });
    assert.equal(v.status, 200);
    assert.equal(v.body.data.status, "void");
    assert.equal((await raw(path2)).status, 404, "void invoices are no longer shared");
    assert.equal((await ctx.api.post(`/documents/${D.inv._id}/share`, { hours: 1 }, { token: D.admin })).status, 400);
    assert.equal((await raw(`/documents/${D.inv._id}/file`, D.admin)).status, 200, "the void invoice stays in the archive");
  });

  test("documents: nothing can be deleted, and every action is in the admin log", async () => {
    assert.equal((await ctx.api.del(`/documents/${D.inv._id}`, { token: D.admin })).status, 404);
    const log = await ctx.api.get("/admin/audit?targetType=document&limit=200", { token: D.admin });
    const actions = new Set(log.body.data.map((l) => l.action));
    for (const a of ["document.invoice", "document.invoice_reissue", "document.report", "document.download", "document.share", "document.share_revoke", "document.shared_open", "document.void"]) assert.ok(actions.has(a), a);
  });
}

module.exports = { registerDocumentTests };
