// Real-time chat: access rules, sockets, typing, delivery / read receipts, retries,
// offline sync, support conversations, attachments and privacy.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { io: connect } = require("socket.io-client");
const { registerVerified, randomPassword } = require("./helpers");

function registerChatTests(ctx) {
  const K = {};
  const sockets = [];
  const open = (token) => new Promise((resolve, reject) => {
    const s = connect(ctx.baseUrl, { auth: { token }, transports: ["websocket"], reconnection: false, forceNew: true });
    sockets.push(s);
    s.once("connect", () => resolve(s));
    s.once("connect_error", reject);
  });
  const emit = (s, ev, payload) => new Promise((resolve) => s.emit(ev, payload, resolve));
  const waitFor = (s, ev, pred = () => true, ms = 4000) => new Promise((resolve, reject) => {
    const t = setTimeout(() => { s.off(ev, h); reject(new Error(`timeout waiting for ${ev}`)); }, ms);
    const h = (p) => { if (pred(p)) { clearTimeout(t); s.off(ev, h); resolve(p); } };
    s.on(ev, h);
  });
  const noEvent = (s, ev, pred = () => true, ms = 600) => new Promise((resolve, reject) => {
    const h = (p) => { if (pred(p)) { s.off(ev, h); reject(new Error(`unexpected ${ev}`)); } };
    s.on(ev, h);
    setTimeout(() => { s.off(ev, h); resolve(); }, ms);
  });

  test("chat: setup accounts and the ride conversation (only the ride's passenger, driver or an admin)", async () => {
    const trip = ctx.completedTrip;
    assert.ok(trip?.driver?.token, "completed trip from the security tests");
    K.pax = trip.passenger; K.drv = trip.driver; K.rideId = trip.rideId;
    K.admin = (await ctx.api.post("/auth/login", ctx.creds.admin)).body.data.token;
    const policies = (await ctx.api.get("/policies?audience=passenger")).body.data || [];
    const out = { acceptedPolicies: policies.map((p) => p._id), name: "Chat Outsider", email: `chat.outsider.${Date.now()}@test.local`, phone: "+250788100777", password: randomPassword(), role: "passenger" };
    const reg = await registerVerified(ctx.api, out);
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    K.out = { token: reg.body.data.token, id: String(reg.body.data._id || reg.body.data.id) };

    assert.equal((await ctx.api.post(`/chat/conversations/ride/${K.rideId}`, {})).status, 401, "signed out");
    assert.equal((await ctx.api.post(`/chat/conversations/ride/${K.rideId}`, {}, { token: K.out.token })).status, 403, "outsider");
    assert.equal((await ctx.api.get(`/chat/ride/${K.rideId}`, { token: K.out.token })).status, 403, "outsider, earlier endpoint");

    const c = await ctx.api.post(`/chat/conversations/ride/${K.rideId}`, {}, { token: K.pax.token });
    assert.equal(c.status, 200, JSON.stringify(c.body));
    K.conv = c.body.data._id;
    assert.equal(c.body.data.type, "ride");
    assert.equal(c.body.data.counterpart.role, "driver", "passenger sees the driver");
    assert.equal(c.body.data.counterpart.phone, undefined, "no phone number for passengers");
    assert.ok(c.body.data.ride.ref, "booking reference shown");
    const d = await ctx.api.post(`/chat/conversations/ride/${K.rideId}`, {}, { token: K.drv.token });
    assert.equal(d.body.data._id, K.conv, "same conversation for the driver");
    assert.equal(d.body.data.counterpart.role, "passenger");
    assert.equal((await ctx.api.get(`/chat/conversations/${K.conv}`, { token: K.out.token })).status, 403);
    assert.equal((await ctx.api.get(`/chat/conversations/${K.conv}/messages`, { token: K.out.token })).status, 403);
    assert.equal((await ctx.api.post(`/chat/conversations/${K.conv}/messages`, { text: "hi" }, { token: K.out.token })).status, 403);
  });

  test("chat: sockets need a valid token and cannot join someone else's conversation", async () => {
    await assert.rejects(open("not-a-token"));
    const outsider = await open(K.out.token);
    const j = await emit(outsider, "chat:join", { conversationId: K.conv });
    assert.equal(j.ok, false);
    assert.equal(j.status, 403);
    const sent = await emit(outsider, "chat:send", { conversationId: K.conv, clientId: "x1", text: "intrusion" });
    assert.equal(sent.ok, false);
    outsider.disconnect();
  });

  test("chat: real-time message, typing dots, sent -> delivered -> read", async () => {
    K.ps = await open(K.pax.token);
    K.ds = await open(K.drv.token);
    assert.ok((await emit(K.ps, "chat:join", { conversationId: K.conv })).ok);
    assert.ok((await emit(K.ds, "chat:join", { conversationId: K.conv })).ok);

    // Driver types: the passenger sees "typing" with the driver's name, then it stops.
    const typingOn = waitFor(K.ps, "chat:typing", (p) => p.conversationId === K.conv && p.typing);
    K.ds.emit("chat:typing", { conversationId: K.conv, typing: true });
    const t = await typingOn;
    assert.equal(t.role, "driver");
    assert.ok(t.name && t.name !== "DIRECT RIDE Support");
    const typingOff = waitFor(K.ps, "chat:typing", (p) => p.conversationId === K.conv && !p.typing);
    K.ds.emit("chat:typing", { conversationId: K.conv, typing: false });
    await typingOff;

    // Passenger sends: stored ("sent"), driver gets it instantly.
    const arrives = waitFor(K.ds, "chat:message", (p) => p.message.text === "Hello driver 👋");
    const ack = await emit(K.ps, "chat:send", { conversationId: K.conv, clientId: "pax-1", text: "Hello driver 👋" });
    assert.ok(ack.ok, JSON.stringify(ack));
    assert.equal(ack.message.status, "sent");
    assert.equal(ack.message.mine, true);
    K.m1 = ack.message._id;
    const got = await arrives;
    assert.equal(got.message._id, K.m1);
    assert.equal(got.message.sender.role, "passenger");

    // Driver's app confirms receipt -> delivered (not read).
    const delivered = waitFor(K.ps, "chat:status", (p) => p.messageId === K.m1);
    K.ds.emit("chat:delivered", { messageIds: [K.m1] });
    assert.equal((await delivered).status, "delivered");
    let list = await ctx.api.get(`/chat/conversations/${K.conv}/messages`, { token: K.pax.token });
    assert.equal(list.body.data.find((m) => m._id === K.m1).status, "delivered", "delivered is not read");
    assert.equal((await ctx.api.get("/chat/unread-count", { token: K.drv.token })).body.data.unread, 1);

    // Driver opens the conversation -> read.
    const read = waitFor(K.ps, "chat:status", (p) => p.messageId === K.m1);
    K.ds.emit("chat:read", { conversationId: K.conv });
    assert.equal((await read).status, "read");
    list = await ctx.api.get(`/chat/conversations/${K.conv}/messages`, { token: K.pax.token });
    const m = list.body.data.find((x) => x._id === K.m1);
    assert.equal(m.status, "read");
    assert.ok(m.readAt && m.deliveredAt);
    assert.equal((await ctx.api.get("/chat/unread-count", { token: K.drv.token })).body.data.unread, 0);
  });

  test("chat: typing stops automatically when the message is sent or after a timeout", async () => {
    const on = waitFor(K.ps, "chat:typing", (p) => p.typing);
    K.ds.emit("chat:typing", { conversationId: K.conv, typing: true });
    await on;
    const off = waitFor(K.ps, "chat:typing", (p) => !p.typing);
    const ack = await emit(K.ds, "chat:send", { conversationId: K.conv, clientId: "drv-1", text: "On my way" });
    assert.ok(ack.ok);
    await off;
    // No "typing" without real typing events.
    await noEvent(K.ps, "chat:typing", (p) => p.typing, 500);
  });

  test("chat: retrying with the same message id does not create a duplicate", async () => {
    const before = (await ctx.api.get(`/chat/conversations/${K.conv}/messages`, { token: K.pax.token })).body.data.length;
    const again = await emit(K.ps, "chat:send", { conversationId: K.conv, clientId: "pax-1", text: "Hello driver 👋" });
    assert.ok(again.ok);
    assert.equal(again.duplicate, true);
    assert.equal(again.message._id, K.m1);
    const rest = await ctx.api.post(`/chat/conversations/${K.conv}/messages`, { clientId: "pax-1", text: "Hello driver 👋" }, { token: K.pax.token });
    assert.equal(rest.status, 200);
    assert.equal(rest.body.duplicate, true);
    const after = (await ctx.api.get(`/chat/conversations/${K.conv}/messages`, { token: K.pax.token })).body.data.length;
    assert.equal(after, before);
    assert.equal((await emit(K.ps, "chat:send", { conversationId: K.conv, clientId: "pax-2", text: "   " })).ok, false, "empty message");
    assert.equal((await emit(K.ps, "chat:send", { conversationId: K.conv, clientId: "pax-3", text: "x".repeat(2001) })).ok, false, "too long");
  });

  test("chat: a message sent while the recipient is offline is delivered when they reconnect", async () => {
    K.ds.disconnect();
    await new Promise((r) => setTimeout(r, 150));
    const ack = await emit(K.ps, "chat:send", { conversationId: K.conv, clientId: "pax-offline", text: "Are you there?" });
    assert.equal(ack.message.status, "sent");
    const conv = (await ctx.api.post(`/chat/conversations/ride/${K.rideId}`, {}, { token: K.pax.token })).body.data;
    assert.equal(conv.counterpart.online, false, "driver shown offline");
    assert.ok(conv.counterpart.lastSeen, "last seen recorded");
    const delivered = waitFor(K.ps, "chat:status", (p) => p.messageId === ack.message._id && p.status === "delivered");
    K.ds = await open(K.drv.token);
    const sync = await emit(K.ds, "chat:sync", {});
    assert.ok(sync.ok);
    assert.equal(sync.unread, 1);
    await delivered;
  });

  test("chat: inbox lists the conversation with last message, unread count and status", async () => {
    const drvInbox = await ctx.api.get("/chat/conversations", { token: K.drv.token });
    const c = drvInbox.body.data.find((x) => x._id === K.conv);
    assert.ok(c);
    assert.equal(c.unread, 1);
    assert.equal(c.lastMessage.text, "Are you there?");
    assert.equal((await ctx.api.get("/chat/conversations?unread=1", { token: K.drv.token })).body.data.some((x) => x._id === K.conv), true);
    const paxInbox = await ctx.api.get("/chat/conversations", { token: K.pax.token });
    const pc = paxInbox.body.data.find((x) => x._id === K.conv);
    assert.equal(pc.lastMessage.mine, true);
    assert.equal(pc.lastMessage.status, "delivered");
    assert.equal((await ctx.api.get("/chat/conversations", { token: K.out.token })).body.data.some((x) => x._id === K.conv), false, "not in other inboxes");
  });

  test("chat: an administrator reading a ride chat does not mark it read for the sender", async () => {
    const as = await open(K.admin);
    assert.ok((await emit(as, "chat:join", { conversationId: K.conv })).ok);
    await emit(as, "chat:read", { conversationId: K.conv });
    const list = await ctx.api.get(`/chat/conversations/${K.conv}/messages`, { token: K.pax.token });
    assert.equal(list.body.data.find((m) => m.text === "Are you there?").status, "delivered");
    as.disconnect();
  });

  test("chat: support conversations between users and administrators", async () => {
    K.as = await open(K.admin);
    const mine = await ctx.api.post("/chat/conversations/support", {}, { token: K.pax.token });
    assert.equal(mine.status, 200);
    K.sup = mine.body.data._id;
    assert.equal(mine.body.data.counterpart.name, "DIRECT RIDE Support");
    assert.equal(mine.body.data.counterpart.online, true, "an administrator is connected");
    assert.equal((await ctx.api.post(`/chat/conversations/support/${K.pax.id}`, {}, { token: K.pax.token })).status, 403, "users open only their own");
    assert.equal((await ctx.api.get(`/chat/conversations/${K.sup}`, { token: K.drv.token })).status, 403, "another user's support chat");
    assert.equal((await ctx.api.post("/chat/conversations/support", {}, { token: K.admin })).status, 403);

    const staffGets = waitFor(K.as, "chat:message", (p) => p.conversationId === K.sup);
    assert.ok((await emit(K.ps, "chat:join", { conversationId: K.sup })).ok);
    const ack = await emit(K.ps, "chat:send", { conversationId: K.sup, clientId: "sup-1", text: "I left my bag in the car" });
    assert.ok(ack.ok);
    assert.equal((await staffGets).message.sender.role, "passenger");

    const adminView = await ctx.api.post(`/chat/conversations/support/${K.pax.id}`, {}, { token: K.admin });
    assert.equal(adminView.body.data._id, K.sup);
    assert.equal(adminView.body.data.counterpart.role, "passenger");
    assert.ok("phone" in adminView.body.data.counterpart, "administrators see contact details");
    assert.equal(adminView.body.data.unread, 1);
    assert.ok((await emit(K.as, "chat:join", { conversationId: K.sup })).ok);
    const read = waitFor(K.ps, "chat:status", (p) => p.messageId === ack.message._id && p.status === "read");
    await emit(K.as, "chat:read", { conversationId: K.sup });
    await read;

    const reply = waitFor(K.ps, "chat:message", (p) => p.conversationId === K.sup && p.message.text.startsWith("We found"));
    const r = await emit(K.as, "chat:send", { conversationId: K.sup, clientId: "adm-1", text: "We found it, the driver will bring it back" });
    assert.ok(r.ok);
    const seen = await reply;
    assert.equal(seen.message.sender.name, "DIRECT RIDE Support", "administrator names are not shown to users");
    assert.equal(seen.message.sender._id, "support");
    const adminInbox = await ctx.api.get("/chat/conversations", { token: K.admin });
    assert.ok(adminInbox.body.data.some((c) => c._id === K.sup));
    const drvSup = await ctx.api.post(`/chat/conversations/support/${K.drv.id}`, {}, { token: K.admin });
    assert.equal(drvSup.status, 200);
    assert.equal(drvSup.body.data.counterpart.role, "driver");
    assert.ok(drvSup.body.data.counterpart.vehicle, "driver vehicle shown to administrators");
  });

  test("chat: photo attachments must be uploaded through the chat", async () => {
    const bad = await ctx.api.post(`/chat/conversations/${K.conv}/messages`, { clientId: "img-bad", attachment: { url: "https://evil.example/x.png" } }, { token: K.pax.token });
    assert.equal(bad.status, 400);
    const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
    const form = new FormData();
    form.append("photo", new Blob([PNG], { type: "image/png" }), "photo.png");
    const up = await fetch(`${ctx.baseUrl}/api/chat/conversations/${K.conv}/attachments`, { method: "POST", headers: { Authorization: `Bearer ${K.pax.token}` }, body: form });
    const upBody = await up.json();
    assert.equal(up.status, 201, JSON.stringify(upBody));
    const form2 = new FormData();
    form2.append("photo", new Blob([PNG], { type: "image/png" }), "photo.png");
    const denied = await fetch(`${ctx.baseUrl}/api/chat/conversations/${K.conv}/attachments`, { method: "POST", headers: { Authorization: `Bearer ${K.out.token}` }, body: form2 });
    assert.equal(denied.status, 403);
    const ok = await ctx.api.post(`/chat/conversations/${K.conv}/messages`, { clientId: "img-1", attachment: upBody.data }, { token: K.pax.token });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.data.kind, "image");
  });

  test("offline queue: a change sent twice with the same Idempotency-Key is saved once", async () => {
    const url = `${ctx.baseUrl}/api/chat/conversations/${K.conv}/messages`;
    const send = (key, token = K.pax.token) => fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": key },
      body: JSON.stringify({ text: "Sent from the offline queue" }),
    });
    const before = (await ctx.api.get(`/chat/conversations/${K.conv}/messages`, { token: K.pax.token })).body.data.length;
    const first = await send("queued-key-0001");
    assert.ok(first.status < 300);
    const body1 = await first.json();
    const second = await send("queued-key-0001");
    assert.equal(second.status, first.status);
    assert.equal(second.headers.get("idempotent-replay"), "true");
    assert.deepEqual(await second.json(), body1, "the first answer is replayed");
    const after = (await ctx.api.get(`/chat/conversations/${K.conv}/messages`, { token: K.pax.token })).body.data.length;
    assert.equal(after, before + 1, "saved once");
    const other = await send("queued-key-0001", K.out.token);
    assert.equal(other.status, 403, "another account cannot replay the answer");
  });

  test("chat: earlier ride chat endpoints still work", async () => {
    const list = await ctx.api.get(`/chat/ride/${K.rideId}`, { token: K.drv.token });
    assert.equal(list.status, 200);
    assert.ok(list.body.data.some((m) => m._id === K.m1));
    const sent = await ctx.api.post(`/chat/ride/${K.rideId}`, { text: "Sent from an older app" }, { token: K.drv.token });
    assert.equal(sent.status, 201);
    sockets.forEach((s) => s.disconnect());
  });
}

module.exports = { registerChatTests };
