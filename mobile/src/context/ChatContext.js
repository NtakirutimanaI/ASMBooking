// DIRECT RIDE messaging: one real-time connection per signed-in account (passenger, driver or admin).
//
// - Socket.IO connection to the API server, re-established automatically after network loss.
// - Every message that reaches this device is confirmed as "delivered" straight away; "read" is
//   sent only by an open, visible conversation (see components/chat/ChatRoom.js).
// - Outgoing messages go through an outbox: shown at once as "pending", retried with the same
//   client id (the server never stores a retry twice) and marked "failed" with a reason when they
//   cannot be sent, so the user can retry.
// - Unread total for badges, and an in-app banner for new messages in other conversations.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "../ui/native";
import { API_BASE, chatApi } from "../services/api";
import { getToken } from "../services/storage";
import { navigateTo } from "../navigation/navigationRef";
import { NewMessageBanner } from "../components/chat/NewMessageBanner";

const SOCKET_URL = API_BASE.replace(/\/api$/, "");
const ALERTS_KEY = "directride_chat_alerts";
const SEND_TIMEOUT_MS = 10000;
const GIVE_UP_AFTER_MS = 30000; // a message still not accepted after this is shown as failed

const ChatContext = createContext(null);
const newClientId = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function ChatProvider({ user, children }) {
  const socketRef = useRef(null);
  const listeners = useRef(new Map()); // event -> Set(fn)
  const outbox = useRef(new Map()); // clientId -> item
  const activeConv = useRef(null); // conversation open and visible on screen
  const [connected, setConnected] = useState(false);
  const [unread, setUnread] = useState(0);
  const [supportOnline, setSupportOnline] = useState(false);
  const [alerts, setAlertsState] = useState(true);
  const [banner, setBanner] = useState(null);
  const unreadTimer = useRef(null);
  const userId = user?._id || user?.id || null;

  const emitLocal = useCallback((event, payload) => {
    (listeners.current.get(event) || []).forEach((fn) => { try { fn(payload); } catch { /* a screen's handler must not break others */ } });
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

  // ---- outbox ------------------------------------------------------------------------------
  const emitAck = useCallback((event, payload, ms = SEND_TIMEOUT_MS) => new Promise((resolve, reject) => {
    const s = socketRef.current;
    if (!s || !s.connected) { reject(new Error("offline")); return; }
    s.timeout(ms).emit(event, payload, (err, ack) => (err ? reject(new Error("timeout")) : resolve(ack)));
  }), []);

  const process = useCallback(async (item) => {
    if (item.busy) return;
    item.busy = true;
    item.status = "pending";
    emitLocal("outbox", item.conversationId);
    try {
      if (item.image && !item.attachment) {
        item.attachment = (await chatApi.uploadPhoto(item.conversationId, item.image)).data;
      }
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
      emitLocal("sent", { conversationId: item.conversationId, clientId: item.clientId, message });
    } catch (e) {
      const retryable = !e.status || e.status >= 500 || e.status === 429;
      if (retryable && Date.now() - item.createdAt < GIVE_UP_AFTER_MS) {
        item.status = "pending";
        item.error = null;
        clearTimeout(item.timer);
        item.timer = setTimeout(() => { if (outbox.current.has(item.clientId)) process(item); }, 4000);
      } else {
        item.status = "failed";
        item.error = retryable ? "Not sent: no connection. Tap to retry." : e.message;
      }
    } finally {
      item.busy = false;
      emitLocal("outbox", item.conversationId);
    }
  }, [emitAck, emitLocal]);

  const send = useCallback((conversationId, { text = "", image = null } = {}) => {
    const item = { clientId: newClientId(), conversationId, text: String(text || "").trim(), image, attachment: null, status: "pending", error: null, createdAt: Date.now() };
    outbox.current.set(item.clientId, item);
    process(item);
    return item.clientId;
  }, [process]);

  const retry = useCallback((clientId) => {
    const item = outbox.current.get(clientId);
    if (!item) return;
    item.createdAt = Date.now();
    process(item);
  }, [process]);

  const discard = useCallback((clientId) => {
    const item = outbox.current.get(clientId);
    if (!item) return;
    clearTimeout(item.timer);
    outbox.current.delete(clientId);
    emitLocal("outbox", item.conversationId);
  }, [emitLocal]);

  const pendingFor = useCallback((conversationId) => [...outbox.current.values()]
    .filter((i) => i.conversationId === conversationId)
    .map(({ clientId, text, image, attachment, status, error, createdAt }) => ({ clientId, text, image, attachment, status, error, createdAt })), []);

  // ---- conversation actions ----------------------------------------------------------------
  const join = useCallback((conversationId) => {
    socketRef.current?.emit("chat:join", { conversationId });
  }, []);
  const leave = useCallback((conversationId) => {
    socketRef.current?.emit("chat:leave", { conversationId });
  }, []);
  const typing = useCallback((conversationId, isTyping) => {
    socketRef.current?.emit("chat:typing", { conversationId, typing: !!isTyping });
  }, []);
  const markRead = useCallback(async (conversationId) => {
    try {
      if (socketRef.current?.connected) socketRef.current.emit("chat:read", { conversationId });
      else await chatApi.markRead(conversationId);
    } catch { /* retried the next time the conversation is shown */ }
    refreshUnread();
  }, [refreshUnread]);
  const setActive = useCallback((conversationId) => { activeConv.current = conversationId || null; }, []);

  const setAlerts = useCallback((value) => {
    setAlertsState(!!value);
    AsyncStorage.setItem(ALERTS_KEY, value ? "on" : "off").catch(() => {});
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(ALERTS_KEY).then((v) => { if (v === "off") setAlertsState(false); }).catch(() => {});
  }, []);

  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;

  // ---- connection --------------------------------------------------------------------------
  useEffect(() => {
    if (!userId) return undefined;
    const s = io(SOCKET_URL, {
      auth: (cb) => { getToken().then((token) => cb({ token })).catch(() => cb({})); },
      transports: ["websocket"],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 8000,
    });
    socketRef.current = s;

    const sync = () => {
      s.emit("chat:sync", {}, (ack) => {
        if (ack?.ok) { setUnread(ack.unread || 0); setSupportOnline(!!ack.supportOnline); }
      });
    };

    s.on("connect", () => {
      setConnected(true);
      sync();
      emitLocal("connect");
      outbox.current.forEach((item) => { if (item.status === "pending") process(item); });
    });
    s.on("disconnect", () => { setConnected(false); emitLocal("disconnect"); });

    s.on("chat:message", (p) => {
      const m = p?.message;
      if (!m) return;
      if (!m.mine) {
        // This device has the message: tell the sender it was delivered (not read).
        s.emit("chat:delivered", { messageIds: [m._id] });
        const visible = activeConv.current === p.conversationId && AppState.currentState === "active";
        if (!visible) {
          refreshUnread();
          if (alertsRef.current) setBanner({ key: m._id, conversationId: p.conversationId, sender: m.sender, text: m.kind === "image" && !m.text ? "📷 Photo" : m.text });
        }
      }
      emitLocal("message", p);
    });
    s.on("chat:status", (p) => emitLocal("status", p));
    s.on("chat:typing", (p) => emitLocal("typing", p));
    s.on("chat:presence", (p) => emitLocal("presence", p));
    s.on("chat:support-presence", (p) => { setSupportOnline(!!p?.online); emitLocal("support-presence", p); });
    // A new notification (saved for this account): bells update at once.
    s.on("notification", (p) => emitLocal("notification", p));

    // Back from the background: catch up on anything missed.
    const appSub = AppState.addEventListener("change", (st) => {
      if (st !== "active") return;
      if (s.connected) sync(); else s.connect();
      emitLocal("resume");
    });

    return () => {
      appSub?.remove?.();
      s.removeAllListeners();
      s.disconnect();
      socketRef.current = null;
      setConnected(false);
      setUnread(0);
    };
  }, [userId, emitLocal, process, refreshUnread]);

  const value = useMemo(() => ({
    enabled: !!userId, connected, unread, supportOnline, alerts, setAlerts,
    on, send, retry, discard, pendingFor, join, leave, typing, markRead, setActive, refreshUnread,
  }), [userId, connected, unread, supportOnline, alerts, setAlerts, on, send, retry, discard, pendingFor, join, leave, typing, markRead, setActive, refreshUnread]);

  return (
    <ChatContext.Provider value={value}>
      {children}
      {banner ? (
        <NewMessageBanner
          key={banner.key}
          banner={banner}
          onPress={() => { setBanner(null); navigateTo("ChatRoom", { conversationId: banner.conversationId }); }}
          onHide={() => setBanner(null)}
        />
      ) : null}
    </ChatContext.Provider>
  );
}

const INERT = {
  enabled: false, connected: false, unread: 0, supportOnline: false, alerts: true, setAlerts: () => {},
  on: () => () => {}, send: () => null, retry: () => {}, discard: () => {}, pendingFor: () => [],
  join: () => {}, leave: () => {}, typing: () => {}, markRead: async () => {}, setActive: () => {}, refreshUnread: () => {},
};

export const useChat = () => useContext(ChatContext) || INERT;
