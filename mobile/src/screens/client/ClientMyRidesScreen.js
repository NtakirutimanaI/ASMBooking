import React, { useCallback, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl, Alert, Modal, TextInput } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getMyRides, cancelRide, getNotifications, confirmRidePayment, createRating } from "../../services/api";
import { MapPanel } from "../../components/MapPanel";
import { reverseGeocode } from "../../services/maps";

const PRICE_PER_KM = 2100;

function StatusTimeline({ history }) {
  if (!history || history.length === 0) return <Text style={styles.timelineEmpty}>No status history yet.</Text>;
  const sorted = [...history].sort((a, b) => new Date(a.at || a.createdAt || 0) - new Date(b.at || b.createdAt || 0));
  return (
    <View style={styles.timeline}>
      <Text style={styles.timelineTitle}>Trip status timeline</Text>
      {sorted.map((h, idx) => (
        <View key={idx} style={styles.timelineRow}>
          <Text style={styles.timelineDot}>•</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.timelineStatus}>{String(h.status || "").replace(/_/g, " ")}</Text>
            <Text style={styles.timelineMeta}>{h.by ? `${h.by}` : ""}{h.at ? ` • ${new Date(h.at).toLocaleString()}` : ""}</Text>
            {h.note ? <Text style={styles.timelineNote}>{h.note}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

export function ClientMyRidesScreen() {
  const navigation = useNavigation();
  const parentNav = navigation.getParent();
  const [rides, setRides] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [driverNames, setDriverNames] = useState({});
  const [ratingModal, setRatingModal] = useState(null);
  const [stars, setStars] = useState("5");
  const [comment, setComment] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const [ridesRes, notifRes] = await Promise.all([getMyRides(), getNotifications()]);
      const list = ridesRes.data || [];
      setRides(list);
      setNotifications((notifRes.data || []).slice(0, 8));

      const entries = await Promise.all(list.map(async (r) => {
        const coords = r?.driver?.lastLocation?.coordinates;
        if (!coords || coords.length !== 2) return [r._id || r.id, null];
        const [lng, lat] = coords;
        const geo = await reverseGeocode(lat, lng);
        return [r._id || r.id, geo?.address || "Driver location available"];
      }));
      const map = {};
      entries.forEach(([id, name]) => { if (id && name) map[id] = name; });
      setDriverNames(map);
    } catch (e) {
      setError(e.message || "Failed to load rides");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]));

  const onCancel = (id) => {
    Alert.alert("Cancel ride", "Do you want to cancel a ride?", [
      { text: "No", style: "cancel" },
      { text: "Yes", style: "destructive", onPress: async () => { try { await cancelRide(id); load(); } catch (e) { Alert.alert("Cancel failed", e.message || "Could not cancel ride"); } } },
    ]);
  };

  const onPay = (item) => {
    const amount = Number(item.fare || 0).toLocaleString();
    Alert.alert("Confirm payment", `Pay ${amount} RWF for this ride?`, [
      { text: "Not now", style: "cancel" },
      { text: "Confirm payment", onPress: async () => {
        try { await confirmRidePayment(item._id || item.id, item.paymentMethod || "mobile_money"); Alert.alert("Payment confirmed", "Payment confirmation recorded."); load(); }
        catch (e) { Alert.alert("Payment failed", e.message || "Could not confirm payment"); }
      } }
    ]);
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

  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}><Text style={styles.title}>My Rides</Text><Text style={styles.subtitle}>Track distance, price and driver location</Text></View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? <View style={styles.center}><ActivityIndicator color={Colors.primary} /></View> : (
        <FlatList
          contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: 20 }}
          data={rides}
          keyExtractor={(item) => String(item._id || item.id)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          ListHeaderComponent={notifications.length ? (
            <View style={styles.noticeBox}>
              <View style={styles.noticeHeaderRow}>
                <MaterialCommunityIcons name="bell-outline" size={18} color="#155e75" />
                <Text style={styles.noticeTitle}>Ride updates</Text>
              </View>
              {notifications.map((n) => <Text key={n._id || n.id} style={styles.noticeMsg}>• {n.title}: {n.message}</Text>)}
            </View>
          ) : null}
          ListEmptyComponent={<Text style={styles.empty}>No rides yet. Book your first ride.</Text>}
          renderItem={({ item }) => {
            const id = item._id || item.id;
            const pickup = item.pickup?.address || "-";
            const dropoff = item.dropoff?.address || "-";
            const km = Number(item.distance || 0);
            const fare = Number(item.fare || 0);
            const canCancel = ["requested", "accepted", "time_proposed", "assigned"].includes(item.status);
            const canPay = item.status !== "cancelled" && item.paymentStatus !== "paid" && fare > 0;
            const driverCoords = item?.driver?.lastLocation?.coordinates;
            const driverPoint = (driverCoords && driverCoords.length === 2) ? { latitude: driverCoords[1], longitude: driverCoords[0], address: driverNames[id] || "Driver live location" } : null;
            const pickupPoint = item?.pickup?.coordinates?.length === 2 ? { latitude: item.pickup.coordinates[1], longitude: item.pickup.coordinates[0], address: pickup } : null;
            const dropoffPoint = item?.dropoff?.coordinates?.length === 2 ? { latitude: item.dropoff.coordinates[1], longitude: item.dropoff.coordinates[0], address: dropoff } : null;
            const driverId = item.driver?._id || item.driver;
            const canRate = item.status === "completed" && driverId && !item.ratedByPassenger;

            return (
              <View style={styles.rideCard}>
                <View style={styles.rideTop}>
                  <View style={styles.rideLeft}>
                    <Text style={styles.rideRoute}>From {pickup} to {dropoff}</Text>
                    <Text style={styles.distanceLine}>{km > 0 ? `Distance: ${km} km.` : "Distance will be calculated from map route."}</Text>
                    <Text style={styles.priceLine}>Price: {fare > 0 ? `${fare.toLocaleString()} RWF` : (item.priceOnConfirmation ? "Price on confirmation" : "Pending")}{km > 0 ? ` (${km} km × ${PRICE_PER_KM.toLocaleString()} RWF/km)` : ""}</Text>
                    {item.requestedTime ? <Text style={styles.rideMeta}>Requested time: {item.requestedTime}</Text> : null}
                    {item.proposedTime ? <Text style={styles.proposed}>Driver proposed time: {item.proposedTime}</Text> : null}
                    {item.scheduledTime ? <Text style={styles.confirmed}>Admin confirmed pickup time: {item.scheduledTime}</Text> : null}
                    {item.driver?.name ? <Text style={styles.rideMeta}>Driver: {item.driver.name}{item.driver?.rating ? ` (? ${Number(item.driver.rating).toFixed(1)})` : ""}{item.driver?.isOnline ? " (online)" : ""}</Text> : <Text style={styles.rideMeta}>Driver: waiting for admin assignment</Text>}
                    {(item.assignedPlateNumber || item.driver?.plateNumber) ? <Text style={styles.plate}>Car plate: {item.assignedPlateNumber || item.driver?.plateNumber}</Text> : null}
                    {driverPoint ? <Text style={styles.driverTrack}>Driver live location: {driverPoint.address}</Text> : null}
                    <Text style={styles.rideMeta}>Payment: {item.paymentStatus || "pending"} • {String(item.paymentMethod || "cash").replace("_", " ")}</Text>
                  </View>
                  <View style={styles.rideRight}>
                    <Text style={[styles.rideStatus, { color: item.status === "completed" ? Colors.success : item.status === "cancelled" ? Colors.danger : Colors.accentDark }]}>{String(item.status || "").replace(/_/g, " ")}</Text>
                  </View>
                </View>

                <StatusTimeline history={item.statusHistory} />

                {(pickupPoint || dropoffPoint) ? (
                  <MapPanel pickup={pickupPoint} dropoff={dropoffPoint} driver={driverPoint} height={170} style={{ marginTop: 10 }} />
                ) : null}

                <View style={styles.actions}>
                  {driverId ? (
                    <TouchableOpacity style={styles.linkBtn} onPress={() => parentNav?.navigate("ClientChat", { rideId: id })}>
                      <MaterialCommunityIcons name="chat-outline" size={16} color="#0369a1" />
                      <Text style={styles.linkBtnText}>Chat</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity style={styles.linkBtn} onPress={() => parentNav?.navigate("ClientSafety")}>
                    <MaterialCommunityIcons name="shield-check-outline" size={16} color="#0369a1" />
                    <Text style={styles.linkBtnText}>Safety</Text>
                  </TouchableOpacity>
                  {canPay ? <TouchableOpacity style={styles.payBtn} onPress={() => onPay(item)}><Text style={styles.payText}>Confirm / Pay {fare.toLocaleString()} RWF</Text></TouchableOpacity> : null}
                  {item.paymentStatus === "paid" ? <View style={styles.paidBadge}><Text style={styles.paidText}>Payment confirmed</Text></View> : null}
                  {canRate ? (
                    <TouchableOpacity style={styles.rateBtn} onPress={() => { setRatingModal({ rideId: id, driverId }); setStars("5"); setComment(""); }}>
                      <Text style={styles.rateText}>Rate driver</Text>
                    </TouchableOpacity>
                  ) : null}
                  {item.status === "completed" && item.ratedByPassenger ? <Text style={styles.rated}>You rated this trip</Text> : null}
                  {canCancel ? <TouchableOpacity onPress={() => onCancel(id)}><Text style={styles.cancel}>Cancel</Text></TouchableOpacity> : null}
                </View>
              </View>
            );
          }}
        />
      )}

      <Modal visible={!!ratingModal} transparent animationType="fade" onRequestClose={() => setRatingModal(null)}>
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Rate your driver</Text>
            <Text style={styles.modalLabel}>Stars (1-5)</Text>
            <TextInput style={styles.modalInput} value={stars} onChangeText={setStars} keyboardType="number-pad" />
            <Text style={styles.modalLabel}>Comment (optional)</Text>
            <TextInput style={[styles.modalInput, { height: 80 }]} value={comment} onChangeText={setComment} multiline />
            <View style={styles.modalActions}>
              <TouchableOpacity onPress={() => setRatingModal(null)}><Text style={styles.cancel}>Close</Text></TouchableOpacity>
              <TouchableOpacity style={styles.payBtn} onPress={submitRating}><Text style={styles.payText}>Submit</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { padding: spacing.lg, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  title: { fontSize: 20, fontWeight: "700", color: Colors.textPrimary },
  subtitle: { fontSize: 12, color: Colors.textSecondary, marginTop: 4 },
  error: { color: Colors.danger, padding: spacing.md },
  center: { padding: 32, alignItems: "center" },
  empty: { textAlign: "center", color: Colors.textSecondary, padding: 24 },
  noticeBox: { marginTop: spacing.md, backgroundColor: "#ecfeff", borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: "#a5f3fc", marginBottom: 8 },
  noticeHeaderRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 },
  noticeTitle: { fontWeight: "700", color: "#155e75" },
  noticeMsg: { fontSize: 12, color: "#0f766e", marginTop: 4 },
  rideCard: { backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, marginBottom: 12, elevation: 1 },
  rideTop: { flexDirection: "row", justifyContent: "space-between" },
  rideLeft: { flex: 1, paddingRight: 10 },
  rideRoute: { fontSize: 14, fontWeight: "700", color: Colors.textPrimary },
  distanceLine: { fontSize: 13, color: Colors.textPrimary, marginTop: 6, lineHeight: 18 },
  priceLine: { fontSize: 14, color: Colors.primary, marginTop: 4, fontWeight: "800" },
  rideMeta: { fontSize: 12, color: Colors.textSecondary, marginTop: 4 },
  proposed: { fontSize: 12, color: "#c2410c", marginTop: 4, fontWeight: "700" },
  confirmed: { fontSize: 12, color: "#166534", marginTop: 4, fontWeight: "700" },
  plate: { fontSize: 12, color: Colors.textPrimary, marginTop: 4, fontWeight: "700" },
  driverTrack: { fontSize: 12, color: "#166534", marginTop: 6, fontWeight: "600" },
  rideRight: { alignItems: "flex-end" },
  rideStatus: { fontSize: 11, fontWeight: "700", marginTop: 4, textTransform: "uppercase" },
  timeline: { marginTop: 10, padding: 10, backgroundColor: "#f8fafc", borderRadius: 8 },
  timelineTitle: { fontSize: 12, fontWeight: "800", color: Colors.textPrimary, marginBottom: 6 },
  timelineEmpty: { fontSize: 11, color: Colors.textSecondary, marginTop: 8 },
  timelineRow: { flexDirection: "row", marginBottom: 6 },
  timelineDot: { width: 14, color: Colors.primary, fontWeight: "900" },
  timelineStatus: { fontSize: 12, fontWeight: "700", color: Colors.textPrimary, textTransform: "capitalize" },
  timelineMeta: { fontSize: 10, color: Colors.textSecondary },
  timelineNote: { fontSize: 11, color: Colors.textPrimary, marginTop: 2 },
  actions: { marginTop: 12, flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  linkBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#e0f2fe", paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10 },
  linkBtnText: { color: "#0369a1", fontWeight: "700", fontSize: 12 },
  payBtn: { backgroundColor: Colors.primary, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10 },
  payText: { color: "#fff", fontWeight: "700", fontSize: 12 },
  paidBadge: { backgroundColor: "#dcfce7", paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10 },
  paidText: { color: "#166534", fontWeight: "700", fontSize: 12 },
  rateBtn: { backgroundColor: "#fef3c7", paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10 },
  rateText: { color: "#92400e", fontWeight: "700", fontSize: 12 },
  rated: { fontSize: 12, color: Colors.success, fontWeight: "700" },
  cancel: { color: Colors.danger, fontWeight: "700", fontSize: 12 },
  modalBg: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 16 },
  modalCard: { backgroundColor: "#fff", borderRadius: 12, padding: 16 },
  modalTitle: { fontSize: 16, fontWeight: "800", marginBottom: 8 },
  modalLabel: { fontSize: 12, color: Colors.textSecondary, marginTop: 8 },
  modalInput: { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 10, marginTop: 4 },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 12, marginTop: 16, alignItems: "center" },
});

