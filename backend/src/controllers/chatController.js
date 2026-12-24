const asyncHandler = require("express-async-handler");
const chat = require("../utils/chatService");
const { storeImage, requestBaseUrl } = require("../utils/uploads");
const realtime = require("../sockets/chatEvents");

// Errors from the chat service carry an HTTP status.
const run = (fn) => asyncHandler(async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e && e.statusCode) { res.status(e.statusCode); }
    throw e;
  }
});

exports.listConversations = run(async (req, res) => {
  let list = await chat.conversationsFor(req.user);
  const q = String(req.query.search || "").trim().toLowerCase();
  if (q) list = list.filter((c) => [c.title, c.counterpart?.name, c.ride?.ref].some((v) => String(v || "").toLowerCase().includes(q)));
  if (req.query.unread === "1" || req.query.unread === "true") list = list.filter((c) => c.unread > 0);
  res.json({ success: true, data: list, unreadTotal: list.reduce((s, c) => s + c.unread, 0) });
});

exports.unreadCount = run(async (req, res) => {
  res.json({ success: true, data: { unread: await chat.unreadTotal(req.user) } });
});

exports.openRideConversation = run(async (req, res) => {
  const { conv, ride } = await chat.rideConversation(req.user, req.params.rideId);
  res.json({ success: true, data: await chat.describeConversation(req.user, conv, ride) });
});

exports.openSupportConversation = run(async (req, res) => {
  const { conv } = await chat.supportConversation(req.user, req.params.userId || req.body?.userId);
  res.json({ success: true, data: await chat.describeConversation(req.user, conv, null) });
});

exports.getConversation = run(async (req, res) => {
  const { conv, ride } = await chat.accessConversation(req.user, req.params.id);
  res.json({ success: true, data: await chat.describeConversation(req.user, conv, ride) });
});

exports.listMessages = run(async (req, res) => {
  const out = await chat.listMessages(req.user, req.params.id, { before: req.query.before, limit: req.query.limit });
  res.json({ success: true, data: out.messages, hasMore: out.hasMore });
});

exports.sendMessage = run(async (req, res) => {
  const { clientId, text, attachment } = req.body || {};
  const out = await chat.sendMessage(req.user, req.params.id, { clientId, text, attachment });
  if (!out.duplicate) await realtime.broadcastMessage(out.conv, out.message);
  const users = await chat.loadUsers([out.message.sender]);
  res.status(out.duplicate ? 200 : 201).json({ success: true, data: chat.serializeMessage(out.conv, out.message, req.user, users), duplicate: out.duplicate });
});

exports.markRead = run(async (req, res) => {
  await chat.accessConversation(req.user, req.params.id);
  const changed = await chat.markRead(req.user, req.params.id);
  realtime.broadcastStatus(changed);
  res.json({ success: true, data: { updated: changed.length } });
});

exports.markDelivered = run(async (req, res) => {
  const ids = Array.isArray(req.body?.messageIds) ? req.body.messageIds.map(String).slice(0, 500) : [];
  const changed = await chat.markDelivered(req.user, ids);
  realtime.broadcastStatus(changed);
  res.json({ success: true, data: { updated: changed.length } });
});

exports.uploadAttachment = run(async (req, res) => {
  await chat.accessConversation(req.user, req.params.id);
  if (!req.file) { res.status(400); throw new Error("Choose a photo to send"); }
  const url = await storeImage(req.file, "chat", requestBaseUrl(req), "photo");
  res.status(201).json({ success: true, data: { url, type: "image" } });
});

// ---- earlier ride chat endpoints (kept so existing app versions keep working) ----------------
exports.legacyList = run(async (req, res) => {
  const { conv } = await chat.rideConversation(req.user, req.params.rideId);
  const out = await chat.listMessages(req.user, conv._id, { limit: 100 });
  res.json({ success: true, data: out.messages, conversationId: conv._id });
});

exports.legacySend = run(async (req, res) => {
  const { conv } = await chat.rideConversation(req.user, req.params.rideId);
  const out = await chat.sendMessage(req.user, conv._id, { text: req.body?.text, clientId: req.body?.clientId });
  if (!out.duplicate) await realtime.broadcastMessage(out.conv, out.message);
  const users = await chat.loadUsers([out.message.sender]);
  res.status(201).json({ success: true, data: chat.serializeMessage(out.conv, out.message, req.user, users) });
});

// ---- email ------------------------------------------------------------------------------
// Passengers and drivers email DIRECT RIDE support (the address set in Admin > Settings >
// Contact details, or SUPPORT_EMAIL). Administrators email one user. A few emails per hour each.
const EMAIL_LIMIT = 5;
const EMAIL_WINDOW_MS = 60 * 60 * 1000;
const emailLog = new Map(); // user id -> times sent in the last hour

exports.sendEmailMessage = run(async (req, res) => {
  const { sendEmail } = require("../utils/mailer");
  const { getContactSettings } = require("../utils/contactSettings");
  const { audit } = require("../utils/audit");
  const fail = (status, message) => { const e = new Error(message); e.statusCode = status; throw e; };

  const me = String(req.user.id || req.user._id);
  const now = Date.now();
  const recent = (emailLog.get(me) || []).filter((t) => now - t < EMAIL_WINDOW_MS);
  if (recent.length >= EMAIL_LIMIT) fail(429, "You have sent several emails in the last hour. Please try again later or use the chat.");

  const subject = String(req.body.subject || "").replace(/[\r\n]+/g, " ").trim();
  const message = String(req.body.message || "").trim();
  const isAdmin = req.user.role === "admin";
  let to;
  let text;
  let targetId = null;
  if (isAdmin) {
    const [target] = (await chat.loadUsers([req.body.userId])).values();
    if (!target) fail(404, "User not found");
    if (!target.email) fail(400, "This user has no email address.");
    to = target.email;
    targetId = String(target._id);
    text = `${message}\n\n— DIRECT RIDE support`;
  } else {
    const contact = await getContactSettings().catch(() => ({}));
    to = contact?.email || String(process.env.SUPPORT_EMAIL || "").trim();
    if (!to) fail(503, "The support email address is not set yet. Please use Contact support to chat with us.");
    const [mine] = (await chat.loadUsers([me])).values();
    const who = mine || req.user;
    text = [
      `From: ${who.name || "User"} (${req.user.role})`,
      who.email ? `Email: ${who.email}` : "",
      who.phone ? `Phone: ${who.phone}` : "",
      "",
      message,
    ].filter((l, i) => l || i === 3).join("\n");
  }

  const delivery = await sendEmail(to, `[DIRECT RIDE] ${subject}`, text);
  recent.push(now);
  emailLog.set(me, recent);
  await audit(req, "chat.email", isAdmin ? "user" : "support", targetId, `Email sent: ${subject}`).catch(() => {});
  res.json({ success: true, data: { delivery, to: isAdmin ? to : "DIRECT RIDE support" } });
});
