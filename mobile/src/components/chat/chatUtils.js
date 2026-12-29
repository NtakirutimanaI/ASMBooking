// Shared look and formatting for DIRECT RIDE chats.
import { Colors } from "../../theme/colors";

export const CHAT = {
  mine: "#DCF5E7", // outgoing bubble
  theirs: "#FFFFFF", // incoming bubble
  wallpaper: "#EEF2F1",
  read: "#16A34A", // DIRECT RIDE green: "seen" ticks everywhere
  tick: "#8696A0", // sent / delivered ticks
  failed: Colors.danger,
  online: "#22C55E",
  ink: "#0F2A33",
  muted: "#667781",
};

const AVATAR_COLORS = ["#00566C", "#0E7490", "#15803D", "#B45309", "#7C3AED", "#BE185D", "#1D4ED8", "#047857"];

export function initialsOf(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return ((parts[0][0] || "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function colorFor(key) {
  const s = String(key || "");
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

const pad = (n) => String(n).padStart(2, "0");
export const timeOf = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function dayLabel(iso) {
  const d = new Date(iso);
  const now = new Date();
  if (sameDay(d, now)) return "Today";
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return "Yesterday";
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ""}`;
}

// Inbox time: 14:05 today, "Yesterday", or a short date.
export function listTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return sameDay(d, new Date()) ? timeOf(iso) : dayLabel(iso);
}

export function lastSeenText(person) {
  if (!person) return "";
  if (person.online) return "Online";
  if (!person.lastSeen) return "Offline";
  const d = new Date(person.lastSeen);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "Last seen just now";
  if (mins < 60) return `Last seen ${mins} min ago`;
  return `Last seen ${dayLabel(person.lastSeen).toLowerCase() === "today" ? "today" : dayLabel(person.lastSeen)} at ${timeOf(person.lastSeen)}`;
}

const STATUS_RANK = { failed: 0, pending: 1, sent: 2, delivered: 3, read: 4 };
// Receipts only move forward (an older status event arriving late never downgrades a message).
export const laterStatus = (a, b) => ((STATUS_RANK[b] ?? -1) > (STATUS_RANK[a] ?? -1) ? b : a);

// What passengers see about a driver in chats: the car name and plate number only.
const cap = (t) => (t ? String(t).charAt(0).toUpperCase() + String(t).slice(1) : "");
export const carLine = (person, fallback = {}) => {
  const v = person?.vehicle || {};
  return [cap(v.model || person?.vehicleModel || fallback.car || v.category || v.type), v.plate || person?.plateNumber || fallback.plate].filter(Boolean).join(" · ");
};
export const SUPPORT_NAME = "DIRECT RIDE Support";

export const ROLE_LABEL = { passenger: "Passenger", driver: "Driver", admin: "Administrator" };

export const EMOJIS = ["😀", "😂", "😊", "😍", "🙏", "👍", "👋", "👌", "🙌", "👏", "🚗", "🚕", "📍", "⏰", "✅", "❌", "❤️", "🔥", "😢", "😅", "🤝", "📞", "🛑", "🎉"];
