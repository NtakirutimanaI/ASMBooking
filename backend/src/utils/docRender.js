// PDF and Excel layouts for DIRECT RIDE bills and reports.
const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");
const ExcelJS = require("exceljs");
const { rwf, COMMISSION_RATE } = require("./money");

const LOGO = path.join(__dirname, "../../assets/direct_ride-256.png");
const logo = fs.existsSync(LOGO) ? fs.readFileSync(LOGO) : null;
const TEAL = "#00566C";
const GREEN = "#078743";
const INK = "#17212B";
const MUTED = "#6B7780";
const LINE = "#DDE3E6";
const ZEBRA = "#F4F7F8";

// Optional business details printed on documents. Only what is configured is shown.
const company = () => ({
  name: process.env.COMPANY_LEGAL_NAME || "DIRECT RIDE",
  lines: [process.env.COMPANY_ADDRESS, process.env.COMPANY_TIN && `TIN: ${process.env.COMPANY_TIN}`, process.env.COMPANY_PHONE, process.env.COMPANY_EMAIL].filter(Boolean),
});

// The built-in PDF fonts cover Western European text; anything else is replaced so the
// file never contains broken glyphs.
const safe = (v) => String(v ?? "").replace(/[‐-―]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...").replace(/•/g, "*").replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, "?");
const fmtDate = (v, withTime = true) => {
  const d = v ? new Date(v) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  const s = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  return withTime ? `${s} ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : s;
};
// Tables use a compact date so it never wraps: 2026-12-21 14:05
const shortDate = (v) => {
  const d = v ? new Date(v) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
// Shortens text to fit a width on one line (PDF tables never wrap).
const fit = (doc, value, width) => {
  const room = width - 2; // a little slack: text that exactly fills the cell would wrap
  let t = safe(value);
  if (doc.widthOfString(t) <= room) return t;
  while (t.length > 1 && doc.widthOfString(`${t}...`) > room) t = t.slice(0, -1);
  return `${t.trimEnd()}...`;
};
const cell = (c, row) => {
  const v = row[c.key];
  if (v === null || v === undefined || v === "") return "";
  if (c.type === "money") return rwf(v);
  if (c.type === "date") return shortDate(v);
  if (c.type === "percent") return `${Math.round(Number(v) * 100)}%`;
  if (c.type === "number") return Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });
  return String(v);
};

const FILTER_LABELS = { from: "From", to: "To", passenger: "Passenger", driver: "Driver", booking: "Booking", vehicle: "Vehicle", location: "Location", paymentStatus: "Payment status", paymentMethod: "Payment method", status: "Trip status", category: "Vehicle category", accountStatus: "Account", verification: "Verification", stars: "Stars", recordStatus: "Status", search: "Search" };
const describeFilters = (filters, names = {}) => {
  const parts = Object.entries(filters || {}).filter(([, v]) => v).map(([k, v]) => `${FILTER_LABELS[k] || k}: ${names[k] || v}`);
  return parts.length ? parts.join("   |   ") : "All records";
};

function toBuffer(doc) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

// Header used by every PDF: logo, company, document title and number.
function header(doc, { title, number, subtitle }) {
  const { left, right } = { left: doc.page.margins.left, right: doc.page.width - doc.page.margins.right };
  doc.rect(0, 0, doc.page.width, 6).fill(TEAL);
  let y = 28;
  if (logo) doc.image(logo, left, y, { height: 40 });
  const c = company();
  const textX = left + (logo ? 86 : 0);
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(13).text(safe(c.name), textX, y + 2, { width: 220 });
  doc.font("Helvetica").fontSize(7.5).fillColor(MUTED);
  c.lines.forEach((l) => doc.text(safe(l), textX, doc.y, { width: 220 }));
  doc.font("Helvetica-Bold").fontSize(18).fillColor(TEAL).text(safe(title), left, y, { width: right - left, align: "right" });
  doc.font("Helvetica").fontSize(8.5).fillColor(MUTED);
  if (number) doc.text(`No. ${safe(number)}`, left, doc.y + 2, { width: right - left, align: "right" });
  if (subtitle) doc.text(safe(subtitle), left, doc.y + 1, { width: right - left, align: "right" });
  y = Math.max(doc.y, y + 46) + 10;
  doc.moveTo(left, y).lineTo(right, y).lineWidth(1).strokeColor(GREEN).stroke();
  doc.y = y + 12;
  doc.x = left;
}

// Page numbers and generation line on every page (pages are buffered).
function footers(doc, text) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.height - doc.page.margins.bottom + 14;
    const { left } = doc.page.margins;
    const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const margin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // writing below the margin must not start a new page
    doc.save();
    doc.moveTo(left, bottom - 4).lineTo(left + width, bottom - 4).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.font("Helvetica").fontSize(7).fillColor(MUTED);
    doc.text(safe(text), left, bottom, { width: width - 80, lineBreak: false });
    doc.text(`Page ${i - range.start + 1} of ${range.count}`, left + width - 80, bottom, { width: 80, align: "right", lineBreak: false });
    doc.restore();
    doc.page.margins.bottom = margin;
  }
}

function newDoc(layout = "portrait", meta = {}) {
  return new PDFDocument({ size: "A4", layout, margins: { top: 36, bottom: 48, left: 40, right: 40 }, bufferPages: true, info: { Title: safe(meta.title || "DIRECT RIDE"), Author: "DIRECT RIDE", Creator: "DIRECT RIDE admin" } });
}

// Small labelled block (e.g. "Bill to").
function block(doc, x, y, w, label, lines) {
  doc.font("Helvetica-Bold").fontSize(7.5).fillColor(MUTED).text(safe(label.toUpperCase()), x, y, { width: w, characterSpacing: 0.5 });
  doc.moveDown(0.2);
  lines.filter(Boolean).forEach((l, i) => {
    doc.font(i === 0 ? "Helvetica-Bold" : "Helvetica").fontSize(i === 0 ? 10.5 : 9).fillColor(i === 0 ? INK : "#334155").text(safe(l), x, doc.y, { width: w });
  });
  return doc.y;
}

function stamp(doc, text, color) {
  const right = doc.page.width - doc.page.margins.right;
  doc.save();
  doc.roundedRect(right - 110, 92, 110, 24, 4).lineWidth(1.5).strokeColor(color).stroke();
  doc.font("Helvetica-Bold").fontSize(11).fillColor(color).text(text, right - 110, 99, { width: 110, align: "center", characterSpacing: 1 });
  doc.restore();
}

// ---------- invoice / bill ----------
async function invoicePdf(inv) {
  const doc = newDoc("portrait", { title: `${inv.title} ${inv.number}` });
  const { ride: r, money, passenger, driver } = inv;
  header(doc, { title: inv.title, number: inv.number, subtitle: `Issued ${fmtDate(inv.issuedAt)}` });
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const half = (width - 20) / 2;
  const paid = r.paymentStatus === "paid";
  if (inv.void) stamp(doc, "VOID", "#DC2626");
  else stamp(doc, paid ? "PAID" : r.status === "cancelled" ? "CANCELLED" : "UNPAID", paid ? GREEN : "#D97706");

  const top = doc.y;
  const a = block(doc, left, top, half, inv.forDriver ? "Statement for" : "Bill to", [inv.recipient.name, inv.recipient.organization, inv.recipient.phone, inv.recipient.email, inv.recipient.address]);
  const b = block(doc, left + half + 20, top, half, "Booking", [`Booking ${inv.bookingRef}`, `Booked ${fmtDate(r.createdAt)}`, r.rideEndTime ? `Completed ${fmtDate(r.rideEndTime)}` : `Status: ${String(r.status).replace(/_/g, " ")}`]);
  doc.y = Math.max(a, b) + 16;

  const tTop = doc.y;
  const p = block(doc, left, tTop, half, "Passenger", [passenger?.name, passenger?.phone, passenger?.email]);
  const d = block(doc, left + half + 20, tTop, half, "Driver", driver ? [driver.name, driver.phone, [driver.vehicleType && driver.vehicleType.toUpperCase(), driver.vehicleModel, driver.vehicleColor].filter(Boolean).join(" · "), driver.plateNumber || r.assignedPlateNumber ? `Plate ${driver.plateNumber || r.assignedPlateNumber}` : ""] : ["Not assigned"]);
  doc.y = Math.max(p, d) + 16;

  // trip
  const kv = (rows) => {
    rows.filter(([, v]) => v !== undefined && v !== null && v !== "").forEach(([k, v], i) => {
      const y = doc.y;
      if (i % 2 === 0) doc.rect(left, y - 3, width, 18).fill(ZEBRA);
      doc.font("Helvetica").fontSize(9).fillColor(MUTED).text(safe(k), left + 8, y, { width: 140 });
      doc.font("Helvetica").fontSize(9).fillColor(INK).text(safe(v), left + 150, y, { width: width - 158 });
      doc.y = Math.max(doc.y, y + 18) - 3 + 3;
    });
  };
  doc.font("Helvetica-Bold").fontSize(11).fillColor(TEAL).text("Trip details", left, doc.y);
  doc.moveDown(0.4);
  kv([
    ["Pickup", r.pickup?.address],
    ["Destination", r.dropoff?.address],
    ["Distance", Number(r.distance) ? `${Number(r.distance).toLocaleString("en-US", { maximumFractionDigits: 1 })} km` : "Not recorded"],
    ["Duration", Number(r.duration) ? `${Math.round(Number(r.duration))} min` : ""],
    ["Vehicle category", driver?.vehicleType ? driver.vehicleType.toUpperCase() : "Not recorded"],
    ["Trip start", r.rideStartTime ? fmtDate(r.rideStartTime) : ""],
    ["Trip end", r.rideEndTime ? fmtDate(r.rideEndTime) : ""],
  ]);
  doc.moveDown(0.8);

  // charges
  doc.font("Helvetica-Bold").fontSize(11).fillColor(TEAL).text(inv.forDriver ? "Earnings statement" : "Charges", left, doc.y);
  doc.moveDown(0.4);
  const line = (label, value, { bold, color, top: rule } = {}) => {
    const y = doc.y;
    if (rule) doc.moveTo(left, y - 3).lineTo(left + width, y - 3).lineWidth(0.8).strokeColor(INK).stroke();
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(bold ? 10.5 : 9.5).fillColor(color || INK).text(safe(label), left + 8, y, { width: width - 170 });
    doc.text(safe(value), left + width - 160, y, { width: 152, align: "right" });
    doc.y = Math.max(doc.y, y + 16) + 2;
  };
  line("Trip fare", rwf(money.fare));
  if (money.discount) line(`Voucher discount${r.voucherCode ? ` (${r.voucherCode})` : ""}`, `- ${rwf(money.discount)}`, { color: GREEN });
  line("Total", rwf(money.charged), { bold: true, top: true });
  doc.moveDown(0.3);
  line("Payment method", inv.methodLabel);
  line("Payment status", paid ? `Paid${r.paidAt ? ` on ${fmtDate(r.paidAt)}` : ""}` : String(r.paymentStatus || "pending"));
  if (r.paymentReference) line("Payment reference", String(r.paymentReference));
  line("Amount paid", rwf(money.amountPaid));
  line("Balance due", rwf(money.balanceDue), { bold: true, color: money.balanceDue ? "#B45309" : INK });
  if (inv.forDriver) {
    doc.moveDown(0.4);
    line(`Platform commission (${Math.round(COMMISSION_RATE * 100)}% of fare${money.parking ? ", parking excluded" : ""})`, `- ${rwf(money.commission)}`);
    line("Driver earnings for this trip", rwf(money.driverNet), { bold: true, top: true });
  }
  doc.moveDown(1);
  doc.font("Helvetica").fontSize(8).fillColor(MUTED).text(
    safe(`Amounts are in Rwandan francs (RWF). The fare is the price recorded for this booking; no additional charges were recorded.${inv.note ? `  Note: ${inv.note}` : ""}${inv.supersedes ? `  This document replaces ${inv.supersedes}.` : ""}`),
    left, doc.y, { width }
  );
  footers(doc, `${inv.number} · Generated ${fmtDate(inv.issuedAt)} by ${inv.issuedBy || "DIRECT RIDE"} from DIRECT RIDE records`);
  return toBuffer(doc);
}

// ---------- report PDF ----------
async function reportPdf(rep, meta) {
  const wide = rep.columns.length > 7;
  const doc = newDoc(wide ? "landscape" : "portrait", { title: `${rep.title} ${meta.number}` });
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  header(doc, { title: rep.title, number: meta.number, subtitle: `Generated ${fmtDate(meta.generatedAt)}` });
  doc.font("Helvetica").fontSize(8.5).fillColor(MUTED).text(safe(rep.description), left, doc.y, { width });
  doc.moveDown(0.3);
  doc.font("Helvetica-Bold").fontSize(8.5).fillColor(INK).text(`Filters: `, left, doc.y, { continued: true }).font("Helvetica").text(safe(meta.filterText));
  doc.moveDown(0.8);

  // summary cards
  const cards = (rep.summary || []).slice(0, 6);
  if (cards.length) {
    const gap = 8;
    const cw = (width - gap * (cards.length - 1)) / cards.length;
    const y = doc.y;
    cards.forEach((c, i) => {
      const x = left + i * (cw + gap);
      doc.roundedRect(x, y, cw, 42, 5).fillAndStroke("#FFFFFF", LINE);
      doc.rect(x, y, 3, 42).fill(TEAL);
      doc.font("Helvetica").fontSize(7.5).fillColor(MUTED);
      doc.text(fit(doc, c.label, cw - 16), x + 10, y + 7, { width: cw - 16, lineBreak: false });
      doc.font("Helvetica-Bold").fontSize(12).fillColor(INK);
      doc.text(fit(doc, typeof c.value === "number" ? c.value.toLocaleString("en-US") : c.value, cw - 16), x + 10, y + 21, { width: cw - 16, lineBreak: false });
    });
    doc.y = y + 54;
  }

  // table
  const cols = rep.columns;
  const totalWeight = cols.reduce((n, c) => n + c.weight, 0);
  const widths = cols.map((c) => (c.weight / totalWeight) * width);
  // Dates and money must show in full: give those columns the room they need,
  // taken from the widest text columns.
  doc.font("Helvetica").fontSize(7.5);
  const need = cols.map((c, i) => {
    if (c.type === "date") return doc.widthOfString("2026-12-31 23:59") + 10;
    if (c.type === "money") return Math.max(doc.widthOfString(cell(c, rep.totals || {}) || "RWF 0"), ...rep.rows.slice(0, 500).map((r) => doc.widthOfString(cell(c, r)))) + 10;
    return 0;
  });
  let short = need.reduce((n, w, i) => n + Math.max(0, w - widths[i]), 0);
  need.forEach((w, i) => { if (w > widths[i]) widths[i] = w; });
  while (short > 0.5) {
    const donors = cols.map((c, i) => (c.type === "text" && widths[i] > 50 ? i : -1)).filter((i) => i >= 0);
    if (!donors.length) break;
    const each = short / donors.length;
    donors.forEach((i) => { const take = Math.min(each, widths[i] - 50); widths[i] -= take; short -= take; });
  }
  const xs = widths.map((_, i) => left + widths.slice(0, i).reduce((a, b) => a + b, 0));
  const rowH = 16;
  const bottom = () => doc.page.height - doc.page.margins.bottom - 6;
  const head = () => {
    const y = doc.y;
    doc.rect(left, y, width, 18).fill(TEAL);
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#FFFFFF");
    cols.forEach((c, i) => doc.text(fit(doc, c.label, widths[i] - 8), xs[i] + 4, y + 5, { width: widths[i] - 8, align: c.align, lineBreak: false }));
    doc.y = y + 18;
  };
  head();
  if (!rep.rows.length) {
    doc.font("Helvetica").fontSize(9).fillColor(MUTED).text("No records match these filters.", left, doc.y + 10, { width, align: "center" });
  }
  rep.rows.forEach((row, n) => {
    if (doc.y + rowH > bottom()) { doc.addPage(); doc.y = doc.page.margins.top; head(); }
    const y = doc.y;
    if (n % 2 === 1) doc.rect(left, y, width, rowH).fill(ZEBRA);
    doc.font("Helvetica").fontSize(7.5).fillColor(INK);
    cols.forEach((c, i) => doc.text(fit(doc, cell(c, row), widths[i] - 8), xs[i] + 4, y + 4.5, { width: widths[i] - 8, align: c.align, lineBreak: false }));
    doc.y = y + rowH;
  });
  if (rep.totals && rep.rows.length) {
    if (doc.y + 20 > bottom()) { doc.addPage(); doc.y = doc.page.margins.top; head(); }
    const y = doc.y;
    doc.moveTo(left, y).lineTo(left + width, y).lineWidth(1).strokeColor(INK).stroke();
    doc.font("Helvetica-Bold").fontSize(7.5).fillColor(INK).text(`Total (${rep.rows.length.toLocaleString("en-US")} ${rep.rows.length === 1 ? "row" : "rows"})`, xs[0] + 4, y + 5, { width: widths[0] + (widths[1] || 0) - 8, lineBreak: false });
    cols.forEach((c, i) => {
      if (i < 2 || rep.totals[c.key] === undefined) return;
      doc.text(fit(doc, cell(c, rep.totals), widths[i] - 8), xs[i] + 4, y + 5, { width: widths[i] - 8, align: c.align, lineBreak: false });
    });
    doc.y = y + 20;
  }
  const notes = [rep.totalsNote, rep.truncated && `Only the first ${rep.rows.length.toLocaleString("en-US")} records are included. Narrow the filters for a complete report.`].filter(Boolean);
  if (notes.length) doc.font("Helvetica").fontSize(7.5).fillColor(MUTED).text(safe(notes.join(" ")), left, doc.y + 6, { width });
  footers(doc, `${meta.number} · ${rep.title} · Generated ${fmtDate(meta.generatedAt)} by ${meta.generatedBy || "DIRECT RIDE"} from DIRECT RIDE records`);
  return toBuffer(doc);
}

// ---------- report Excel ----------
const XL_TEAL = "FF00566C";
async function reportXlsx(rep, meta) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "DIRECT RIDE";
  wb.created = new Date(meta.generatedAt);
  wb.title = rep.title;
  const ws = wb.addWorksheet(rep.title.slice(0, 31), { views: [{ state: "frozen", ySplit: 7 }], pageSetup: { orientation: rep.columns.length > 7 ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  const cols = rep.xlsxColumns || rep.columns;
  ws.columns = cols.map((c) => ({ key: c.key, width: Math.max(10, Math.min(46, Math.round(c.weight * 14))) }));
  const lastCol = ws.getColumn(cols.length).letter;
  if (logo) {
    const img = wb.addImage({ buffer: logo, extension: "png" });
    ws.addImage(img, { tl: { col: 0, row: 0 }, ext: { width: 96, height: 51 } });
  }
  const put = (r, text, font) => { ws.mergeCells(`B${r}:${lastCol}${r}`); const c = ws.getCell(`B${r}`); c.value = text; c.font = font; };
  if (cols.length > 1) {
    put(1, `DIRECT RIDE · ${rep.title}`, { bold: true, size: 15, color: { argb: XL_TEAL } });
    put(2, `${meta.number} · Generated ${fmtDate(meta.generatedAt)} by ${meta.generatedBy || "DIRECT RIDE"}`, { size: 9, color: { argb: "FF6B7780" } });
    put(3, `Filters: ${meta.filterText}`, { size: 9, color: { argb: "FF334155" } });
    put(4, rep.description, { italic: true, size: 9, color: { argb: "FF6B7780" } });
  }
  ws.getRow(1).height = 24; ws.getRow(2).height = 14; ws.getRow(3).height = 14;
  const headRow = ws.getRow(7);
  cols.forEach((c, i) => {
    const cellRef = headRow.getCell(i + 1);
    cellRef.value = c.label;
    cellRef.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cellRef.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL_TEAL } };
    cellRef.alignment = { horizontal: c.align === "right" ? "right" : "left", vertical: "middle" };
  });
  headRow.height = 20;
  const fmt = { money: '#,##0 "RWF"', number: "#,##0.##", percent: "0%", date: "yyyy-mm-dd hh:mm" };
  rep.rows.forEach((row, n) => {
    const r = ws.getRow(8 + n);
    cols.forEach((c, i) => {
      const x = r.getCell(i + 1);
      let v = row[c.key];
      if (c.type === "date") v = v ? new Date(v) : null;
      else if (["money", "number", "percent"].includes(c.type)) v = v === null || v === undefined || v === "" ? null : Number(v);
      x.value = v;
      if (fmt[c.type]) x.numFmt = fmt[c.type];
      if (row.kind === "money" && c.key === "value") x.numFmt = fmt.money;
      if (n % 2 === 1) x.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F7F8" } };
    });
  });
  const first = 8;
  const last = 7 + rep.rows.length;
  if (rep.rows.length) ws.autoFilter = { from: { row: 7, column: 1 }, to: { row: last, column: cols.length } };
  if (rep.totals && rep.rows.length) {
    const t = ws.getRow(last + 1);
    t.getCell(1).value = `Total (${rep.rows.length} ${rep.rows.length === 1 ? "row" : "rows"})`;
    cols.forEach((c, i) => {
      if (rep.totals[c.key] === undefined || i === 0) return;
      const L = ws.getColumn(i + 1).letter;
      t.getCell(i + 1).value = { formula: `SUM(${L}${first}:${L}${last})`, result: rep.totals[c.key] };
      t.getCell(i + 1).numFmt = fmt[c.type] || fmt.number;
    });
    t.font = { bold: true };
    t.eachCell((x) => { x.border = { top: { style: "medium", color: { argb: "FF17212B" } } }; });
  }
  const notes = [rep.totalsNote, rep.truncated && `Only the first ${rep.rows.length} records are included. Narrow the filters for a complete report.`].filter(Boolean);
  if (notes.length) ws.getCell(`A${last + 3}`).value = notes.join(" ");

  // summary sheet
  if (rep.summary?.length) {
    const s = wb.addWorksheet("Summary");
    s.columns = [{ width: 38 }, { width: 22 }];
    s.getCell("A1").value = `${rep.title} – summary`;
    s.getCell("A1").font = { bold: true, size: 13, color: { argb: XL_TEAL } };
    s.getCell("A2").value = `${meta.number} · ${meta.filterText}`;
    s.getCell("A2").font = { size: 9, color: { argb: "FF6B7780" } };
    rep.summary.forEach((x, i) => {
      const row = s.getRow(4 + i);
      row.getCell(1).value = x.label;
      row.getCell(2).value = x.money !== undefined ? x.money : typeof x.value === "number" ? x.value : String(x.value);
      if (x.money !== undefined) row.getCell(2).numFmt = '#,##0 "RWF"';
      row.getCell(2).alignment = { horizontal: "right" };
    });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

module.exports = { invoicePdf, reportPdf, reportXlsx, describeFilters, fmtDate, safe };
