// Storage of issued documents (bills, invoices, reports), their numbers and share links.
// MongoDB: metadata in IssuedDocument, bytes in DocumentFile.
// Offline mode: metadata in the fallback state, bytes in a private folder (never served statically).
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const mongoose = require("mongoose");
const IssuedDocument = require("../models/IssuedDocument");
const DocumentFile = require("../models/DocumentFile");
const DocumentShare = require("../models/DocumentShare");
const Counter = require("../models/Counter");
const { state, makeId } = require("./fallbackStore");

const dbReady = () => mongoose.connection.readyState === 1;
const idOf = (x) => String(x?._id || x?.id || x || "");
const MAX_FILE = 15 * 1024 * 1024;
const MIME = { pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };

const docDir = () => process.env.DOCUMENT_DIR
  || path.join(path.dirname(process.env.FALLBACK_STATE_FILE || path.join(__dirname, "../../.fallback-state.json")), "documents");
const offlinePath = (id) => path.join(docDir(), `${String(id).replace(/[^\w-]/g, "")}.bin`);
const plain = (d) => (d && typeof d.toObject === "function" ? d.toObject() : d);

// Next number in a yearly sequence: DR-INV-2026-000001
async function nextNumber(prefix) {
  const year = new Date().getFullYear();
  const key = `${prefix}-${year}`;
  let seq;
  if (dbReady()) {
    const c = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { upsert: true, new: true });
    seq = c.seq;
  } else {
    state.counters = state.counters || [];
    let c = state.counters.find((x) => x._id === key);
    if (!c) { c = { _id: key, seq: 0 }; state.counters.push(c); }
    c.seq += 1;
    seq = c.seq;
  }
  return `DR-${prefix}-${year}-${String(seq).padStart(6, "0")}`;
}

async function saveDocument(meta, buffer) {
  if (buffer.length > MAX_FILE) throw Object.assign(new Error("The document is too large to store. Narrow the filters."), { status: 413 });
  const fields = { ...meta, mime: MIME[meta.format], size: buffer.length, status: meta.status || "issued" };
  if (dbReady()) {
    const doc = await IssuedDocument.create(fields);
    try {
      await DocumentFile.create({ document: idOf(doc), data: buffer });
    } catch (e) {
      await IssuedDocument.deleteOne({ _id: doc._id }); // never keep a record without its file
      throw e;
    }
    return plain(doc);
  }
  const now = new Date().toISOString();
  const doc = { _id: makeId("doc"), ...fields, createdAt: now, updatedAt: now };
  fs.mkdirSync(docDir(), { recursive: true });
  fs.writeFileSync(offlinePath(doc._id), buffer);
  state.documents = state.documents || [];
  state.documents.unshift(doc);
  return doc;
}

async function getDocument(id) {
  const key = String(id || "");
  if (dbReady()) return mongoose.isValidObjectId(key) ? IssuedDocument.findById(key).lean() : null;
  return (state.documents || []).find((d) => d._id === key) || null;
}

async function readFile(doc) {
  if (dbReady()) {
    const f = await DocumentFile.findOne({ document: idOf(doc) }).lean();
    return f ? Buffer.from(f.data.buffer || f.data) : null;
  }
  const p = offlinePath(idOf(doc));
  return fs.existsSync(p) ? fs.readFileSync(p) : null;
}

async function updateDocument(id, changes) {
  if (dbReady()) return IssuedDocument.findByIdAndUpdate(id, { $set: changes }, { new: true }).lean();
  const d = (state.documents || []).find((x) => x._id === String(id));
  if (d) Object.assign(d, changes, { updatedAt: new Date().toISOString() });
  return d || null;
}

// Search: q matches number, title, recipient and booking reference.
async function listDocuments({ q, kind, category, format, status, recipientUser, ride, from, to, page = 1, limit = 50 } = {}) {
  const n = Math.min(Math.max(Number(limit) || 50, 1), 20000);
  const p = Math.max(Number(page) || 1, 1);
  const text = String(q || "").trim().toLowerCase().slice(0, 80);
  const start = /^\d{4}-\d{2}-\d{2}$/.test(String(from || "")) ? new Date(`${from}T00:00:00`) : null;
  const end = /^\d{4}-\d{2}-\d{2}$/.test(String(to || "")) ? new Date(`${to}T23:59:59.999`) : null;
  const match = (d) =>
    (!kind || d.kind === kind) && (!category || d.category === category) && (!format || d.format === format) &&
    (!status || d.status === status) && (!recipientUser || d.recipientUser === String(recipientUser)) && (!ride || d.ride === String(ride)) &&
    (!start || new Date(d.createdAt) >= start) && (!end || new Date(d.createdAt) <= end) &&
    (!text || [d.number, d.title, d.recipientName, d.summary?.bookingRef, d.createdByName].some((v) => String(v || "").toLowerCase().includes(text)));
  let all;
  if (dbReady()) {
    const filter = {};
    for (const [k, v] of Object.entries({ kind, category, format, status, recipientUser, ride })) if (v) filter[k] = String(v);
    if (start || end) filter.createdAt = mongoose.trusted({ ...(start ? { $gte: start } : {}), ...(end ? { $lte: end } : {}) });
    all = (await IssuedDocument.find(filter).sort({ createdAt: -1 }).limit(20000).lean()).filter(match);
  } else {
    all = (state.documents || []).filter(match);
  }
  return { items: all.slice((p - 1) * n, p * n), total: all.length, page: p, limit: n };
}

// ---------- share links ----------
const hash = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");

async function createShare(doc, { hours, note }, user) {
  const token = crypto.randomBytes(24).toString("base64url");
  const row = {
    document: idOf(doc), tokenHash: hash(token), expiresAt: new Date(Date.now() + hours * 3600 * 1000),
    createdBy: String(user?.id || ""), createdByName: user?.name || "", note: String(note || "").slice(0, 120), accessCount: 0,
  };
  let saved;
  if (dbReady()) saved = plain(await DocumentShare.create(row));
  else {
    saved = { _id: makeId("shr"), ...row, expiresAt: row.expiresAt.toISOString(), createdAt: new Date().toISOString() };
    state.documentShares = state.documentShares || [];
    state.documentShares.unshift(saved);
  }
  return { share: publicShare(saved), token };
}

const publicShare = (s) => ({ _id: idOf(s), document: s.document, expiresAt: s.expiresAt, revokedAt: s.revokedAt || null, createdByName: s.createdByName, note: s.note, accessCount: s.accessCount || 0, lastAccessAt: s.lastAccessAt || null, createdAt: s.createdAt });

async function listShares(docId) {
  const rows = dbReady() ? await DocumentShare.find({ document: String(docId) }).sort({ createdAt: -1 }).lean() : (state.documentShares || []).filter((s) => s.document === String(docId));
  return rows.map(publicShare);
}

async function revokeShare(shareId) {
  const now = new Date();
  if (dbReady()) {
    if (!mongoose.isValidObjectId(String(shareId))) return null;
    return DocumentShare.findOneAndUpdate({ _id: String(shareId), revokedAt: mongoose.trusted({ $exists: false }) }, { $set: { revokedAt: now } }, { new: true }).lean();
  }
  const s = (state.documentShares || []).find((x) => x._id === String(shareId) && !x.revokedAt);
  if (s) s.revokedAt = now.toISOString();
  return s || null;
}

async function revokeAllShares(docId) {
  const now = new Date();
  if (dbReady()) return DocumentShare.updateMany({ document: String(docId), revokedAt: mongoose.trusted({ $exists: false }) }, { $set: { revokedAt: now } });
  (state.documentShares || []).forEach((s) => { if (s.document === String(docId) && !s.revokedAt) s.revokedAt = now.toISOString(); });
  return null;
}

// Returns the share for a valid, unexpired, unrevoked token (and counts the visit).
async function useShare(token) {
  if (!/^[\w-]{20,64}$/.test(String(token || ""))) return null;
  const h = hash(token);
  const now = new Date();
  if (dbReady()) {
    return DocumentShare.findOneAndUpdate(
      { tokenHash: h, revokedAt: mongoose.trusted({ $exists: false }), expiresAt: mongoose.trusted({ $gt: now }) },
      { $inc: { accessCount: 1 }, $set: { lastAccessAt: now } },
      { new: true }
    ).lean();
  }
  const s = (state.documentShares || []).find((x) => x.tokenHash === h && !x.revokedAt && new Date(x.expiresAt) > now);
  if (s) { s.accessCount = (s.accessCount || 0) + 1; s.lastAccessAt = now.toISOString(); }
  return s || null;
}

module.exports = { MIME, nextNumber, saveDocument, getDocument, readFile, updateDocument, listDocuments, createShare, listShares, revokeShare, revokeAllShares, useShare, idOf };
