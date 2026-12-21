import React from "react";
import Icon from "./Icon";

export function Card({ children, style, className }) {
  return <div className={`card ${className || ""}`} style={style}>{children}</div>;
}

// Statistic tile: label and figure on the left, the icon in a tinted square on the right.
// Tones share one restrained palette so tiles read as a set.
const TILE = {
  primary: { bar: "border-t-[#00566C]", icon: "bg-[#00566C]/10 text-[#00566C]" },
  green: { bar: "border-t-emerald-500", icon: "bg-emerald-50 text-emerald-600" },
  amber: { bar: "border-t-amber-500", icon: "bg-amber-50 text-amber-600" },
  red: { bar: "border-t-red-500", icon: "bg-red-50 text-red-600" },
  blue: { bar: "border-t-sky-500", icon: "bg-sky-50 text-sky-600" },
};

export function StatCard({ label, value, icon, tone, hint }) {
  const t = TILE[tone] || TILE.primary;
  return (
    <div className={`card border-t-4 ${t.bar}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-1 break-words text-xl font-extrabold leading-tight text-slate-900 sm:text-2xl">{value}</p>
          {hint ? <p className="mt-1 text-xs text-slate-400">{hint}</p> : null}
        </div>
        {icon ? (
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${t.icon}`}>
            <Icon name={icon} size={22} />
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function Badge({ tone = "slate", dot, children }) {
  const tones = {
    slate: "bg-slate-100 text-slate-700",
    green: "bg-emerald-100 text-emerald-700",
    red: "bg-red-100 text-red-700",
    amber: "bg-amber-100 text-amber-700",
    blue: "bg-sky-100 text-sky-700",
    purple: "bg-purple-100 text-purple-700",
  };
  const dots = { slate: "bg-slate-400", green: "bg-emerald-500", red: "bg-red-500", amber: "bg-amber-500", blue: "bg-sky-500", purple: "bg-purple-500" };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${tones[tone] || tones.slate}`}>
      {dot ? <span className={`h-1.5 w-1.5 rounded-full ${dots[tone] || dots.slate}`} /> : null}
      {children}
    </span>
  );
}

export function Button({ children, onClick, variant = "primary", className = "", type = "button", icon, disabled, title, size = "md" }) {
  const variants = {
    primary: "bg-[#00566C] hover:bg-[#003d50] text-white",
    secondary: "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50",
    danger: "bg-red-600 hover:bg-red-700 text-white",
    ghost: "bg-transparent text-slate-600 hover:bg-slate-100",
  };
  return (
    // size "sm" is for actions inside table rows.
    <button type={type} onClick={onClick} disabled={disabled} title={title} className={`inline-flex items-center justify-center whitespace-nowrap rounded-lg font-semibold disabled:opacity-50 ${size === "sm" ? "gap-1 px-2 py-1 text-xs" : "gap-1.5 px-3 py-2 text-sm"} ${variants[variant] || variants.primary} ${className}`}>
      {icon ? <Icon name={icon} size={size === "sm" ? 14 : 16} /> : null}
      {children}
    </button>
  );
}

export function Input({ label, icon, className = "", ...props }) {
  return (
    <label className={`block ${className}`}>
      {label ? <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span> : null}
      <span className="relative block">
        {icon ? <Icon name={icon} size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /> : null}
        <input {...props} className={`w-full rounded-lg border border-slate-300 py-2 pr-3 text-sm outline-none focus:border-[#00566C] focus:ring-1 focus:ring-[#00566C] ${icon ? "pl-9" : "pl-3"}`} />
      </span>
    </label>
  );
}

export function Textarea({ label, ...props }) {
  return (
    <label className="block">
      {label ? <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span> : null}
      <textarea {...props} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#00566C]" />
    </label>
  );
}

export function Select({ label, children, ...props }) {
  return (
    <label className="block">
      {label ? <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span> : null}
      <select {...props} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#00566C]">{children}</select>
    </label>
  );
}

export function Empty({ children, icon = "inbox" }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-slate-400">
      <Icon name={icon} size={28} strokeWidth={1.5} className="text-slate-300" />
      {children}
    </div>
  );
}

export function Loading() {
  return <div className="py-16 text-center text-sm text-slate-500">Loading…</div>;
}
