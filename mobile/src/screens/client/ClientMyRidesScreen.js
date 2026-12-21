import React, { useCallback, useMemo, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl, Alert, ScrollView, Image, Modal, TextInput } from "../../ui/native";
import { StatusBar } from "../../ui/statusBar";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getMyRides, cancelRide, getNotifications, createRating, rebookRide, rescheduleRide } from "../../services/api";
import { PayRideSheet } from "../../components/payments/PaymentUI";
import { PAYMENT_STATUS_LABEL, methodLabel, rwf } from "../../constants/payments";
import { MapPanel } from "../../components/MapPanel";
import { useLanguage } from "../../components/LanguageContext";

const PRICE_PER_KM = 2100;

const FILTERS = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "upcoming", label: "Upcoming" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

function StatusTimeline({ history }) {
  if (!history || history.length === 0) return <Text style={styles.timelineEmpty}>No status history yet.</Text>;
  const sorted = [...history].sort((a, b) => new Date(a.at || a.createdAt || 0) - new Date(b.at || b.createdAt || 0));
  const seen = new Set();
  const unique = sorted.filter((h) => {
    const key = String(h.status || "").toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return (
    <View style={styles.timeline}>
      <Text style={styles.timelineTitle}>Trip status timeline</Text>
      {unique.map((h, idx) => (
        <View key={String(h.status) + idx} style={styles.timelineRow}>
          <MaterialCommunityIcons name={idx === 0 ? "check-circle" : "record-circle"} size={10} color={idx === 0 ? Colors.success : Colors.border} style={styles.timelineDot} />
          <View style={{ flex: 1 }}>
            <Text style={styles.timelineStatus}>{String(h.status || "").replace(/_/g, " ")}</Text>
            <Text style={styles.timelineMeta}>{h.by ? `${h.by}` : ""} {h.at ? `| ${new Date(h.at).toLocaleString()}` : ""}</Text>
            {h.note ? <Text style={styles.timelineNote}>{h.note}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

export function ClientMyRidesScreen() {
  const { t } = useLanguage();
  const navigation = useNavigation();
  const [rides, setRides] = useState([]);
  const [notifications, setNotifications] = useState([]);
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
      const [ridesRes, notifRes] = await Promise.all([getMyRides(), getNotifications()]);
      const list = ridesRes.data || [];
      setRides(list);
      setNotifications((notifRes.data || []).slice(0, 8));
    } catch (e) {
      setError(e.message || "Failed to load rides");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]));

  const filteredRides = useMemo(() => {
    const now = new Date();
    return rides.filter((r) => {
      const status = (r.status || "").toLowerCase();
      if (filter === "all") return true;
      if (filter === "active") return ["requested", "accepted", "assigned", "arrived", "picked_up", "in_progress"].includes(status);
      if (filter === "upcoming") return status === "time_proposed" || (!!r.requestedTime && new Date(r.requestedTime) > now);
      if (filter === "completed") return status === "completed";
      if (filter === "cancelled") return status === "cancelled";
      return true;
    });
  }, [rides, filter]);

  const onCancel = (id) => {
    Alert.alert("Cancel ride", "Do you want to cancel this ride?", [
      { text: "No", style: "cancel" },
      { text: "Yes", style: "destructive", onPress: async () => { try { await cancelRide(id); load(); } catch (e) { Alert.alert("Cancel failed", e.message || "Could not cancel ride"); } } },
    ]);
  };

  const onReschedule = (item) => {
    const defaultTime = item.requestedTime || "";
    Alert.prompt("Reschedule ride", "Enter new pickup time (HH:MM, e.g. 09:30)", [
      { text: "Cancel", style: "cancel" },
      { text: "Reschedule", onPress: (val) => {
        if (!val || !/^\d{2}:\d{2}$/.test(val)) { Alert.alert("Invalid time", "Please use HH:MM format"); return; }
        rescheduleRide(item._id || item.id, val).then(() => load()).catch(e => Alert.alert("Reschedule failed", e.message || "Could not reschedule"));
      } }
    ], "plain-text", defaultTime);
  };

  const onPay = (item) => setPayRide(item);

  const onRebook = async (item) => {
    try {
      await rebookRide(item._id || item.id);
      Alert.alert("Re-booked", "Your journey has been re-booked.", [{ text: "OK" }]);
      load();
    } catch (e) {
      Alert.alert("Re-book failed", e.message || "Could not re-book ride");
    }
  };

  const submitRating = async () => {
    if (!ratingModal) return;
    const n = parseInt(stars, 10);
    if (!n || n < 1 || n > 5) { Alert.alert("Invalid", "Stars must be 1-5"); return; }
    try {
      await createRating({ rideId: ratingModal.rideId, toUserId: ratingModal.driverId, stars: n, comment });
      setRatingModal(null); setComment(""); setStars("5");
      Alert.alert("Thanks", "Rating submitted.");
      load();
    } catch (e) {
      Alert.alert("Failed", e.message || "Could not submit rating");
    }
  };

const onViewDetails = (item) => {
    navigation.navigate("ClientRideDetails", { rideId: item._id || item.id });
};

  const renderDriverCard = ({ item }) => {
    const id = item._id || item.id;
    const pickup = item.pickup?.address || "-";
    const dropoff = item.dropoff?.address || "-";
    const km = Number(item.distance || 0);
    const fare = Number(item.fare || 0);
    const canCancel = ["requested", "accepted", "time_proposed", "assigned"].includes(item.status);
    const canPay = item.status !== "cancelled" && item.paymentStatus !== "paid" && fare > 0;
    const driverCoords = item?.driver?.lastLocation?.coordinates;
    const driverPoint = (driverCoords && driverCoords.length === 2) ? { latitude: driverCoords[1], longitude: driverCoords[0], address: item.driver?.name || "Driver live location" } : null;
    const pickupPoint = item?.pickup?.coordinates?.length === 2 ? { latitude: item.pickup.coordinates[1], longitude: item.pickup.coordinates[0], address: pickup } : null;
    const dropoffPoint = item?.dropoff?.coordinates?.length === 2 ? { latitude: item.dropoff.coordinates[1], longitude: item.dropoff.coordinates[0], address: dropoff } : null;
    const driverId = item.driver?._id || item.driver;
    const canRate = item.status === "completed" && driverId && !item.ratedByPassenger;
    const canReschedule = ["requested", "accepted", "assigned", "time_proposed"].includes(item.status);
    const statusColorMap = {
      completed: Colors.success,
      cancelled: Colors.danger,
      assigned: Colors.primary,
      accepted: Colors.primary,
      arrived: Colors.accentDark,
      picked_up: Colors.accentDark,
      in_progress: Colors.accentDark,
      time_proposed: "#c2410c",
    };

    return (
      <View style={styles.rideCard} key={id}>
        <View style={styles.rideHeader}>
          <View style={styles.rideRef}>
            <Text style={styles.refLabel}>Booking #{String(id).slice(-6).toUpperCase()}</Text>
            <Text style={[styles.rideStatus, { color: statusColorMap[item.status] || Colors.textSecondary }]}>{String(item.status || "").replace(/_/g, " ").toUpperCase()}</Text>
          </View>
        </View>

        <View style={styles.routeCard}>
          <View style={styles.routeStop}>
            <MaterialCommunityIcons name="navigation-variant" size={18} color={Colors.primary} />
            <View style={styles.stopInfo}>
              <Text style={styles.stopLabel}>Pickup</Text>
              <Text style={styles.stopAddress}>{pickup}</Text>
            </View>
          </View>
          <View style={styles.routeLine} />
          <View style={styles.routeStop}>
            <MaterialCommunityIcons name="map-marker" size={18} color={Colors.danger} />
            <View style={styles.stopInfo}>
              <Text style={styles.stopLabel}>Dropoff</Text>
              <Text style={styles.stopAddress}>{dropoff}</Text>
            </View>
          </View>
        </View>

        <View style={styles.rideMetaRow}>
          <Text style={styles.rideMeta}>{km > 0 ? `${km} km` : "Distance pending"} | {methodLabel(item.paymentMethod || "cash")}{item.voucherCode && item.paymentStatus !== "paid" ? ` · voucher ${item.voucherCode}` : ""}</Text>
          {item.requestedTime ? <Text style={styles.rideMeta}>Scheduled: {item.requestedTime}</Text> : null}
        </View>

        {item.driver?.name && (
          <View style={styles.driverRow}>
            {item.driver?.profileImage ? (
              <Image source={{ uri: item.driver.profileImage }} style={styles.driverAvatar} />
            ) : (
              <View style={styles.driverAvatarPlaceholder}>
                <MaterialCommunityIcons name="account" size={20} color={Colors.textLight} />
              </View>
            )}
            <View style={styles.driverInfo}>
              <View style={styles.driverNameRow}>
                <Text style={styles.driverName}>{item.driver.name}</Text>
                {item.driver.rating && (
                  <>
                    <Text style={styles.driverRatingText}>{Number(item.driver.rating).toFixed(1)}</Text>
                    <MaterialCommunityIcons name="star" size={10} color={Colors.accent} style={styles.starIcon} />
                  </>
                )}
              </View>
              <Text style={styles.driverMeta}>{item.driver.rating ? `${Math.round(Number(item.driver.rating))} reviews` : "Not yet rated"}</Text>
            </View>
            <View style={styles.driverMetaRight}>
              <Text style={styles.driverMeta}>{item.categorySnapshot?.name || item.driver.vehicleType || "Car"}</Text>
              {item.assignedPlateNumber || item.driver.plateNumber ? <Text style={styles.driverPlate}>{item.assignedPlateNumber || item.driver.plateNumber}</Text> : null}
            </View>
          </View>
        )}

        <View style={styles.fareRow}>
          <Text style={styles.fareLabel}>Total Fare</Text>
          <Text style={styles.fareValue}>{fare > 0 ? `${fare.toLocaleString()} RWF` : "Price on confirmation"}</Text>
        </View>
        {km > 0 && fare > 0 && (
          <View style={styles.fareRow}>
            <Text style={styles.fareLabel}>Rate (2100 RWF/km)</Text>
            <Text style={styles.fareValue}>{km} km × 2100 RWF = {km * 2100} RWF</Text>
          </View>
        )}

        {(pickupPoint || dropoffPoint) && (
          <MapPanel pickup={pickupPoint} dropoff={dropoffPoint} driver={driverPoint} height={140} style={{ marginTop: spacing.sm }} />
        )}

        <View style={styles.actions}>
          {driverId && (
            <TouchableOpacity style={styles.linkBtn} onPress={() => navigation?.navigate("ClientChat", { rideId: id })}>
              <MaterialCommunityIcons name="chat-outline" size={16} color="#0369a1" />
              <Text style={styles.linkBtnText}>Chat</Text>
            </TouchableOpacity>
          )}
          {driverId && (
            <TouchableOpacity style={styles.linkBtn} onPress={() => {
              const phone = item.driver?.phone;
              if (phone) Alert.alert("Call driver", `Call ${item.driver.name} at ${phone}?`, [
                { text: "Cancel", style: "cancel" },
                { text: "Call", onPress: () => Alert.alert("Calling", `Dialing ${phone}...`) }
              ]);
            }}>
              <MaterialCommunityIcons name="phone-outline" size={16} color="#0369a1" />
              <Text style={styles.linkBtnText}>Call</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.linkBtn} onPress={() => onViewDetails(item)}>
            <MaterialCommunityIcons name="information-outline" size={16} color="#0369a1" />
            <Text style={styles.linkBtnText}>Details</Text>
          </TouchableOpacity>
          {canReschedule && (
            <TouchableOpacity style={styles.linkBtn} onPress={() => onReschedule(item)}>
              <MaterialCommunityIcons name="clock-edit-outline" size={16} color="#0369a1" />
              <Text style={styles.linkBtnText}>Reschedule</Text>
            </TouchableOpacity>
          )}
          {canRebook(item) && (
            <TouchableOpacity style={styles.linkBtn} onPress={() => onRebook(item)}>
              <MaterialCommunityIcons name="refresh" size={16} color="#0369a1" />
              <Text style={styles.linkBtnText}>Book Again</Text>
            </TouchableOpacity>
          )}
          {item.paymentError && item.paymentStatus !== "paid" ? <Text style={styles.payError}>Last payment: {item.paymentError}</Text> : null}
          {canPay ? <TouchableOpacity style={styles.payBtn} onPress={() => onPay(item)}><Text style={styles.payText}>{item.paymentStatus === "processing" ? PAYMENT_STATUS_LABEL.processing : `Pay ${fare.toLocaleString()} RWF`}</Text></TouchableOpacity> : null}
          {item.paymentStatus === "paid" ? <View style={styles.paidBadge}><Text style={styles.paidText}>Paid {rwf(item.amountPaid ?? fare)} · {methodLabel(item.paymentMethod)}{item.discount ? ` · saved ${rwf(item.discount)}` : ""}</Text></View> : null}
          {canRate ? (
            <TouchableOpacity style={styles.rateBtn} onPress={() => { setRatingModal({ rideId: id, driverId }); setStars("5"); setComment(""); }}>
              <Text style={styles.rateText}>Rate driver</Text>
            </TouchableOpacity>
          ) : null}
          {item.status === "completed" && item.ratedByPassenger ? <Text style={styles.rated}>You rated this trip</Text> : null}
          {canCancel ? <TouchableOpacity onPress={() => onCancel(id)} style={styles.cancelBtn}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity> : null}
        </View>

        {item.statusHistory && item.statusHistory.length > 0 && (
          <StatusTimeline history={item.statusHistory} />
        )}
      </View>
    );
  };

  const canRebook = (item) => item.status === "completed";

  const renderItem = ({ item }) => <View style={{ marginBottom: spacing.sm }}>{renderDriverCard({ item })}</View>;

  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}>
        <Text style={styles.title}>My Bookings</Text>
        <Text style={styles.subtitle}>Track and manage your rides</Text>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.filterWrap}>
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <TouchableOpacity key={f.key} style={[styles.filterChip, active && styles.filterChipActive]} onPress={() => setFilter(f.key)}>
              <Text style={[styles.filterLabel, active && styles.filterLabelActive]}>{t ? t(f.label) : f.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={Colors.primary} /></View>
      ) : filteredRides.length === 0 ? (
        <View style={styles.emptyCenter}>
          <MaterialCommunityIcons name="calendar-remove-outline" size={48} color={Colors.textLight} />
          <Text style={styles.emptyTitle}>{filter === "all" ? "No bookings yet" : `No ${filter} bookings`}</Text>
          <Text style={styles.emptySub}>Start your first journey with DIRECT RIDE</Text>
          <TouchableOpacity style={styles.bookBtn} onPress={() => navigation.navigate("BookRide")}>
            <Text style={styles.bookBtnText}>Book a Ride</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: spacing.xl }}
          data={filteredRides}
          keyExtractor={(item) => String(item._id || item.id)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          renderItem={renderItem}
        />
      )}

      <Modal visible={!!ratingModal} transparent animationType="fade" onRequestClose={() => setRatingModal(null)}>
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Rate your driver</Text>
            <Text style={styles.modalLabel}>Stars (1-5)</Text>
            <View style={styles.starRow}>
              {[1, 2, 3, 4, 5].map((s) => (
                <TouchableOpacity key={s} style={[styles.starBtn, s <= stars && styles.starBtnActive]} onPress={() => setStars(s)}>
                  <MaterialCommunityIcons name={s <= stars ? "star" : "star-outline"} size={26} color={s <= stars ? Colors.accent : Colors.textLight} />
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.modalLabel}>Comment (optional)</Text>
            <TextInput style={[styles.modalInput, { height: 80 }]} value={comment} onChangeText={setComment} placeholder="How was your trip? (optional)" placeholderTextColor={Colors.textLight} multiline />
            <View style={styles.modalActions}>
              <TouchableOpacity onPress={() => setRatingModal(null)}><Text style={styles.cancel}>Close</Text></TouchableOpacity>
              <TouchableOpacity style={styles.payBtn} onPress={submitRating}><Text style={styles.payText}>Submit</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <PayRideSheet ride={payRide} visible={!!payRide} onClose={() => { setPayRide(null); load(); }} onPaid={load} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { padding: spacing.lg, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  title: { fontSize: 20, fontWeight: "800", color: Colors.textPrimary },
  subtitle: { fontSize: 12, color: Colors.textSecondary, marginTop: 4 },
  error: { color: Colors.danger, padding: spacing.md },
  center: { padding: 32, alignItems: "center" },
  emptyCenter: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, marginTop: spacing.md },
  emptySub: { fontSize: 13, color: Colors.textSecondary, marginTop: 4, textAlign: "center" },
  bookBtn: { backgroundColor: Colors.primary, paddingVertical: 12, paddingHorizontal: 24, borderRadius: radius.md, marginTop: spacing.lg },
  bookBtnText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  filterWrap: { flexDirection: "row", paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  filterChip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.full, borderWidth: 1, borderColor: Colors.border, marginRight: 8 },
  filterChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  filterLabel: { fontSize: 12, fontWeight: "700", color: Colors.textSecondary },
  filterLabelActive: { color: "#fff" },
  rideCard: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.md, elevation: 1, borderWidth: 1, borderColor: Colors.border, marginBottom: spacing.sm },
  rideHeader: { flexDirection: "row", justifyContent: "space-between", marginBottom: spacing.sm },
  rideRef: { flex: 1 },
  refLabel: { fontSize: 11, fontWeight: "700", color: Colors.textSecondary },
  rideStatus: { fontSize: 10, fontWeight: "800", textTransform: "uppercase", paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.sm },
  routeCard: { backgroundColor: "#f8fafc", borderRadius: radius.md, padding: spacing.sm, marginBottom: spacing.sm, borderWidth: 1, borderColor: Colors.border },
  routeStop: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: spacing.xs },
  routeStop: { flexDirection: "row", alignItems: "center", gap: 8 },
  routeLine: { width: 2, height: 24, backgroundColor: Colors.border, marginHorizontal: 5 },
  stopLabel: { fontSize: 10, color: Colors.textSecondary, fontWeight: "700", textTransform: "uppercase" },
  stopAddress: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary, maxWidth: "80%" },
  rideMetaRow: { flexDirection: "row", gap: 12, marginBottom: spacing.sm, flexWrap: "wrap" },
  rideMeta: { fontSize: 12, color: Colors.textSecondary, fontWeight: "600" },
  driverRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.sm },
  driverAvatar: { width: 40, height: 40, borderRadius: 20 },
  driverAvatarPlaceholder: { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center" },
  driverInfo: { flex: 1 },
  driverName: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary },
  driverNameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  driverRatingText: { fontSize: 11, fontWeight: "700", color: Colors.textPrimary },
  starIcon: { marginTop: 1 },
  driverMeta: { fontSize: 11, color: Colors.textSecondary, marginTop: 1 },
  driverMetaRight: { alignItems: "flex-end" },
  driverPlate: { fontSize: 11, color: Colors.textSecondary, marginTop: 2 },
  fareRow: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.sm },
  fareLabel: { fontSize: 13, color: Colors.textSecondary },
  fareValue: { fontSize: 14, fontWeight: "800", color: Colors.primary },
  actions: { marginTop: spacing.md, flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  linkBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#e0f2fe", paddingVertical: 7, paddingHorizontal: 10, borderRadius: 10 },
  linkBtnText: { color: "#0369a1", fontWeight: "700", fontSize: 11 },
  payBtn: { backgroundColor: Colors.primary, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10 },
  payText: { color: "#fff", fontWeight: "700", fontSize: 11 },
  payError: { color: Colors.danger, fontSize: 11, marginTop: 6 },
  paidBadge: { backgroundColor: "#dcfce7", paddingVertical: 7, paddingHorizontal: 10, borderRadius: 10 },
  paidText: { color: "#166534", fontWeight: "700", fontSize: 11 },
  rateBtn: { backgroundColor: "#fef3c7", paddingVertical: 7, paddingHorizontal: 10, borderRadius: 10 },
  rateText: { color: "#92400e", fontWeight: "700", fontSize: 11 },
  rated: { fontSize: 12, color: Colors.success, fontWeight: "700" },
  cancelBtn: { paddingVertical: 7, paddingHorizontal: 10 },
  cancelText: { color: Colors.danger, fontWeight: "700", fontSize: 11 },
  timeline: { marginTop: spacing.sm, padding: spacing.sm, backgroundColor: "#f8fafc", borderRadius: radius.sm },
  timelineTitle: { fontSize: 12, fontWeight: "800", color: Colors.textPrimary, marginBottom: spacing.xs },
  timelineEmpty: { fontSize: 11, color: Colors.textSecondary, marginTop: spacing.xs },
  timelineRow: { flexDirection: "row", marginBottom: spacing.xs },
  timelineDot: { width: 14, color: Colors.primary, fontWeight: "900" },
  timelineStatus: { fontSize: 12, fontWeight: "700", color: Colors.textPrimary, textTransform: "capitalize" },
  timelineMeta: { fontSize: 10, color: Colors.textSecondary },
  timelineNote: { fontSize: 11, color: Colors.primary, marginTop: 1 },
  modalBg: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 16 },
  modalCard: { backgroundColor: "#fff", borderRadius: 12, padding: 16 },
  modalTitle: { fontSize: 16, fontWeight: "800", marginBottom: 8 },
  modalLabel: { fontSize: 12, color: Colors.textSecondary, marginTop: 8 },
  modalInput: { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 10, marginTop: 4 },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 12, marginTop: 16, alignItems: "center" },
  starRow: { flexDirection: "row", justifyContent: "center", gap: 8, marginTop: 8 },
  starBtn: { paddingVertical: 4 },
  starBtnActive: { transform: [{ scale: 1.1 }] },
});
