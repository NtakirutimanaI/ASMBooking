import React, { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../AuthContext";
import { getStats } from "../api";
import { Card, StatCard, Loading, Badge, CountUp, Empty } from "../components/ui";
import Icon from "../components/Icon";
import { Performance } from "./Reports";

const REFRESH = 15000;

// Home sections the admin can hide (saved in this browser only).
const HOME_SECTIONS = [
  { key: "figures", label: "Summary figures" },
  { key: "performance", label: "Performance" },
  { key: "ratings", label: "Driver ratings" },
  { key: "status", label: "System status" },
];
const HIDDEN_KEY = "dr_home_hidden";
const readHidden = () => { try { const v = JSON.parse(localStorage.getItem(HIDDEN_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };

function useHiddenSections() {
  const [hidden, setHidden] = useState(readHidden);
  const save = (next) => { setHidden(next); try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(next)); } catch { /* private mode */ } };
  return {
    hidden,
    shown: (k) => !hidden.includes(k),
    toggle: (k) => save(hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k]),
    showAll: () => save([]),
  };
}

function SectionsMenu({ sections }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const hiddenCount = sections.hidden.length;
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex items-center gap-1.5 rounded-lg border border-[#C9DCE2] bg-white px-3 py-1.5 text-sm font-bold text-[#00566C] hover:bg-[#E0F0F4]">
        <Icon name="eye" size={16} /> Sections{hiddenCount ? <span className="rounded-full bg-[#EBBD3D] px-1.5 text-[11px] font-black text-[#003D50]">{hiddenCount} hidden</span> : null}
        <Icon name={open ? "chevronUp" : "chevronDown"} size={14} />
      </button>
      {open ? (
        <div className="dr-pop-in absolute right-0 z-30 mt-1 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          <p className="px-2 pb-1 pt-1 text-[11px] font-extrabold uppercase tracking-wider text-[#7A868C]">Show on Home</p>
          {HOME_SECTIONS.map((x) => (
            <label key={x.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-[#F5F6F7]">
              <input type="checkbox" className="h-4 w-4 accent-[#00566C]" checked={sections.shown(x.key)} onChange={() => sections.toggle(x.key)} />
              {x.label}
            </label>
          ))}
          {hiddenCount ? <button type="button" onClick={sections.showAll} className="mt-1 w-full rounded-lg px-2 py-1.5 text-left text-sm font-bold text-[#00566C] hover:bg-[#E0F0F4]">Show all sections</button> : null}
        </div>
      ) : null}
    </div>
  );
}

function SectionHead({ title, onHide }) {
  return (
    <div className="flex items-center justify-between rounded bg-[#EBBD3D] px-3 py-0.5">
      <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#003D50]">{title}</h2>
      <button type="button" onClick={onHide} title={`Hide ${title.toLowerCase()}`} aria-label={`Hide ${title}`}
        className="flex items-center gap-1 rounded px-2 py-0 text-xs font-bold text-[#003D50] hover:bg-white/40">
        <Icon name="eyeOff" size={14} /> Hide
      </button>
    </div>
  );
}

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [synced, setSynced] = useState(null);
  const { user } = useAuth();
  const sections = useHiddenSections();

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await getStats();
      setData(res.data);
      setSynced(new Date());
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); const t = setInterval(load, REFRESH); return () => clearInterval(t); }, [load]);

  if (loading && !data) return <Loading />;
  if (error && !data) return <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</div>;
  if (!data) return <Loading />;

  const d = data;
  const stats = [
    { label: "Passengers", value: d.totalPassengers ?? 0, icon: "users", tone: "primary" },
    { label: "Drivers", value: d.totalDrivers ?? 0, icon: "steering", tone: "blue", hint: `${d.verifiedDrivers ?? 0} verified` },
    { label: "Pending applications", value: d.pendingApplications ?? 0, icon: "clock", tone: "amber" },
    { label: "Active drivers", value: d.activeDrivers ?? d.onlineDrivers ?? 0, icon: "car", tone: "green" },
    { label: "Total bookings", value: d.totalBookings ?? d.totalRides ?? 0, icon: "route", tone: "primary" },
    { label: "Active rides", value: d.activeRides ?? 0, icon: "activity", tone: "amber" },
    { label: "Completed rides", value: d.completedRides ?? 0, icon: "checkCircle", tone: "green" },
    { label: "Cancelled rides", value: d.cancelledRides ?? 0, icon: "xCircle", tone: "red" },
    { label: "Platform revenue", value: `${(d.totalRevenue ?? 0).toLocaleString()} RWF`, icon: "coins", tone: "green" },
    { label: "Driver earnings", value: `${(d.driverEarnings ?? 0).toLocaleString()} RWF`, icon: "banknote", tone: "blue" },
    { label: "Platform commissions", value: `${(d.platformCommissions ?? 0).toLocaleString()} RWF`, icon: "percent", tone: "amber" },
    { label: "Pending withdrawals", value: `${(d.pendingWithdrawals ?? 0).toLocaleString()} RWF`, icon: "landmark", tone: "red" },
    { label: "Complaints", value: d.complaints ?? 0, icon: "alert", tone: "red" },
    { label: "Online / offline drivers", value: `${d.onlineDrivers ?? 0} / ${d.offlineDrivers ?? 0}`, icon: "signal", tone: "primary" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Home</h1>
          <p className="text-sm text-slate-500">Real-time overview · last refreshed automatically</p>
        </div>
        <div className="flex items-center gap-2">
          <SectionsMenu sections={sections} />
          <Badge tone="green" dot pulse>Live</Badge>
        </div>
      </div>

      {/* 4 per row on wide screens (8 half-columns, each card spans 2); a short last row is centred. */}
      {sections.shown("figures") ? (
      <section className="space-y-2">
      <SectionHead title="Summary figures" onHide={() => sections.toggle("figures")} />
      <div className="dr-reveal dr-stagger grid grid-cols-2 gap-2 lg:grid-cols-8">
        {stats.map((s, i) => {
          const rest = stats.length % 4;
          const firstOfLastRow = rest && i === stats.length - rest;
          const start = !firstOfLastRow ? "" : rest === 1 ? "lg:col-start-4" : rest === 2 ? "lg:col-start-3" : "lg:col-start-2";
          return <StatCard key={s.label} {...s} compact className={`lg:col-span-2 ${start}`} />;
        })}
      </div>
      </section>
      ) : null}

      {sections.shown("performance") ? (
      <section className="space-y-3">
        <SectionHead title="Performance" onHide={() => sections.toggle("performance")} />
        <Performance />
      </section>
      ) : null}

      {sections.shown("ratings") ? (
      <section className="space-y-3">
        <SectionHead title="Driver ratings" onHide={() => sections.toggle("ratings")} />
        <DriverRatings r={d.ratings} />
      </section>
      ) : null}

      {sections.shown("status") ? (
      <section className="space-y-3">
      <SectionHead title="System status" onHide={() => sections.toggle("status")} />
      <Card>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
          <dt className="text-slate-500">API connection</dt><dd className={`font-semibold ${error ? "text-red-700" : "text-[#00566C]"}`}>{error ? "Disconnected" : "Connected"}</dd>
          <dt className="text-slate-500">Database</dt><dd className="font-semibold">{d.source === "database" ? "MongoDB" : d.source ? "Offline data file" : "Unknown"}</dd>
          <dt className="text-slate-500">Last sync</dt><dd className="font-semibold">{synced ? synced.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "-"}</dd>
          <dt className="text-slate-500">Admin account</dt><dd className="truncate font-semibold">{user?.email || "Administrator"}</dd>
        </dl>
      </Card>
      </section>
      ) : null}

      {sections.hidden.length === HOME_SECTIONS.length ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          All Home sections are hidden. <button type="button" onClick={sections.showAll} className="font-bold text-[#00566C] underline">Show all sections</button>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------- driver ratings
// What passengers think of the drivers (backend utils/ratingStats.js): rates, monthly average,
// stars given, praise and complaint tags, best drivers, drivers needing attention, latest ratings.
const TEAL = "#00566C";
const RED = "#B42318";
const one = (n) => (Number(n) ? Number(n).toFixed(1) : "--");
const starText = (n) => `${"★".repeat(n)}${"☆".repeat(5 - n)}`;

function Rate({ label, value, detail }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="text-2xl font-extrabold text-slate-900"><CountUp value={value} /></p>
      <p className="text-xs text-slate-500">{detail}</p>
    </div>
  );
}

// Horizontal bars, one colour; the value is written beside each bar, the tooltip repeats it.
function HBars({ rows, color = TEAL, format = (v) => v, empty = "No data yet." }) {
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value), 0) || 1;
  return (
    <ul className="dr-reveal space-y-2">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${format(r.value)}${r.note ? ` (${r.note})` : ""}`}>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="truncate font-semibold text-slate-700">{r.label}</span>
            <span className="shrink-0 text-xs font-bold text-slate-600">{format(r.value)}{r.note ? ` · ${r.note}` : ""}</span>
          </div>
          <div className="mt-1 h-2 rounded bg-[#EEF1F2]">
            <div className="dr-grow-x h-2 rounded" style={{ width: `${Math.max((r.value / max) * 100, r.value ? 2 : 0)}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

// Columns for the monthly average (0-5 stars). Hover a month to read it.
function MonthColumns({ months }) {
  const [on, setOn] = useState(-1);
  const m = on >= 0 ? months[on] : null;
  return (
    <div>
      <p className="mb-2 h-4 text-xs text-slate-600">{m ? `${m.long}: ★ ${one(m.average)} from ${m.count} rating${m.count === 1 ? "" : "s"}` : "Hover a month to read it."}</p>
      <div className="dr-reveal flex h-36 items-end gap-2 border-b border-slate-200" onMouseLeave={() => setOn(-1)}>
        {months.map((x, i) => (
          <div key={x.long} className="flex h-full flex-1 cursor-default flex-col justify-end" onMouseEnter={() => setOn(i)} title={`${x.long}: ★ ${one(x.average)} (${x.count})`}>
            {x.average ? <span className="mb-1 text-center text-[11px] font-bold text-slate-600">{one(x.average)}</span> : null}
            <div className="dr-grow-y rounded-t" style={{ height: `${(x.average / 5) * 100}%`, background: TEAL, opacity: on === -1 || on === i ? 1 : 0.45, animationDelay: `${i * 60}ms` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-2">{months.map((x) => <span key={x.long} className="flex-1 text-center text-[11px] text-slate-500">{x.label}</span>)}</div>
    </div>
  );
}

function DriverRatings({ r }) {
  if (!r) return null;
  if (!r.count) return <Card><Empty icon="chart"><p>No ratings yet. Passengers are asked to rate their driver as soon as the driver ends a trip; the results appear here.</p></Empty></Card>;
  return (
    <div className="space-y-3">
      <div className="dr-reveal dr-stagger grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Rate label="Average rating" value={`★ ${one(r.average)}`} detail="out of 5" />
        <Rate label="Ratings" value={r.count.toLocaleString()} detail={`${Math.round(r.ratedShare * 100)}% of completed trips rated`} />
        <Rate label="1-2 star ratings" value={r.low.toLocaleString()} detail={`${Math.round((r.low / r.count) * 100)}% of ratings`} />
        <Rate label="Drivers rated" value={r.drivers.length.toLocaleString()} detail={`${r.needsAttention.length} need attention`} />
      </div>
      <div className="dr-reveal dr-stagger grid gap-3 lg:grid-cols-2">
        <Card><h3 className="mb-2 text-sm font-extrabold">Average stars by month</h3><MonthColumns months={r.monthly} /></Card>
        <Card><h3 className="mb-2 text-sm font-extrabold">Stars given</h3>
          <HBars rows={r.distribution.map((x) => ({ label: starText(x.stars), value: x.count, note: `${Math.round((x.count / r.count) * 100)}%` }))} />
        </Card>
        <Card><h3 className="mb-2 text-sm font-extrabold">Praised for</h3><HBars rows={r.praise.map((x) => ({ label: x.tag, value: x.count }))} empty="No praise tags yet." /></Card>
        <Card><h3 className="mb-2 text-sm font-extrabold">Complaints</h3><HBars rows={r.complaints.map((x) => ({ label: x.tag, value: x.count }))} color={RED} empty="No complaints." /></Card>
        <Card><h3 className="mb-2 text-sm font-extrabold">Best rated drivers</h3>
          <HBars rows={r.drivers.slice(0, 8).map((x) => ({ label: x.plate ? `${x.name} · ${x.plate}` : x.name, value: x.average, note: `${x.count} rating${x.count === 1 ? "" : "s"}` }))} format={(v) => `★ ${one(v)}`} />
        </Card>
        <Card><h3 className="mb-2 text-sm font-extrabold">Drivers who need attention</h3>
          {r.needsAttention.length ? (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Driver</th><th>Average</th><th>1-2 stars</th><th>Ratings</th></tr></thead>
              <tbody>{r.needsAttention.map((x) => (
                <tr key={x._id} className="border-t border-slate-100"><td className="py-1.5 font-semibold">{x.name}{x.plate ? <span className="text-slate-500"> · {x.plate}</span> : null}</td><td>★ {one(x.average)}</td><td className="font-bold text-[#B42318]">{x.low}</td><td>{x.count}</td></tr>
              ))}</tbody>
            </table>
          ) : <p className="text-sm text-slate-500">No driver has low ratings.</p>}
        </Card>
      </div>
      <Card><h3 className="mb-1 text-sm font-extrabold">Latest ratings</h3>
        {/* One line per rating: stars, driver, passenger, tags and comment, date at the end. */}
        <ul className="divide-y divide-slate-100">
          {r.recent.map((x) => (
            <li key={x._id} className="flex items-baseline gap-2 py-1 text-sm">
              <span className="shrink-0 tracking-wider text-[#B7791F]" aria-label={`${x.stars} stars`}>{starText(x.stars)}</span>
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{x.driverName}</span> <span className="text-slate-500">rated by {x.passengerName}</span>
                {x.tags?.length ? <span className="text-xs font-semibold text-[#00566C]"> · {x.tags.join(" · ")}</span> : null}
                {x.comment ? <span className="text-slate-700"> · “{x.comment}”</span> : null}
              </span>
              <span className="shrink-0 text-xs text-slate-500">{x.createdAt ? new Date(x.createdAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
