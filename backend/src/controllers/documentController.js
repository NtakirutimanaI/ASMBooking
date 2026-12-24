// Bills, invoices, reports, the document archive and expiring share links.
const asyncHandler = require("express-async-handler");
const VC = require("../utils/vehicleCategories");
const validator = require("validator");
const R = require("../utils/records");
const { CATEGORIES, buildReport } = require("../utils/reports");
const render = require("../utils/docRender");
const store = require("../utils/docStore");
const { audit } = require("../utils/audit");

const fail = (res, code, message) => { res.status(code); throw new Error(message); };
const text = (v, n) => String(v ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, n);
const PREVIEW_ROWS = 200;

const fileName = (doc) => `${doc.number}.${doc.format}`;
const sendFile = (res, doc, buffer, download) => {
  res.set({
    "Content-Type": store.MIME[doc.format],
    "Content-Length": buffer.length,
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${fileName(doc)}"`,
    "Cache-Control": "private, no-store",
  });
  res.send(buffer);
};

// Names instead of ids in the filter line printed on documents.
async function filterNames(filters) {
  const ids = [filters.passenger, filters.driver].filter(Boolean);
  const category = filters.category === "none" ? { category: "Not recorded" } : filters.category ? { category: (await VC.getCategory(filters.category))?.name || filters.category } : {};
  if (!ids.length) return { ...category, ...(filters.paymentMethod ? { paymentMethod: R.methodLabel(filters.paymentMethod) } : {}) };
  const people = await R.usersById(ids);
  return {
    ...category,
    ...(filters.passenger ? { passenger: people.get(filters.passenger)?.name || filters.passenger } : {}),
    ...(filters.driver ? { driver: people.get(filters.driver)?.name || filters.driver } : {}),
    ...(filters.paymentMethod ? { paymentMethod: R.methodLabel(filters.paymentMethod) } : {}),
  };
}

// ---------- options for the filter forms ----------
exports.options = asyncHandler(async (req, res) => {
  const people = await R.peopleForFilters();
  res.json({
    success: true,
    data: {
      categories: Object.entries(CATEGORIES).map(([value, c]) => ({ value, ...c })),
      paymentMethods: Object.entries(R.METHOD).filter(([k]) => !["card", "mobile_money"].includes(k)).map(([value, label]) => ({ value, label })),
      vehicleCategories: (await VC.listCategories({})).map((c) => ({ value: c.key, label: c.name, status: c.status })),
      ...people,
    },
  });
});

// ---------- reports ----------
async function prepareReport(req, res) {
  const category = String(req.body?.category || "");
  const f = R.cleanFilters(req.body?.filters || {});
  if (f.error) fail(res, 400, f.error);
  const built = await buildReport(category, f.value);
  if (built.error) fail(res, 400, built.error);
  const filterText = render.describeFilters(f.value, await filterNames(f.value));
  return { rep: built.value, filters: f.value, filterText };
}

exports.previewReport = asyncHandler(async (req, res) => {
  const { rep, filterText } = await prepareReport(req, res);
  res.json({
    success: true,
    data: { title: rep.title, description: rep.description, columns: rep.columns, rows: rep.rows.slice(0, PREVIEW_ROWS), totalRows: rep.rows.length, truncated: rep.truncated, totals: rep.totals, totalsNote: rep.totalsNote || "", summary: rep.summary, filterText },
  });
});

exports.generateReport = asyncHandler(async (req, res) => {
  const format = req.body?.format === "xlsx" ? "xlsx" : req.body?.format === "pdf" ? "pdf" : null;
  if (!format) fail(res, 400, "Choose PDF or Excel");
  const { rep, filters, filterText } = await prepareReport(req, res);
  const number = await store.nextNumber("RPT");
  const meta = { number, generatedAt: new Date().toISOString(), generatedBy: req.user.name, filterText };
  const buffer = format === "pdf" ? await render.reportPdf(rep, meta) : await render.reportXlsx(rep, meta);
  const doc = await store.saveDocument({
    kind: "report", number, title: rep.title, category: rep.category, format, filters,
    summary: { filterText, items: rep.summary, totals: rep.totals }, rowCount: rep.rows.length, recipientType: "platform",
    fileName: `${number}.${format}`, createdBy: String(req.user.id), createdByName: req.user.name,
  }, buffer);
  await audit(req, "document.report", "document", store.idOf(doc), `${rep.title} report ${number} generated (${format.toUpperCase()}, ${rep.rows.length} rows)`, { category: rep.category, filters });
  res.status(201).json({ success: true, data: doc });
});

// ---------- invoices / bills ----------
const RECIPIENTS = ["passenger", "driver", "other"];

exports.createInvoice = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const recipientType = RECIPIENTS.includes(body.recipientType) ? body.recipientType : "passenger";
  const row = await R.findRide(body.rideId);
  if (!row) fail(res, 404, "Booking not found");
  const { ride: r, passenger, driver, money, ref } = row;
  if (r.status !== "completed") fail(res, 400, "Bills can be generated only for completed trips");
  if (recipientType === "driver" && !driver) fail(res, 400, "This trip has no driver");

  let recipient;
  if (recipientType === "passenger") recipient = { userId: passenger._id, name: passenger.name, phone: passenger.phone, email: passenger.email };
  else if (recipientType === "driver") recipient = { userId: driver._id, name: driver.name, phone: driver.phone, email: driver.email };
  else {
    const o = body.recipient || {};
    recipient = { name: text(o.name, 120), organization: text(o.organization, 120), phone: text(o.phone, 30), email: text(o.email, 120), address: text(o.address, 200) };
    if (recipient.name.length < 2) fail(res, 400, "Enter the recipient's name");
    if (recipient.email && !validator.isEmail(recipient.email)) fail(res, 400, "Enter a valid email address");
  }

  // One live bill per trip and recipient: a new one replaces it only when asked to.
  const existing = (await store.listDocuments({ kind: "invoice", ride: R.idOf(r), status: "issued", limit: 100 })).items
    .find((d) => d.recipientType === recipientType && (recipientType === "other" ? String(d.recipientName).toLowerCase() === recipient.name.toLowerCase() : d.recipientUser === String(recipient.userId)));
  if (existing && !body.reissue) {
    return res.status(409).json({ success: false, code: "INVOICE_EXISTS", error: `Invoice ${existing.number} already exists for this trip and recipient. Open it, or reissue to replace it.`, data: existing });
  }

  const number = await store.nextNumber("INV");
  const issuedAt = new Date().toISOString();
  const forDriver = recipientType === "driver";
  const title = forDriver ? "Driver Trip Statement" : "Trip Invoice";
  const buffer = await render.invoicePdf({
    title, number, issuedAt, issuedBy: req.user.name, recipient, bookingRef: ref, ride: r, money, passenger, driver,
    methodLabel: R.methodLabel(r.paymentMethod), forDriver, note: text(body.note, 200), supersedes: existing?.number,
  });
  const doc = await store.saveDocument({
    kind: "invoice", number, title: `${title} · ${ref}`, category: forDriver ? "driver_statement" : "invoice", format: "pdf",
    ride: R.idOf(r), recipientType, recipientUser: recipient.userId ? String(recipient.userId) : undefined, recipientName: recipient.name,
    total: money.charged, supersedes: existing ? store.idOf(existing) : undefined,
    summary: { bookingRef: ref, fare: money.fare, discount: money.discount, total: money.charged, paymentStatus: r.paymentStatus || "pending", paymentMethod: r.paymentMethod || "cash", commission: forDriver ? money.commission : undefined, driverNet: forDriver ? money.driverNet : undefined },
    fileName: `${number}.pdf`, createdBy: String(req.user.id), createdByName: req.user.name,
  }, buffer);
  if (existing) {
    await store.updateDocument(store.idOf(existing), { status: "superseded", supersededBy: store.idOf(doc) });
    await store.revokeAllShares(store.idOf(existing));
  }
  await audit(req, existing ? "document.invoice_reissue" : "document.invoice", "document", store.idOf(doc),
    `${title} ${number} for booking ${ref} (${recipientType}: ${recipient.name})${existing ? `, replaces ${existing.number}` : ""}`, { ride: R.idOf(r), total: money.charged });
  res.status(201).json({ success: true, data: doc });
});

exports.voidInvoice = asyncHandler(async (req, res) => {
  const doc = await store.getDocument(req.params.id);
  if (!doc) fail(res, 404, "Document not found");
  if (doc.kind !== "invoice") fail(res, 400, "Only invoices can be voided");
  if (doc.status !== "issued") fail(res, 400, "This invoice is already void or replaced");
  const reason = text(req.body?.reason, 300);
  if (reason.length < 5) fail(res, 400, "Give a reason (at least 5 characters)");
  const saved = await store.updateDocument(store.idOf(doc), { status: "void", voidReason: reason, voidedAt: new Date(), voidedBy: String(req.user.id) });
  await store.revokeAllShares(store.idOf(doc));
  await audit(req, "document.void", "document", store.idOf(doc), `Invoice ${doc.number} voided: ${reason}`);
  res.json({ success: true, data: saved });
});

// ---------- archive ----------
exports.list = asyncHandler(async (req, res) => {
  const q = req.query || {};
  const result = await store.listDocuments({ q: q.q, kind: q.kind, category: q.category, format: q.format, status: q.status, recipientUser: q.recipient, ride: q.ride, from: q.from, to: q.to, page: q.page, limit: Math.min(Number(q.limit) || 50, 200) });
  res.json({ success: true, data: result.items, meta: { total: result.total, page: result.page, limit: result.limit } });
});

exports.get = asyncHandler(async (req, res) => {
  const doc = await store.getDocument(req.params.id);
  if (!doc) fail(res, 404, "Document not found");
  res.json({ success: true, data: { ...doc, shares: await store.listShares(store.idOf(doc)) } });
});

exports.file = asyncHandler(async (req, res) => {
  const doc = await store.getDocument(req.params.id);
  if (!doc) fail(res, 404, "Document not found");
  const buffer = await store.readFile(doc);
  if (!buffer) fail(res, 410, "The stored file is missing");
  await audit(req, "document.download", "document", store.idOf(doc), `${doc.number} opened`);
  sendFile(res, doc, buffer, req.query.download === "1");
});

// ---------- share links ----------
exports.share = asyncHandler(async (req, res) => {
  const doc = await store.getDocument(req.params.id);
  if (!doc) fail(res, 404, "Document not found");
  if (doc.status !== "issued") fail(res, 400, "Void or replaced documents cannot be shared");
  const hours = Number(req.body?.hours || 24);
  if (!Number.isFinite(hours) || hours < 1 || hours > 168) fail(res, 400, "A link can be valid for 1 hour to 7 days");
  const { share, token } = await store.createShare(doc, { hours, note: text(req.body?.note, 120) }, req.user);
  const base = (process.env.PUBLIC_API_URL || `${req.protocol}://${req.get("host")}/api`).replace(/\/+$/, "");
  await audit(req, "document.share", "document", store.idOf(doc), `Share link for ${doc.number} created (valid ${hours} h)${share.note ? `: ${share.note}` : ""}`);
  res.status(201).json({ success: true, data: { ...share, url: `${base}/documents/shared/${token}`, fileName: fileName(doc), title: doc.title, number: doc.number } });
});

exports.shares = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await store.listShares(req.params.id) });
});

exports.revokeShare = asyncHandler(async (req, res) => {
  const s = await store.revokeShare(req.params.shareId);
  if (!s) fail(res, 404, "Link not found or already revoked");
  await audit(req, "document.share_revoke", "document", s.document, "Share link revoked");
  res.json({ success: true, data: { _id: store.idOf(s), revokedAt: s.revokedAt } });
});

// Public: anyone with a valid link can open that one file until it expires.
exports.openShared = asyncHandler(async (req, res) => {
  const s = await store.useShare(req.params.token);
  const doc = s ? await store.getDocument(s.document) : null;
  if (!s || !doc || doc.status !== "issued") {
    res.status(404).type("text/plain").send("This link has expired or is no longer available.");
    return;
  }
  const buffer = await store.readFile(doc);
  if (!buffer) { res.status(410).type("text/plain").send("This document is no longer available."); return; }
  await audit({ user: { id: "public-link", name: "Shared link", role: "public" } }, "document.shared_open", "document", store.idOf(doc), `${doc.number} opened from a shared link`);
  sendFile(res, doc, buffer, req.query.download === "1");
});

// ---------- the signed-in passenger's or driver's own bills ----------
exports.mine = asyncHandler(async (req, res) => {
  const result = await store.listDocuments({ kind: "invoice", recipientUser: String(req.user.id), limit: 200 });
  res.json({ success: true, data: result.items.map((d) => ({ _id: store.idOf(d), number: d.number, title: d.title, total: d.total, status: d.status, createdAt: d.createdAt, format: d.format, summary: { bookingRef: d.summary?.bookingRef } })) });
});

exports.myReceiptFile = asyncHandler(async (req, res) => {
  const row = await R.findRide(String(req.params.rideId || "").slice(0, 64));
  if (!row || String(row.passenger?._id || "") !== String(req.user.id)) fail(res, 404, "Ride not found");
  const { ride: r, passenger, driver, money, ref } = row;
  if (r.paymentStatus !== "paid") fail(res, 400, "A receipt is available once the ride is paid");
  const number = `RCT-${ref}`;
  const buffer = await render.invoicePdf({
    title: "Payment Receipt", number, issuedAt: r.paidAt || r.updatedAt || new Date().toISOString(), issuedBy: "DIRECT RIDE",
    recipient: { name: passenger.name, phone: passenger.phone, email: passenger.email }, bookingRef: ref, ride: r, money, passenger, driver,
    methodLabel: R.methodLabel(r.paymentMethod), forDriver: false,
  });
  sendFile(res, { number, format: "pdf" }, buffer, req.query.download === "1");
});

exports.mineFile = asyncHandler(async (req, res) => {
  const doc = await store.getDocument(req.params.id);
  if (!doc || doc.kind !== "invoice" || doc.recipientUser !== String(req.user.id)) fail(res, 404, "Document not found");
  const buffer = await store.readFile(doc);
  if (!buffer) fail(res, 410, "The stored file is missing");
  sendFile(res, doc, buffer, req.query.download === "1");
});
