// Driver > Performance: how the driver is doing, with stars and percentages.
// - Overall: average stars, number of ratings, completion and cancellation rates.
// - A period (Today, This week, This month, All): trips, completed %, stars, earnings.
// - The star breakdown (5★ … 1★ with percentages) and the latest comments.
// - Per day (last 7 days) and per week (last 4 weeks): trips, completion % and stars.
// Opens on today's ratings only; "Show all performance" shows the rest and hides it again.
// The stars of every trip are also on My trips.
import React, { useCallback, useMemo, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, RefreshControl, TouchableOpacity } from "../../ui/native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { PageHeader, SummaryBand, GroupTitle, Row, Empty, Tabs, GREY, LINE } from "../../components/ui/Kit";
import { useLanguage } from "../../components/LanguageContext";
import { useAuth } from "../../context/AuthContext";
import { Colors } from "../../theme/colors";
import { getDriverRides, getMyEarnings, getUserRatings } from "../../services/api";
import { RATING_TAGS } from "../../components/RateTrip";
import { BrandLoader } from "../../components/BrandLoader";

const DAY = 86400000;
const num = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const idOf = (x) => String(x?._id || x?.id || x || "");
const whenOf = (r) => new Date(r.completedAt || r.updatedAt || r.createdAt || 0);
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const startOfWeek = (d) => { const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }; // Monday
const avg = (list) => (list.length ? list.reduce((s, r) => s + Number(r.stars || 0), 0) / list.length : 0);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const PERIODS = [["today", "Today"], ["week", "This week"], ["month", "This month"], ["all", "All"]];

// ★★★★☆ for a value from 0 to 5.
function Stars({ value, size = 14 }) {
  const v = Math.round(Number(value) * 2) / 2;
  return (
    <View style={{ flexDirection: "row" }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <MaterialCommunityIcons key={i} name={v >= i ? "star" : v >= i - 0.5 ? "star-half-full" : "star-outline"} size={size} color={v >= i - 0.5 ? Colors.accent : "#C5CCD0"} />
      ))}
    </View>
  );
}

// One line of a table: label, a bar for the percentage, and the figures.
function BarLine({ label, percent, right, tone = Colors.primary }) {
  return (
    <View style={styles.barLine}>
      <Text style={styles.barLabel} numberOfLines={1}>{label}</Text>
      <View style={styles.barTrack}><View style={[styles.barFill, { width: `${Math.max(0, Math.min(100, percent))}%`, backgroundColor: tone }]} /></View>
      <View style={styles.barRight}>{right}</View>
    </View>
  );
}

export function DriverPerformanceScreen() {
  const navigation = useNavigation();
  const { t } = useLanguage();
  const { user } = useAuth();
  const uid = idOf(user?._id || user?.id);
  const [rides, setRides] = useState([]);
  const [ratings, setRatings] = useState([]);
  const [earnings, setEarnings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [period, setPeriod] = useState("week");
  const [more, setMore] = useState(false); // everything beyond today, shown on request

  const load = useCallback(async () => {
    const [r, e, g] = await Promise.allSettled([getDriverRides(), getMyEarnings(), uid ? getUserRatings(uid) : Promise.resolve({ data: [] })]);
    setRides(r.status === "fulfilled" ? r.value.data || [] : []);
    setEarnings(e.status === "fulfilled" ? e.value.data || null : null);
    // Only the passengers' ratings of this driver.
    setRatings(g.status === "fulfilled" ? (g.value.data || []).filter((x) => !x.fromRole || x.fromRole === "passenger") : []);
    setLoading(false);
    setRefreshing(false);
  }, [uid]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Figures for a group of trips and the ratings given in the same time.
  const figures = useCallback((list, rated) => {
    const done = list.filter((r) => r.status === "completed");
    const cancelled = list.filter((r) => r.status === "cancelled");
    const closed = done.length + cancelled.length;
    return {
      trips: list.length,
      done: done.length,
      cancelled: cancelled.length,
      completion: pct(done.length, closed),
      earned: done.reduce((s, r) => s + Number(r.fare || 0), 0),
      stars: avg(rated),
      rated: rated.length,
    };
  }, []);

  const overall = useMemo(() => figures(rides, ratings), [figures, rides, ratings]);
  const rating = ratings.length ? overall.stars : Number(user?.rating || 0);

  const inPeriod = useMemo(() => {
    const now = new Date();
    const from = period === "today" ? startOfDay(now) : period === "week" ? startOfWeek(now) : period === "month" ? new Date(now.getFullYear(), now.getMonth(), 1) : new Date(0);
    const keep = (d) => d.getTime() >= from.getTime();
    return figures(rides.filter((r) => keep(whenOf(r))), ratings.filter((x) => keep(new Date(x.createdAt || 0))));
  }, [figures, rides, ratings, period]);

  // Last 7 days and last 4 weeks, newest first.
  const days = useMemo(() => {
    const today = startOfDay(new Date());
    return Array.from({ length: 7 }, (_, i) => {
      const from = new Date(today.getTime() - i * DAY); const to = new Date(from.getTime() + DAY);
      const keep = (d) => d >= from && d < to;
      const f = figures(rides.filter((r) => keep(whenOf(r))), ratings.filter((x) => keep(new Date(x.createdAt || 0))));
      return { key: from.toISOString(), label: i === 0 ? t("Today") : i === 1 ? t("Yesterday") : from.toLocaleDateString([], { weekday: "short", day: "numeric" }), ...f };
    });
  }, [figures, rides, ratings, t]);
  const weeks = useMemo(() => {
    const monday = startOfWeek(new Date());
    return Array.from({ length: 4 }, (_, i) => {
      const from = new Date(monday.getTime() - i * 7 * DAY); const to = new Date(from.getTime() + 7 * DAY);
      const keep = (d) => d >= from && d < to;
      const f = figures(rides.filter((r) => keep(whenOf(r))), ratings.filter((x) => keep(new Date(x.createdAt || 0))));
      return { key: from.toISOString(), label: i === 0 ? t("This week") : i === 1 ? t("Last week") : `${from.toLocaleDateString([], { day: "numeric", month: "short" })}`, ...f };
    });
  }, [figures, rides, ratings, t]);
  const busiestDay = Math.max(1, ...days.map((d) => d.trips));
  const busiestWeek = Math.max(1, ...weeks.map((w) => w.trips));

  // 5★ … 1★ with their share of all ratings.
  const breakdown = useMemo(() => [5, 4, 3, 2, 1].map((s) => {
    const n = ratings.filter((x) => Number(x.stars) === s).length;
    return { stars: s, n, percent: pct(n, ratings.length) };
  }), [ratings]);
  const comments = useMemo(() => ratings.filter((x) => String(x.comment || "").trim()).slice(0, 3), [ratings]);
  // What passengers say: how often each quick tag was given (praise and complaints), most first.
  const said = useMemo(() => {
    const count = (names) => names.map((tag) => ({ tag, n: ratings.filter((x) => (x.tags || []).includes(tag)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
    return { good: count(RATING_TAGS.good), bad: count(RATING_TAGS.bad) };
  }, [ratings]);

  // Today: figures and the ratings given today, newest first.
  const today = useMemo(() => {
    const from = startOfDay(new Date());
    const keep = (d) => d.getTime() >= from.getTime();
    const rated = ratings.filter((x) => keep(new Date(x.createdAt || 0)));
    return { ...figures(rides.filter((r) => keep(whenOf(r))), rated), list: [...rated].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)) };
  }, [figures, rides, ratings]);
  const rideById = useMemo(() => Object.fromEntries(rides.map((r) => [idOf(r), r])), [rides]);

  return (
    <View style={styles.page}>
      <PageHeader title={t("Performance")} menu />
      <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[Colors.primary]} />}>
        {loading ? <BrandLoader /> : null}

        {/* Today */}
        <SummaryBand items={[
          { value: today.rated ? `★ ${today.stars.toFixed(1)}` : "--", label: t("Today's rating") },
          { value: today.rated, label: t("Ratings today") },
          { value: today.done + today.cancelled ? `${today.completion}%` : "--", label: t("Completion") },
          { value: num(today.earned), label: t("Today RWF") },
        ]} />
        <GroupTitle title={t("Today's ratings")} />
        {today.list.length ? today.list.map((x) => {
          const ride = rideById[idOf(x.ride)];
          return (
            <Row
              key={idOf(x)}
              icon="star"
              iconColor={Colors.accent}
              iconBg="#FEF3C7"
              title={ride?.dropoff?.address || x.fromUser?.name || t("Passenger")}
              sub={[x.fromUser?.name, new Date(x.createdAt || 0).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), (x.tags || []).map((g) => t(g)).join(", "), String(x.comment || "").trim() ? `“${x.comment}”` : ""].filter(Boolean).join(" · ")}
              onPress={ride ? () => navigation.navigate("DriverTrip", { rideId: idOf(ride) }) : undefined}
              chevron={false}
              right={<View style={styles.tripRight}><Stars value={x.stars} size={12} /><Text style={styles.tripPct}>{pct(x.stars, 5)}%</Text></View>}
            />
          );
        }) : <Empty icon="star-outline" title={t("No ratings today")} sub={t("Ratings passengers give you today appear here.")} />}

        {/* What passengers say about this driver (quick tags from all ratings). */}
        <GroupTitle title={t("What passengers say")} />
        <View style={styles.block}>
          {said.good.length || said.bad.length ? (
            <>
              {said.good.length ? <Text style={styles.saidLabel}>{t("Praised for")}</Text> : null}
              <View style={styles.saidRow}>
                {said.good.map((x) => (
                  <View key={x.tag} style={styles.saidGood}><MaterialCommunityIcons name="thumb-up-outline" size={14} color={Colors.primary} /><Text style={styles.saidGoodText} keepColor>{t(x.tag)} · {x.n}</Text></View>
                ))}
              </View>
              {said.bad.length ? <Text style={[styles.saidLabel, { marginTop: 10 }]}>{t("To improve")}</Text> : null}
              <View style={styles.saidRow}>
                {said.bad.map((x) => (
                  <View key={x.tag} style={styles.saidBad}><MaterialCommunityIcons name="alert-circle-outline" size={14} color="#B42318" keepColor /><Text style={styles.saidBadText} keepColor>{t(x.tag)} · {x.n}</Text></View>
                ))}
              </View>
              {said.bad.length ? <Text style={styles.saidTip}>{t("Administrators see these too. Fewer complaints bring better ratings and more trips.")}</Text> : null}
            </>
          ) : <Text style={styles.saidTip}>{t("When passengers rate you, what they liked or did not like appears here.")}</Text>}
        </View>

        {/* Everything else, on request. */}
        <TouchableOpacity onPress={() => setMore((v) => !v)} style={styles.moreBtn} accessibilityRole="button" accessibilityState={{ expanded: more }} testID="performance-more">
          <MaterialCommunityIcons name={more ? "eye-off-outline" : "eye-outline"} size={19} color={Colors.primary} />
          <Text style={styles.moreText} keepColor>{more ? t("Hide") : t("Show all performance")}</Text>
          <MaterialCommunityIcons name={more ? "chevron-up" : "chevron-down"} size={20} color={Colors.primary} />
        </TouchableOpacity>
        {more ? (
          <>
            <SummaryBand items={[
              { value: rating ? `★ ${rating.toFixed(1)}` : "--", label: t("Rating") },
              { value: ratings.length, label: t("Ratings") },
              { value: `${overall.completion}%`, label: t("Completion") },
              { value: `${pct(overall.cancelled, overall.done + overall.cancelled)}%`, label: t("Cancelled") },
            ]} />
          <Tabs tabs={PERIODS.map(([k, l]) => [k, t(l)])} value={period} onChange={setPeriod} />
          <View style={styles.periodGrid}>
            <View style={styles.cell}><Text style={styles.cellValue}>{inPeriod.trips}</Text><Text style={styles.cellLabel}>{t("Trips")}</Text></View>
            <View style={styles.cell}><Text style={styles.cellValue}>{inPeriod.completion}%</Text><Text style={styles.cellLabel}>{t("Completed")}</Text></View>
            <View style={styles.cell}>
              <Text style={styles.cellValue}>{inPeriod.rated ? inPeriod.stars.toFixed(1) : "--"}</Text>
              {inPeriod.rated ? <Stars value={inPeriod.stars} size={11} /> : <Text style={styles.cellLabel}>{t("No ratings")}</Text>}
            </View>
            <View style={styles.cell}><Text style={styles.cellValue}>{num(inPeriod.earned)}</Text><Text style={styles.cellLabel}>{t("RWF earned")}</Text></View>
          </View>

          <GroupTitle title={t("Your stars")} />
          <View style={styles.block}>
            <View style={styles.starHead}>
              <Text style={styles.bigStars}>{rating ? rating.toFixed(1) : "--"}</Text>
              <View>
                <Stars value={rating} size={20} />
                <Text style={styles.cellLabel}>{t("{0} ratings · {1}% of the best score", { 0: ratings.length, 1: pct(rating, 5) })}</Text>
              </View>
            </View>
            {breakdown.map((b) => (
              <BarLine key={b.stars} label={`${b.stars} ★`} percent={b.percent} tone={b.stars >= 4 ? "#15803D" : b.stars === 3 ? Colors.accent : Colors.danger} right={<Text style={styles.barText}>{b.percent}% · {b.n}</Text>} />
            ))}
            {comments.map((c) => (
              <View key={idOf(c)} style={styles.comment}>
                <Stars value={c.stars} size={12} />
                <Text style={styles.commentText} numberOfLines={3}>“{c.comment}”</Text>
                <Text style={styles.commentBy}>{c.fromUser?.name || t("Passenger")} · {new Date(c.createdAt || 0).toLocaleDateString()}</Text>
              </View>
            ))}
          </View>

          <GroupTitle title={t("Per day")} />
          <View style={styles.block}>
            {days.map((d) => (
              <BarLine key={d.key} label={d.label} percent={pct(d.trips, busiestDay)} right={(
                <Text style={styles.barText}>{d.trips} {t("trips")} · {d.done + d.cancelled ? `${d.completion}%` : "--"}{d.rated ? ` · ★ ${d.stars.toFixed(1)}` : ""}</Text>
              )} />
            ))}
          </View>

          <GroupTitle title={t("Per week")} />
          <View style={styles.block}>
            {weeks.map((w) => (
              <BarLine key={w.key} label={w.label} percent={pct(w.trips, busiestWeek)} tone={Colors.primaryLight} right={(
                <Text style={styles.barText}>{w.trips} {t("trips")} · {w.done + w.cancelled ? `${w.completion}%` : "--"}{w.rated ? ` · ★ ${w.stars.toFixed(1)}` : ""} · {num(w.earned)}</Text>
              )} />
            ))}
          </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  saidLabel: { fontSize: 12.5, fontWeight: "800", color: "#5F6B71", marginBottom: 6 },
  saidRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  saidGood: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, backgroundColor: "#E6F2F5" },
  saidGoodText: { fontSize: 12.5, fontWeight: "700", color: Colors.primary },
  saidBad: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, backgroundColor: "#FDECEA" },
  saidBadText: { fontSize: 12.5, fontWeight: "700", color: "#B42318" },
  saidTip: { fontSize: 12.5, color: "#6B767C", marginTop: 8 },
  page: { flex: 1, backgroundColor: Colors.white },
  list: { paddingBottom: 28 },
  periodGrid: { flexDirection: "row", paddingVertical: 12, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: LINE },
  cell: { flex: 1, alignItems: "center", gap: 2 },
  cellValue: { fontSize: 18, fontWeight: "900", color: Colors.textPrimary },
  cellLabel: { fontSize: 11.5, color: GREY, textAlign: "center" },
  block: { paddingHorizontal: 20, paddingVertical: 10, gap: 8 },
  starHead: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 4 },
  bigStars: { fontSize: 36, fontWeight: "900", color: Colors.textPrimary },
  barLine: { flexDirection: "row", alignItems: "center", gap: 10 },
  barLabel: { width: 74, fontSize: 13, fontWeight: "600", color: Colors.textPrimary },
  barTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: "#EEF1F2", overflow: "hidden" },
  barFill: { height: 8, borderRadius: 4 },
  barRight: { minWidth: 96, alignItems: "flex-end" },
  barText: { fontSize: 12, color: GREY, fontWeight: "600" },
  comment: { padding: 10, borderRadius: 8, backgroundColor: "#F6F8F9", gap: 4 },
  commentText: { fontSize: 13.5, color: Colors.textPrimary, fontStyle: "italic" },
  commentBy: { fontSize: 11.5, color: GREY },
  tripRight: { alignItems: "flex-end", gap: 4 },
  moreBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 46, marginHorizontal: 16, marginVertical: 14, borderRadius: 4, borderWidth: 1.5, borderColor: Colors.primary },
  moreText: { fontSize: 14.5, fontWeight: "800", color: Colors.primary },
  tripPct: { fontSize: 11.5, fontWeight: "800", color: "#15803D" },
});
