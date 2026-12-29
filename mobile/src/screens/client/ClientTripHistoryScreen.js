// Trip history (from the side menu): a short summary of the passenger's trips, "Past trips" and
// "Upcoming" tabs, one compact row per trip (tap for the full ride details), and a download
// button that shares the trips as a CSV file. "My Bookings" keeps the full management actions.
import React, { useCallback, useMemo, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator, RefreshControl, Alert, Platform } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { NotificationBell } from "../../components/NotificationBell";
import { Colors } from "../../theme/colors";
import { getMyRides } from "../../services/api";
import { methodLabel } from "../../constants/payments";
import { useLanguage } from "../../components/LanguageContext";
import { Pager, usePaged } from "../../components/Pager";
import { BrandLoader } from "../../components/BrandLoader";
import { PassengerBrandBar, usePassengerBrand } from "../../components/PassengerBrandBar";

const GREY = "#7A868C";
const DONE = ["completed", "cancelled"];
const num = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const idOf = (r) => String(r._id || r.id || "");
const paidOf = (r) => Number(r.amountPaid ?? r.fare ?? 0) || 0;
// "Thu, 24 Dec · 11:58"
const dateText = (r) => {
  const d = new Date(r.createdAt || r.updatedAt || 0);
  if (Number.isNaN(d.getTime()) || !d.getTime()) return "";
  return `${d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })} · ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const STATUS_COLOR = { completed: "#15803D", cancelled: Colors.danger };

export function ClientTripHistoryScreen({ navigation }) {
  const { t } = useLanguage();
  const brand = usePassengerBrand();
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("past");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await getMyRides();
      const list = [...(res.data || [])].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      setRides(list);
    } catch (e) {
      setError(e.message || t("Could not load your trips."));
    } finally { setLoading(false); setRefreshing(false); }
  }, [t]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const past = useMemo(() => rides.filter((r) => DONE.includes(String(r.status || "").toLowerCase())), [rides]);
  const upcoming = useMemo(() => rides.filter((r) => !DONE.includes(String(r.status || "").toLowerCase())), [rides]);
  const shown = tab === "past" ? past : upcoming;
  const paged = usePaged(shown, { resetKey: tab });

  const summary = useMemo(() => {
    const done = past.filter((r) => r.status === "completed");
    return {
      trips: done.length,
      km: done.reduce((s, r) => s + (Number(r.distance) || 0), 0),
      spent: done.reduce((s, r) => s + paidOf(r), 0),
      cancelled: past.length - done.length,
    };
  }, [past]);

  // Download: every trip as a CSV file, shared to Files, email, WhatsApp...
  const download = async () => {
    if (!rides.length) { Alert.alert(t("Trip history"), t("No trips yet!")); return; }
    if (Platform.OS === "web") { Alert.alert(t("Trip history"), t("Downloading works in the phone app.")); return; }
    setSaving(true);
    try {
      const FileSystem = require("expo-file-system/legacy");
      const Sharing = require("expo-sharing");
      const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const rows = [["Booking", "Date", "From", "To", "Vehicle", "Distance (km)", "Fare (RWF)", "Payment", "Status"]];
      rides.forEach((r) => rows.push([
        idOf(r).slice(-6).toUpperCase(),
        r.createdAt ? new Date(r.createdAt).toISOString().slice(0, 16).replace("T", " ") : "",
        r.pickup?.address || "", r.dropoff?.address || "",
        r.categorySnapshot?.name || "", Number(r.distance) || "", paidOf(r) || "",
        methodLabel(r.paymentMethod || "cash"), String(r.status || "").replace(/_/g, " "),
      ]));
      const path = `${FileSystem.cacheDirectory}direct-ride-trips-${new Date().toISOString().slice(0, 10)}.csv`;
      await FileSystem.writeAsStringAsync(path, rows.map((r) => r.map(cell).join(",")).join("\n"));
      if (!(await Sharing.isAvailableAsync())) throw new Error(t("Sharing is not available on this device."));
      await Sharing.shareAsync(path, { mimeType: "text/csv", UTI: "public.comma-separated-values-text", dialogTitle: t("Trip history") });
    } catch (e) {
      Alert.alert(t("Trip history"), e.message || t("Could not save. Try again."));
    } finally { setSaving(false); }
  };

  return (
    <View style={styles.page}>
      <PassengerBrandBar />
      <SafeAreaView edges={brand ? [] : ["top"]} style={styles.header}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headBtn} accessibilityRole="button" accessibilityLabel={t("Back")} testID="history-back">
            <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.title}>{t("Trip history")}</Text>
          {brand ? null : <NotificationBell />}
          <TouchableOpacity onPress={download} disabled={saving} style={[styles.headBtn, styles.right]} accessibilityRole="button" accessibilityLabel={t("Download trip history")} testID="history-download">
            {saving ? <ActivityIndicator color={Colors.primary} /> : <MaterialCommunityIcons name="download" size={26} color={Colors.textPrimary} />}
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      <View style={styles.tabs}>
        {[["past", t("Past trips")], ["upcoming", t("Upcoming")]].map(([key, label]) => {
          const on = tab === key;
          return (
            <TouchableOpacity key={key} onPress={() => setTab(key)} style={[styles.tab, on && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }} testID={`history-tab-${key}`}>
              <Text style={[styles.tabText, on && styles.tabTextOn]} keepColor>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />} contentContainerStyle={styles.scroll}>
        {tab === "past" && summary.trips + summary.cancelled > 0 ? (
          <View style={styles.summary}>
            <View style={styles.stat}><Text style={styles.statValue}>{summary.trips}</Text><Text style={styles.statLabel}>{t("Trips")}</Text></View>
            <View style={styles.stat}><Text style={styles.statValue}>{num(summary.km)}</Text><Text style={styles.statLabel}>km</Text></View>
            <View style={styles.stat}><Text style={styles.statValue}>{num(summary.spent)}</Text><Text style={styles.statLabel}>{t("RWF spent")}</Text></View>
            <View style={styles.stat}><Text style={styles.statValue}>{summary.cancelled}</Text><Text style={styles.statLabel}>{t("Cancelled")}</Text></View>
          </View>
        ) : null}

        {loading ? (
          <BrandLoader />
        ) : error ? (
          <TouchableOpacity onPress={load} style={styles.empty}><Text style={styles.error}>{error} · {t("tapToRetry")}</Text></TouchableOpacity>
        ) : !shown.length ? (
          <View style={styles.empty}>
            <MaterialCommunityIcons name="history" size={46} color={Colors.primary} />
            <Text style={styles.emptyText}>{tab === "past" ? t("No trips yet!") : t("No upcoming trips.")}</Text>
          </View>
        ) : (
          <View style={styles.list}>
            {paged.rows.map((r) => {
              const status = String(r.status || "").toLowerCase();
              const fare = paidOf(r);
              return (
                <TouchableOpacity key={idOf(r)} onPress={() => navigation.navigate("ClientRideDetails", { rideId: idOf(r) })} style={styles.row} accessibilityRole="button" testID={`history-ride-${idOf(r)}`}>
                  <View style={styles.rowTop}>
                    <Text style={styles.date}>{dateText(r)}</Text>
                    <Text style={styles.fare}>{fare ? `${num(fare)} RWF` : "—"}</Text>
                  </View>
                  <View style={styles.stop}><View style={[styles.dot, { backgroundColor: Colors.primary }]} /><Text style={styles.addr} numberOfLines={1}>{r.pickup?.address || "-"}</Text></View>
                  <View style={styles.stop}><View style={[styles.dot, { backgroundColor: Colors.accent }]} /><Text style={styles.addr} numberOfLines={1}>{r.dropoff?.address || "-"}</Text></View>
                  <View style={styles.rowTop}>
                    <Text style={styles.meta}>{[r.categorySnapshot?.name, Number(r.distance) ? `${r.distance} km` : "", methodLabel(r.paymentMethod || "cash")].filter(Boolean).join(" · ")}</Text>
                    <Text style={[styles.status, { color: STATUS_COLOR[status] || Colors.primary }]}>{t(status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()))}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
            <Pager paged={paged} style={{ marginTop: 8 }} />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#FAFAFA" },
  header: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#E6E8E9" },
  headerRow: { flexDirection: "row", alignItems: "center", height: 50, paddingHorizontal: 14 },
  headBtn: { width: 44, height: 44, justifyContent: "center" },
  right: { alignItems: "flex-end" },
  title: { flex: 1, fontSize: 17, fontWeight: "800", color: Colors.textPrimary, marginLeft: 6 },
  tabs: { flexDirection: "row", gap: 4, padding: 4, backgroundColor: Colors.white },
  tab: { flex: 1, height: 46, borderRadius: 4, borderWidth: 1, borderColor: Colors.primary, alignItems: "center", justifyContent: "center", backgroundColor: Colors.white },
  tabOn: { backgroundColor: Colors.primary },
  tabText: { fontSize: 16, color: Colors.primary },
  tabTextOn: { color: Colors.white, fontWeight: "700" },
  scroll: { paddingBottom: 30 },
  summary: { flexDirection: "row", backgroundColor: Colors.primaryDark, paddingVertical: 10, paddingHorizontal: 8 },
  stat: { flex: 1, alignItems: "center" },
  statValue: { fontSize: 18, fontWeight: "900", color: Colors.accent },
  statLabel: { fontSize: 12, color: "#C9DCE2", marginTop: 2 },
  empty: { backgroundColor: "#F0F0F0", alignItems: "center", paddingVertical: 34, gap: 14 },
  emptyText: { fontSize: 15, color: GREY },
  error: { color: Colors.danger, fontSize: 14, textAlign: "center", paddingHorizontal: 20 },
  list: { padding: 12, gap: 10 },
  row: { backgroundColor: Colors.white, borderRadius: 8, padding: 14, gap: 6, borderWidth: 1, borderColor: "#ECEEEF" },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  date: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary },
  fare: { fontSize: 15, fontWeight: "900", color: Colors.textPrimary },
  stop: { flexDirection: "row", alignItems: "center", gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  addr: { flex: 1, fontSize: 14, color: "#3D484E" },
  meta: { flex: 1, fontSize: 12.5, color: GREY },
  status: { fontSize: 12.5, fontWeight: "800" },
});
