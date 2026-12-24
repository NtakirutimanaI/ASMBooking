import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "../AuthContext";
import { getStats } from "../api";
import { Card, StatCard, Loading, Badge } from "../components/ui";
import { Performance } from "./Reports";

const REFRESH = 15000;

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [synced, setSynced] = useState(null);
  const { user } = useAuth();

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
        <Badge tone="green" dot>Live</Badge>
      </div>

      {/* 4 per row on wide screens (8 half-columns, each card spans 2); a short last row is centred. */}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-8">
        {stats.map((s, i) => {
          const rest = stats.length % 4;
          const firstOfLastRow = rest && i === stats.length - rest;
          const start = !firstOfLastRow ? "" : rest === 1 ? "lg:col-start-4" : rest === 2 ? "lg:col-start-3" : "lg:col-start-2";
          return <StatCard key={s.label} {...s} compact className={`lg:col-span-2 ${start}`} />;
        })}
      </div>

      <section className="space-y-3">
        <h2 className="rounded bg-[#ECEEEF] px-3 py-2 text-sm font-extrabold uppercase tracking-wide text-slate-700">Performance</h2>
        <Performance />
      </section>

      <Card>
        <h2 className="mb-2 text-base font-extrabold">System status</h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
          <dt className="text-slate-500">API connection</dt><dd className={`font-semibold ${error ? "text-red-700" : "text-[#00566C]"}`}>{error ? "Disconnected" : "Connected"}</dd>
          <dt className="text-slate-500">Database</dt><dd className="font-semibold">{d.source === "database" ? "MongoDB" : d.source ? "Offline data file" : "Unknown"}</dd>
          <dt className="text-slate-500">Last sync</dt><dd className="font-semibold">{synced ? synced.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "-"}</dd>
          <dt className="text-slate-500">Admin account</dt><dd className="truncate font-semibold">{user?.email || "Administrator"}</dd>
        </dl>
      </Card>
    </div>
  );
}
