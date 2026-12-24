// One place to send in-app notifications.
// MongoDB mode: saved in the notifications collection (kept across restarts and devices).
// Offline mode: kept in the development data file.
// Each one is also pushed live to the user's open apps over the socket ("notification").
const mongoose = require("mongoose");
const Notification = require("../models/Notification");
const { state, makeId } = require("./fallbackStore");

const dbReady = () => mongoose.connection.readyState === 1;
const OFFLINE_MAX = 500;
const pending = new Set(); // database writes still in progress

const emit = (userId, row) => {
  try {
    const { getIO } = require("../sockets");
    getIO().to(`user:${userId}`).emit("notification", row);
  } catch { /* sockets not running (tests, serverless) */ }
};

// Returns a promise; callers may ignore it (reads wait for unfinished writes).
function notifyUser(userId, title, message, rideId = null, type = "") {
  if (!userId) return Promise.resolve(null);
  const row = {
    user: String(userId),
    title: String(title || "").slice(0, 160),
    message: String(message || "").slice(0, 2000),
    ride: rideId ? String(rideId) : null,
    type: String(type || "").slice(0, 40),
    read: false,
  };
  if (!dbReady()) {
    const saved = { _id: makeId("ntf"), ...row, createdAt: new Date().toISOString() };
    state.notifications = state.notifications || [];
    state.notifications.unshift(saved);
    if (state.notifications.length > OFFLINE_MAX) state.notifications.length = OFFLINE_MAX;
    emit(row.user, saved);
    return Promise.resolve(saved);
  }
  const p = Notification.create(row)
    .then((doc) => { const saved = doc.toObject(); emit(row.user, saved); return saved; })
    .catch((e) => { console.error("Notification not saved:", e.message); return null; })
    .finally(() => pending.delete(p));
  pending.add(p);
  return p;
}

async function listNotifications(userId, limit = 30) {
  const n = Math.min(Math.max(Number(limit) || 30, 1), 100);
  if (!dbReady()) return (state.notifications || []).filter((x) => String(x.user) === String(userId)).slice(0, n);
  if (pending.size) await Promise.allSettled([...pending]);
  return Notification.find({ user: String(userId) }).sort({ createdAt: -1, _id: -1 }).limit(n).lean();
}

async function markAllRead(userId) {
  if (!dbReady()) {
    (state.notifications || []).forEach((x) => { if (String(x.user) === String(userId)) x.read = true; });
    return;
  }
  if (pending.size) await Promise.allSettled([...pending]);
  await Notification.updateMany({ user: String(userId), read: false }, { $set: { read: true } });
}

module.exports = { notifyUser, listNotifications, markAllRead };
