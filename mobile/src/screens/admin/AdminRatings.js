// Admin Home > Driver ratings: what passengers think of the drivers, from the dashboard figures
// (backend utils/ratingStats.js). Rates, the monthly average, how many of each star, what passengers
// praise or complain about, the best drivers, drivers who need attention and the latest comments.
import React, { useState } from "react";
import { View, Text, StyleSheet } from "../../ui/native";
import MaterialCommunityIcons from "../../ui/icons";
import { ChartCard, Columns, HBars, Ring, STATUS_COLORS } from "../../components/charts/Charts";

const stars = (n) => `${"★".repeat(n)}${"☆".repeat(5 - n)}`;
const one = (n) => (Number(n) ? Number(n).toFixed(1) : "--");
const when = (v) => (v ? new Date(v).toLocaleDateString([], { day: "numeric", month: "short" }) : "");

export function AdminRatings({ data }) {
  const [monthOn, setMonthOn] = useState(-1);
  if (!data) return null;
  const r = data;
  if (!r.count) {
    return (
      <ChartCard title="Driver ratings" sub="none yet">
        <Text style={s.empty}>Passengers are asked to rate their driver as soon as a trip is completed. Their ratings will appear here.</Text>
      </ChartCard>
    );
  }
  const m = monthOn >= 0 ? r.monthly[monthOn] : null;
  return (
    <View style={{ gap: 12 }}>
      <ChartCard title="Driver ratings" sub={`${r.count} ratings`}>
        <View style={s.rings}>
          <Ring value={r.average / 5} label="Average" detail={`★ ${one(r.average)} of 5`} color={STATUS_COLORS.warning} />
          <Ring value={r.ratedShare} label="Trips rated" detail={`${Math.round(r.ratedShare * 100)}% of completed`} />
          <Ring value={r.count ? r.low / r.count : 0} label="1-2 stars" detail={`${r.low} of ${r.count}`} color={STATUS_COLORS.critical} />
        </View>
      </ChartCard>

      <ChartCard title="Average stars by month" sub="last 6 months"
        readout={m ? `${m.long}: ★ ${one(m.average)} from ${m.count} rating${m.count === 1 ? "" : "s"}` : "Tap a month to read it."}>
        <Columns data={r.monthly.map((x) => ({ label: x.label, value: x.average }))} format={(v) => (v ? v.toFixed(1) : "0")} selected={monthOn} onSelect={setMonthOn} />
      </ChartCard>

      <ChartCard title="Stars given" sub={`${r.count} ratings`}>
        <HBars data={r.distribution.map((d) => ({ label: stars(d.stars), value: d.count, note: `${Math.round((d.count / r.count) * 100)}%` }))} format={(v) => String(v)} />
      </ChartCard>

      <ChartCard title="What passengers say" sub="quick tags">
        <Text style={s.group}>Praised for</Text>
        <HBars data={r.praise.slice(0, 6).map((x) => ({ label: x.tag, value: x.count }))} format={(v) => String(v)} empty="No praise tags yet." />
        <Text style={[s.group, { marginTop: 12 }]}>Complaints</Text>
        <HBars data={r.complaints.slice(0, 6).map((x) => ({ label: x.tag, value: x.count }))} format={(v) => String(v)} color={STATUS_COLORS.critical} empty="No complaints. " />
      </ChartCard>

      <ChartCard title="Best rated drivers" sub="average stars">
        <HBars data={r.drivers.slice(0, 5).map((d) => ({ label: d.plate ? `${d.name} · ${d.plate}` : d.name, value: d.average, note: `${d.count} rating${d.count === 1 ? "" : "s"}` }))} format={(v) => `★ ${one(v)}`} />
      </ChartCard>

      {r.needsAttention.length ? (
        <ChartCard title="Drivers who need attention" sub="low or 1-2 star ratings">
          {r.needsAttention.map((d) => (
            <View key={d._id} style={s.row}>
              <MaterialCommunityIcons name="alert-circle-outline" size={18} color={STATUS_COLORS.critical} keepColor />
              <Text style={s.rowName} numberOfLines={1}>{d.name}{d.plate ? ` · ${d.plate}` : ""}</Text>
              <Text style={s.rowValue}>★ {one(d.average)} · {d.low} low of {d.count}</Text>
            </View>
          ))}
        </ChartCard>
      ) : null}

      <ChartCard title="Latest ratings" sub="newest first">
        {r.recent.map((x) => (
          <View key={x._id} style={s.comment}>
            <View style={s.commentHead}>
              <Text style={s.commentStars}>{stars(x.stars)}</Text>
              <Text style={s.commentWho} numberOfLines={1}>{x.driverName} · by {x.passengerName}</Text>
              <Text style={s.commentWhen}>{when(x.createdAt)}</Text>
            </View>
            {x.tags?.length ? <Text style={s.commentTags}>{x.tags.join(" · ")}</Text> : null}
            {x.comment ? <Text style={s.commentText}>“{x.comment}”</Text> : null}
          </View>
        ))}
      </ChartCard>
    </View>
  );
}

const s = StyleSheet.create({
  empty: { fontSize: 13, color: "#6B767C" },
  rings: { flexDirection: "row", justifyContent: "space-around", flexWrap: "wrap", gap: 8 },
  group: { fontSize: 12.5, fontWeight: "800", color: "#5F6B71", marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 7, borderTopWidth: 1, borderTopColor: "#EEF1F2" },
  rowName: { flex: 1, fontSize: 14, fontWeight: "700", color: "#1F2A30" },
  rowValue: { fontSize: 12.5, color: "#5F6B71", fontWeight: "700" },
  comment: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: "#EEF1F2" },
  commentHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  commentStars: { color: "#B7791F", fontSize: 14, letterSpacing: 1 },
  commentWho: { flex: 1, fontSize: 13, fontWeight: "700", color: "#1F2A30" },
  commentWhen: { fontSize: 12, color: "#7A868C" },
  commentTags: { fontSize: 12.5, color: "#00566C", marginTop: 3, fontWeight: "700" },
  commentText: { fontSize: 13, color: "#3D484E", marginTop: 3 },
});
