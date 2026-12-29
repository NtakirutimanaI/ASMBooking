// Notifications (bell at the top of every passenger page): ride updates and booking alerts,
// grouped by day, newest first. New ones are highlighted; opening the page marks them read on
// the server. Tapping one about a booking opens the booking; others expand to show the full text.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, FlatList, StyleSheet, RefreshControl, ActivityIndicator, TouchableOpacity } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { getNotifications, markNotificationsRead } from "../../services/api";
import { Pager, usePaged } from "../../components/Pager";
import { useLanguage } from "../../components/LanguageContext";
import { useAuth } from "../../context/AuthContext";
import { BrandLoader } from "../../components/BrandLoader";
import { Skeleton } from "../../components/Motion";
import { PassengerBrandBar, usePassengerBrand } from "../../components/PassengerBrandBar";
import { SmsPopup, isSmsNotification } from "../../components/SmsPopup";

const GREY = "#7A868C";
const DAY_MS = 24 * 60 * 60 * 1000;

// Old one-time codes are hidden in the history; the trip code message is meant to be read.
const sanitizeMessage = (msg, title) => (!msg ? "" : /trip code/i.test(String(title || "")) ? String(msg) : String(msg).replace(/\b\d{4,6}\b/g, "[code]"));
const rideIdOf = (item) => {
  const r = item?.ride;
  const id = r && typeof r === "object" ? r._id || r.id : r;
  return id ? String(id) : "";
};

// What the notification is about: icon and colours.
const KINDS = [
  { test: /cancel|declin|reject|fail/, icon: "close-circle", color: "#DC2626", soft: "#FEE2E2" },
  { test: /complet|done|finish|thank/, icon: "flag-checkered", color: "#15803D", soft: "#DCFCE7" },
  { test: /pay|paid|refund|receipt|wallet|charge|fee/, icon: "cash-check", color: "#15803D", soft: "#DCFCE7" },
  { test: /assign|match|accept|driver/, icon: "car-connected", color: Colors.primary, soft: "#E0F0F4" },
  { test: /arriv|on the way|picked|start|trip/, icon: "map-marker-radius", color: Colors.primary, soft: "#E0F0F4" },
  { test: /time|reschedul|propos|schedul/, icon: "clock-edit-outline", color: "#B45309", soft: "#FEF3C7" },
  { test: /promo|offer|voucher|discount/, icon: "tag-heart", color: "#B45309", soft: "#FEF3C7" },
  { test: /request|book/, icon: "clock-outline", color: Colors.primary, soft: "#E0F0F4" },
  { test: /sos|safety|emergency/, icon: "shield-alert", color: "#DC2626", soft: "#FEE2E2" },
];
const kindOf = (title) => KINDS.find((k) => k.test.test(String(title || "").toLowerCase())) || { icon: "bell", color: Colors.primary, soft: "#E0F0F4" };

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function ClientNotificationsScreen() {
  const { user } = useAuth();
  const isDriver = user?.role === "driver";
  const navigation = useNavigation();
  const { t } = useLanguage();
  const brand = usePassengerBrand();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("all"); // "all" | "new"
  const [open, setOpen] = useState(""); // expanded notification id

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await getNotifications();
      const data = [...(res.data || [])].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      setNotifications(data);
    } catch (e) {
      setError(e.message || t("Could not load notifications."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => { load(); }, [load]);

  // Opening the page marks everything read on the server; the list keeps showing what was new.
  const newCount = notifications.filter((n) => !n.read).length;
  useEffect(() => {
    if (!loading && newCount > 0) markNotificationsRead().catch(() => {});
  }, [loading, newCount]);

  const shown = useMemo(() => (tab === "new" ? notifications.filter((n) => !n.read) : notifications), [notifications, tab]);
  const paged = usePaged(shown, { resetKey: tab });

  // The page's rows with a day heading before each new day.
  const rows = useMemo(() => {
    const today = startOfDay(new Date());
    const out = [];
    let last = null;
    paged.rows.forEach((n) => {
      const d = new Date(n.createdAt || 0);
      const day = Number.isNaN(d.getTime()) ? 0 : startOfDay(d);
      if (day !== last) {
        last = day;
        const label = !day ? t("Earlier")
          : day === today ? t("Today")
            : day === today - DAY_MS ? t("Yesterday")
              : d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
        out.push({ heading: true, key: `day-${day}`, label });
      }
      out.push({ key: String(n._id || n.id), item: n });
    });
    return out;
  }, [paged.rows, t]);

  // The time it was received ("14:05"), and how long ago when recent ("5 min ago").
  const timeText = (iso) => {
    const d = new Date(iso || 0);
    if (Number.isNaN(d.getTime()) || !d.getTime()) return { clock: "", ago: "" };
    const mins = Math.floor((Date.now() - d.getTime()) / 60000);
    const clock = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const ago = mins < 1 ? t("Just now") : mins < 60 ? t("{0} min ago", { 0: mins }) : mins < 6 * 60 ? t("{0} h ago", { 0: Math.floor(mins / 60) }) : "";
    return { clock, ago };
  };

  // Debt notifications open like a text message (SmsPopup).
  const [sms, setSms] = useState(null);
  const onPress = (item) => {
    if (isSmsNotification(item.title)) { setSms(item); return; }
    const rideId = rideIdOf(item);
    // Drivers open the trip; passengers open the booking; administrators open Trips.
    if (rideId && user?.role === "admin") navigation.navigate("Admin", { screen: "AdminRides" });
    else if (rideId) navigation.navigate(isDriver ? "DriverTrip" : "ClientRideDetails", { rideId });
    else setOpen((v) => (v === String(item._id || item.id) ? "" : String(item._id || item.id)));
  };

  const renderRow = ({ item: row }) => {
    if (row.heading) return <Text style={styles.day}>{row.label}</Text>;
    const n = row.item;
    const isNew = !n.read;
    const kind = kindOf(n.title);
    const rideId = rideIdOf(n);
    const expanded = open === row.key;
    const when = timeText(n.createdAt);
    return (
      <TouchableOpacity onPress={() => onPress(n)} activeOpacity={0.75} style={[styles.card, isNew && styles.cardNew]} accessibilityRole="button" accessibilityHint={rideId ? t("Opens the booking") : undefined} testID={`notification-${row.key}`}>
        {isNew ? <View style={styles.newBar} /> : null}
        <View style={[styles.icon, { backgroundColor: kind.soft }]}>
          <MaterialCommunityIcons name={kind.icon} size={22} color={kind.color} />
        </View>
        <View style={styles.body}>
          <View style={styles.topRow}>
            <Text style={[styles.title, !isNew && styles.titleRead]} numberOfLines={2}>{n.title || t("Notification")}</Text>
            <View style={styles.timeBox}>
              <Text style={[styles.time, isNew && styles.timeNew]}>{when.clock}</Text>
              {when.ago ? <Text style={styles.ago}>{when.ago}</Text> : null}
            </View>
          </View>
          <Text style={styles.message} numberOfLines={expanded ? undefined : 3}>{sanitizeMessage(n.message, n.title)}</Text>
          {rideId ? (
            <View style={styles.footer}>
              <View style={styles.chip}>
                <MaterialCommunityIcons name="ticket-confirmation-outline" size={13} color={Colors.primary} />
                <Text style={styles.chipText} keepColor>{t("Booking")} #{rideId.slice(-6).toUpperCase()}</Text>
              </View>
              <View style={styles.flex} />
              <Text style={styles.open} keepColor>{t("View")}</Text>
              <MaterialCommunityIcons name="chevron-right" size={18} color={Colors.primary} />
            </View>
          ) : null}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.page} edges={brand ? [] : ["top"]}>
      <PassengerBrandBar />
      <View style={styles.header}>
        {navigation.canGoBack() ? (
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel={t("Back")} testID="notifications-back">
            <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
          </TouchableOpacity>
        ) : null}
        <View style={styles.flex}>
          <Text style={styles.pageTitle}>{t("Notifications")}</Text>
          <Text style={styles.subtitle}>{newCount ? t("{0} new", { 0: newCount }) : t("Ride updates and booking alerts")}</Text>
        </View>
        {/* Administrators also send notifications to passengers and drivers from here. */}
        {user?.role === "admin" ? (
          <TouchableOpacity onPress={() => navigation.navigate("Admin", { screen: "AdminNotifications" })} style={styles.sendBtn} accessibilityRole="button" testID="notifications-send">
            <MaterialCommunityIcons name="send-outline" size={17} color={Colors.white} />
            <Text style={styles.sendText} keepColor>{t("SEND")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.tabs}>
        {[["all", t("All"), notifications.length], ["new", t("New"), newCount]].map(([key, label, count]) => {
          const on = tab === key;
          return (
            <TouchableOpacity key={key} onPress={() => setTab(key)} style={[styles.tab, on && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }} testID={`notifications-tab-${key}`}>
              <Text style={[styles.tabText, on && styles.tabTextOn]} keepColor>{label}</Text>
              {count ? <View style={[styles.count, on && styles.countOn]}><Text style={[styles.countText, on && styles.countTextOn]} keepColor>{count > 99 ? "99+" : count}</Text></View> : null}
            </TouchableOpacity>
          );
        })}
      </View>

      <FlatList
        data={loading ? [] : rows}
        keyExtractor={(r) => r.key}
        renderItem={renderRow}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[Colors.primary]} />}
        ListHeaderComponent={loading ? <Skeleton rows={5} style={{ marginTop: 14 }} /> : error ? (
          <TouchableOpacity onPress={load} style={styles.errorBox}><Text style={styles.errorText}>{error} · {t("tapToRetry")}</Text></TouchableOpacity>
        ) : null}
        ListEmptyComponent={!loading && !error ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><MaterialCommunityIcons name={tab === "new" ? "bell-check-outline" : "bell-outline"} size={40} color={Colors.primary} /></View>
            <Text style={styles.emptyTitle}>{tab === "new" ? t("You're all caught up") : t("No notifications yet")}</Text>
            <Text style={styles.emptySub}>{t("Updates about your bookings, drivers and payments appear here.")}</Text>
          </View>
        ) : null}
        ListFooterComponent={<Pager paged={paged} style={{ marginTop: 6 }} />}
      />
      <SmsPopup
        message={sms}
        onClose={() => setSms(null)}
        actionLabel={isDriver && /^debt added/i.test(sms?.title || "") ? t("Pay debt") : null}
        onAction={() => { setSms(null); navigation.navigate("DriverMain", { screen: "DriverEarnings" }); }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  sendBtn: { flexDirection: "row", alignItems: "center", gap: 6, height: 38, paddingHorizontal: 12, borderRadius: 4, backgroundColor: Colors.primary },
  sendText: { color: Colors.white, fontWeight: "800", fontSize: 13, letterSpacing: 0.4 },
  page: { flex: 1, backgroundColor: "#F4F6F7" },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, backgroundColor: Colors.white },
  back: { width: 44, height: 44, justifyContent: "center", marginRight: 2 },
  pageTitle: { fontSize: 21, fontWeight: "800", color: Colors.textPrimary },
  subtitle: { fontSize: 13, color: GREY, marginTop: 2 },
  tabs: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#E6E8E9" },
  tab: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, height: 34, borderRadius: 17, backgroundColor: "#EEF1F2" },
  tabOn: { backgroundColor: Colors.primary },
  tabText: { fontSize: 14, fontWeight: "700", color: "#3D484E" },
  tabTextOn: { color: Colors.white },
  count: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: "#D9DFE2", alignItems: "center", justifyContent: "center" },
  countOn: { backgroundColor: Colors.accent },
  countText: { fontSize: 11, fontWeight: "800", color: "#3D484E" },
  countTextOn: { color: Colors.primaryDark },
  list: { paddingHorizontal: 14, paddingBottom: 30 },
  loader: { marginTop: 40 },
  day: { fontSize: 12.5, fontWeight: "800", color: GREY, textTransform: "uppercase", letterSpacing: 0.6, marginTop: 18, marginBottom: 8, marginLeft: 4 },
  card: { flexDirection: "row", gap: 12, backgroundColor: Colors.white, borderRadius: 12, padding: 14, marginBottom: 8, overflow: "hidden", borderWidth: 1, borderColor: "#E9EDEF" },
  cardNew: { backgroundColor: "#F3FAFC", borderColor: "#CFE6EC" },
  newBar: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4, backgroundColor: Colors.accent },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  body: { flex: 1, minWidth: 0 },
  topRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  title: { flex: 1, fontSize: 15, fontWeight: "800", color: Colors.textPrimary },
  titleRead: { fontWeight: "700", color: "#2F3A40" },
  timeBox: { alignItems: "flex-end", marginTop: 2 },
  time: { fontSize: 12.5, fontWeight: "700", color: GREY },
  ago: { fontSize: 11, color: GREY, marginTop: 1 },
  timeNew: { color: Colors.primary, fontWeight: "700" },
  message: { fontSize: 14, lineHeight: 20, color: "#4A555B", marginTop: 4 },
  footer: { flexDirection: "row", alignItems: "center", marginTop: 10 },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#E0F0F4", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  chipText: { fontSize: 12, fontWeight: "700", color: Colors.primary },
  open: { fontSize: 13, fontWeight: "800", color: Colors.primary },
  errorBox: { marginTop: 16, padding: 14, borderRadius: 10, backgroundColor: "#FEF2F2" },
  errorText: { color: Colors.danger, fontSize: 14, textAlign: "center" },
  empty: { alignItems: "center", paddingTop: 60, paddingHorizontal: 30 },
  emptyIcon: { width: 84, height: 84, borderRadius: 42, backgroundColor: "#E0F0F4", alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, marginTop: 18 },
  emptySub: { fontSize: 14, color: GREY, marginTop: 6, textAlign: "center", lineHeight: 20 },
});
