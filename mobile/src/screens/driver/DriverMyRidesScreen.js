// Driver > My trips: every ride of this driver on one page, in the passenger "My bookings" look.
// Requests: new rides waiting for an answer (Accept, or Reject with a reason).
// Active and Completed: accepted rides; the trip steps (Arrived, Confirm pickup, Start trip
// with the code, Complete) are on the Trip page. Each card shows the status, pickup time,
// route, fare (with its breakdown), the passenger with chat and call, and the stars the
// passenger gave. Tapping a card opens the trip.
import React, { useCallback, useMemo, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl, Alert, Linking, ScrollView, TextInput } from "../../ui/native";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { getDriverRides, getUserRatings, acceptRide, rejectRide } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { Pager, usePaged } from "../../components/Pager";
import { PageHeader, SummaryBand, StatusPill, Empty, GREY } from "../../components/ui/Kit";
import { useLanguage } from "../../components/LanguageContext";
import { BrandLoader } from "../../components/BrandLoader";
import { Skeleton } from "../../components/Motion";

// Not yet accepted: waiting for this driver's answer.
const WAITING = ["requested", "assigned", "time_proposed"];
const ACTIVE = ["accepted", "arrived", "picked_up", "in_progress"];
const FILTERS = [
  { key: "requests", label: "Requests", test: (r) => WAITING.includes(r.status) },
  { key: "all", label: "All", test: () => true },
  { key: "active", label: "Active", test: (r) => ACTIVE.includes(r.status) },
  { key: "completed", label: "Completed", test: (r) => r.status === "completed" },
];
const num = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const money = (n) => (n == null ? "--" : `${num(n)} RWF`);
const idOf = (r) => String(r?._id || r?.id || "");

export function DriverMyRidesScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { t } = useLanguage();
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(""); // the card whose fare breakdown is shown
  const [rejecting, setRejecting] = useState(""); // the request whose reject reason is being typed
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(""); // the request being accepted or rejected
  const chosen = React.useRef(false); // the driver picked a tab: keep it
  const { user } = useAuth();
  const uid = String(user?._id || user?.id || "");
  const [stars, setStars] = useState({}); // ride id → stars the passenger gave

  const load = useCallback(async () => {
    try {
      setError("");
      const [res, rated] = await Promise.all([getDriverRides(), uid ? getUserRatings(uid).catch(() => ({ data: [] })) : { data: [] }]);
      const list = (res.data || []).filter((r) => r.status !== "cancelled");
      setRides(list);
      // Opens on Requests when something is waiting, otherwise on All.
      if (!chosen.current) setFilter(list.some((r) => WAITING.includes(r.status)) ? "requests" : "all");
      setStars(Object.fromEntries((rated.data || []).filter((x) => !x.fromRole || x.fromRole === "passenger").map((x) => [String(x.ride?._id || x.ride), Number(x.stars)])));
    } catch (e) {
      setError(e.message || t("Failed to load rides"));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t, uid]);

  useFocusEffect(useCallback(() => { load(); const timer = setInterval(load, 30000); return () => clearInterval(timer); }, [load]));
  // Home's VIEW REQUEST opens this page on Requests.
  useFocusEffect(useCallback(() => {
    if (route.params?.tab) { chosen.current = true; setFilter(route.params.tab); navigation.setParams({ tab: undefined }); }
  }, [route.params?.tab, navigation]));
  const pick = (key) => { chosen.current = true; setFilter(key); };

  const accept = (ride) => {
    Alert.alert(t("Accept ride"), `${ride.passenger?.name || t("Passenger")} · ${ride.dropoff?.address || ""}`, [
      { text: t("Cancel"), style: "cancel" },
      { text: t("Accept"), onPress: async () => {
        const id = idOf(ride);
        setBusy(id);
        try { await acceptRide(id); Alert.alert(t("Ride accepted"), t("Navigate to the pickup location.")); load(); }
        catch (e) { Alert.alert(t("Failed"), e.message || t("Could not accept ride.")); }
        finally { setBusy(""); }
      } },
    ]);
  };
  const reject = async (ride) => {
    if (!reason.trim()) { Alert.alert(t("Reason required"), t("Please provide a reason for rejection.")); return; }
    const id = idOf(ride);
    setBusy(id);
    try { await rejectRide(id, reason.trim()); Alert.alert(t("Ride rejected"), t("The passenger will be notified.")); setRejecting(""); setReason(""); load(); }
    catch (e) { Alert.alert(t("Failed"), e.message || t("Could not reject ride.")); }
    finally { setBusy(""); }
  };

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, rides.filter(f.test).length])), [rides]);
  const shown = useMemo(() => rides.filter((FILTERS.find((f) => f.key === filter) || FILTERS[0]).test), [rides, filter]);
  const paged = usePaged(shown, { resetKey: filter });
  const earned = useMemo(() => rides.filter((r) => r.status === "completed").reduce((s, r) => s + Number(r.fare || 0), 0), [rides]);

  const call = (p) => {
    if (p?.phoneHidden || !p?.phone) { Alert.alert(t("Call passenger"), t("The passenger's number is hidden. Use the chat.")); return; }
    Linking.openURL(`tel:${String(p.phone).replace(/[^\d+]/g, "")}`).catch(() => Alert.alert(t("Call passenger"), p.phone));
  };

  const renderItem = ({ item }) => {
    const id = idOf(item);
    const given = stars[id];
    const live = !["completed", "cancelled"].includes(item.status);
    const waiting = WAITING.includes(item.status);
    const meta = [item.categorySnapshot?.name, item.passengers ? `${item.passengers} ${t(item.passengers === 1 ? "passenger" : "passengers")}` : "", Number(item.distance) > 0 ? `${item.distance} km` : "", item.assignedPlateNumber].filter(Boolean).join(" · ");
    const breakdown = item.pricing?.breakdown || [];
    return (
      <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate("DriverTrip", { rideId: id })} style={styles.card} testID={`driver-ride-${id}`}>
        <View style={styles.cardTop}>
          <StatusPill status={item.status} />
          <Text style={styles.when} numberOfLines={1}>{item.scheduledTime || item.requestedTime || t("Now")}</Text>
        </View>

        <View style={styles.route}>
          <View style={styles.rails}><View style={[styles.dot, { backgroundColor: Colors.primary }]} /><View style={styles.rail} /><View style={[styles.dot, styles.dotEnd]} /></View>
          <View style={styles.flex}>
            <Text style={styles.addr} numberOfLines={1}>{item.pickup?.address || "-"}</Text>
            <Text style={[styles.addr, styles.addrEnd]} numberOfLines={1}>{item.dropoff?.address || "-"}</Text>
          </View>
        </View>

        <TouchableOpacity onPress={() => setOpen(open === id ? "" : id)} disabled={!breakdown.length} style={styles.fareRow} testID="driver-fare-breakdown">
          <Text style={styles.meta} numberOfLines={1}>{meta}</Text>
          <Text style={styles.fare}>{money(item.fare)}</Text>
          {breakdown.length ? <MaterialCommunityIcons name={open === id ? "chevron-up" : "chevron-down"} size={18} color={GREY} /> : null}
        </TouchableOpacity>
        {open === id ? (
          <View style={styles.priceBox}>
            {breakdown.map((l, i) => (
              <View key={i} style={styles.priceLine}><Text style={styles.priceLabel} numberOfLines={1}>{l.label}</Text><Text style={styles.priceAmount}>{money(l.amount)}</Text></View>
            ))}
            {item.pricing?.final?.waitingFee ? (
              <View style={styles.priceLine}><Text style={styles.priceLabel} numberOfLines={1}>{t("Waiting at pickup")} · {item.pricing.final.chargedWaitingMinutes} min</Text><Text style={styles.priceAmount}>{money(item.pricing.final.waitingFee)}</Text></View>
            ) : null}
            {item.pricing?.route?.approximate ? <Text style={styles.priceNote}>{t("Distance estimated (no route service)")}</Text> : null}
          </View>
        ) : null}
        {item.flightDetails ? <Text style={styles.extra} numberOfLines={1}>✈ {item.flightDetails}</Text> : null}
        {item.rentalUntil ? <Text style={styles.extra} numberOfLines={1}>{t("Rental")}: {item.requestedTime} → {item.rentalUntil}</Text> : null}
        {item.returnTrip ? <Text style={styles.extra} numberOfLines={1}>{t("Return Trip")}</Text> : null}
        {waiting && item.driverNote ? <Text style={styles.note}>{item.driverNote}</Text> : null}

        <View style={styles.person}>
          <View style={styles.avatar}><MaterialCommunityIcons name="account" size={20} color={GREY} /></View>
          <View style={styles.flex}>
            <Text style={styles.personName} numberOfLines={1}>{item.passenger?.name || t("Passenger")}</Text>
            <Text style={styles.personSub} numberOfLines={1}>{item.passenger?.phoneHidden ? t("Number hidden · use the chat") : item.passenger?.phone || ""}</Text>
          </View>
          {live ? (
            <>
              <TouchableOpacity onPress={() => navigation.navigate("DriverChat", { rideId: id })} style={styles.roundBtn} accessibilityRole="button" accessibilityLabel={t("Chat")} testID={`driver-ride-chat-${id}`}>
                <MaterialCommunityIcons name="message-text-outline" size={19} color={Colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => call(item.passenger)} style={styles.roundBtn} accessibilityRole="button" accessibilityLabel={t("Call passenger")}>
                <MaterialCommunityIcons name="phone-outline" size={19} color={Colors.primary} />
              </TouchableOpacity>
            </>
          ) : null}
        </View>

        {/* Request: accept or reject. Active: continue on the Trip page. Completed: the passenger's stars. */}
        {waiting ? (
          rejecting === id ? (
            <View style={styles.rejectBox}>
              <TextInput style={styles.input} value={reason} onChangeText={setReason} placeholder={t("Reason, e.g. Too far away")} multiline />
              <View style={styles.btnRow}>
                <TouchableOpacity onPress={() => { setRejecting(""); setReason(""); }} style={[styles.halfBtn, styles.outlineBtn]} disabled={busy === id}>
                  <Text style={styles.outlineText} keepColor>{t("Cancel")}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => reject(item)} style={[styles.halfBtn, styles.dangerBtn]} disabled={busy === id || !reason.trim()} testID={`driver-reject-confirm-${id}`}>
                  {busy === id ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.stepText} keepColor>{t("REJECT")}</Text>}
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.btnRow}>
              <TouchableOpacity onPress={() => { setRejecting(id); setReason(""); }} style={[styles.halfBtn, styles.outlineDanger]} disabled={busy === id} testID={`driver-reject-${id}`}>
                <Text style={styles.dangerText} keepColor>{t("REJECT")}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => accept(item)} style={[styles.halfBtn, styles.acceptBtn]} disabled={busy === id} testID={`driver-accept-${id}`}>
                {busy === id ? <ActivityIndicator color="#fff" size="small" /> : (
                  <><MaterialCommunityIcons name="check" size={18} color={Colors.white} /><Text style={styles.stepText} keepColor>{t("ACCEPT")}</Text></>
                )}
              </TouchableOpacity>
            </View>
          )
        ) : ACTIVE.includes(item.status) ? (
          <TouchableOpacity onPress={() => navigation.navigate("DriverTrip", { rideId: id })} style={styles.stepBtn} accessibilityRole="button" testID={`driver-ride-open-${id}`}>
            <MaterialCommunityIcons name="navigation-variant" size={18} color={Colors.white} />
            <Text style={styles.stepText} keepColor>{t("CONTINUE TRIP")}</Text>
          </TouchableOpacity>
        ) : item.status === "completed" ? (
          <View style={styles.rated}>
            {given ? (
              <>
                {[1, 2, 3, 4, 5].map((i) => <MaterialCommunityIcons key={i} name={given >= i ? "star" : "star-outline"} size={16} color={given >= i ? Colors.accent : "#C5CCD0"} />)}
                <Text style={styles.ratedText}>{Math.round((given / 5) * 100)}%</Text>
              </>
            ) : <Text style={styles.ratedNone}>{t("Not rated yet")}</Text>}
          </View>
        ) : null}
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.page}>
      <PageHeader title={t("My trips")} menu />
      <SummaryBand items={[
        { value: counts.requests || 0, label: t("Requests") },
        { value: counts.active || 0, label: t("Active") },
        { value: counts.completed || 0, label: t("Completed") },
        { value: num(earned), label: t("RWF earned") },
      ]} />
      <View style={styles.head}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {FILTERS.map((f) => {
            const on = filter === f.key;
            return (
              <TouchableOpacity key={f.key} onPress={() => pick(f.key)} style={[styles.chip, on && styles.chipOn]} accessibilityRole="tab" accessibilityState={{ selected: on }} testID={`driver-rides-filter-${f.key}`}>
                <Text style={[styles.chipText, on && styles.chipTextOn]} keepColor>{t(f.label)}</Text>
                {counts[f.key] ? <Text style={[styles.chipCount, on && styles.chipTextOn]} keepColor>{counts[f.key]}</Text> : null}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? <Skeleton rows={4} style={{ padding: 14 }} /> : (
        <FlatList
          data={paged.rows}
          keyExtractor={idOf}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[Colors.primary]} />}
          ListHeaderComponent={error ? <TouchableOpacity onPress={load} style={styles.errorBox}><Text style={styles.errorText}>{error} · {t("tapToRetry")}</Text></TouchableOpacity> : null}
          ListEmptyComponent={!error ? <Empty icon="map-marker-path" title={filter === "requests" ? t("No new ride requests") : filter === "all" ? t("No trips yet") : t("Nothing here")} sub={filter === "requests" ? t("Stay online. Incoming ride requests will appear here.") : t("Your accepted and completed rides will appear here.")} /> : null}
          ListFooterComponent={<Pager paged={paged} style={{ marginTop: 4 }} />}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F4F6F7" },
  flex: { flex: 1, minWidth: 0 },
  head: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#E6E8E9" },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: "#EEF1F2" },
  chipOn: { backgroundColor: Colors.primary },
  chipText: { fontSize: 14, fontWeight: "700", color: "#3D484E" },
  chipTextOn: { color: Colors.white },
  chipCount: { fontSize: 12, fontWeight: "800", color: GREY },
  list: { padding: 14, paddingBottom: 30 },
  card: { backgroundColor: Colors.white, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: "#E9EDEF" },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  when: { flexShrink: 1, fontSize: 13, fontWeight: "600", color: GREY },
  route: { flexDirection: "row", gap: 12, marginTop: 12 },
  rails: { alignItems: "center", paddingTop: 5 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotEnd: { backgroundColor: Colors.accent, borderRadius: 2 },
  rail: { width: 2, height: 18, backgroundColor: "#DDE3E6", marginVertical: 3 },
  addr: { fontSize: 15, fontWeight: "600", color: Colors.textPrimary },
  addrEnd: { marginTop: 11 },
  fareRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#F0F2F3" },
  meta: { flex: 1, fontSize: 13, color: GREY },
  fare: { fontSize: 17, fontWeight: "900", color: Colors.textPrimary },
  priceBox: { marginTop: 8, padding: 10, borderRadius: 8, backgroundColor: "#F6F8F9", gap: 4 },
  priceLine: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  priceLabel: { flex: 1, fontSize: 12.5, color: GREY },
  priceAmount: { fontSize: 12.5, fontWeight: "700", color: Colors.textPrimary },
  priceNote: { fontSize: 11.5, color: GREY, fontStyle: "italic" },
  extra: { fontSize: 13, color: GREY, marginTop: 6 },
  person: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12, padding: 10, borderRadius: 10, backgroundColor: "#F6F8F9" },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#E2E5E7", alignItems: "center", justifyContent: "center" },
  personName: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary },
  personSub: { fontSize: 12.5, color: GREY, marginTop: 1 },
  roundBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.white, borderWidth: 1, borderColor: "#D5E4E8", alignItems: "center", justifyContent: "center" },
  stepBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 44, borderRadius: 6, backgroundColor: Colors.primary, marginTop: 12 },
  rated: { flexDirection: "row", alignItems: "center", gap: 2, marginTop: 10 },
  ratedText: { marginLeft: 6, fontSize: 12.5, fontWeight: "800", color: "#15803D" },
  ratedNone: { fontSize: 12.5, color: GREY },
  stepText: { color: Colors.white, fontSize: 14.5, fontWeight: "800", letterSpacing: 0.4 },
  note: { marginTop: 8, padding: 8, borderRadius: 8, backgroundColor: "#FEF3C7", color: "#92400E", fontSize: 12.5 },
  btnRow: { flexDirection: "row", gap: 10, marginTop: 12 },
  halfBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 44, borderRadius: 6 },
  acceptBtn: { backgroundColor: Colors.primary },
  dangerBtn: { backgroundColor: "#B91C1C" },
  outlineDanger: { borderWidth: 1.5, borderColor: "#B91C1C" },
  dangerText: { color: "#B91C1C", fontSize: 14.5, fontWeight: "800", letterSpacing: 0.4 },
  outlineBtn: { borderWidth: 1.5, borderColor: Colors.primary },
  outlineText: { color: Colors.primary, fontSize: 14.5, fontWeight: "800" },
  rejectBox: { marginTop: 12 },
  input: { borderWidth: 1, borderColor: "#ECEEEF", borderRadius: 8, padding: 10, minHeight: 56, fontSize: 14, color: Colors.textPrimary, backgroundColor: "#F6F8F9", textAlignVertical: "top" },
  errorBox: { marginBottom: 10, padding: 14, borderRadius: 10, backgroundColor: "#FEF2F2" },
  errorText: { color: Colors.danger, fontSize: 14, textAlign: "center" },
});
