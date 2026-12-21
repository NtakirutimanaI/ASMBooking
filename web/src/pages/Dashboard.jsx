import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "../AuthContext";
import { getStats } from "../api";
import { Card, StatCard, Loading, Badge } from "../components/ui";

const REFRESH = 15000;

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { user } = useAuth();

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await getStats();
      setData(res.data);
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
          <h1 className="text-2xl font-extrabold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500">Real-time overview · last refreshed automatically</p>
        </div>
        <Badge tone="green" dot>Live</Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => <StatCard key={s.label} {...s} />)}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-base font-extrabold">Ride status</h2>
          <div className="space-y-3">
            {[
              { label: "Completed", value: d.completedRides ?? 0, tone: "bg-emerald-500" },
              { label: "Active", value: d.activeRides ?? 0, tone: "bg-amber-500" },
              { label: "Cancelled", value: d.cancelledRides ?? 0, tone: "bg-red-500" },
            ].map((r) => (
              <div key={r.label}>
                <div className="mb-1 flex justify-between text-sm"><span>{r.label}</span><span className="font-semibold">{r.value}</span></div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100"><div className={`h-full ${r.tone}`} style={{ width: `${d.totalBookings ? Math.round((r.value / d.totalBookings) * 100) : 0}%` }} /></div>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <h2 className="mb-3 text-base font-extrabold">Driver verification</h2>
          <div className="space-y-3">
            {[
              { label: "Verified", value: d.verifiedDrivers ?? 0, tone: "bg-emerald-500" },
              { label: "Pending", value: d.pendingApplications ?? 0, tone: "bg-amber-500" },
              { label: "Total drivers", value: d.totalDrivers ?? 0, tone: "bg-sky-500" },
            ].map((r) => (
              <div key={r.label}>
                <div className="mb-1 flex justify-between text-sm"><span>{r.label}</span><span className="font-semibold">{r.value}</span></div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100"><div className={`h-full ${r.tone}`} style={{ width: `${d.totalDrivers ? Math.round((r.value / d.totalDrivers) * 100) : 0}%` }} /></div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card>
        <h2 className="mb-2 text-base font-extrabold">Financial summary</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-emerald-50 p-3"><p className="text-xs text-emerald-700">Total revenue</p><p className="text-lg font-extrabold text-emerald-900">{(d.totalRevenue ?? 0).toLocaleString()} RWF</p></div>
          <div className="rounded-lg bg-sky-50 p-3"><p className="text-xs text-sky-700">Driver earnings</p><p className="text-lg font-extrabold text-sky-900">{(d.driverEarnings ?? 0).toLocaleString()} RWF</p></div>
          <div className="rounded-lg bg-amber-50 p-3"><p className="text-xs text-amber-700">Commissions</p><p className="text-lg font-extrabold text-amber-900">{(d.platformCommissions ?? 0).toLocaleString()} RWF</p></div>
        </div>
      </Card>
    </div>
  );
}
