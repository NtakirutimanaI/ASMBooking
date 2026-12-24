// Admin Home > Performance: how the platform is doing, as charts. Period tabs, then a trend (lines),
// revenue (columns), status and payment-method shares (donuts), demand by hour (columns),
// rankings (horizontal bars) and key rates (rings). Every chart reads the same ride list.
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet } from "../../ui/native";
import { Tabs } from "../../components/ui/Kit";
import { ChartCard, Donut, Columns, Lines, HBars, Ring, seriesColor, shortNumber, STATUS_COLORS } from "../../components/charts/Charts";

const PERIODS = [["7d", "7 days"], ["30d", "30 days"], ["12m", "12 months"]];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ACTIVE = ["assigned", "time_proposed", "accepted", "arrived", "picked_up", "in_progress"];
const METHOD = { mtn_momo: "MTN MoMo", airtel_money: "Airtel Money", cash: "Cash", wallet: "Wallet", card: "Card", mobile_money: "Mobile money" };
const rwf = (n) => `${Math.round(Number(n || 0)).toLocaleString()} RWF`;
const charged = (r) => (r.paymentStatus === "paid" && r.amountPaid != null ? Number(r.amountPaid) : Math.max(0, Number(r.fare || 0) - Number(r.discount || 0)));
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const top = (map, n = 5) => [...map.entries()].sort((a, b) => b[1].value - a[1].value).slice(0, n).map(([label, v]) => ({ label, ...v }));

// Buckets for the period: days (7 or 30) or months (12), oldest first.
function buckets(period) {
  const now = new Date();
  if (period === "12m") {
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
      return { key: `${d.getFullYear()}-${d.getMonth()}`, label: MONTHS[d.getMonth()], long: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`, start: d };
    });
  }
  const n = period === "7d" ? 7 : 30;
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (n - 1) + i);
    return { key: dayKey(d), label: n === 7 ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()] : `${d.getDate()}`, long: `${d.getDate()} ${MONTHS[d.getMonth()]}`, start: d };
  });
}

export function AdminPerformance({ rides = [], stats = {} }) {
  const [period, setPeriod] = useState("30d");
  const [trendOn, setTrendOn] = useState(-1);
  const [revOn, setRevOn] = useState(-1);
  const [hourOn, setHourOn] = useState(-1);

  const a = useMemo(() => {
    const b = buckets(period);
    const from = b[0].start;
    const keyOf = (d) => (period === "12m" ? `${d.getFullYear()}-${d.getMonth()}` : dayKey(d));
    const index = new Map(b.map((x, i) => [x.key, i]));
    const list = rides.filter((r) => new Date(r.createdAt) >= from);
    const booked = b.map(() => 0), done = b.map(() => 0), cancelled = b.map(() => 0), revenue = b.map(() => 0);
    const hours = Array(24).fill(0);
    const methods = new Map(), cats = new Map(), drivers = new Map(), pickups = new Map();
    const status = { completed: 0, active: 0, waiting: 0, cancelled: 0 };
    let paidTrips = 0;
    list.forEach((r) => {
      const d = new Date(r.createdAt);
      const i = index.get(keyOf(d));
      hours[d.getHours()] += 1;
      if (i !== undefined) booked[i] += 1;
      if (r.status === "completed") {
        status.completed += 1;
        const amount = charged(r);
        if (i !== undefined) { done[i] += 1; revenue[i] += amount; }
        if (r.paymentStatus === "paid") paidTrips += 1;
        const m = METHOD[r.paymentMethod] || "Cash";
        methods.set(m, (methods.get(m) || 0) + amount);
        const name = r.driver?.name;
        if (name) { const x = drivers.get(name) || { value: 0, trips: 0 }; x.value += amount; x.trips += 1; drivers.set(name, x); }
      } else if (r.status === "cancelled") { status.cancelled += 1; if (i !== undefined) cancelled[i] += 1; }
      else if (ACTIVE.includes(r.status)) status.active += 1;
      else status.waiting += 1;
      const cat = r.categorySnapshot?.name || "Not recorded";
      const c = cats.get(cat) || { value: 0 }; c.value += 1; cats.set(cat, c);
      const place = String(r.pickup?.address || "").split(",")[0].trim();
      if (place) { const p = pickups.get(place) || { value: 0 }; p.value += 1; pickups.set(place, p); }
    });
    return {
      b, list, booked, done, cancelled, revenue, hours, status, paidTrips,
      methods: [...methods.entries()].sort((x, y) => y[1] - x[1]).map(([label, value], k) => ({ label, value, color: seriesColor(k) })),
      cats: top(cats), drivers: top(drivers).map((d) => ({ ...d, note: `${d.trips} trip${d.trips === 1 ? "" : "s"}` })), pickups: top(pickups),
    };
  }, [rides, period]);

  const total = a.list.length;
  const revenueTotal = a.revenue.reduce((n, v) => n + v, 0);
  const finished = a.status.completed + a.status.cancelled;
  const label = PERIODS.find((p) => p[0] === period)[1].toLowerCase();
  const busiest = a.hours.indexOf(Math.max(...a.hours));
  const hourName = (h) => `${String(h).padStart(2, "0")}:00`;

  return (
    <View>
      <Tabs tabs={PERIODS} value={period} onChange={(p) => { setPeriod(p); setTrendOn(-1); setRevOn(-1); }} style={s.tabs} />

      <ChartCard title="Key rates" sub={`last ${label}`}>
        <View style={s.rings}>
          <Ring value={finished ? a.status.completed / finished : 0} label="Completed" detail={`${a.status.completed} of ${finished}`} color={STATUS_COLORS.good} />
          <Ring value={finished ? a.status.cancelled / finished : 0} label="Cancelled" detail={`${a.status.cancelled} of ${finished}`} color={STATUS_COLORS.critical} />
          <Ring value={stats.totalDrivers ? (stats.onlineDrivers || 0) / stats.totalDrivers : 0} label="Drivers online" detail={`${stats.onlineDrivers || 0} of ${stats.totalDrivers || 0}`} />
          <Ring value={a.status.completed ? a.paidTrips / a.status.completed : 0} label="Trips paid" detail={`${a.paidTrips} of ${a.status.completed}`} />
        </View>
      </ChartCard>

      <ChartCard title="Trips over time" sub={`${total} booked`}
        readout={trendOn >= 0 ? `${a.b[trendOn].long}: ${a.booked[trendOn]} booked · ${a.done[trendOn]} completed · ${a.cancelled[trendOn]} cancelled` : "Tap the chart to read a day."}>
        <Lines labels={a.b.map((x) => x.label)} onSelect={setTrendOn} series={[
          { name: "Booked", values: a.booked, color: seriesColor(0) },
          { name: "Completed", values: a.done, color: seriesColor(1) },
          { name: "Cancelled", values: a.cancelled, color: seriesColor(2) },
        ]} />
      </ChartCard>

      <ChartCard title="Revenue" sub={rwf(revenueTotal)}
        readout={revOn >= 0 ? `${a.b[revOn].long}: ${rwf(a.revenue[revOn])} from ${a.done[revOn]} completed trip${a.done[revOn] === 1 ? "" : "s"}` : "Tap a bar to read it."}>
        <Columns data={a.b.map((x, i) => ({ label: x.label, value: a.revenue[i] }))} selected={revOn} onSelect={setRevOn} />
      </ChartCard>

      <ChartCard title="Trips by status" sub={`last ${label}`}>
        <Donut centerLabel="Trips" data={[
          { label: "Completed", value: a.status.completed, color: STATUS_COLORS.good },
          { label: "In progress", value: a.status.active, color: STATUS_COLORS.info },
          { label: "Waiting", value: a.status.waiting, color: STATUS_COLORS.warning },
          { label: "Cancelled", value: a.status.cancelled, color: STATUS_COLORS.critical },
        ]} />
      </ChartCard>

      <ChartCard title="Revenue by payment method" sub="completed trips">
        {a.methods.length ? <Donut data={a.methods} format={shortNumber} centerLabel="RWF" /> : <Text style={s.empty}>No completed trips in this period.</Text>}
      </ChartCard>

      <ChartCard title="Busiest hours" sub={total ? `peak ${hourName(busiest)}` : ""}
        readout={hourOn >= 0 ? `${hourName(hourOn)}–${hourName((hourOn + 1) % 24)}: ${a.hours[hourOn]} booking${a.hours[hourOn] === 1 ? "" : "s"}` : "Bookings by hour of day. Tap a bar."}>
        <Columns data={a.hours.map((v, h) => ({ label: `${h}h`, value: v }))} labelEvery={6} selected={hourOn} onSelect={setHourOn} format={(v) => String(Math.round(v))} height={120} />
      </ChartCard>

      <ChartCard title="Top drivers" sub="by amount charged">
        <HBars data={a.drivers} format={rwf} empty="No completed trips in this period." />
      </ChartCard>

      <ChartCard title="Trips by vehicle category" sub={`last ${label}`}>
        <HBars data={a.cats} format={(v) => `${v} trip${v === 1 ? "" : "s"}`} />
      </ChartCard>

      <ChartCard title="Busiest pickup places" sub={`last ${label}`}>
        <HBars data={a.pickups} format={(v) => `${v} trip${v === 1 ? "" : "s"}`} />
      </ChartCard>
    </View>
  );
}

const s = StyleSheet.create({
  tabs: { marginBottom: 10 },
  rings: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-around" },
  empty: { fontSize: 13, color: "#6B777D", paddingVertical: 8 },
});
