const mongoose = require("mongoose");
const AuditLog = require("../models/AuditLog");
const { state, makeId } = require("./fallbackStore");

const dbReady = () => mongoose.connection.readyState === 1;
const MAX_OFFLINE = 5000;

// Records an admin (or system) action. Never throws: a failed log must not undo the action,
// but it is reported on the server console.
async function audit(req, action, targetType, targetId, summary, details) {
  const entry = {
    actor: String(req?.user?.id || "system"),
    actorName: req?.user?.name || "",
    actorRole: req?.user?.role || "system",
    action, targetType: targetType || "", targetId: targetId ? String(targetId) : "",
    summary: String(summary || "").slice(0, 500),
    details: details || undefined,
  };
  try {
    if (dbReady()) return await AuditLog.create(entry);
    state.auditLogs = state.auditLogs || [];
    const row = { _id: makeId("log"), ...entry, createdAt: new Date().toISOString() };
    state.auditLogs.unshift(row);
    if (state.auditLogs.length > MAX_OFFLINE) state.auditLogs.length = MAX_OFFLINE;
    return row;
  } catch (e) {
    console.error("Audit log failed:", action, e.message);
    return null;
  }
}

async function listAudit({ limit = 200, targetType, action } = {}) {
  const n = Math.min(Math.max(Number(limit) || 200, 1), 1000);
  if (dbReady()) {
    const q = {};
    if (targetType) q.targetType = String(targetType);
    if (action) q.action = String(action);
    return AuditLog.find(q).sort({ createdAt: -1 }).limit(n).lean();
  }
  return (state.auditLogs || [])
    .filter((l) => (!targetType || l.targetType === targetType) && (!action || l.action === action))
    .slice(0, n);
}

module.exports = { audit, listAudit };
