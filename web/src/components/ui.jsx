import React from "react";

export function Card({ children, style, className }) {
  return <div className={`card ${className || ""}`} style={style}>{children}</div>;
}

export function StatCard({ label, value, icon, tone, hint }) {
  const tones = {
    primary: "border-t-[#00566C]",
    green: "border-t-emerald-500",
    amber: "border-t-amber-500",
    red: "border-t-red-500",
    blue: "border-t-sky-500",
  };
  return (
    <div className={`card border-t-4 ${tones[tone] || tones.primary}`}>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">{value}</p>
          {hint ? <p className="mt-1 text-xs text-slate-400">{hint}</p> : null}
        </div>
        {icon ? <span className="text-3xl opacity-80">{icon}</span> : null}
      </div>
    </div>
  );
}

export function Badge({ tone = "slate", children }) {
  const tones = {
    slate: "bg-slate-100 text-slate-700",
    green: "bg-emerald-100 text-emerald-700",
    red: "bg-red-100 text-red-700",
    amber: "bg-amber-100 text-amber-700",
    blue: "bg-sky-100 text-sky-700",
    purple: "bg-purple-100 text-purple-700",
  };
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${tones[tone] || tones.slate}`}>{children}</span>;
}

export function Button({ children, onClick, variant = "primary", className = "", type = "button" }) {
  const variants = {
    primary: "bg-[#00566C] hover:bg-[#003d50] text-white",
    secondary: "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50",
    danger: "bg-red-600 hover:bg-red-700 text-white",
    ghost: "bg-transparent text-slate-600 hover:bg-slate-100",
  };
  return (
    <button type={type} onClick={onClick} className={`rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50 ${variants[variant] || variants.primary} ${className}`}>
      {children}
    </button>
  );
}

export function Input({ label, ...props }) {
  return (
    <label className="block">
      {label ? <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span> : null}
      <input {...props} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#00566C] focus:ring-1 focus:ring-[#00566C]" />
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

export function Empty({ children }) {
  return <div className="py-10 text-center text-sm text-slate-400">{children}</div>;
}

export function Loading() {
  return <div className="py-16 text-center text-sm text-slate-500">Loading…</div>;
}
