import React, { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import { PageIcon } from "./PageWelcome";
import { motionOn } from "../motion";

export function Card({ children, style, className }) {
  return <div className={`card ${className || ""}`} style={style}>{children}</div>;
}

// A figure that counts up to its value when animations are on ("1,250 RWF", "3 / 5", "★ 4.8" keep
// their words; only the first number moves). Later changes count from the old value to the new one.
export function CountUp({ value, ms = 900 }) {
  const text = value == null ? "" : String(value);
  const m = /^([^0-9-]*)(-?[\d,]*\.?\d+)(.*)$/.exec(text);
  const target = m ? Number(m[2].replace(/,/g, "")) : NaN;
  const decimals = m && m[2].includes(".") ? m[2].split(".")[1].length : 0;
  const grouped = m ? m[2].includes(",") || Math.abs(target) >= 1000 : false;
  const ref = useRef(null);
  const from = useRef(0);
  const [visible, setVisible] = useState(false);
  const [shown, setShown] = useState(() => (motionOn() && Number.isFinite(target) ? 0 : target));
  // Counts when it scrolls into view; leaving the screen resets it so it counts again on the way back.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") { setVisible(true); return undefined; }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) setVisible(true);
      else { setVisible(false); if (motionOn()) { from.current = 0; setShown(0); } }
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!Number.isFinite(target)) return undefined;
    if (!motionOn()) { setShown(target); from.current = target; return undefined; }
    if (!visible) return undefined;
    const start = performance.now(); const a = from.current; let raf;
    const step = (t) => {
      const k = Math.min(1, (t - start) / ms); const e = 1 - Math.pow(1 - k, 3);
      setShown(a + (target - a) * e);
      if (k < 1) raf = requestAnimationFrame(step); else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, visible]);
  if (!m || !Number.isFinite(target)) return text;
  const num = decimals ? Number(shown).toFixed(decimals) : Math.round(shown);
  return <span ref={ref}>{`${m[1]}${grouped ? Number(num).toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : num}${m[3]}`}</span>;
}

// Statistic tile, like the app's summary band: dark brand colour, figure in the accent colour.
// tone only tints the icon so tiles still read as one band.
const ICON_TONE = {
  primary: "text-[#7FD3E6]", green: "text-emerald-300", amber: "text-[#EBBD3D]", red: "text-red-300", blue: "text-sky-300",
};

export function StatCard({ label, value, icon, tone, hint, compact = false, className = "" }) {
  const ic = ICON_TONE[tone] || ICON_TONE.primary;
  return (
    <div className={`dr-stat rounded-[10px] bg-[#003D50] text-white ${compact ? "px-2.5 py-1.5" : "px-3 py-2"} ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className={`break-words font-black leading-tight text-[#EBBD3D] ${compact ? "text-base" : "text-xl sm:text-2xl"}`}><CountUp value={value} /></p>
          <p className={`truncate text-[#C9DCE2] ${compact ? "text-[11px]" : "mt-0.5 text-xs"}`}>{label}</p>
          {hint ? <p className="truncate text-[10px] text-white/45" title={hint}>{hint}</p> : null}
        </div>
        {icon ? (
          <span className={`flex shrink-0 items-center justify-center rounded-full bg-white/10 ${ic} ${compact ? "h-7 w-7" : "h-8 w-8"}`}>
            <Icon name={icon} size={compact ? 14 : 20} />
          </span>
        ) : null}
      </div>
    </div>
  );
}

// Status pill, same colours as the app (amber waiting, teal in hand, green done, red stopped).
export function Badge({ tone = "slate", dot, pulse, children }) {
  const tones = {
    slate: "bg-[#EEF1F2] text-[#4B575D]",
    green: "bg-[#DCFCE7] text-[#15803D]",
    red: "bg-[#FEE2E2] text-[#B91C1C]",
    amber: "bg-[#FEF3C7] text-[#B45309]",
    blue: "bg-[#E0F0F4] text-[#00566C]",
    purple: "bg-[#003D50] text-[#EBBD3D]",
  };
  const dots = { slate: "bg-[#7A868C]", green: "bg-[#15803D]", red: "bg-[#B91C1C]", amber: "bg-[#B45309]", blue: "bg-[#00566C]", purple: "bg-[#EBBD3D]" };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-[9px] px-2 py-0.5 text-[11.5px] font-extrabold ${tones[tone] || tones.slate}`}>
      {dot ? <span className={`h-1.5 w-1.5 rounded-full ${dots[tone] || dots.slate} ${pulse ? "dr-live-dot" : ""}`} /> : null}
      {children}
    </span>
  );
}

export function Button({ children, onClick, variant = "primary", className = "", type = "button", icon, disabled, title, size = "md" }) {
  const variants = {
    primary: "bg-[#00566C] hover:bg-[#003d50] text-white",
    secondary: "bg-white border-[1.5px] border-[#00566C] text-[#00566C] hover:bg-[#E0F0F4]",
    danger: "bg-red-600 hover:bg-red-700 text-white",
    ghost: "bg-transparent text-slate-600 hover:bg-slate-100",
  };
  return (
    // size "sm" is for actions inside table rows.
    <button type={type} onClick={onClick} disabled={disabled} title={title} className={`inline-flex items-center justify-center whitespace-nowrap rounded font-bold disabled:opacity-50 ${size === "sm" ? "gap-1 px-2 py-1 text-xs" : "gap-1.5 px-3 py-2 text-sm"} ${variants[variant] || variants.primary} ${className}`}>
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
    <div className="flex flex-col items-center gap-3 py-10 text-center text-sm text-[#7A868C]">
      {/* Same design as the page icons (PageWelcome.jsx); still when animations are off. */}
      <PageIcon icon={icon} medium />
      {children}
    </div>
  );
}

export function Loading() {
  return <div className="py-16 text-center text-sm text-slate-500">Loading…</div>;
}

// Dialog: bottom sheet on phones, centred window on larger screens. Esc or a click outside closes it.
export function Modal({ title, subtitle, onClose, children, wide, size, footer }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:px-4 sm:pb-4 sm:pt-[4.5rem]" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`flex max-h-[94vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:max-h-[calc(100vh-5.5rem)] sm:rounded-2xl ${size === "md" ? "sm:max-w-4xl" : wide ? "sm:max-w-5xl" : "sm:max-w-2xl"}`}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-extrabold text-slate-900">{title}</h2>
            {subtitle ? <p className="text-xs text-slate-500">{subtitle}</p> : null}
          </div>
          <button className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

// Pagination ----------------------------------------------------------------
export const PAGE_SIZES = [5, 10, 15, 20];

// usePaged(list, { size, resetKey }): one page of `list`. Goes back to page 1 when
// resetKey changes (filters, search, tabs) and never points past the last page.
export function usePaged(list, { size = 5, resetKey } = {}) {
  const items = Array.isArray(list) ? list : [];
  const [pageSize, setPageSize] = useState(size);
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [resetKey, pageSize]);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, pages);
  const rows = useMemo(() => items.slice((current - 1) * pageSize, current * pageSize), [items, current, pageSize]);
  return { rows, page: current, pages, pageSize, setPage, setPageSize, total: items.length };
}

// Pager: rows-per-page (5/10/15/20), "x–y of n" and previous / next. Hidden when the list is empty.
export function Pager({ paged, className = "", label = "rows" }) {
  if (!paged || !paged.total) return null;
  const { page, pages, pageSize, setPage, setPageSize, total } = paged;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const btn = "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 pt-3 text-xs text-slate-500 ${className}`} data-testid="pager">
      <label className="flex items-center gap-2">
        <span>Rows per page</span>
        <select aria-label="Rows per page" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 outline-none focus:border-[#00566C]">
          {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <div className="flex items-center gap-2">
        <span aria-live="polite">{from}–{to} of {total} {label}</span>
        <button type="button" className={btn} onClick={() => setPage(page - 1)} disabled={page <= 1} aria-label="Previous page"><Icon name="chevronLeft" size={16} /></button>
        <span className="min-w-[3.5rem] text-center font-semibold text-slate-700">{page} / {pages}</span>
        <button type="button" className={btn} onClick={() => setPage(page + 1)} disabled={page >= pages} aria-label="Next page"><Icon name="chevronRight" size={16} /></button>
      </div>
    </div>
  );
}
