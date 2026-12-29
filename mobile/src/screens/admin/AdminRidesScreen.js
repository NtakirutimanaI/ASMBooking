// Admin > Trips: every booking, in the app's trip-card look (same functions as the web console).
// Search and filter; tap a trip for its details: payment, waiting and parking (remove a parking
// fee with a reason), assign or reassign a driver with pickup time and plate, ride chat,
// a bill for a completed trip, and cancelling an open trip.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl, Alert, TextInput, Image, ScrollView } from "../../ui/native";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { assignRideDriver, cancelRideAdmin, getAdminDrivers, getAdminRides, getRideCharges, removeRideParkingAdmin } from "../../services/api";
import { methodLabel } from "../../constants/payments";
import { SummaryBand, StatusPill, Empty, GREY } from "../../components/ui/Kit";
import { Pager, usePaged } from "../../components/Pager";
import { useLanguage } from "../../components/LanguageContext";
import { BrandLoader } from "../../components/BrandLoader";

const WAITING = ["requested", "assigned", "time_proposed"];
const ACTIVE = ["accepted", "arrived", "picked_up", "in_progress"];
const FILTERS = [
  { key: "all", label: "All", test: () => true },
  { key: "waiting", label: "Waiting", test: (r) => WAITING.includes(r.status) },
  { key: "active", label: "Active", test: (r) => ACTIVE.includes(r.status) },
  { key: "completed", label: "Completed", test: (r) => r.status === "completed" },
  { key: "cancelled", label: "Cancelled", test: (r) => r.status === "cancelled" },
];
const idOf = (r) => String(r?._id || r?.id || "");
const num = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const money = (n) => `${num(n)} RWF`;
const isOpen = (r) => !["completed", "cancelled"].includes(r.status);

export function AdminRidesScreen({ navigation }) {
  const { t } = useLanguage();
  const [rides, setRides] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState(""); // trip whose details are shown

  const load = useCallback(async () => {
    try {
      setError("");
      const [ridesRes, driversRes] = await Promise.all([getAdminRides(), getAdminDrivers()]);
      setRides(ridesRes.data || []);
      setDrivers((driversRes.data || []).filter((d) => d.role === "driver"));
    } catch (e) {
      setError(e.message || t("Failed to load rides"));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, rides.filter(f.test).length])), [rides]);
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    const test = (FILTERS.find((f) => f.key === filter) || FILTERS[0]).test;
    return rides.filter(test).filter((r) => !term || [idOf(r), r.passenger?.name, r.driver?.name, r.pickup?.address, r.dropoff?.address, r.assignedPlateNumber, r.categorySnapshot?.name]
      .filter(Boolean).some((v) => String(v).toLowerCase().includes(term)));
  }, [rides, filter, q]);
  const paged = usePaged(shown, { resetKey: `${filter}|${q}` });

  const renderItem = ({ item }) => {
    const id = idOf(item);
    const open = openId === id;
    return (
      <View style={[styles.card, open && styles.cardOpen]}>
        <TouchableOpacity activeOpacity={0.85} onPress={() => setOpenId(open ? "" : id)} testID={`admin-ride-${id}`}>
          <View style={styles.cardTop}>
            <StatusPill status={item.status} />
            <Text style={styles.when} numberOfLines={1}>{item.requestedTime || item.scheduledTime || ""}</Text>
            <MaterialCommunityIcons name={open ? "chevron-up" : "chevron-down"} size={20} color={GREY} />
          </View>
          <View style={styles.route}>
            <View style={styles.rails}><View style={[styles.dot, { backgroundColor: Colors.primary }]} /><View style={styles.rail} /><View style={[styles.dot, styles.dotEnd]} /></View>
            <View style={styles.flex}>
              <Text style={styles.addr} numberOfLines={1}>{item.pickup?.address || "-"}</Text>
              <Text style={[styles.addr, styles.addrEnd]} numberOfLines={1}>{item.dropoff?.address || "-"}</Text>
            </View>
          </View>
          <View style={styles.footRow}>
            <Text style={styles.meta} numberOfLines={1}>
              {item.passenger?.name || t("Passenger")} → {item.driver?.name || t("Unassigned")}
              {item.categorySnapshot?.name ? ` · ${item.categorySnapshot.name}` : ""}
            </Text>
            <Text style={styles.fare}>{money(item.fare)}</Text>
          </View>
        </TouchableOpacity>
        {open ? <TripDetails ride={item} drivers={drivers} navigation={navigation} onChanged={load} /> : null}
      </View>
    );
  };

  return (
    <View style={styles.page}>
      <SummaryBand items={[
        { value: counts.waiting || 0, label: t("Waiting") },
        { value: counts.active || 0, label: t("Active") },
        { value: counts.completed || 0, label: t("Completed") },
        { value: counts.cancelled || 0, label: t("Cancelled") },
      ]} />
      <View style={styles.head}>
        <View style={styles.search}>
          <MaterialCommunityIcons name="magnify" size={20} color={GREY} />
          <TextInput style={styles.searchInput} value={q} onChangeText={setQ} placeholder={t("Search passenger, driver, place, plate")} testID="admin-rides-search" />
          {q ? <TouchableOpacity onPress={() => setQ("")} accessibilityLabel={t("Clear")}><MaterialCommunityIcons name="close-circle" size={18} color={GREY} /></TouchableOpacity> : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {FILTERS.map((f) => {
            const on = filter === f.key;
            return (
              <TouchableOpacity key={f.key} onPress={() => setFilter(f.key)} style={[styles.chip, on && styles.chipOn]} accessibilityRole="tab" accessibilityState={{ selected: on }} testID={`admin-rides-filter-${f.key}`}>
                <Text style={[styles.chipText, on && styles.chipTextOn]} keepColor>{t(f.label)}</Text>
                {counts[f.key] ? <Text style={[styles.chipCount, on && styles.chipTextOn]} keepColor>{counts[f.key]}</Text> : null}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? <BrandLoader /> : (
        <FlatList
          data={paged.rows}
          keyExtractor={idOf}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[Colors.primary]} />}
          ListHeaderComponent={error ? <TouchableOpacity onPress={load} style={styles.errorBox}><Text style={styles.errorText}>{error} · {t("tapToRetry")}</Text></TouchableOpacity> : null}
          ListEmptyComponent={!error ? <Empty icon="map-marker-path" title={t("No trips")} sub={q ? t("Nothing matches your search.") : t("Bookings will appear here.")} /> : null}
          ListFooterComponent={<Pager paged={paged} style={{ marginTop: 4 }} />}
        />
      )}
    </View>
  );
}

// The date and time the passenger asked for: a later booking ("YYYY-MM-DD HH:MM"), or "now"
// (the time of booking, shown with the day it was booked). Assignments always use it.
const requestedText = (ride, t) => {
  const v = String(ride?.requestedTime || "").trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(v)) return v;
  const day = ride?.createdAt ? new Date(ride.createdAt) : null;
  const date = day && !Number.isNaN(day.getTime()) ? `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")} ` : "";
  return v ? `${date}${v} · ${t("as soon as possible")}` : t("As soon as possible");
};

// Details of one trip and everything an administrator can do with it.
function TripDetails({ ride, drivers, navigation, onChanged }) {
  const { t } = useLanguage();
  const id = idOf(ride);
  const [driverId, setDriverId] = useState(String(ride.driver?._id || ride.driver || ""));
  const [plate, setPlate] = useState(ride.assignedPlateNumber || "");
  const [busy, setBusy] = useState("");
  const driver = drivers.find((d) => String(d._id) === driverId);
  useEffect(() => { if (driver?.plateNumber && !plate) setPlate(driver.plateNumber); }, [driverId]);

  const assign = async () => {
    if (!driver) { Alert.alert(t("Select driver"), t("Select an available driver.")); return; }
    setBusy("assign");
    try {
      await assignRideDriver(id, { driverId: driver._id, plateNumber: plate.trim() || driver.plateNumber || "" });
      Alert.alert(t("Assigned"), t("Driver and passenger were notified."));
      onChanged();
    } catch (e) { Alert.alert(t("Assign failed"), e.message || t("Could not assign driver")); }
    finally { setBusy(""); }
  };
  const cancel = () => Alert.alert(t("Cancel this booking?"), `${ride.passenger?.name || ""} · ${ride.dropoff?.address || ""}`, [
    { text: t("No"), style: "cancel" },
    { text: t("Cancel booking"), style: "destructive", onPress: async () => {
      setBusy("cancel");
      try { await cancelRideAdmin(id, "Cancelled by admin"); Alert.alert(t("Booking cancelled.")); onChanged(); }
      catch (e) { Alert.alert(t("Failed"), e.message || ""); }
      finally { setBusy(""); }
    } },
  ]);

  const snap = ride.categorySnapshot;
  return (
    <View style={styles.details}>
      <Line label={t("Requested pickup")} value={requestedText(ride, t)} />
      <Line label={t("Passenger")} value={`${ride.passenger?.name || "-"}${ride.passenger?.phone ? ` · ${ride.passenger.phone}` : ""}`} />
      <Line label={t("Driver")} value={`${ride.driver?.name || t("Unassigned")}${ride.assignedPlateNumber ? ` · ${ride.assignedPlateNumber}` : ""}`} />
      <Line label={t("Vehicle category")} value={`${snap?.name || t("Not recorded")}${ride.passengers ? ` · ${ride.passengers} ${t(ride.passengers === 1 ? "passenger" : "passengers")}` : ""}`} />
      {snap?.pricePerKm != null ? <Text style={styles.note}>{t("Priced at booking")}: {num(snap.baseFare)} + {num(snap.pricePerKm)}/km{snap.pricePerMinute ? ` + ${num(snap.pricePerMinute)}/min` : ""}{snap.minimumFare ? ` · min ${num(snap.minimumFare)}` : ""} {snap.currency || "RWF"}</Text> : null}
      <Line label={t("Distance")} value={Number(ride.distance) > 0 ? `${ride.distance} km` : "-"} />
      <Line label={t("Payment")} value={`${methodLabel(ride.paymentMethod || "cash")} · ${t(ride.paymentStatus || "pending")}`} />
      {ride.flightDetails ? <Line label={t("Flight")} value={ride.flightDetails} /> : null}
      {ride.rentalUntil ? <Line label={t("Rental")} value={`${ride.requestedTime} → ${ride.rentalUntil}${ride.rentalDays ? ` (${ride.rentalDays === 1 ? t("1 day") : t("{0} days", { 0: ride.rentalDays })})` : ""}`} /> : null}
      {ride.returnTrip ? <Line label={t("Return Trip")} value={t("There and back: the fare is added twice.")} /> : null}
      <ExtraCharges ride={ride} onChanged={onChanged} />

      {isOpen(ride) ? (
        <View style={styles.assign}>
          <Text style={styles.assignTitle}>{ride.driver ? t("Reassign driver") : t("Assign driver")}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 6 }}>
            {drivers.map((d) => {
              const on = String(d._id) === driverId;
              return (
                <TouchableOpacity key={d._id} style={[styles.driverCard, on && styles.driverOn]} onPress={() => setDriverId(String(d._id))} testID={`admin-assign-driver-${d._id}`}>
                  {d.profileImage ? <Image source={{ uri: d.profileImage }} style={styles.driverAvatar} /> : <View style={[styles.driverAvatar, styles.driverInitial]}><Text style={styles.driverInitialText} keepColor>{(d.name || "D").slice(0, 1).toUpperCase()}</Text></View>}
                  <Text style={styles.driverName} numberOfLines={1}>{d.name}</Text>
                  <Text style={[styles.driverMeta, { color: d.isOnline ? "#15803D" : GREY }]} numberOfLines={1}>{d.isOnline ? t("Online") : t("Offline")}{d.plateNumber ? ` · ${d.plateNumber}` : ""}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <View style={styles.twoCol}>
            <View style={styles.flex}>
              <Text style={styles.label}>{t("Pickup time (requested)")}</Text>
              <View style={[styles.input, styles.readOnly]} testID="admin-assign-time"><Text style={styles.readOnlyText} numberOfLines={2}>{requestedText(ride, t)}</Text></View>
            </View>
            <View style={styles.flex}>
              <Text style={styles.label}>{t("Plate number")}</Text>
              <TextInput style={styles.input} value={plate} onChangeText={setPlate} placeholder="RAB 123 A" autoCapitalize="characters" />
            </View>
          </View>
          <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={assign} disabled={busy === "assign"} testID="admin-assign">
            {busy === "assign" ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnTextOn} keepColor>{t("ASSIGN & NOTIFY")}</Text>}
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.actions}>
        <TouchableOpacity style={[styles.btn, styles.btnOutline]} onPress={() => navigation?.navigate("ChatRoom", { rideId: id })} testID="admin-ride-chat">
          <MaterialCommunityIcons name="message-text-outline" size={17} color={Colors.primary} />
          <Text style={styles.btnText} keepColor>{t("CHAT")}</Text>
        </TouchableOpacity>
        {ride.status === "completed" ? (
          <TouchableOpacity style={[styles.btn, styles.btnOutline]} onPress={() => navigation?.navigate("AdminBilling", { tab: "bills", ride: id })} testID="admin-ride-bill">
            <MaterialCommunityIcons name="receipt-text-outline" size={17} color={Colors.primary} />
            <Text style={styles.btnText} keepColor>{t("BILL")}</Text>
          </TouchableOpacity>
        ) : null}
        {isOpen(ride) ? (
          <TouchableOpacity style={[styles.btn, styles.btnDanger]} onPress={cancel} disabled={busy === "cancel"} testID="admin-ride-cancel">
            <Text style={styles.btnDangerText} keepColor>{t("CANCEL")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const Line = ({ label, value }) => (
  <View style={styles.line}><Text style={styles.lineLabel}>{label}</Text><Text style={styles.lineValue} numberOfLines={2}>{value}</Text></View>
);

// Waiting time and parking fees on a trip. A parking fee can be removed (with a reason sent to
// the passenger and driver) while the trip is unpaid.
function ExtraCharges({ ride, onChanged }) {
  const { t } = useLanguage();
  const id = idOf(ride);
  const has = ride.extraCharges || ride.liveCharges || (ride.parkingFees || []).length || (ride.waitStops || []).length;
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(""); // parking entry whose reason is being typed
  const [reason, setReason] = useState("");
  useEffect(() => {
    setData(null); setError("");
    if (has) getRideCharges(id).then((r) => setData(r.data)).catch((e) => setError(e.message));
  }, [id, has, ride.status, (ride.parkingFees || []).length]);
  if (!has) return null;
  if (error) return <Text style={styles.errorText}>{error}</Text>;
  if (!data) return <ActivityIndicator color={Colors.primary} style={{ marginVertical: 6 }} />;
  const c = data.charges || {};
  const canRemove = !["paid", "processing"].includes(ride.paymentStatus) && ride.status !== "cancelled";
  const remove = async (e) => {
    if (!reason.trim()) { Alert.alert(t("Reason required"), t("The reason is sent to the passenger and the driver.")); return; }
    try { const r = await removeRideParkingAdmin(id, e._id, reason.trim()); setData(r.data); setRemoving(""); setReason(""); onChanged?.(); }
    catch (err) { Alert.alert(t("Failed"), err.message || ""); }
  };
  return (
    <View style={styles.charges}>
      <Text style={styles.chargesTitle}>{t("Waiting & parking")}{ride.status === "completed" ? "" : ` (${t("so far")})`}</Text>
      {data.baseFare != null ? <Line label={t("Trip fare")} value={money(data.baseFare)} /> : null}
      {c.pickupWaiting?.enabled ? <Line label={`${t("Waiting at pickup")} · ${c.pickupWaiting.minutes} min`} value={money(c.pickupWaiting.fee)} /> : null}
      {c.stopWaiting?.enabled ? <Line label={`${t("Waiting at stops")} · ${c.stopWaiting.stops}`} value={money(c.stopWaiting.fee)} /> : null}
      {c.parking?.enabled || (data.parkingFees || []).length ? <Line label={t("Parking")} value={money(c.parking?.fee)} /> : null}
      {(data.parkingFees || []).map((e) => (
        <View key={e._id}>
          <View style={styles.parkRow}>
            <Text style={[styles.parkText, e.status === "removed" && styles.removed]} numberOfLines={1}>{money(e.amount)}{e.note ? ` · ${e.note}` : ""}{e.status === "removed" && e.removedReason ? ` (${e.removedReason})` : ""}</Text>
            {e.status !== "removed" && canRemove ? (
              <TouchableOpacity onPress={() => { setRemoving(removing === e._id ? "" : e._id); setReason(""); }}><Text style={styles.removeLink}>{t("Remove")}</Text></TouchableOpacity>
            ) : null}
          </View>
          {removing === e._id ? (
            <View style={styles.twoCol}>
              <TextInput style={[styles.input, styles.flex]} value={reason} onChangeText={setReason} placeholder={t("Reason (sent to passenger and driver)")} />
              <TouchableOpacity style={[styles.btn, styles.btnDanger, { flex: 0, paddingHorizontal: 14 }]} onPress={() => remove(e)}><Text style={styles.btnDangerText} keepColor>{t("Remove")}</Text></TouchableOpacity>
            </View>
          ) : null}
        </View>
      ))}
      <Line label={t("Extra charges")} value={money(c.total)} />
    </View>
  );
}

const styles = StyleSheet.create({
  readOnly: { backgroundColor: "#F1F4F6", justifyContent: "center" },
  readOnlyText: { color: "#1F2A30", fontWeight: "700", fontSize: 13 },
  page: { flex: 1, backgroundColor: "#F4F6F7" },
  flex: { flex: 1, minWidth: 0 },
  head: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#E6E8E9", paddingTop: 10 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 16, paddingHorizontal: 12, height: 42, borderRadius: 8, backgroundColor: "#F1F3F4" },
  searchInput: { flex: 1, fontSize: 14, color: Colors.textPrimary },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: "#EEF1F2" },
  chipOn: { backgroundColor: Colors.primary },
  chipText: { fontSize: 14, fontWeight: "700", color: "#3D484E" },
  chipTextOn: { color: Colors.white },
  chipCount: { fontSize: 12, fontWeight: "800", color: GREY },
  list: { padding: 14, paddingBottom: 30, width: "100%", maxWidth: 900, alignSelf: "center" },
  card: { backgroundColor: Colors.white, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: "#E9EDEF" },
  cardOpen: { borderColor: Colors.primary },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  when: { flex: 1, textAlign: "right", fontSize: 13, fontWeight: "600", color: GREY },
  route: { flexDirection: "row", gap: 12, marginTop: 12 },
  rails: { alignItems: "center", paddingTop: 5 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotEnd: { backgroundColor: Colors.accent, borderRadius: 2 },
  rail: { width: 2, height: 18, backgroundColor: "#DDE3E6", marginVertical: 3 },
  addr: { fontSize: 15, fontWeight: "600", color: Colors.textPrimary },
  addrEnd: { marginTop: 11 },
  footRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#F0F2F3" },
  meta: { flex: 1, fontSize: 13, color: GREY },
  fare: { fontSize: 17, fontWeight: "900", color: Colors.textPrimary },
  details: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#F0F2F3" },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 4 },
  lineLabel: { fontSize: 13, color: GREY },
  lineValue: { flexShrink: 1, fontSize: 13, fontWeight: "700", color: Colors.textPrimary, textAlign: "right" },
  note: { fontSize: 12, color: GREY, marginBottom: 4 },
  charges: { marginTop: 8, padding: 10, borderRadius: 8, backgroundColor: "#F6F8F9" },
  chargesTitle: { fontSize: 12.5, fontWeight: "800", color: "#4B575D", marginBottom: 2 },
  parkRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 3, paddingLeft: 8 },
  parkText: { flex: 1, fontSize: 12.5, color: Colors.textPrimary },
  removed: { color: GREY, textDecorationLine: "line-through" },
  removeLink: { fontSize: 12.5, fontWeight: "800", color: "#B91C1C" },
  assign: { marginTop: 10, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: "#ECEEEF" },
  assignTitle: { fontSize: 13, fontWeight: "800", color: "#4B575D", textTransform: "uppercase", letterSpacing: 0.4 },
  driverCard: { width: 104, alignItems: "center", padding: 8, borderRadius: 10, borderWidth: 1, borderColor: "#ECEEEF", backgroundColor: Colors.white },
  driverOn: { borderColor: Colors.primary, borderWidth: 2, backgroundColor: "#E0F0F4" },
  driverAvatar: { width: 44, height: 44, borderRadius: 22, marginBottom: 6, backgroundColor: "#ECEFF1" },
  driverInitial: { alignItems: "center", justifyContent: "center", backgroundColor: Colors.primary },
  driverInitialText: { color: Colors.white, fontWeight: "900", fontSize: 17 },
  driverName: { fontSize: 12, fontWeight: "700", color: Colors.textPrimary },
  driverMeta: { fontSize: 10.5, marginTop: 2 },
  twoCol: { flexDirection: "row", gap: 8, marginTop: 6, alignItems: "flex-end" },
  label: { fontSize: 12, fontWeight: "700", color: GREY, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: "#ECEEEF", borderRadius: 6, paddingHorizontal: 10, height: 42, backgroundColor: "#F6F8F9", color: Colors.textPrimary },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  btn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 42, borderRadius: 4 },
  btnPrimary: { backgroundColor: Colors.primary, marginTop: 10, flex: 0 },
  btnOutline: { borderWidth: 1.5, borderColor: Colors.primary },
  btnDanger: { borderWidth: 1.5, borderColor: "#B91C1C" },
  btnText: { color: Colors.primary, fontWeight: "800", fontSize: 13.5, letterSpacing: 0.4 },
  btnTextOn: { color: Colors.white, fontWeight: "800", fontSize: 14, letterSpacing: 0.4 },
  btnDangerText: { color: "#B91C1C", fontWeight: "800", fontSize: 13.5, letterSpacing: 0.4 },
  errorBox: { marginBottom: 10, padding: 14, borderRadius: 10, backgroundColor: "#FEF2F2" },
  errorText: { color: Colors.danger, fontSize: 13, textAlign: "center" },
});
