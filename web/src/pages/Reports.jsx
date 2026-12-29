// Reports: trips and revenue for a chosen period, in the app's look (summary band,
// grey section titles, brand teal bars). Each chart shows one measure; hover a bar for details.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getRides, getUsers, getStats } from "../api";
import { Card, Empty, Loading, StatCard } from "../components/ui";
import Icon from "../components/Icon";
import { ReportDownloads } from "./Billing";
import { Ring, Donut, Lines, HourColumns, seriesColor, STATUS_COLORS } from "../components/charts";

const PERIODS = [
  { key: 7, label: "7 days" },
  { key: 14, label: "14 days" },
  { key: 30, label: "30 days" },
  { key: 0, label: "All time" },
];
const METHOD = { mtn_momo: "MTN MoMo", airtel_money: "Airtel Money", cash: "Cash", wallet: "Wallet" };
const num = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const rwf = (n) => `${num(n)} RWF`;
const dayStart = (d, back) => { const x = new Date(d); x.setDate(x.getDate() - back); x.setHours(0, 0, 0, 0); return x; };
const ACTIVE = ["assigned", "time_proposed", "accepted", "arrived", "picked_up", "in_progress"];
const fare = (list) => list.reduce((s, r) => s + Number(r.fare || 0), 0);

// Counts and revenue grouped by a label, largest first; the rest folds into "Other".
const rank = (list, keyOf, limit = 6) => {
  const m = new Map();
  list.forEach((r) => {
    const k = keyOf(r) || "Unknown";
    const v = m.get(k) || { label: k, count: 0, revenue: 0 };
    v.count += 1; v.revenue += Number(r.fare || 0);
    m.set(k, v);
  });
  const all = [...m.values()].sort((a, b) => b.count - a.count);
  if (all.length <= limit) return all;
  const rest = all.slice(limit - 1);
  return [...all.slice(0, limit - 1), { label: `Other (${rest.length})`, count: rest.reduce((s, x) => s + x.count, 0), revenue: rest.reduce((s, x) => s + x.revenue, 0) }];
};

// Reports: download any report as PDF or Excel, with filters. The charts are on Home (Performance).
export default function Reports() {
  return <ReportDownloads />;
}

// Home > Performance: every chart for a chosen period (the mobile app's Home charts).
export function Performance() {
  const [rides, setRides] = useState([]);
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState(14);
  const [measure, setMeasure] = useState("count"); // daily chart: bookings or revenue
  const [asTable, setAsTable] = useState(false);

  const load = useCallback(async () => {
    try {
      setError("");
      const [r, u, st] = await Promise.all([getRides(), getUsers(), getStats().catch(() => ({ data: {} }))]);
      setRides(r.data || []);
      setStats(st.data || {});
      setUsers(u.data || []);
    } catch (e) { setError(e.message || "Could not load reports"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const a = useMemo(() => {
    const now = new Date();
    const from = period ? dayStart(now, period - 1) : null;
    const inPeriod = from ? rides.filter((r) => new Date(r.createdAt) >= from) : rides;
    const completed = inPeriod.filter((r) => r.status === "completed");
    const cancelled = inPeriod.filter((r) => r.status === "cancelled");
    // Daily columns: the chosen period, or the last 30 days for "All time".
    const days = period || 30;
    const daily = [];
    for (let i = days - 1; i >= 0; i--) {
      const start = dayStart(now, i);
      const end = new Date(start); end.setDate(end.getDate() + 1);
      const list = rides.filter((r) => { const t = new Date(r.createdAt); return t >= start && t < end; });
      const done = list.filter((r) => r.status === "completed");
      daily.push({ label: start.toLocaleDateString(undefined, { month: "short", day: "numeric" }), count: list.length, completed: done.length, cancelled: list.filter((r) => r.status === "cancelled").length, revenue: fare(done) });
    }
    return {
      total: inPeriod.length,
      completed: completed.length,
      revenue: fare(completed),
      avgFare: completed.length ? fare(completed) / completed.length : 0,
      cancelRate: inPeriod.length ? Math.round((cancelled.length / inPeriod.length) * 100) : 0,
      completionRate: inPeriod.length ? Math.round((completed.length / inPeriod.length) * 100) : 0,
      cancelled: cancelled.length,
      daily,
      active: inPeriod.filter((r) => ACTIVE.includes(r.status)).length,
      waiting: inPeriod.filter((r) => !ACTIVE.includes(r.status) && r.status !== "completed" && r.status !== "cancelled").length,
      paid: completed.filter((r) => r.paymentStatus === "paid").length,
      hours: inPeriod.reduce((h, r) => { h[new Date(r.createdAt).getHours()] += 1; return h; }, Array(24).fill(0)),
      drivers: rank(completed, (r) => r.driver?.name, 6).sort((x, y) => y.revenue - x.revenue),
      destinations: rank(completed, (r) => r.dropoff?.address),
      pickups: rank(completed, (r) => r.pickup?.address),
      methods: rank(completed, (r) => METHOD[r.paymentMethod || "cash"] || r.paymentMethod),
      categories: rank(completed, (r) => r.categorySnapshot?.name || r.vehicleCategory?.name || "Category not recorded"),
      passengers: users.filter((u) => u.role === "passenger").length,
      drivers: users.filter((u) => u.role === "driver").length,
    };
  }, [rides, users, period]);

  if (loading && !rides.length) return <Loading />;
  const periodLabel = PERIODS.find((p) => p.key === period)?.label.toLowerCase();

  return (
    <div className="space-y-3">
      {/* Period, as the app's tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded bg-white p-1 shadow-sm" role="tablist">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" role="tab" aria-selected={period === p.key} onClick={() => setPeriod(p.key)}
              className={`rounded px-3 py-1.5 text-sm ${period === p.key ? "bg-[#00566C] font-bold text-white" : "border border-[#00566C] text-[#00566C] hover:bg-[#E0F0F4]"}`}>
              {p.label}
            </button>
          ))}
        </div>
        <button type="button" onClick={load} className="ml-auto inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-sm font-bold text-[#00566C] hover:bg-[#E0F0F4]">
          <Icon name="refresh" size={16} /> Refresh
        </button>
      </div>
      {error ? <div className="rounded bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</div> : null}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatCard label="Revenue" value={rwf(a.revenue)} icon="coins" tone="amber" compact />
        <StatCard label={`Completed of ${num(a.total)} trips`} value={num(a.completed)} icon="checkCircle" tone="green" compact />
        <StatCard label="Average fare" value={rwf(a.avgFare)} icon="tag" compact />
        <StatCard label="Cancellation rate" value={`${a.cancelRate}%`} icon="xCircle" tone="red" compact />
      </div>

      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto">{measure === "count" ? "Bookings" : "Revenue (completed)"} per day · {period ? periodLabel : "last 30 days"}</h2>
          <Toggle value={measure} onChange={setMeasure} options={[["count", "Bookings"], ["revenue", "Revenue"]]} />
          <button type="button" onClick={() => setAsTable(!asTable)} className="rounded px-2 py-1 text-xs font-bold text-[#00566C] hover:bg-[#E0F0F4]">{asTable ? "Chart" : "Table"}</button>
        </div>
        {asTable ? <DailyTable rows={a.daily} /> : <Columns rows={a.daily} measure={measure} />}
      </Card>

      <Card>
        <h2 className="mb-3">Key rates · {periodLabel}</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Ring label="Completed" value={a.completed / Math.max(a.completed + a.cancelled, 1)} detail={`${a.completed} of ${a.completed + a.cancelled}`} color={STATUS_COLORS.good} />
          <Ring label="Cancelled" value={a.cancelled / Math.max(a.completed + a.cancelled, 1)} detail={`${a.cancelled} of ${a.completed + a.cancelled}`} color={STATUS_COLORS.critical} />
          <Ring label="Drivers online" value={(stats.onlineDrivers || 0) / Math.max(stats.totalDrivers || 0, 1)} detail={`${stats.onlineDrivers || 0} of ${stats.totalDrivers || 0}`} />
          <Ring label="Trips paid" value={a.paid / Math.max(a.completed, 1)} detail={`${a.paid} of ${a.completed}`} />
        </div>
      </Card>

      <Card>
        <h2 className="mb-2">Trips over time · {period ? periodLabel : "last 30 days"}</h2>
        <Lines labels={a.daily.map((d) => d.label)} series={[
          { name: "Booked", values: a.daily.map((d) => d.count), color: seriesColor(0) },
          { name: "Completed", values: a.daily.map((d) => d.completed), color: seriesColor(1) },
          { name: "Cancelled", values: a.daily.map((d) => d.cancelled), color: seriesColor(2) },
        ]} />
      </Card>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card><h2 className="mb-3">Trips by status</h2><Donut centerLabel="Trips" data={[
          { label: "Completed", value: a.completed, color: STATUS_COLORS.good },
          { label: "In progress", value: a.active, color: STATUS_COLORS.info },
          { label: "Waiting", value: a.waiting, color: STATUS_COLORS.warning },
          { label: "Cancelled", value: a.cancelled, color: STATUS_COLORS.critical },
        ]} /></Card>
        <Card><h2 className="mb-3">Revenue by payment method</h2>{a.methods.length ? <Donut centerLabel="RWF" format={(v) => Number(v).toLocaleString()} data={a.methods.map((m, i) => ({ label: m.label, value: m.revenue, color: seriesColor(i) }))} /> : <Empty icon="chart">No completed trips in this period.</Empty>}</Card>
      </div>

      <Card><h2 className="mb-2">Busiest hours · {periodLabel}</h2><HourColumns hours={a.hours} /></Card>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card><h2 className="mb-3">Top drivers</h2><Ranking rows={a.drivers} money /></Card>
        <Card><h2 className="mb-3">Top destinations</h2><Ranking rows={a.destinations} /></Card>
        <Card><h2 className="mb-3">Top pickups</h2><Ranking rows={a.pickups} /></Card>
        <Card><h2 className="mb-3">Vehicle categories</h2><Ranking rows={a.categories} money /></Card>
      </div>

      <Card>
        <h2 className="mb-3">Platform</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Figure icon="users" label="Passengers" value={num(a.passengers)} />
          <Figure icon="steering" label="Drivers" value={num(a.drivers)} />
          <Figure icon="checkCircle" label={`Completion rate · ${periodLabel}`} value={`${a.completionRate}%`} />
          <Figure icon="xCircle" label={`Cancelled · ${periodLabel}`} value={num(a.cancelled)} />
        </div>
      </Card>
    </div>
  );
}

function Toggle({ value, onChange, options }) {
  return (
    <div className="flex overflow-hidden rounded border border-[#00566C]">
      {options.map(([k, label]) => (
        <button key={k} type="button" onClick={() => onChange(k)} aria-pressed={value === k}
          className={`px-2.5 py-1 text-xs font-bold ${value === k ? "bg-[#00566C] text-white" : "text-[#00566C] hover:bg-[#E0F0F4]"}`}>{label}</button>
      ))}
    </div>
  );
}

// Daily columns from a zero baseline; the hovered day shows its bookings, completed trips and revenue.
function Columns({ rows, measure }) {
  const [hover, setHover] = useState(-1);
  const max = Math.max(0, ...rows.map((r) => r[measure]));
  if (!max) return <Empty icon="chart">No {measure === "count" ? "bookings" : "revenue"} in this period.</Empty>;
  const step = Math.ceil(rows.length / 7); // about 7 date labels
  const h = rows[hover];
  return (
    <div className="relative">
      <div className="mb-1 flex justify-between text-[11px] text-slate-400"><span>{measure === "count" ? num(max) : rwf(max)}</span></div>
      <div key={measure} className="dr-reveal flex h-44 items-end gap-[2px] border-b border-slate-200" onMouseLeave={() => setHover(-1)}>
        {rows.map((r, i) => (
          <div key={r.label} className="flex h-full flex-1 cursor-default items-end" onMouseEnter={() => setHover(i)}>
            <div className={`dr-bar dr-grow-y w-full rounded-t ${hover === i ? "opacity-100" : hover >= 0 ? "opacity-50" : ""}`}
              style={{ height: `${r[measure] ? Math.max(2, (r[measure] / max) * 100) : 0}%`, animationDelay: `${i * 12}ms` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] text-[10px] text-slate-400">
        {rows.map((r, i) => <span key={r.label} className="flex-1 truncate text-center">{i % step === 0 || i === rows.length - 1 ? r.label : ""}</span>)}
      </div>
      {h ? (
        <div className="pointer-events-none absolute top-0 z-10 min-w-[140px] -translate-x-1/2 rounded bg-[#003D50] px-3 py-2 text-xs text-white shadow-lg"
          style={{ left: `${((hover + 0.5) / rows.length) * 100}%` }}>
          <p className="font-bold">{h.label}</p>
          <p>{num(h.count)} bookings · {num(h.completed)} completed</p>
          <p className="font-bold text-[#EBBD3D]">{rwf(h.revenue)}</p>
        </div>
      ) : null}
    </div>
  );
}

function DailyTable({ rows }) {
  return (
    <div className="max-h-72 overflow-auto">
      <table className="w-full text-sm">
        <thead><tr className="text-left"><th className="py-2">Day</th><th className="py-2 text-right">Bookings</th><th className="py-2 text-right">Completed</th><th className="py-2 text-right">Revenue</th></tr></thead>
        <tbody>
          {[...rows].reverse().map((r) => (
            <tr key={r.label} className="border-t border-slate-100"><td className="py-1.5">{r.label}</td><td className="py-1.5 text-right">{num(r.count)}</td><td className="py-1.5 text-right">{num(r.completed)}</td><td className="py-1.5 text-right">{rwf(r.revenue)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Horizontal bars, largest first, with the trip count (and revenue) in text beside each.
function Ranking({ rows, money }) {
  if (!rows.length) return <Empty icon="chart">No completed trips in this period.</Empty>;
  const max = Math.max(...rows.map((r) => r.count));
  const total = rows.reduce((s, r) => s + r.count, 0);
  return (
    <div className="space-y-2.5">
      {rows.map((r) => (
        <div key={r.label} title={`${r.label}: ${num(r.count)} trips · ${rwf(r.revenue)}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
            <span className="truncate font-semibold text-slate-700">{r.label}</span>
            <span className="shrink-0 text-slate-500">
              <b className="text-slate-900">{num(r.count)}</b> · {Math.round((r.count / total) * 100)}%{money ? ` · ${rwf(r.revenue)}` : ""}
            </span>
          </div>
          <div className="dr-reveal h-2 w-full rounded-full bg-slate-100"><div className="dr-bar dr-grow-x h-full rounded-full" style={{ width: `${Math.max(2, (r.count / max) * 100)}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

function Figure({ icon, label, value }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E0F0F4] text-[#00566C]"><Icon name={icon} size={18} /></span>
      <div className="min-w-0"><p className="text-lg font-black leading-tight text-slate-900">{value}</p><p className="truncate text-xs text-slate-500">{label}</p></div>
    </div>
  );
}
