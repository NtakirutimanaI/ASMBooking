// Web versions of the app's admin charts (mobile/src/components/charts/Charts.js): rings, a trend
// line, donuts and hour columns. Same rules: thin marks, rounded data ends on a zero baseline,
// recessive grid, 2px surface gaps, legends with values, hover to read every mark.
// Multi-series colours are the validated categorical palette in fixed order; status colours are labelled.
import React, { useState } from "react";

const dark = () => document.documentElement.classList.contains("dark");
const palette = () => (dark()
  ? { series: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23"], surface: "#1B2428", grid: "#2A3439", track: "#2A3439", teal: "#4FB3C8", muted: "#9AA8AE" }
  : { series: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17"], surface: "#FFFFFF", grid: "#E6EAEC", track: "#E6EEF1", teal: "#00566C", muted: "#6B777D" });
export const seriesColor = (i) => palette().series[i % 6];
export const STATUS_COLORS = { good: "#0aac23", info: "#257de0", warning: "#fbb315", critical: "#dc3c3d" };
const pct = (v, t) => (t ? `${Math.round((v / t) * 100)}%` : "0%");
const short = (n) => { const v = Number(n || 0); return v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${Math.round(v / 1e3)}k` : v.toLocaleString(); };

export function Ring({ value, label, detail, color }) {
  const p = palette();
  const v = Math.max(0, Math.min(1, Number(value) || 0));
  const r = 30, c = 2 * Math.PI * r;
  return (
    <div className="dr-reveal flex flex-col items-center text-center">
      <div className="relative h-[76px] w-[76px]">
        <svg viewBox="0 0 76 76" className="h-full w-full -rotate-90">
          <circle cx="38" cy="38" r={r} fill="none" stroke={p.track} strokeWidth="8" />
          {v > 0 ? <circle className="dr-draw" style={{ "--dr-len": c * v }} cx="38" cy="38" r={r} fill="none" stroke={color || p.teal} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} /> : null}
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-sm font-black text-slate-900">{Math.round(v * 100)}%</span>
      </div>
      <span className="mt-1 text-xs font-bold text-slate-800">{label}</span>
      {detail ? <span className="text-[11px] text-slate-500">{detail}</span> : null}
    </div>
  );
}

// data: [{ label, value, color }]
export function Donut({ data, format = (v) => Number(v).toLocaleString(), centerLabel = "Total" }) {
  const p = palette();
  const [on, setOn] = useState(-1);
  const total = data.reduce((n, d) => n + d.value, 0);
  const R = 70, W = 24, inner = R - W;
  let a = -Math.PI / 2;
  const pt = (rad, ang) => `${R + rad * Math.cos(ang)},${R + rad * Math.sin(ang)}`;
  const sel = data[on];
  return (
    <div className="dr-reveal flex flex-wrap items-center gap-5">
      <div className="relative h-[140px] w-[140px] shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full"><g className="dr-pop">
          {!total ? <circle cx="70" cy="70" r={R - W / 2} fill="none" stroke={p.track} strokeWidth={W} /> : data.map((d, i) => {
            const sweep = (d.value / total) * Math.PI * 2; const a0 = a, a1 = a + sweep; a = a1;
            if (!d.value) return null;
            if (sweep > Math.PI * 2 - 0.0001) return <circle key={i} cx="70" cy="70" r={R - W / 2} fill="none" stroke={d.color} strokeWidth={W} onMouseEnter={() => setOn(i)} onMouseLeave={() => setOn(-1)} />;
            const big = sweep > Math.PI ? 1 : 0;
            return <path key={i} d={`M${pt(R, a0)} A${R},${R} 0 ${big} 1 ${pt(R, a1)} L${pt(inner, a1)} A${inner},${inner} 0 ${big} 0 ${pt(inner, a0)} Z`} fill={d.color} stroke={p.surface} strokeWidth="2" opacity={on < 0 || on === i ? 1 : 0.35} onMouseEnter={() => setOn(i)} onMouseLeave={() => setOn(-1)} style={{ cursor: "pointer" }} />;
          })}
        </g></svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-7 text-center">
          <span className="text-base font-black text-slate-900">{format(sel ? sel.value : total)}</span>
          <span className="text-[11px] text-slate-500">{sel ? `${sel.label} · ${pct(sel.value, total)}` : centerLabel}</span>
        </div>
      </div>
      <ul className="min-w-[170px] flex-1 space-y-0.5">
        {data.map((d, i) => (
          <li key={d.label} onMouseEnter={() => setOn(i)} onMouseLeave={() => setOn(-1)} className={`flex items-center gap-2 rounded px-2 py-1 text-sm ${on === i ? "bg-[#E0F0F4]" : ""}`}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: d.color }} />
            <span className="flex-1 truncate text-slate-800">{d.label}</span>
            <span className="font-extrabold text-slate-900">{format(d.value)}</span>
            <span className="w-10 text-right text-xs text-slate-500">{pct(d.value, total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// labels: x labels; series: [{ name, values, color }]. Hover places a crosshair.
export function Lines({ labels, series, height = 180 }) {
  const p = palette();
  const [on, setOn] = useState(-1);
  const W = 640, left = 34, right = 8, top = 8, bottom = 22, plotW = W - left - right, plotH = height - top - bottom;
  const n = labels.length;
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const x = (i) => left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v) => top + plotH - (v / max) * plotH;
  const every = Math.ceil(n / 8);
  return (
    <div>
      <div className="mb-1 h-5 text-xs font-bold text-[#00566C]">{on >= 0 ? `${labels[on]}: ${series.map((s) => `${s.values[on]} ${s.name.toLowerCase()}`).join(" · ")}` : "Hover the chart to read a day."}</div>
      <svg viewBox={`0 0 ${W} ${height}`} className="dr-reveal w-full" onMouseLeave={() => setOn(-1)}>
        {[0, 0.5, 1].map((f) => <line key={f} x1={left} x2={W - right} y1={top + plotH * (1 - f)} y2={top + plotH * (1 - f)} stroke={p.grid} />)}
        <text x={left - 6} y={top + 4} textAnchor="end" fontSize="10" fill={p.muted}>{short(max)}</text>
        <text x={left - 6} y={top + plotH + 4} textAnchor="end" fontSize="10" fill={p.muted}>0</text>
        {on >= 0 ? <line x1={x(on)} x2={x(on)} y1={top} y2={top + plotH} stroke={p.muted} strokeDasharray="3 3" /> : null}
        {series.map((s) => <path key={`${s.name}-${s.values.join(",")}`} className="dr-line" pathLength="1" d={s.values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ")} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
        {on >= 0 ? series.map((s) => <circle key={s.name} cx={x(on)} cy={y(s.values[on])} r="4" fill={s.color} stroke={p.surface} strokeWidth="2" />) : null}
        {labels.map((l, i) => (i % every === 0 || i === n - 1 ? <text key={i} x={x(i)} y={height - 6} textAnchor="middle" fontSize="10" fill={p.muted}>{l}</text> : null))}
        {labels.map((_, i) => <rect key={i} x={x(i) - plotW / Math.max(n - 1, 1) / 2} y={0} width={plotW / Math.max(n - 1, 1)} height={height} fill="transparent" onMouseEnter={() => setOn(i)} />)}
      </svg>
      <div className="mt-1 flex flex-wrap gap-4">
        {series.map((s) => <span key={s.name} className="flex items-center gap-1.5 text-xs text-slate-700"><span className="h-[3px] w-3.5 rounded" style={{ background: s.color }} />{s.name}</span>)}
      </div>
    </div>
  );
}

// 24 columns: bookings by hour of day.
export function HourColumns({ hours }) {
  const p = palette();
  const [on, setOn] = useState(-1);
  const W = 640, H = 140, left = 26, top = 6, bottom = 20, plotW = W - left, plotH = H - top - bottom;
  const max = Math.max(1, ...hours);
  const slot = plotW / 24, bw = Math.min(slot - 3, 20);
  const hh = (h) => `${String(h).padStart(2, "0")}:00`;
  return (
    <div>
      <div className="mb-1 h-5 text-xs font-bold text-[#00566C]">{on >= 0 ? `${hh(on)}–${hh((on + 1) % 24)}: ${hours[on]} booking${hours[on] === 1 ? "" : "s"}` : "Hover a bar to read it."}</div>
      <svg viewBox={`0 0 ${W} ${H}`} className="dr-reveal w-full" onMouseLeave={() => setOn(-1)}>
        <line x1={left} x2={W} y1={top} y2={top} stroke={p.grid} />
        <text x={left - 5} y={top + 4} textAnchor="end" fontSize="10" fill={p.muted}>{max}</text>
        {hours.map((v, h) => {
          const bh = (v / max) * plotH, x0 = left + h * slot + (slot - bw) / 2, y0 = top + plotH - bh, r = Math.min(4, bw / 2, bh);
          return (
            <g key={h} onMouseEnter={() => setOn(h)}>
              {bh > 0 ? <path className="dr-grow-y" style={{ animationDelay: `${h * 18}ms` }} d={`M${x0},${top + plotH} L${x0},${y0 + r} Q${x0},${y0} ${x0 + r},${y0} L${x0 + bw - r},${y0} Q${x0 + bw},${y0} ${x0 + bw},${y0 + r} L${x0 + bw},${top + plotH} Z`} fill={p.teal} opacity={on < 0 || on === h ? 1 : 0.35} /> : null}
              <rect x={left + h * slot} y={0} width={slot} height={H} fill="transparent" />
              {h % 3 === 0 ? <text x={left + h * slot + slot / 2} y={H - 5} textAnchor="middle" fontSize="10" fill={p.muted}>{h}h</text> : null}
            </g>
          );
        })}
        <line x1={left} x2={W} y1={top + plotH} y2={top + plotH} stroke={p.muted} />
      </svg>
    </div>
  );
}
