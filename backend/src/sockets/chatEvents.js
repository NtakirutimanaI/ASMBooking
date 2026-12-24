// Real-time chat over Socket.IO.
//
// Rooms:  user:<id>        every socket of one account
//         staff            every administrator socket (support conversations)
//         conv:<id>        sockets that have the conversation open
//         conv:<id>:staff  administrator sockets that have it open
//
// Client -> server: chat:join, chat:leave, chat:typing, chat:send (ack), chat:delivered, chat:read, chat:sync (ack)
// Server -> client: chat:message, chat:status, chat:typing, chat:presence, chat:support-presence
const chat = require("../utils/chatService");

let io = null;
const setIO = (server) => { io = server; };

const TYPING_TIMEOUT_MS = 6000;
const viewerOf = (socket) => ({ id: String(socket.userId), role: socket.userRole, name: socket.user?.name });

// Sends a new message to everyone who may see it, formatted for each audience.
async function broadcastMessage(conv, message) {
  if (!io) return;
  const users = await chat.loadUsers([message.sender]);
  const asUser = chat.serializeMessage(conv, message, { id: "", role: "passenger" }, users);
  const asStaff = chat.serializeMessage(conv, message, { id: "", role: "admin" }, users);
  const { users: audience, supportStaff } = chat.audienceOf(conv);
  const people = await chat.loadUsers(audience);
  audience.forEach((uid) => {
    const role = people.get(uid)?.role;
    io.to(`user:${uid}`).emit("chat:message", { conversationId: conv._id, message: role === "admin" ? asStaff : asUser });
  });
  if (!audience.includes(String(message.sender))) io.to(`user:${message.sender}`).emit("chat:message", { conversationId: conv._id, message: message.senderRole === "admin" ? asStaff : asUser });
  if (supportStaff) io.to("staff").emit("chat:message", { conversationId: conv._id, message: asStaff });
  io.to(`conv:${conv._id}:staff`).emit("chat:message", { conversationId: conv._id, message: asStaff });
}

// Tells senders that their messages were delivered or read.
function broadcastStatus(changed) {
  if (!io || !changed?.length) return;
  changed.forEach(({ conv, message }) => {
    const status = chat.statusOf(conv, message);
    const payload = { conversationId: conv._id, messageId: message._id, clientId: message.clientId || null, status };
    io.to(`user:${message.sender}`).emit("chat:status", payload);
    io.to(`conv:${conv._id}:staff`).emit("chat:status", payload);
    if (conv.type === "support" && message.senderRole === "admin") io.to("staff").emit("chat:status", payload);
  });
}

async function broadcastTyping(socket, conv, typing) {
  const me = viewerOf(socket);
  const forUsers = me.role === "admin"
    ? { userId: "support", name: chat.SUPPORT_NAME, role: "admin" }
    : { userId: me.id, name: me.name || "User", role: me.role };
  const forStaff = { userId: me.id, name: me.name || "User", role: me.role };
  const base = { conversationId: conv._id, typing: !!typing };
  const { users: audience, supportStaff } = chat.audienceOf(conv);
  const people = await chat.loadUsers(audience);
  audience.filter((u) => u !== me.id).forEach((uid) => {
    socket.to(`user:${uid}`).emit("chat:typing", { ...base, ...(people.get(uid)?.role === "admin" ? forStaff : forUsers) });
  });
  if (supportStaff) socket.to("staff").emit("chat:typing", { ...base, ...forStaff });
  socket.to(`conv:${conv._id}:staff`).emit("chat:typing", { ...base, ...forStaff });
}

async function broadcastPresence(socket, online, lastSeen) {
  const me = viewerOf(socket);
  if (me.role === "admin") {
    const admins = await chat.adminIds();
    io.emit("chat:support-presence", { online: chat.supportOnline(admins) });
    return;
  }
  const payload = { userId: me.id, online, lastSeen: online ? null : lastSeen };
  (await chat.contactsOf(me)).forEach((uid) => io.to(`user:${uid}`).emit("chat:presence", payload));
  io.to("staff").emit("chat:presence", payload);
}

const safe = (fn) => async (...args) => {
  const ack = typeof args[args.length - 1] === "function" ? args.pop() : null;
  try {
    const out = await fn(...args);
    if (ack) ack({ ok: true, ...(out || {}) });
  } catch (e) {
    if (ack) ack({ ok: false, error: e?.statusCode ? e.message : "Something went wrong. Please try again.", status: e?.statusCode || 500 });
    else if (!e?.statusCode) console.error("chat socket error:", e?.message);
  }
};

function registerChat(socket) {
  const me = viewerOf(socket);
  socket.join(`user:${me.id}`);
  if (me.role === "admin") socket.join("staff");
  socket.data.joined = new Map(); // conversationId -> conversation
  socket.data.typing = new Map(); // conversationId -> timeout

  chat.setOnline(me.id, true).then(({ changed }) => { if (changed) broadcastPresence(socket, true); }).catch(() => {});

  const stopTyping = (convId, announce = true) => {
    const t = socket.data.typing.get(convId);
    if (t) { clearTimeout(t); socket.data.typing.delete(convId); }
    const conv = socket.data.joined.get(convId);
    if (t && announce && conv) broadcastTyping(socket, conv, false).catch(() => {});
  };

  socket.on("chat:join", safe(async ({ conversationId } = {}) => {
    const { conv } = await chat.accessConversation(me, conversationId);
    socket.join(`conv:${conv._id}`);
    if (me.role === "admin") socket.join(`conv:${conv._id}:staff`);
    socket.data.joined.set(conv._id, conv);
    return { conversationId: conv._id };
  }));

  socket.on("chat:leave", safe(async ({ conversationId } = {}) => {
    const id = String(conversationId || "");
    stopTyping(id);
    socket.leave(`conv:${id}`);
    socket.leave(`conv:${id}:staff`);
    socket.data.joined.delete(id);
  }));

  // typing: true while the person is typing (repeated every few seconds), false when they stop.
  socket.on("chat:typing", safe(async ({ conversationId, typing } = {}) => {
    const id = String(conversationId || "");
    const conv = socket.data.joined.get(id);
    if (!conv) return;
    if (!typing) { stopTyping(id); return; }
    const had = socket.data.typing.has(id);
    clearTimeout(socket.data.typing.get(id));
    socket.data.typing.set(id, setTimeout(() => stopTyping(id), TYPING_TIMEOUT_MS));
    if (!had) await broadcastTyping(socket, conv, true);
  }));

  socket.on("chat:send", safe(async ({ conversationId, clientId, text, attachment } = {}) => {
    const out = await chat.sendMessage(me, conversationId, { clientId, text, attachment });
    stopTyping(String(out.conv._id));
    if (!out.duplicate) await broadcastMessage(out.conv, out.message);
    const users = await chat.loadUsers([out.message.sender]);
    return { message: chat.serializeMessage(out.conv, out.message, me, users), duplicate: out.duplicate };
  }));

  socket.on("chat:delivered", safe(async ({ messageIds } = {}) => {
    const ids = Array.isArray(messageIds) ? messageIds.map(String).slice(0, 500) : [];
    if (ids.length) broadcastStatus(await chat.markDelivered(me, ids));
  }));

  // Sent by the app only while the conversation is open and visible.
  socket.on("chat:read", safe(async ({ conversationId } = {}) => {
    await chat.accessConversation(me, conversationId);
    broadcastStatus(await chat.markRead(me, conversationId));
  }));

  // On connect / reconnect: confirm delivery of everything that arrived while offline.
  socket.on("chat:sync", safe(async () => {
    const pending = await chat.pendingForUser(me);
    if (pending.length) broadcastStatus(await chat.markDelivered(me, pending));
    const admins = await chat.adminIds();
    return { unread: await chat.unreadTotal(me), supportOnline: chat.supportOnline(admins) };
  }));

  socket.on("disconnect", () => {
    [...socket.data.typing.keys()].forEach((id) => stopTyping(id));
    chat.setOnline(me.id, false).then(({ changed, lastSeen }) => { if (changed) broadcastPresence(socket, false, lastSeen); }).catch(() => {});
  });
}

module.exports = { setIO, registerChat, broadcastMessage, broadcastStatus };
