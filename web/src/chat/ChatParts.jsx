// Shared pieces of the DIRECT RIDE chat (Admin Console): avatars, typing dots, message status ticks.
import React, { useState } from "react";
import Icon from "../components/Icon";

export const CHAT = { read: "#00566C", tick: "#8696a0", failed: "#dc2626", mine: "#dcf5e7" };

const COLORS = ["#00566c", "#0e7490", "#15803d", "#b45309", "#7c3aed", "#be185d", "#1d4ed8", "#047857"];
export const initialsOf = (name) => {
  const p = String(name || "").trim().split(/\s+/).filter(Boolean);
  return p.length ? ((p[0][0] || "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase() : "?";
};
export const colorFor = (key) => { let h = 0; for (const ch of String(key || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };

const pad = (n) => String(n).padStart(2, "0");
export const timeOf = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const sameDay = (a, b) => a.toDateString() === b.toDateString();
export function dayLabel(iso) {
  const d = new Date(iso); const now = new Date();
  if (sameDay(d, now)) return "Today";
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return "Yesterday";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}
export const listTime = (iso) => (!iso ? "" : sameDay(new Date(iso), new Date()) ? timeOf(iso) : dayLabel(iso));
export function lastSeenText(p) {
  if (!p) return "";
  if (p.online) return "Online";
  if (!p.lastSeen) return "Offline";
  const mins = Math.round((Date.now() - new Date(p.lastSeen).getTime()) / 60000);
  if (mins < 1) return "Last seen just now";
  if (mins < 60) return `Last seen ${mins} min ago`;
  return `Last seen ${dayLabel(p.lastSeen) === "Today" ? "today" : dayLabel(p.lastSeen)} at ${timeOf(p.lastSeen)}`;
}
const RANK = { failed: 0, pending: 1, sent: 2, delivered: 3, read: 4 };
export const laterStatus = (a, b) => ((RANK[b] ?? -1) > (RANK[a] ?? -1) ? b : a);

// Profile photo, or initials when there is none or it does not load.
export function Avatar({ person, size = 40, status = false, onClick }) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size };
  const inner = person?.support ? (
    <div className="flex h-full w-full items-center justify-center rounded-full bg-[#00566c] text-white"><Icon name="headset" size={size * 0.5} /></div>
  ) : person?.avatar && !broken ? (
    <img src={person.avatar} alt={`${person.name || "User"}`} onError={() => setBroken(true)} className="h-full w-full rounded-full bg-slate-200 object-cover" />
  ) : (
    <div className="flex h-full w-full items-center justify-center rounded-full font-extrabold text-white" style={{ backgroundColor: colorFor(person?._id || person?.name), fontSize: Math.max(11, size * 0.38) }}>{initialsOf(person?.name)}</div>
  );
  const dot = Math.max(10, Math.round(size * 0.28));
  const Wrap = onClick ? "button" : "div";
  return (
    <Wrap type={onClick ? "button" : undefined} onClick={onClick} className="relative shrink-0" style={style} aria-label={onClick ? `View ${person?.name || "profile"} photo` : undefined}>
      {inner}
      {status && person?.online ? <span className="absolute bottom-0 right-0 rounded-full border-2 border-white bg-green-500" style={{ width: dot, height: dot }} title="Online" /> : null}
    </Wrap>
  );
}

export function TypingDots({ small, className = "" }) {
  return <span className={`dr-typing ${small ? "sm" : ""} ${className}`} aria-label="typing"><span /><span /><span /></span>;
}

// One grey tick = sent, two grey = delivered, two green = read, clock = sending, red = not sent.
export function Ticks({ status, size = 16 }) {
  if (status === "pending") {
    return <svg width={size - 3} height={size - 3} viewBox="0 0 24 24" fill="none" stroke={CHAT.tick} strokeWidth="2" aria-label="Sending"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
  }
  if (status === "failed") {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill={CHAT.failed} aria-label="Not sent"><circle cx="12" cy="12" r="10" /><path d="M12 7v6M12 16.5v.5" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" /></svg>;
  }
  if (status === "sent") {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={CHAT.tick} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-label="Sent"><path d="m4.5 12.5 4.5 4.5 10-10" /></svg>;
  }
  if (status === "delivered" || status === "read") {
    const c = status === "read" ? CHAT.read : CHAT.tick;
    return <svg width={size + 3} height={size} viewBox="0 0 28 24" fill="none" stroke={c} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-label={status === "read" ? "Read" : "Delivered"}><path d="m2 12.5 4.5 4.5 10-10" /><path d="m11 17 10-10" /><path d="m9.5 15.5 1.5 1.5" /></svg>;
  }
  return null;
}

export const EMOJIS = ["😀", "😂", "😊", "😍", "🙏", "👍", "👋", "👌", "🙌", "👏", "🚗", "🚕", "📍", "⏰", "✅", "❌", "❤️", "🔥", "😢", "😅", "🤝", "📞", "🛑", "🎉"];
