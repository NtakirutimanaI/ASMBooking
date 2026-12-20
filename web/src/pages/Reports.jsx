import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getRides, getUsers } from "../api";
import { Card, Empty, Loading } from "../components/ui";

const startOf = (d, dayOffset) => { const x = new Date(d); x.setDate(x.getDate() - dayOffset); x.setHours(0, 0, 0, 0); return x; };

export default function Reports() {
  const [rides, setRides] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [r, u] = await Promise.all([getRides(), getUsers()]);
      setRides(r.data || []);
      setUsers(u.data || []);
    } catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const analytics = useMemo(() => {
    const now = new Date();
    const completed = rides.filter((r) => r.status === "completed");
    const cancelled = rides.filter((r) => r.status === "cancelled");
    const sum = (list) => list.reduce((s, r) => s + Number(r.fare || 0), 0);
    const byDay = (days) => {
      const out = [];
      for (let i = days - 1; i >= 0; i--) {
        const from = startOf(now, i);
        const to = new Date(from); to.setDate(to.getDate() + 1);
        const list = rides.filter((r) => new Date(r.createdAt) >= from && new Date(r.createdAt) < to);
        out.push({ label: from.toLocaleDateString(undefined, { month: "short", day: "numeric" }), count: list.length, revenue: sum(list) });
      }
      return out;
    };
    const destinations = {};
    const pickups = {};
    const methods = {};
    const categories = {};
    completed.forEach((r) => {
      destinations[r.dropoff?.address || "Unknown"] = (destinations[r.dropoff?.address || "Unknown"] || 0) + 1;
      pickups[r.pickup?.address || "Unknown"] = (pickups[r.pickup?.address || "Unknown"] || 0) + 1;
      methods[r.paymentMethod || "cash"] = (methods[r.paymentMethod || "cash"] || 0) + 1;
      const cat = r.driver?.vehicleModel ? "assigned" : "unknown";
      categories[cat] = (categories[cat] || 0) + 1;
    });
    const top = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const passengers = users.filter((u) => u.role === "passenger").length;
    const drivers = users.filter((u) => u.role === "driver").length;
    return {
      daily: byDay(14),
      weekly: byDay(7),
      monthly: byDay(30),
      passengers, drivers,
      revenue: sum(completed),
      cancelled: cancelled.length,
      completionRate: rides.length ? Math.round((completed.length / rides.length) * 100) : 0,
      topDestinations: top(destinations),
      topPickups: top(pickups),
      methods,
      categories,
      avgFare: completed.length ? Math.round(sum(completed) / completed.length) : 0,
    };
  }, [rides, users]);

  if (loading && !rides.length) return <Loading />;

  const Bar = ({ data, color }) => {
    const max = data.reduce((m, d) => Math.max(m, Math.max(d.count || 0, d.revenue || 0)), 0);
    return (
      <div className="space-y-2">
        {data.map((d) => (
          <div key={d.label}>
            <div className="mb-1 flex justify-between text-xs"><span>{d.label}</span><span>{d.count != null ? d.count : d.revenue}</span></div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100"><div className={`h-full ${color}`} style={{ width: `${max ? Math.max(2, (d.count != null ? d.count : d.revenue) / max) * 100 : 0}%` }} /></div>
          </div>
        ))}
        {data.length === 0 ? <Empty>No data.</Empty> : null}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold text-slate-900">Reports & Analytics</h1><p className="text-sm text-slate-500">Bookings, revenue, and performance insights</p></div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card><p className="text-xs text-slate-500">Revenue</p><p className="text-lg font-extrabold">{analytics.revenue.toLocaleString()} RWF</p></Card>
        <Card><p className="text-xs text-slate-500">Completed trips</p><p className="text-lg font-extrabold">{rides.filter((r) => r.status === "completed").length}</p></Card>
        <Card><p className="text-xs text-slate-500">Cancellation rate</p><p className="text-lg font-extrabold">{rides.length ? Math.round((analytics.cancelled / rides.length) * 100) : 0}%</p></Card>
        <Card><p className="text-xs text-slate-500">Avg fare</p><p className="text-lg font-extrabold">{analytics.avgFare.toLocaleString()} RWF</p></Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card><h2 className="mb-3 text-base font-extrabold">Daily bookings (last 14 days)</h2><Bar data={analytics.daily} color="bg-[#00566C]" /></Card>
        <Card><h2 className="mb-3 text-base font-extrabold">Daily revenue (last 14 days)</h2><Bar data={analytics.daily} color="bg-emerald-500" /></Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card><h2 className="mb-3 text-base font-extrabold">Most popular destinations</h2><Bar data={analytics.topDestinations.map(([label, count]) => ({ label, count }))} color="bg-sky-500" /></Card>
        <Card><h2 className="mb-3 text-base font-extrabold">Most popular pickups</h2><Bar data={analytics.topPickups.map(([label, count]) => ({ label, count }))} color="bg-amber-500" /></Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card><h2 className="mb-3 text-base font-extrabold">Payment method analysis</h2><Bar data={Object.entries(analytics.methods).map(([label, count]) => ({ label, count }))} color="bg-purple-500" /></Card>
        <Card><h2 className="mb-3 text-base font-extrabold">Vehicle category performance</h2><Bar data={Object.entries(analytics.categories).map(([label, count]) => ({ label, count }))} color="bg-emerald-500" /></Card>
      </div>

      <Card>
        <h2 className="mb-2 text-base font-extrabold">Growth & summary</h2>
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div><p className="text-slate-500">Passengers</p><p className="text-lg font-extrabold">{analytics.passengers}</p></div>
          <div><p className="text-slate-500">Drivers</p><p className="text-lg font-extrabold">{analytics.drivers}</p></div>
          <div><p className="text-slate-500">Completion rate</p><p className="text-lg font-extrabold">{analytics.completionRate}%</p></div>
          <div><p className="text-slate-500">Cancelled</p><p className="text-lg font-extrabold">{analytics.cancelled}</p></div>
        </div>
      </Card>
    </div>
  );
}
