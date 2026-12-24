// My bookings: the passenger's rides as compact cards (status, time, route, vehicle, fare,
// driver) with the actions that apply: pay, rate, book again, chat, call, change the time,
// cancel. Tapping a card opens the full booking details.
import React, { useCallback, useMemo, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl, Alert, ScrollView, Image, Modal, TextInput, Linking, Platform } from "../../ui/native";
import { StatusBar } from "../../ui/statusBar";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { getMyRides, cancelRide, createRating, rebookRide, rescheduleRide } from "../../services/api";
import { PayRideSheet } from "../../components/payments/PaymentUI";
import { PAYMENT_STATUS_LABEL, methodLabel } from "../../constants/payments";
import { useLanguage } from "../../components/LanguageContext";
import { Pager, usePaged } from "../../components/Pager";
import { pickRideTime, scheduledDate } from "../../utils/rideTime";

const GREY = "#7A868C";
const ACTIVE = ["requested", "accepted", "assigned", "arrived", "picked_up", "in_progress"];
const CAN_CANCEL = ["requested", "accepted", "time_proposed", "assigned"];
const CAN_RESCHEDULE = ["requested", "accepted", "assigned", "time_proposed"];

const FILTERS = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "upcoming", label: "Upcoming" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

// Status label and colours.
const STATUS = {
  requested: { label: "Requested", color: "#B45309", soft: "#FEF3C7" },
  time_proposed: { label: "New time proposed", color: "#C2410C", soft: "#FFEDD5" },
  accepted: { label: "Driver assigned", color: Colors.primary, soft: "#E0F0F4" },
  assigned: { label: "Driver assigned", color: Colors.primary, soft: "#E0F0F4" },
  arrived: { label: "Driver arrived", color: "#7C3AED", soft: "#EDE9FE" },
  picked_up: { label: "On the trip", color: "#7C3AED", soft: "#EDE9FE" },
  in_progress: { label: "On the trip", color: "#7C3AED", soft: "#EDE9FE" },
  completed: { label: "Completed", color: "#15803D", soft: "#DCFCE7" },
  cancelled: { label: "Cancelled", color: "#DC2626", soft: "#FEE2E2" },
};
const statusOf = (s) => STATUS[s] || { label: String(s || "").replace(/_/g, " "), color: GREY, soft: "#EEF1F2" };
const idOf = (r) => String(r?._id || r?.id || "");
const num = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");

const matches = (r, filter) => {
  const s = String(r.status || "").toLowerCase();
  if (filter === "active") return ACTIVE.includes(s);
  // Rides booked for later (BOOK FOR LATER, Airport Shuttle) and new times proposed by drivers.
  if (filter === "upcoming") return !["completed", "cancelled"].includes(s) && (s === "time_proposed" || (scheduledDate(r)?.getTime() || 0) > Date.now() - 60 * 60000);
  if (filter === "completed") return s === "completed";
  if (filter === "cancelled") return s === "cancelled";
  return true;
};

// "Thu 24 Dec · 12:16": the booked pickup time if it has a date, otherwise when it was booked.
const whenText = (r) => {
  const req = String(r.requestedTime || "");
  const d = /^\d{4}-\d{2}-\d{2}/.test(req) ? new Date(req.replace(" ", "T")) : new Date(r.createdAt || 0);
  if (Number.isNaN(d.getTime()) || !d.getTime()) return req;
  const day = d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  return `${day} · ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export function ClientMyRidesScreen() {
  const { t } = useLanguage();
  const navigation = useNavigation();
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [ratingModal, setRatingModal] = useState(null);
  const [payRide, setPayRide] = useState(null);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await getMyRides();
      const list = [...(res.data || [])].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      setRides(list);
    } catch (e) {
      setError(e.message || t("Could not load your bookings."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useFocusEffect(useCallback(() => { load(); const timer = setInterval(load, 15000); return () => clearInterval(timer); }, [load]));

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, rides.filter((r) => matches(r, f.key)).length])), [rides]);
  // Upcoming: soonest pickup first. Everything else: newest booking first.
  const filtered = useMemo(() => {
    const list = rides.filter((r) => matches(r, filter));
    return filter === "upcoming" ? [...list].sort((a, b) => (scheduledDate(a)?.getTime() || 0) - (scheduledDate(b)?.getTime() || 0)) : list;
  }, [rides, filter]);
  const paged = usePaged(filtered, { resetKey: filter });

  const onCancel = (id) => {
    Alert.alert(t("Cancel booking"), t("Do you want to cancel this ride?"), [
      { text: t("No"), style: "cancel" },
      { text: t("Yes, cancel"), style: "destructive", onPress: async () => { try { await cancelRide(id); load(); } catch (e) { Alert.alert(t("Cancel failed"), e.message || t("Could not cancel the ride.")); } } },
    ]);
  };

  // Change the pickup time: the phone's calendar and clock on Android, a text box on iPhone.
  const onReschedule = (item) => {
    const id = idOf(item);
    const ok = pickRideTime(t, (value) => rescheduleRide(id, value).then(load).catch((e) => Alert.alert(t("Could not change the time"), e.message || "")), item.requestedTime || "");
    if (!ok) navigation.navigate("ClientRideDetails", { rideId: id });
  };

  const onRebook = async (item) => {
    try {
      await rebookRide(idOf(item));
      Alert.alert(t("Booked again"), t("Your journey has been booked again."));
      load();
    } catch (e) {
      Alert.alert(t("Could not book again"), e.message || "");
    }
  };

  const onCall = (driver) => {
    const phone = driver?.phone;
    if (!phone) { Alert.alert(t("Call driver"), t("The driver's number is not available. Use the chat.")); return; }
    Linking.openURL(`tel:${String(phone).replace(/[^\d+]/g, "")}`).catch(() => Alert.alert(t("Call driver"), phone));
  };

  const submitRating = async () => {
    if (!ratingModal) return;
    const n = parseInt(stars, 10);
    if (!n || n < 1 || n > 5) { Alert.alert(t("Rate your driver"), t("Choose 1 to 5 stars.")); return; }
    try {
      await createRating({ rideId: ratingModal.rideId, toUserId: ratingModal.driverId, stars: n, comment });
      setRatingModal(null); setComment(""); setStars(5);
      Alert.alert(t("Thank you"), t("Your rating was sent."));
      load();
    } catch (e) {
      Alert.alert(t("Rate your driver"), e.message || t("Could not send your rating."));
    }
  };

  const renderItem = ({ item }) => {
    const id = idOf(item);
    const status = String(item.status || "").toLowerCase();
    const st = statusOf(status);
    const fare = Number(item.fare || 0);
    const km = Number(item.distance || 0);
    const driver = item.driver && typeof item.driver === "object" ? item.driver : null;
    const driverId = driver?._id || item.driver;
    const paid = item.paymentStatus === "paid";
    const canPay = status !== "cancelled" && !paid && fare > 0;
    const canRate = status === "completed" && driverId && !item.ratedByPassenger;
    const canCancel = CAN_CANCEL.includes(status);
    const canReschedule = CAN_RESCHEDULE.includes(status);
    const live = !!driverId && !["completed", "cancelled"].includes(status);
    const meta = [item.categorySnapshot?.name, km > 0 ? `${km} km` : "", methodLabel(item.paymentMethod || "cash")].filter(Boolean).join(" · ");

    return (
      <TouchableOpacity activeOpacity={0.8} onPress={() => navigation.navigate("ClientRideDetails", { rideId: id })} style={styles.card} testID={`booking-${id}`}>
        <View style={styles.cardTop}>
          <View style={[styles.pill, { backgroundColor: st.soft }]}>
            <View style={[styles.pillDot, { backgroundColor: st.color }]} />
            <Text style={[styles.pillText, { color: st.color }]} keepColor>{t(st.label)}</Text>
          </View>
          <Text style={styles.when}>{whenText(item)}</Text>
        </View>

        <View style={styles.route}>
          <View style={styles.rails}>
            <View style={[styles.dot, { backgroundColor: Colors.primary }]} />
            <View style={styles.rail} />
            <View style={[styles.dot, styles.dotEnd]} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.addr} numberOfLines={1}>{item.pickup?.address || "-"}</Text>
            <Text style={[styles.addr, styles.addrEnd]} numberOfLines={1}>{item.dropoff?.address || "-"}</Text>
          </View>
        </View>

        <View style={styles.fareRow}>
          <Text style={styles.meta} numberOfLines={1}>{meta}</Text>
          <Text style={styles.fare}>{fare > 0 ? `${num(paid ? item.amountPaid ?? fare : fare)} RWF` : t("Price on confirmation")}</Text>
        </View>
        {paid ? <Text style={styles.paid} keepColor>✓ {t("Paid")}</Text> : null}
        {item.flightDetails ? <Text style={styles.meta} numberOfLines={1}>✈ {item.flightDetails}</Text> : null}
        {item.rentalUntil ? <Text style={styles.meta} numberOfLines={1}>{t("Rental until {0}", { 0: item.rentalUntil })}</Text> : null}
        {item.paymentError && !paid ? <Text style={styles.payError} numberOfLines={2}>{item.paymentError}</Text> : null}

        {driver?.name ? (
          <View style={styles.driver}>
            {driver.profileImage
              ? <Image source={{ uri: driver.profileImage }} style={styles.avatar} />
              : <View style={[styles.avatar, styles.avatarEmpty]}><MaterialCommunityIcons name="account" size={20} color={GREY} /></View>}
            <View style={styles.flex}>
              <Text style={styles.driverName} numberOfLines={1}>{driver.name}{driver.rating ? `  ★ ${Number(driver.rating).toFixed(1)}` : ""}</Text>
              <Text style={styles.driverCar} numberOfLines={1}>{[driver.vehicleModel, item.assignedPlateNumber || driver.plateNumber].filter(Boolean).join(" · ") || t("Your driver")}</Text>
            </View>
            {live ? (
              <>
                <TouchableOpacity onPress={() => navigation.navigate("ClientChat", { rideId: id })} style={styles.roundBtn} accessibilityRole="button" accessibilityLabel={t("Chat")} testID={`booking-chat-${id}`}>
                  <MaterialCommunityIcons name="message-text-outline" size={19} color={Colors.primary} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => onCall(driver)} style={styles.roundBtn} accessibilityRole="button" accessibilityLabel={t("Call driver")} testID={`booking-call-${id}`}>
                  <MaterialCommunityIcons name="phone-outline" size={19} color={Colors.primary} />
                </TouchableOpacity>
              </>
            ) : null}
          </View>
        ) : null}

        {canPay || canRate || status === "completed" || canReschedule || canCancel ? (
          <View style={styles.actions}>
            {canPay ? (
              <TouchableOpacity onPress={() => setPayRide(item)} style={[styles.btn, styles.btnMain]} accessibilityRole="button" testID={`booking-pay-${id}`}>
                <Text style={styles.btnMainText} keepColor>{item.paymentStatus === "processing" ? t(PAYMENT_STATUS_LABEL.processing) : `${t("Pay")} ${num(fare)} RWF`}</Text>
              </TouchableOpacity>
            ) : null}
            {canRate ? (
              <TouchableOpacity onPress={() => { setRatingModal({ rideId: id, driverId: String(driverId) }); setStars(5); setComment(""); }} style={[styles.btn, styles.btnLine]} accessibilityRole="button" testID={`booking-rate-${id}`}>
                <MaterialCommunityIcons name="star-outline" size={16} color={Colors.primary} />
                <Text style={styles.btnLineText} keepColor>{t("Rate")}</Text>
              </TouchableOpacity>
            ) : null}
            {status === "completed" ? (
              <TouchableOpacity onPress={() => onRebook(item)} style={[styles.btn, styles.btnLine]} accessibilityRole="button" testID={`booking-rebook-${id}`}>
                <MaterialCommunityIcons name="refresh" size={16} color={Colors.primary} />
                <Text style={styles.btnLineText} keepColor>{t("Book again")}</Text>
              </TouchableOpacity>
            ) : null}
            {canReschedule ? (
              <TouchableOpacity onPress={() => onReschedule(item)} style={[styles.btn, styles.btnLine]} accessibilityRole="button" testID={`booking-reschedule-${id}`}>
                <MaterialCommunityIcons name="clock-edit-outline" size={16} color={Colors.primary} />
                <Text style={styles.btnLineText} keepColor>{t("Change time")}</Text>
              </TouchableOpacity>
            ) : null}
            {canCancel ? (
              <TouchableOpacity onPress={() => onCancel(id)} style={[styles.btn, styles.btnDanger]} accessibilityRole="button" testID={`booking-cancel-${id}`}>
                <Text style={styles.btnDangerText} keepColor>{t("Cancel")}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
        {status === "completed" && item.ratedByPassenger ? <Text style={styles.rated}>★ {t("You rated this trip")}</Text> : null}
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.page}>
      <StatusBar style="dark" backgroundColor={Colors.white} />
      <View style={styles.head}>
        <Text style={styles.title}>{t("My bookings")}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {FILTERS.map((f) => {
            const on = filter === f.key;
            return (
              <TouchableOpacity key={f.key} onPress={() => setFilter(f.key)} style={[styles.chip, on && styles.chipOn]} accessibilityRole="tab" accessibilityState={{ selected: on }} testID={`bookings-filter-${f.key}`}>
                <Text style={[styles.chipText, on && styles.chipTextOn]} keepColor>{t(f.label)}</Text>
                {counts[f.key] ? <Text style={[styles.chipCount, on && styles.chipTextOn]} keepColor>{counts[f.key]}</Text> : null}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={paged.rows}
          keyExtractor={(item) => idOf(item)}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[Colors.primary]} />}
          ListHeaderComponent={error ? <TouchableOpacity onPress={load} style={styles.errorBox}><Text style={styles.errorText}>{error} · {t("tapToRetry")}</Text></TouchableOpacity> : null}
          ListEmptyComponent={!error ? (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}><MaterialCommunityIcons name="calendar-blank-outline" size={40} color={Colors.primary} /></View>
              <Text style={styles.emptyTitle}>{filter === "all" ? t("No bookings yet") : t("Nothing here")}</Text>
              <Text style={styles.emptySub}>{t("Where are you going next?")}</Text>
              <TouchableOpacity style={styles.bookBtn} onPress={() => navigation.navigate("PlanTrip", { from: Date.now() })} accessibilityRole="button" testID="bookings-book">
                <Text style={styles.bookBtnText} keepColor>{t("BOOK A RIDE")}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          ListFooterComponent={<Pager paged={paged} style={{ marginTop: 4 }} />}
        />
      )}

      <Modal visible={!!ratingModal} transparent animationType="fade" onRequestClose={() => setRatingModal(null)}>
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t("Rate your driver")}</Text>
            <View style={styles.starRow}>
              {[1, 2, 3, 4, 5].map((s) => (
                <TouchableOpacity key={s} onPress={() => setStars(s)} style={styles.starBtn} accessibilityRole="button" accessibilityLabel={`${s}`}>
                  <MaterialCommunityIcons name={s <= stars ? "star" : "star-outline"} size={36} color={s <= stars ? Colors.accent : "#C5CCD0"} />
                </TouchableOpacity>
              ))}
            </View>
            <TextInput style={styles.modalInput} value={comment} onChangeText={setComment} placeholder={t("How was your trip? (optional)")} placeholderTextColor="#9AA5AB" multiline textAlignVertical="top" />
            <View style={styles.modalActions}>
              <TouchableOpacity onPress={() => setRatingModal(null)} style={[styles.btn, styles.btnLine, styles.flex]}><Text style={styles.btnLineText} keepColor>{t("Close")}</Text></TouchableOpacity>
              <TouchableOpacity onPress={submitRating} style={[styles.btn, styles.btnMain, styles.flex]}><Text style={styles.btnMainText} keepColor>{t("Send")}</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <PayRideSheet ride={payRide} visible={!!payRide} onClose={() => { setPayRide(null); load(); }} onPaid={load} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F4F6F7" },
  flex: { flex: 1, minWidth: 0 },
  head: { backgroundColor: Colors.white, paddingTop: 14, borderBottomWidth: 1, borderBottomColor: "#E6E8E9" },
  title: { fontSize: 21, fontWeight: "800", color: Colors.textPrimary, paddingHorizontal: 16 },
  chips: { gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: "#EEF1F2" },
  chipOn: { backgroundColor: Colors.primary },
  chipText: { fontSize: 14, fontWeight: "700", color: "#3D484E" },
  chipTextOn: { color: Colors.white },
  chipCount: { fontSize: 12, fontWeight: "800", color: GREY },
  list: { padding: 14, paddingBottom: 30 },
  card: { backgroundColor: Colors.white, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: "#E9EDEF" },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  pillDot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { fontSize: 12.5, fontWeight: "800" },
  when: { fontSize: 13, fontWeight: "600", color: GREY },
  route: { flexDirection: "row", gap: 12, marginTop: 14 },
  rails: { alignItems: "center", paddingTop: 5 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotEnd: { backgroundColor: Colors.accent, borderRadius: 2 },
  rail: { width: 2, height: 18, backgroundColor: "#DDE3E6", marginVertical: 3 },
  addr: { fontSize: 15, fontWeight: "600", color: Colors.textPrimary },
  addrEnd: { marginTop: 11 },
  fareRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: "#F0F2F3" },
  meta: { flex: 1, fontSize: 13, color: GREY },
  fare: { fontSize: 17, fontWeight: "900", color: Colors.textPrimary },
  paid: { alignSelf: "flex-end", fontSize: 12.5, fontWeight: "800", color: "#15803D", marginTop: 2 },
  payError: { fontSize: 12.5, color: Colors.danger, marginTop: 4 },
  driver: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12, padding: 10, borderRadius: 10, backgroundColor: "#F6F8F9" },
  avatar: { width: 38, height: 38, borderRadius: 19 },
  avatarEmpty: { backgroundColor: "#E2E5E7", alignItems: "center", justifyContent: "center" },
  driverName: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary },
  driverCar: { fontSize: 12.5, color: GREY, marginTop: 1 },
  roundBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.white, borderWidth: 1, borderColor: "#D5E4E8", alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, height: 38, paddingHorizontal: 14, borderRadius: 8 },
  btnMain: { backgroundColor: Colors.primary },
  btnMainText: { color: Colors.white, fontSize: 14, fontWeight: "800" },
  btnLine: { borderWidth: 1, borderColor: "#CFE0E5", backgroundColor: Colors.white },
  btnLineText: { color: Colors.primary, fontSize: 14, fontWeight: "700" },
  btnDanger: { marginLeft: "auto" },
  btnDangerText: { color: Colors.danger, fontSize: 14, fontWeight: "700" },
  rated: { fontSize: 12.5, color: GREY, marginTop: 8 },
  errorBox: { marginBottom: 10, padding: 14, borderRadius: 10, backgroundColor: "#FEF2F2" },
  errorText: { color: Colors.danger, fontSize: 14, textAlign: "center" },
  empty: { alignItems: "center", paddingTop: 50, paddingHorizontal: 30 },
  emptyIcon: { width: 84, height: 84, borderRadius: 42, backgroundColor: "#E0F0F4", alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, marginTop: 18 },
  emptySub: { fontSize: 14, color: GREY, marginTop: 6, textAlign: "center" },
  bookBtn: { marginTop: 14, height: 44, paddingHorizontal: 30, borderRadius: 4, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  bookBtnText: { color: Colors.white, fontSize: 15, fontWeight: "800", letterSpacing: 0.4 },
  modalBg: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: 22 },
  modalCard: { width: "100%", maxWidth: 420, backgroundColor: Colors.white, borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, textAlign: "center" },
  starRow: { flexDirection: "row", justifyContent: "center", gap: 4, marginVertical: 16 },
  starBtn: { padding: 2 },
  modalInput: { minHeight: 84, borderWidth: 1, borderColor: "#DDE3E6", borderRadius: 10, padding: 12, fontSize: 15, color: Colors.textPrimary, ...(Platform.OS === "web" ? { outlineStyle: "none" } : null) },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 16 },
});
