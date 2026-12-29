// DIRECT RIDE Admin Console messaging: one real-time connection for the signed-in administrator.
// Same protocol as the mobile apps (backend/src/sockets/chatEvents.js):
// delivered receipts on arrival, read receipts only from an open and visible conversation,
// an outbox that retries with the same client id, unread total, and browser notifications.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import { useNavigate } from "react-router-dom";
import { chatApi, getToken, SOCKET_ORIGIN, getSoundSettings } from "../api";
// The notification sound: the tone administrators chose in Settings (utils/sounds.js).
import { playNotificationSound, setAdminTone } from "../utils/sounds";

const SEND_TIMEOUT_MS = 10000;
const GIVE_UP_AFTER_MS = 30000;
const ALERTS_KEY = "dr_admin_chat_alerts";
const ChatContext = createContext(null);
const newClientId = () => `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const notificationsSupported = () => typeof window !== "undefined" && "Notification" in window;

export function ChatProvider({ enabled, children }) {
  const navigate = useNavigate();
  const socketRef = useRef(null);
  const listeners = useRef(new Map());
  const outbox = useRef(new Map());
  const activeConv = useRef(null);
  const unreadTimer = useRef(null);
  const [connected, setConnected] = useState(false);
  const [unread, setUnread] = useState(0);
  const [alerts, setAlertsState] = useState(() => localStorage.getItem(ALERTS_KEY) !== "off");
  const [permission, setPermission] = useState(() => (notificationsSupported() ? Notification.permission : "unsupported"));
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;

  const emitLocal = useCallback((event, payload) => {
    (listeners.current.get(event) || []).forEach((fn) => { try { fn(payload); } catch (e) { console.error(e); } });
  }, []);
  const on = useCallback((event, fn) => {
    if (!listeners.current.has(event)) listeners.current.set(event, new Set());
    listeners.current.get(event).add(fn);
    return () => listeners.current.get(event)?.delete(fn);
  }, []);

  const refreshUnread = useCallback(() => {
    clearTimeout(unreadTimer.current);
    unreadTimer.current = setTimeout(async () => {
      try { setUnread((await chatApi.unreadCount()).data?.unread || 0); } catch { /* keep the last value */ }
    }, 300);
  }, []);

  // Unread count in the browser tab title.
  useEffect(() => {
    const base = "DIRECT RIDE Admin";
    document.title = unread ? `(${unread}) ${base}` : base;
  }, [unread]);

  // ---- outbox ------------------------------------------------------------------------------
  const emitAck = useCallback((event, payload) => new Promise((resolve, reject) => {
    const s = socketRef.current;
    if (!s || !s.connected) { reject(new Error("offline")); return; }
    s.timeout(SEND_TIMEOUT_MS).emit(event, payload, (err, ack) => (err ? reject(new Error("timeout")) : resolve(ack)));
  }), []);

  const processItem = useCallback(async (item) => {
    if (item.busy) return;
    item.busy = true;
    item.status = "pending";
    emitLocal("outbox", item.conversationId);
    try {
      if (item.file && !item.attachment) item.attachment = (await chatApi.uploadPhoto(item.conversationId, item.file)).data;
      const body = { clientId: item.clientId, text: item.text, attachment: item.attachment || null };
      let message;
      if (socketRef.current?.connected) {
        const ack = await emitAck("chat:send", { conversationId: item.conversationId, ...body });
        if (!ack?.ok) throw Object.assign(new Error(ack?.error || "Message not sent"), { status: ack?.status || 500 });
        message = ack.message;
      } else {
        message = (await chatApi.send(item.conversationId, body)).data;
      }
      outbox.current.delete(item.clientId);
      if (item.preview) URL.revokeObjectURL(item.preview);
      emitLocal("sent", { conversationId: item.conversationId, clientId: item.clientId, message });
    } catch (e) {
      const retryable = !e.status || e.status >= 500 || e.status === 429;
      if (retryable && Date.now() - item.createdAt < GIVE_UP_AFTER_MS) {
        item.status = "pending";
        item.error = null;
        clearTimeout(item.timer);
        item.timer = setTimeout(() => { if (outbox.current.has(item.clientId)) processItem(item); }, 4000);
      } else {
        item.status = "failed";
        item.error = retryable ? "Not sent: no connection. Click to retry." : e.message;
      }
    } finally {
      item.busy = false;
      emitLocal("outbox", item.conversationId);
    }
  }, [emitAck, emitLocal]);

  const send = useCallback((conversationId, { text = "", file = null } = {}) => {
    const item = {
      clientId: newClientId(), conversationId, text: String(text || "").trim(), file, attachment: null,
      preview: file ? URL.createObjectURL(file) : null, status: "pending", error: null, createdAt: Date.now(),
    };
    outbox.current.set(item.clientId, item);
    processItem(item);
    return item.clientId;
  }, [processItem]);
  const retry = useCallback((clientId) => {
    const item = outbox.current.get(clientId);
    if (item) { item.createdAt = Date.now(); processItem(item); }
  }, [processItem]);
  const discard = useCallback((clientId) => {
    const item = outbox.current.get(clientId);
    if (!item) return;
    clearTimeout(item.timer);
    outbox.current.delete(clientId);
    emitLocal("outbox", item.conversationId);
  }, [emitLocal]);
  const pendingFor = useCallback((conversationId) => [...outbox.current.values()]
    .filter((i) => i.conversationId === conversationId)
    .map(({ clientId, text, preview, attachment, status, error, createdAt }) => ({ clientId, text, preview, attachment, status, error, createdAt })), []);

  // ---- conversation actions ----------------------------------------------------------------
  const join = useCallback((id) => socketRef.current?.emit("chat:join", { conversationId: id }), []);
  const leave = useCallback((id) => socketRef.current?.emit("chat:leave", { conversationId: id }), []);
  const typing = useCallback((id, v) => socketRef.current?.emit("chat:typing", { conversationId: id, typing: !!v }), []);
  const markRead = useCallback(async (id) => {
    try {
      if (socketRef.current?.connected) socketRef.current.emit("chat:read", { conversationId: id });
      else await chatApi.markRead(id);
    } catch { /* retried when the conversation is shown again */ }
    refreshUnread();
  }, [refreshUnread]);
  const setActive = useCallback((id) => { activeConv.current = id || null; }, []);

  const setAlerts = useCallback(async (value) => {
    setAlertsState(!!value);
    localStorage.setItem(ALERTS_KEY, value ? "on" : "off");
    if (value && notificationsSupported() && Notification.permission === "default") {
      try { setPermission(await Notification.requestPermission()); } catch { /* browser refused to ask */ }
    }
  }, []);

  // ---- connection --------------------------------------------------------------------------
  // The administrators' notification tone (Settings > Notification sounds).
  useEffect(() => {
    if (enabled) getSoundSettings().then((r) => setAdminTone(r?.data?.admin)).catch(() => {});
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return undefined;
    const s = io(SOCKET_ORIGIN, {
      auth: (cb) => cb({ token: getToken() }),
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 8000,
    });
    socketRef.current = s;
    const sync = () => s.emit("chat:sync", {}, (ack) => { if (ack?.ok) setUnread(ack.unread || 0); });

    s.on("connect", () => {
      setConnected(true);
      sync();
      emitLocal("connect");
      outbox.current.forEach((item) => { if (item.status === "pending") processItem(item); });
    });
    s.on("disconnect", () => { setConnected(false); emitLocal("disconnect"); });
    s.on("chat:message", (p) => {
      const m = p?.message;
      if (!m) return;
      if (!m.mine) {
        s.emit("chat:delivered", { messageIds: [m._id] });
        const visible = activeConv.current === p.conversationId && document.visibilityState === "visible";
        if (!visible) {
          refreshUnread();
          if (alertsRef.current) playNotificationSound();
          if (alertsRef.current && notificationsSupported() && Notification.permission === "granted") {
            try {
              const n = new Notification(m.sender?.name || "New message", {
                body: m.kind === "image" && !m.text ? "📷 Photo" : m.text,
                icon: m.sender?.avatar || "/direct_ride.png",
                tag: p.conversationId,
              });
              n.onclick = () => { window.focus(); navigate(`/messages/${p.conversationId}`); n.close(); };
            } catch { /* notifications blocked */ }
          }
        }
      }
      emitLocal("message", p);
    });
    s.on("chat:status", (p) => emitLocal("status", p));
    // An administrator changed the notification tones: use the new one at once.
    s.on("settings:sounds", (v) => setAdminTone(v?.admin));
    // Every notification rings; it also shows as a browser notification when allowed.
    s.on("notification", (p) => {
      emitLocal("notification", p);
      playNotificationSound();
      if (p && notificationsSupported() && Notification.permission === "granted" && document.visibilityState !== "visible") {
        try { const n = new Notification(p.title || "DIRECT RIDE", { body: p.message || "", icon: "/direct_ride.png", tag: String(p._id || "") }); n.onclick = () => { window.focus(); navigate("/notifications"); n.close(); }; } catch { /* blocked */ }
      }
    });
    s.on("driver:location", (p) => emitLocal("driver:location", p));
    s.on("driver:status", (p) => emitLocal("driver:status", p));
    s.on("chat:typing", (p) => emitLocal("typing", p));
    s.on("chat:presence", (p) => emitLocal("presence", p));
    s.on("chat:support-presence", (p) => emitLocal("support-presence", p));

    const onVisible = () => { if (document.visibilityState === "visible") { emitLocal("resume"); if (s.connected) sync(); } };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      s.removeAllListeners();
      s.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [enabled, emitLocal, processItem, refreshUnread, navigate]);

  const value = useMemo(() => ({
    enabled: !!enabled, connected, unread, alerts, setAlerts, permission,
    on, send, retry, discard, pendingFor, join, leave, typing, markRead, setActive, refreshUnread,
  }), [enabled, connected, unread, alerts, setAlerts, permission, on, send, retry, discard, pendingFor, join, leave, typing, markRead, setActive, refreshUnread]);

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export const useChat = () => useContext(ChatContext);
