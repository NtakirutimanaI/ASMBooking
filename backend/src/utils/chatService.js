// Messaging used by the REST API (/api/chat) and the real-time socket events.
// Works with MongoDB and with the offline data file.
//
// Conversations:
//   ride    - the ride's passenger and its assigned driver; administrators may read and write.
//   support - one per passenger/driver with the DIRECT RIDE support team (any administrator).
//
// Message status for the sender (WhatsApp style), from real receipts only:
//   sent      - stored by the server;
//   delivered - a recipient's app confirmed it received the message;
//   read      - a recipient opened the conversation while the message was shown.
// "pending" and "failed" exist only on the sending device (not yet accepted by the server).
const mongoose = require("mongoose");
const ChatMessage = require("../models/ChatMessage");
const Conversation = require("../models/Conversation");
const Ride = require("../models/Ride");
const User = require("../models/User");
const Driver = require("../models/Driver");
const { state, makeId, persistState } = require("./fallbackStore");
const { canViewRide, passengerIdOf, driverIdOf } = require("./rideOps");
const { bookingRef } = require("./records");

const dbReady = () => mongoose.connection.readyState === 1;
const T = (q) => mongoose.trusted(q);
const sid = (v) => (v == null ? "" : String(v._id || v.id || v));
const httpError = (message, status, code) => Object.assign(new Error(message), { statusCode: status, code });

const SUPPORT_NAME = "DIRECT RIDE Support";
const MAX_TEXT = 2000;
const ROLE_LABEL = { passenger: "Passenger", driver: "Driver", admin: "Administrator" };

// Offline data is written to disk shortly after socket changes (HTTP requests already save it).
let persistTimer = null;
const persistSoon = () => {
  if (dbReady()) return;
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => { try { persistState(); } catch { /* logged by persistState */ } }, 400);
};

// ---- presence (kept in memory, never written per event) -------------------------------------
const presence = new Map(); // userId -> number of connected sockets
const lastSeenMem = new Map(); // userId -> ISO date of the last disconnect
const isOnline = (id) => (presence.get(sid(id)) || 0) > 0;
const lastSeenOf = (id, stored) => lastSeenMem.get(sid(id)) || (stored ? new Date(stored).toISOString() : null);
const supportOnline = (adminIds) => adminIds.some(isOnline);
let adminIdsCache = { at: 0, ids: [] };
async function adminIds() {
  if (Date.now() - adminIdsCache.at < 30000) return adminIdsCache.ids;
  const ids = dbReady()
    ? (await User.find({ role: "admin" }).select("_id").lean()).map((u) => String(u._id))
    : state.users.filter((u) => u.role === "admin").map((u) => String(u._id));
  adminIdsCache = { at: Date.now(), ids };
  return ids;
}

// ---- users ---------------------------------------------------------------------------------
async function loadUsers(ids) {
  const list = [...new Set(ids.map(sid).filter(Boolean))];
  if (!list.length) return new Map();
  if (!dbReady()) {
    return new Map(state.users.filter((u) => list.includes(String(u._id))).map((u) => [String(u._id), u]));
  }
  const valid = list.filter((x) => mongoose.isValidObjectId(x));
  const users = await User.find({ _id: T({ $in: valid }) }).select("name role profileImage phone email lastSeen").lean();
  const drivers = await Driver.find({ user: T({ $in: valid }) }).select("user vehicleType vehicleModel vehicleNumber vehicleColor").lean();
  const byUser = new Map(drivers.map((d) => [String(d.user), d]));
  return new Map(users.map((u) => {
    const d = byUser.get(String(u._id));
    return [String(u._id), d ? { ...u, vehicleType: d.vehicleType, vehicleModel: d.vehicleModel, plateNumber: d.vehicleNumber, vehicleColor: d.vehicleColor } : u];
  }));
}

const avatarOf = (u) => (u && (u.profileImage || u.documents?.profileImage)) || null;

// The photo shown for "DIRECT RIDE Support": an administrator's profile photo, if one was added.
async function supportPhoto() {
  if (!dbReady()) {
    const withPhoto = (state.users || []).filter((u) => u.role === "admin" && avatarOf(u));
    withPhoto.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
    return withPhoto.length ? avatarOf(withPhoto[0]) : null;
  }
  const a = await User.findOne({ role: "admin", profileImage: T({ $nin: [null, ""] }) }).sort({ updatedAt: -1 }).select("profileImage").lean();
  return a?.profileImage || null;
}

// What one user may see about another. Phone and e-mail only for administrators.
function profileFor(u, viewer, extra = {}) {
  if (!u) return null;
  const id = String(u._id);
  const out = {
    _id: id,
    name: u.name || ROLE_LABEL[u.role] || "User",
    role: u.role,
    roleLabel: ROLE_LABEL[u.role] || "User",
    avatar: avatarOf(u),
    online: isOnline(id),
    lastSeen: isOnline(id) ? null : lastSeenOf(id, u.lastSeen),
    ...extra,
  };
  if (u.role === "driver") {
    out.vehicle = { model: u.vehicleModel || null, plate: u.plateNumber || null, type: u.vehicleType || null, color: u.vehicleColor || null };
  }
  if (viewer.role === "admin") { out.phone = u.phone || null; out.email = u.email || null; }
  return out;
}

// How a message sender is shown: administrators appear as "DIRECT RIDE Support" to passengers and drivers.
function senderFor(u, senderId, senderRole, viewer) {
  if (senderRole === "admin" && viewer.role !== "admin") return { _id: "support", name: SUPPORT_NAME, role: "admin", avatar: avatarOf(u), support: true };
  if (!u) return { _id: String(senderId), name: ROLE_LABEL[senderRole] || "User", role: senderRole, avatar: null };
  return { _id: String(u._id), name: u.name || ROLE_LABEL[u.role] || "User", role: u.role, avatar: avatarOf(u) };
}

// ---- rides ---------------------------------------------------------------------------------
async function findRide(rideId) {
  if (!rideId) return null;
  if (!dbReady()) return state.rides.find((r) => String(r._id) === String(rideId)) || null;
  if (!mongoose.isValidObjectId(rideId)) return null;
  return Ride.findById(rideId).select("passenger driver status pickup dropoff vehicleCategory categorySnapshot assignedPlateNumber createdAt").lean();
}

const rideSummary = (ride) => ride && {
  _id: String(ride._id),
  ref: bookingRef(ride),
  status: ride.status,
  pickup: ride.pickup?.address || null,
  dropoff: ride.dropoff?.address || null,
  category: ride.categorySnapshot?.name || ride.vehicleCategory || null,
  plate: ride.assignedPlateNumber || null,
};

// ---- conversations -------------------------------------------------------------------------
const normConv = (c) => c && {
  ...c,
  _id: String(c._id),
  ride: c.ride ? String(c.ride) : null,
  user: c.user ? String(c.user) : null,
  participants: (c.participants || []).map(String),
  staff: (c.staff || []).map(String),
};

async function getConversationDoc(id) {
  if (!id) return null;
  if (!dbReady()) return normConv((state.conversations || []).find((c) => String(c._id) === String(id)));
  if (!mongoose.isValidObjectId(id)) return null;
  return normConv(await Conversation.findById(id).lean());
}

async function saveConversation(conv) {
  if (!dbReady()) {
    state.conversations = state.conversations || [];
    const i = state.conversations.findIndex((c) => String(c._id) === conv._id);
    if (i >= 0) state.conversations[i] = conv; else state.conversations.push(conv);
    persistSoon();
    return conv;
  }
  const { _id, ...rest } = conv;
  await Conversation.updateOne({ _id }, { $set: rest });
  return conv;
}

async function createConversation(fields) {
  const now = new Date().toISOString();
  if (!dbReady()) {
    const conv = { _id: makeId("conv"), participants: [], staff: [], lastMessage: null, lastMessageAt: null, createdAt: now, updatedAt: now, ...fields };
    state.conversations = state.conversations || [];
    state.conversations.push(conv);
    persistSoon();
    return normConv(conv);
  }
  try {
    const doc = await Conversation.create({ participants: [], staff: [], ...fields });
    return normConv(doc.toObject());
  } catch (e) {
    if (e && e.code === 11000) { // created at the same moment by another request
      const q = fields.type === "ride" ? { type: "ride", ride: fields.ride } : { type: "support", user: fields.user };
      return normConv(await Conversation.findOne(q).lean());
    }
    throw e;
  }
}

// Messages written before conversations existed are attached to the ride's conversation (nothing is lost).
async function adoptLegacyRideMessages(conv) {
  if (!dbReady()) {
    let changed = false;
    (state.chatMessages || []).forEach((m) => {
      if (!m.conversation && String(m.ride) === conv.ride) {
        m.conversation = conv._id; m.legacy = true; m.kind = m.kind || "text";
        m.senderRole = m.senderRole || m.sender?.role; m.sender = sid(m.sender);
        m.deliveredTo = m.deliveredTo || []; m.readBy = m.readBy || [];
        changed = true;
      }
    });
    if (changed) persistSoon();
    return;
  }
  await ChatMessage.updateMany({ ride: conv.ride, conversation: T({ $exists: false }) }, { $set: { conversation: conv._id, legacy: true } });
}

// The conversation of a ride, created on first use. Throws when the user may not see the ride.
async function rideConversation(user, rideId) {
  const ride = await findRide(rideId);
  if (!ride) throw httpError("Ride not found", 404);
  if (!canViewRide(user, ride)) throw httpError("You can only open chats for your own rides", 403);
  const people = [passengerIdOf(ride), driverIdOf(ride)].filter(Boolean).map(String);
  let conv = dbReady()
    ? normConv(await Conversation.findOne({ type: "ride", ride: String(ride._id) }).lean())
    : normConv((state.conversations || []).find((c) => c.type === "ride" && String(c.ride) === String(ride._id)));
  if (!conv) {
    conv = await createConversation({ type: "ride", ride: String(ride._id), participants: people });
    await adoptLegacyRideMessages(conv);
  } else if (people.join() !== conv.participants.join()) {
    conv.participants = people; // the driver changed
    await saveConversation(conv);
  }
  return { conv, ride };
}

// A user's conversation with support. Administrators open it for a given user.
async function supportConversation(viewer, userId) {
  const targetId = viewer.role === "admin" ? sid(userId) : String(viewer.id);
  if (!targetId) throw httpError("Choose the passenger or driver to message", 400);
  const [target] = (await loadUsers([targetId])).values();
  if (!target || target.role === "admin") throw httpError("User not found", 404);
  let conv = dbReady()
    ? normConv(await Conversation.findOne({ type: "support", user: targetId }).lean())
    : normConv((state.conversations || []).find((c) => c.type === "support" && String(c.user) === targetId));
  if (!conv) conv = await createConversation({ type: "support", user: targetId, participants: [targetId] });
  return { conv };
}

// Access check for a conversation id; returns the conversation and (for rides) the ride.
async function accessConversation(user, conversationId) {
  const conv = await getConversationDoc(conversationId);
  if (!conv) throw httpError("Conversation not found", 404);
  if (conv.type === "ride") {
    const ride = await findRide(conv.ride);
    if (!ride || !canViewRide(user, ride)) throw httpError("You do not have access to this conversation", 403);
    const people = [passengerIdOf(ride), driverIdOf(ride)].filter(Boolean).map(String);
    if (people.join() !== conv.participants.join()) { conv.participants = people; await saveConversation(conv); }
    return { conv, ride };
  }
  if (user.role !== "admin" && conv.user !== String(user.id)) throw httpError("You do not have access to this conversation", 403);
  return { conv, ride: null };
}

// ---- receipts and unread -------------------------------------------------------------------
// Who must receive / read a message for the sender to see delivered / read.
function countsAsRecipient(conv, msg, userId) {
  const u = String(userId);
  if (u === String(msg.sender)) return false;
  if (conv.type === "ride") return conv.participants.includes(u);
  return msg.senderRole === "admin" ? u === conv.user : true; // support: the user, or any administrator
}

const receiptUsers = (list) => (list || []).map((r) => String(r.user));

function statusOf(conv, msg) {
  if (msg.legacy) return null;
  if (receiptUsers(msg.readBy).some((u) => countsAsRecipient(conv, msg, u))) return "read";
  if (receiptUsers(msg.deliveredTo).some((u) => countsAsRecipient(conv, msg, u))) return "delivered";
  return "sent";
}

// Messages that count as unread for this viewer.
function unreadFor(conv, msg, viewer) {
  if (msg.legacy || String(msg.sender) === String(viewer.id)) return false;
  if (viewer.role === "admin" && msg.senderRole === "admin") return false;
  if (viewer.role !== "admin" && conv.type === "ride" && !conv.participants.includes(String(viewer.id))) return false;
  return !receiptUsers(msg.readBy).includes(String(viewer.id));
}

// ---- messages ------------------------------------------------------------------------------
const normMsg = (m) => m && {
  ...m,
  _id: String(m._id),
  conversation: m.conversation ? String(m.conversation) : null,
  sender: sid(m.sender),
  senderRole: m.senderRole || m.sender?.role || null,
  kind: m.kind || "text",
  deliveredTo: m.deliveredTo || [],
  readBy: m.readBy || [],
};

function serializeMessage(conv, m, viewer, usersById) {
  const receiptAt = (list) => {
    const hit = (list || []).filter((r) => countsAsRecipient(conv, m, r.user)).map((r) => new Date(r.at).getTime());
    return hit.length ? new Date(Math.min(...hit)).toISOString() : null;
  };
  const mine = m.sender === String(viewer.id);
  return {
    _id: m._id,
    conversation: m.conversation,
    clientId: mine ? m.clientId || null : null,
    sender: senderFor(usersById.get(m.sender), m.sender, m.senderRole, viewer),
    mine,
    kind: m.kind,
    text: m.text || "",
    attachment: m.attachment?.url ? { url: m.attachment.url, type: m.attachment.type || "image" } : null,
    createdAt: new Date(m.createdAt).toISOString(),
    status: statusOf(conv, m),
    deliveredAt: receiptAt(m.deliveredTo),
    readAt: receiptAt(m.readBy),
  };
}

async function listMessages(user, conversationId, { before, limit = 50 } = {}) {
  const { conv } = await accessConversation(user, conversationId);
  const n = Math.min(Math.max(Number(limit) || 50, 1), 100);
  let rows;
  if (!dbReady()) {
    rows = (state.chatMessages || []).filter((m) => String(m.conversation) === conv._id && (!before || new Date(m.createdAt) < new Date(before)));
    rows = rows.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)).slice(-n).map(normMsg);
  } else {
    const q = { conversation: conv._id };
    if (before && !Number.isNaN(new Date(before).getTime())) q.createdAt = T({ $lt: new Date(before) });
    rows = (await ChatMessage.find(q).sort({ createdAt: -1 }).limit(n).lean()).reverse().map(normMsg);
  }
  const users = await loadUsers(rows.map((m) => m.sender));
  return { conv, messages: rows.map((m) => serializeMessage(conv, m, user, users)), hasMore: rows.length === n };
}

const ATTACHMENT_URL = /^(https?:\/\/[^/\s]+\/uploads\/chat\/[a-f0-9]{32}\.(jpg|png|webp|gif)|https:\/\/res\.cloudinary\.com\/[^/\s]+\/image\/upload\/[^\s]*asmbooking\/chat\/[^\s]+)$/i;

async function sendMessage(user, conversationId, { clientId, text, attachment } = {}) {
  const { conv } = await accessConversation(user, conversationId);
  const body = String(text || "").replace(/\u0000/g, "").trim();
  const url = attachment?.url ? String(attachment.url) : "";
  if (url && !ATTACHMENT_URL.test(url)) throw httpError("Attach photos with the chat's photo button", 400);
  if (!body && !url) throw httpError("Write a message or attach a photo", 400);
  if (body.length > MAX_TEXT) throw httpError(`Messages can be up to ${MAX_TEXT} characters`, 400);
  if (conv.type === "ride" && user.role !== "admin" && conv.participants.length < 2) {
    throw httpError("A driver has not been assigned to this ride yet", 409);
  }
  const cid = clientId ? String(clientId).slice(0, 64) : null;
  const uid = String(user.id);

  // Retrying with the same clientId returns the message already stored.
  if (cid) {
    const existing = dbReady()
      ? await ChatMessage.findOne({ sender: uid, clientId: cid }).lean()
      : (state.chatMessages || []).find((m) => sid(m.sender) === uid && m.clientId === cid);
    if (existing) {
      const m = normMsg(existing);
      if (m.conversation !== conv._id) throw httpError("This message id was already used", 409);
      return { conv, message: m, duplicate: true };
    }
  }

  const now = new Date();
  const fields = {
    conversation: conv._id, ride: conv.ride || undefined, sender: uid, senderRole: user.role, clientId: cid || undefined,
    kind: url ? "image" : "text", text: body, attachment: url ? { url, type: "image" } : undefined, deliveredTo: [], readBy: [],
  };
  let message;
  if (!dbReady()) {
    message = { _id: makeId("msg"), ...fields, createdAt: now.toISOString(), updatedAt: now.toISOString() };
    state.chatMessages = state.chatMessages || [];
    state.chatMessages.push(message);
    if (state.chatMessages.length > 5000) state.chatMessages = state.chatMessages.slice(-5000);
  } else {
    try {
      message = (await ChatMessage.create(fields)).toObject();
    } catch (e) {
      if (e && e.code === 11000 && cid) return { conv, message: normMsg(await ChatMessage.findOne({ sender: uid, clientId: cid }).lean()), duplicate: true };
      throw e;
    }
  }
  message = normMsg(message);
  conv.lastMessage = { _id: message._id, text: body || "Photo", kind: message.kind, sender: uid, senderRole: user.role, createdAt: message.createdAt };
  conv.lastMessageAt = message.createdAt;
  if (user.role === "admin" && !conv.staff.includes(uid)) conv.staff.push(uid);
  await saveConversation(conv);
  persistSoon();
  return { conv, message, duplicate: false };
}

// Records receipts for the given user. kind: "deliveredTo" or "readBy".
// Returns the messages whose status changed for their senders: [{ conv, message }].
async function addReceipts(user, kind, { messageIds, conversationId }) {
  const uid = String(user.id);
  const at = new Date();
  const changed = [];
  const convCache = new Map();
  const convOf = async (id) => {
    if (!convCache.has(id)) {
      try { convCache.set(id, (await accessConversation(user, id)).conv); } catch { convCache.set(id, null); }
    }
    return convCache.get(id);
  };

  let rows;
  if (!dbReady()) {
    rows = (state.chatMessages || []).filter((m) => m.conversation && (conversationId ? String(m.conversation) === String(conversationId) : (messageIds || []).includes(String(m._id))));
  } else {
    const q = conversationId
      ? (mongoose.isValidObjectId(conversationId) ? { conversation: conversationId } : null)
      : { _id: T({ $in: (messageIds || []).filter((x) => mongoose.isValidObjectId(x)).slice(0, 500) }) };
    if (!q) return [];
    q.sender = T({ $ne: uid });
    q[`${kind}.user`] = T({ $ne: uid });
    rows = await ChatMessage.find(q).select("conversation sender senderRole deliveredTo readBy legacy createdAt").lean();
  }

  const updates = [];
  for (const raw of rows) {
    const m = normMsg(raw);
    if (m.sender === uid || m.legacy) continue;
    const conv = await convOf(m.conversation);
    if (!conv) continue;
    if (receiptUsers(m[kind]).includes(uid)) continue;
    const before = statusOf(conv, m);
    const add = [kind];
    if (kind === "readBy" && !receiptUsers(m.deliveredTo).includes(uid)) add.push("deliveredTo");
    add.forEach((k) => { m[k] = [...m[k], { user: uid, at }]; });
    updates.push({ m, add });
    const after = statusOf(conv, m);
    if (after !== before) changed.push({ conv, message: m });
  }
  if (!updates.length) return changed;

  if (!dbReady()) {
    const byId = new Map(updates.map((u) => [u.m._id, u]));
    (state.chatMessages || []).forEach((m) => {
      const u = byId.get(String(m._id));
      if (u) u.add.forEach((k) => { m[k] = [...(m[k] || []), { user: uid, at: at.toISOString() }]; });
    });
    persistSoon();
  } else {
    await ChatMessage.bulkWrite(updates.map(({ m, add }) => ({
      updateOne: { filter: { _id: m._id }, update: { $push: Object.fromEntries(add.map((k) => [k, { user: uid, at }])) } },
    })));
  }
  return changed;
}

const markDelivered = (user, messageIds) => addReceipts(user, "deliveredTo", { messageIds });
const markRead = (user, conversationId) => addReceipts(user, "readBy", { conversationId });

// Every message waiting for this user's device (used when the app connects or reconnects).
async function pendingForUser(user) {
  const convs = await conversationsFor(user, { raw: true });
  const ids = convs.map((c) => c._id);
  if (!ids.length) return [];
  const uid = String(user.id);
  if (!dbReady()) {
    const set = new Set(ids);
    return (state.chatMessages || []).filter((m) => set.has(String(m.conversation)) && sid(m.sender) !== uid && !m.legacy && !receiptUsers(m.deliveredTo).includes(uid)).map((m) => String(m._id));
  }
  const rows = await ChatMessage.find({ conversation: T({ $in: ids }), sender: T({ $ne: uid }), legacy: T({ $ne: true }), "deliveredTo.user": T({ $ne: uid }) }).select("_id").limit(1000).lean();
  return rows.map((r) => String(r._id));
}

// ---- inbox ---------------------------------------------------------------------------------
async function conversationsFor(user, { raw = false } = {}) {
  const uid = String(user.id);
  let convs;
  if (!dbReady()) {
    convs = (state.conversations || []).map(normConv).filter((c) => (user.role === "admin"
      ? c.type === "support" || c.staff.includes(uid)
      : c.participants.includes(uid)));
  } else {
    const q = user.role === "admin" ? { $or: [{ type: "support" }, { staff: uid }] } : { participants: uid };
    convs = (await Conversation.find(user.role === "admin" ? T(q) : q).sort({ lastMessageAt: -1 }).limit(300).lean()).map(normConv);
  }
  // Only conversations with at least one message are listed (an opened-but-empty chat is not an inbox entry).
  convs = convs.filter((c) => c.lastMessageAt);
  if (raw) return convs;
  return describeConversations(user, convs);
}

async function describeConversations(user, convs) {
  const uid = String(user.id);
  const ids = convs.map((c) => c._id);
  // Unread counts and the status of my last message.
  const unread = new Map();
  const lastMsgs = new Map();
  if (!dbReady()) {
    const set = new Set(ids);
    const convById = new Map(convs.map((c) => [c._id, c]));
    (state.chatMessages || []).forEach((raw) => {
      const c = String(raw.conversation || "");
      if (!set.has(c)) return;
      const m = normMsg(raw);
      if (unreadFor(convById.get(c), m, user)) unread.set(c, (unread.get(c) || 0) + 1);
    });
    convs.forEach((c) => { if (c.lastMessage?._id) { const m = (state.chatMessages || []).find((x) => String(x._id) === String(c.lastMessage._id)); if (m) lastMsgs.set(c._id, normMsg(m)); } });
  } else if (ids.length) {
    const oid = (x) => new mongoose.Types.ObjectId(x);
    const match = { conversation: { $in: ids.map(oid) }, sender: { $ne: oid(uid) }, legacy: { $ne: true }, "readBy.user": { $ne: oid(uid) } };
    if (user.role === "admin") match.senderRole = { $ne: "admin" };
    const agg = await ChatMessage.aggregate([{ $match: match }, { $project: { conversation: 1 } }, { $group: { _id: "$conversation", n: { $sum: 1 } } }]);
    // Passengers/drivers no longer on a ride (driver reassigned) do not count messages there.
    agg.forEach((g) => unread.set(String(g._id), g.n));
    const lastIds = convs.map((c) => c.lastMessage?._id).filter(Boolean).map(String).filter((x) => mongoose.isValidObjectId(x));
    if (lastIds.length) (await ChatMessage.find({ _id: T({ $in: lastIds }) }).lean()).forEach((m) => lastMsgs.set(String(m.conversation), normMsg(m)));
  }

  const rides = new Map();
  for (const c of convs.filter((x) => x.type === "ride")) rides.set(c._id, await findRide(c.ride));
  const peopleIds = convs.flatMap((c) => [...c.participants, c.user].filter(Boolean));
  const users = await loadUsers(peopleIds);
  const admins = await adminIds();
  const supportAvatar = user.role === "admin" ? null : await supportPhoto();

  return convs.map((c) => describeOne(user, c, { ride: rides.get(c._id), users, admins, supportAvatar, unread: unread.get(c._id) || 0, last: lastMsgs.get(c._id) }))
    .sort((a, b) => new Date(b.lastMessageAt || 0) - new Date(a.lastMessageAt || 0));
}

function describeOne(user, c, { ride, users, admins, unread = 0, last, supportAvatar = null }) {
  const uid = String(user.id);
  let counterpart;
  let members = [];
  if (c.type === "support") {
    counterpart = user.role === "admin"
      ? profileFor(users.get(c.user), user)
      : { _id: "support", name: SUPPORT_NAME, role: "admin", roleLabel: "Customer support", avatar: supportAvatar, support: true, online: supportOnline(admins), lastSeen: null };
  } else {
    const rs = rideSummary(ride);
    members = c.participants.map((id) => profileFor(users.get(id), user)).filter(Boolean);
    const other = c.participants.find((id) => id !== uid);
    counterpart = user.role === "admin" ? (members[0] || null) : profileFor(users.get(other), user);
    if (counterpart && counterpart.role === "driver" && rs) {
      // The vehicle booked for this ride (category and plate given to the passenger).
      counterpart.vehicle = { ...(counterpart.vehicle || {}), category: rs.category || counterpart.vehicle?.type || null, plate: rs.plate || counterpart.vehicle?.plate || null };
    }
    if (!counterpart) counterpart = { _id: "pending", name: "Driver not assigned yet", role: "driver", roleLabel: "Driver", avatar: null, online: false, lastSeen: null, placeholder: true };
  }
  const lm = c.lastMessage;
  const lastMine = lm && String(lm.sender) === uid;
  return {
    _id: c._id,
    type: c.type,
    ride: c.type === "ride" ? rideSummary(ride) : null,
    counterpart,
    members: user.role === "admin" ? members : [],
    title: c.type === "ride" && user.role === "admin" && members.length > 1 ? members.map((m) => m.name).join(" & ") : counterpart?.name,
    lastMessage: lm ? {
      _id: lm._id ? String(lm._id) : null,
      text: lm.kind === "image" && !lm.text ? "Photo" : lm.text,
      kind: lm.kind || "text",
      mine: !!lastMine,
      senderName: lm.senderRole === "admin" && user.role !== "admin" ? SUPPORT_NAME : null,
      createdAt: lm.createdAt ? new Date(lm.createdAt).toISOString() : null,
      status: lastMine && last ? statusOf(c, last) : null,
    } : null,
    lastMessageAt: c.lastMessageAt ? new Date(c.lastMessageAt).toISOString() : null,
    unread,
  };
}

async function describeConversation(user, conv, ride) {
  const users = await loadUsers([...conv.participants, conv.user].filter(Boolean));
  const admins = await adminIds();
  const unreadCount = (await describeConversations(user, [conv]))[0]?.unread || 0;
  const supportAvatar = user.role === "admin" ? null : await supportPhoto();
  return describeOne(user, conv, { ride: ride === undefined ? await findRide(conv.ride) : ride, users, admins, unread: unreadCount, supportAvatar });
}

async function unreadTotal(user) {
  const list = await conversationsFor(user);
  return list.reduce((s, c) => s + c.unread, 0);
}

// Users who should hear about a change in this conversation: { users: [ids], staff: boolean }.
function audienceOf(conv) {
  return { users: [...new Set([...conv.participants, conv.user, ...conv.staff].filter(Boolean))], supportStaff: conv.type === "support" };
}

// Contacts whose apps should see this user's online status.
async function contactsOf(user) {
  const convs = await conversationsFor(user, { raw: true });
  return [...new Set(convs.flatMap((c) => [...c.participants, c.user, ...c.staff].filter(Boolean)))].filter((x) => x !== String(user.id));
}

async function setOnline(userId, online) {
  const id = sid(userId);
  const n = Math.max(0, (presence.get(id) || 0) + (online ? 1 : -1));
  if (n) presence.set(id, n); else presence.delete(id);
  const changed = online ? n === 1 : n === 0;
  if (changed && !online) {
    const at = new Date();
    lastSeenMem.set(id, at.toISOString());
    try {
      if (dbReady()) { if (mongoose.isValidObjectId(id)) await User.updateOne({ _id: id }, { $set: { lastSeen: at } }); }
      else { const u = state.users.find((x) => String(x._id) === id); if (u) { u.lastSeen = at.toISOString(); persistSoon(); } }
    } catch { /* presence must never break the socket */ }
  }
  return { changed, lastSeen: lastSeenMem.get(id) || null };
}

module.exports = {
  SUPPORT_NAME, httpError, sid,
  rideConversation, supportConversation, accessConversation, describeConversation, conversationsFor, unreadTotal,
  listMessages, sendMessage, serializeMessage, markDelivered, markRead, pendingForUser, statusOf,
  loadUsers, senderFor, audienceOf, contactsOf, setOnline, isOnline, adminIds, supportOnline,
};
