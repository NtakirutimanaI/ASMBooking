// Offline support for every API call (used only by services/api.js).
// - Reads that worked are kept on the phone and shown again when there is no internet.
// - Changes made offline are queued on the phone and sent, in order, once the server is reachable.
//   Each queued change carries an Idempotency-Key so the server never saves it twice.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "../ui/native";

const CACHE = "dr_cache:";
const OUTBOX = "dr_outbox:";
const RETRY_MS = 15000;

// Changes that still make sense when sent later. Everything else (sign-in, payments,
// accepting a ride, ride-now bookings, admin edits) needs a live answer and is refused offline.
const QUEUEABLE = [
  ["PUT", /^\/auth\/profile$/],
  ["PUT", /^\/drivers\/availability$/],
  ["PUT", /^\/drivers\/rides\/[^/]+\/(arrive|start|complete|wait|confirm-pickup)$/],
  ["PUT", /^\/rides\/[^/]+\/(cancel|reschedule)$/],
  ["PUT", /^\/rides\/notifications\/read$/],
  ["POST", /^\/ratings$/],
  ["POST", /^\/chat\/ride\/[^/]+$/],
  ["POST", /^\/chat\/conversations\/[^/]+\/(messages|read)$/],
  ["POST", /^\/safety\/(sos|share|trusted-contacts)$/],
  ["DELETE", /^\/safety\/trusted-contacts\/[^/]+$/],
  ["POST", /^\/policies\/accept$/],
];

// A ride booked for a later date ("YYYY-MM-DD HH:MM") can wait in the queue; a ride for now cannot.
const isQueueable = (method, endpoint, body) => {
  if (method === "POST" && endpoint === "/rides") return /^\d{4}-\d{2}-\d{2} /.test(String(body?.scheduledTime || ""));
  return QUEUEABLE.some(([m, re]) => m === method && re.test(endpoint));
};

export const isNetworkError = (e) =>
  /Network request failed|Failed to fetch|NetworkError|fetch failed|ConnectException|SocketTimeout|UnknownHost|timed out|Load failed/i.test(String(e?.message || e || ""));

// ---- who is signed in (data is kept per account) ----
const b64 = (s) => {
  const str = s.replace(/-/g, "+").replace(/_/g, "/");
  if (typeof atob === "function") return atob(str);
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "", bits = 0, buf = 0;
  for (const c of str) {
    const v = chars.indexOf(c);
    if (v < 0) continue;
    buf = (buf << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out += String.fromCharCode((buf >> bits) & 255); }
  }
  return out;
};
export const accountOf = (token) => {
  if (!token) return "";
  try { return JSON.parse(b64(String(token).split(".")[1])).id || ""; } catch { return ""; }
};

// ---- status shown by the offline banner ----
const status = { online: true, pending: 0, sending: false, failed: [] };
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn({ ...status }));
export const subscribeOffline = (fn) => { listeners.add(fn); fn({ ...status }); return () => listeners.delete(fn); };
export const setOnline = (online) => { if (status.online !== online) { status.online = online; emit(); } };
// A request just worked: if we were offline or have waiting changes, send them now.
export const markOnline = () => {
  const was = status.online;
  setOnline(true);
  if (!was || status.pending) flushOutbox();
};

// ---- saved reads ----
export const saveRead = (account, endpoint, data) => {
  if (account) AsyncStorage.setItem(CACHE + account + endpoint, JSON.stringify(data)).catch(() => {});
};
export const savedRead = async (account, endpoint) => {
  try {
    const raw = account && (await AsyncStorage.getItem(CACHE + account + endpoint));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
};

// Signing out removes this account's saved reads from the phone (queued changes stay and go out at next sign-in).
export const forgetReads = async (account) => {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(CACHE + account + "/"));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  } catch { /* nothing saved */ }
};

// ---- queued changes ----
const readOutbox = async (account) => {
  try { return JSON.parse((await AsyncStorage.getItem(OUTBOX + account)) || "[]"); } catch { return []; }
};
const writeOutbox = async (account, list) => {
  status.pending = list.length; emit();
  try { await AsyncStorage.setItem(OUTBOX + account, JSON.stringify(list)); } catch { /* kept for this session only */ }
};

// Returns a stand-in result for the screen, or null when this change cannot wait.
export const queueChange = async (account, endpoint, options) => {
  const method = String(options.method || "GET").toUpperCase();
  let body = null;
  try { body = options.body ? JSON.parse(options.body) : null; } catch { return null; }
  if (!account || (options.body && body === null) || !isQueueable(method, endpoint, body)) return null;
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const list = await readOutbox(account);
  list.push({ id, endpoint, method, body: options.body || null, at: new Date().toISOString() });
  await writeOutbox(account, list);
  scheduleRetry();
  return {
    success: true, queued: true, offline: true,
    message: "Saved on this phone. It will be sent when you are back online.",
    data: { ...(body || {}), _id: `local-${id}`, createdAt: new Date().toISOString(), pending: true },
  };
};

// Sends queued changes in order. Stops at the first one the network refuses and tries again later.
// A change the server rejects (4xx, for example a trip already finished) is dropped and listed in failed.
let flushing = null;
let sender = null; // (endpoint, options) => Response, set by api.js
let tokenSource = null;
export const configureOffline = ({ send, getToken }) => { sender = send; tokenSource = getToken; };

export const flushOutbox = () => {
  if (flushing) return flushing;
  flushing = (async () => {
    const token = tokenSource && (await tokenSource());
    const account = token && accountOf(token);
    if (!account || !sender) return;
    let list = await readOutbox(account);
    status.pending = list.length;
    if (!list.length) { emit(); return; }
    status.sending = true; emit();
    while (list.length) {
      const item = list[0];
      let res;
      try {
        res = await sender(item.endpoint, {
          method: item.method,
          ...(item.body ? { body: item.body } : {}),
          headers: { "Idempotency-Key": item.id },
        });
      } catch (e) {
        if (isNetworkError(e)) setOnline(false);
        break;
      }
      setOnline(true);
      if (res.status === 401 || res.status === 429 || res.status >= 500) break;
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        status.failed = [...status.failed, { ...item, error: data.error || data.message || `Error ${res.status}` }].slice(-20);
      }
      list = list.slice(1);
      await writeOutbox(account, list);
    }
    status.sending = false; emit();
    if (list.length) scheduleRetry();
  })().finally(() => { flushing = null; });
  return flushing;
};

export const clearFailed = () => { status.failed = []; emit(); };

let timer = null;
const scheduleRetry = () => {
  if (timer) return;
  timer = setTimeout(() => { timer = null; flushOutbox(); }, RETRY_MS);
};

// While offline, check the server now and then so queued changes go out soon after the internet returns.
let probe = null;
export const startOfflineWatch = (ping) => {
  if (probe) return;
  probe = setInterval(() => { if (!status.online || status.pending) ping().catch(() => {}); }, RETRY_MS);
  AppState.addEventListener("change", (s) => { if (s === "active") flushOutbox(); });
  flushOutbox();
};
