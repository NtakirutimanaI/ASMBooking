import React, { useEffect, useState, useCallback } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput, Alert, ActivityIndicator, Linking, Platform } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { MapPanel } from "../../components/MapPanel";
import { getDriverRides, arriveRide, confirmPickup, startTrip, completeRide } from "../../services/api";

const STEPS = ["Pickup", "Arrived", "Pickup confirmed", "OTP", "In progress", "Completed"];

export function DriverTripScreen({ route, navigation }) {
  const rideId = route?.params?.rideId;
  const [ride, setRide] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actioning, setActioning] = useState(false);
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!rideId) return;
    try {
      setError("");
      const rides = await getDriverRides();
      const found = (rides.data || []).find((r) => String(r._id || r.id) === String(rideId));
      if (found) setRide(found);
      else setRide(null);
    } catch (e) { setError(e.message || "Failed to load trip"); }
    finally { setLoading(false); }
  }, [rideId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const call = async (fn, successMsg) => {
    setActioning(true);
    try {
      const res = await fn();
      const d = res.data || res;
      setRide(d);
      if (successMsg) Alert.alert("Done", successMsg);
      load();
    } catch (e) {
      Alert.alert("Error", e.message || "Could not complete action");
    } finally { setActioning(false); }
  };

  const openMaps = (lat, lng, label) => {
    if (lat == null || lng == null) { Alert.alert("No location", "Pickup location coordinates are not available."); return; }
    const ios = `maps://app?daddr=${lat},${lng}`;
    const android = `geo:${lat},${lng}?q=${lat},${lng}(${encodeURIComponent(label)})`;
    Linking.openURL(Platform.OS === "ios" ? ios : android).catch(() => Alert.alert("Maps", "Could not open maps app."));
  };

  const onArrive = () => call(() => arriveRide(rideId), "Arrival notified to the passenger.");
  const onConfirm = () => call(() => confirmPickup(rideId), "Passenger pickup confirmed.");
  const onStart = () => {
    if (!otp || otp.trim().length < 4) { Alert.alert("OTP", "Enter the OTP provided to you by the passenger."); return; }
    call(() => startTrip(rideId, otp.trim()), "Trip started. Navigate to the destination.");
  };
  const onComplete = () => call(() => completeRide(rideId), "Trip completed. Confirm payment status.");

  if (loading) return <View style={styles.center}><ActivityIndicator color={Colors.primary} /></View>;
  if (!ride) return (
    <View style={styles.center}>
      <MaterialCommunityIcons name="alert-circle-outline" size={40} color={Colors.danger} />
      <Text style={styles.err}>Trip not found.</Text>
      <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation?.goBack()}><Text style={styles.primaryBtnText}>Back</Text></TouchableOpacity>
    </View>
  );

  const status = ride.status;
  const stepIndex = ["requested", "accepted", "picked_up", "in_progress", "completed"].indexOf(status);
  const pickup = ride.pickup || {};
  const dropoff = ride.dropoff || {};
  const passenger = ride.passenger || {};
  const isDone = status === "completed" || status === "cancelled";

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation?.goBack()}><MaterialCommunityIcons name="chevron-left" size={24} color={Colors.textPrimary} /></TouchableOpacity>
        <Text style={styles.headerTitle}>Trip Management</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.statusCard}>
          <Text style={styles.statusLabel}>Status</Text>
          <Text style={styles.statusValue}>{String(status || "requested").replace(/_/g, " ").toUpperCase()}</Text>
          <View style={styles.stepTrack}>
            {STEPS.map((s, i) => (
              <View key={s} style={styles.stepWrap}>
                <View style={[styles.stepDot, i <= stepIndex && styles.stepDotActive]} />
                <Text style={[styles.stepText, i <= stepIndex && styles.stepTextActive]}>{s}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Trip details</Text>
          <View style={styles.routeRow}>
            <MaterialCommunityIcons name="map-marker-radius" size={20} color={Colors.primary} />
            <View style={styles.routeInfo}>
              <Text style={styles.routeLabel}>Pickup</Text>
              <Text style={styles.routeAddr}>{pickup.address || "-"}</Text>
              {pickup.province || pickup.district ? <Text style={styles.routeMeta}>{[pickup.province, pickup.district, pickup.village].filter(Boolean).join(", ")}</Text> : null}
            </View>
          </View>
          <View style={styles.routeRow}>
            <MaterialCommunityIcons name="flag-checkered" size={20} color={Colors.accentDark} />
            <View style={styles.routeInfo}>
              <Text style={styles.routeLabel}>Destination</Text>
              <Text style={styles.routeAddr}>{dropoff.address || "-"}</Text>
              {dropoff.province || dropoff.district ? <Text style={styles.routeMeta}>{[dropoff.province, dropoff.district, dropoff.village].filter(Boolean).join(", ")}</Text> : null}
            </View>
          </View>
          <View style={styles.metaGrid}>
            <View style={styles.metaItem}><Text style={styles.metaLabel}>Distance</Text><Text style={styles.metaVal}>{ride.distance ? `${ride.distance} km` : "-"}</Text></View>
            <View style={styles.metaItem}><Text style={styles.metaLabel}>Estimated fare</Text><Text style={styles.metaVal}>{Number(ride.fare || 0).toLocaleString()} RWF</Text></View>
            <View style={styles.metaItem}><Text style={styles.metaLabel}>Payment</Text><Text style={styles.metaVal}>{ride.paymentMethod || "cash"} • {ride.paymentStatus || "pending"}</Text></View>
            <View style={styles.metaItem}><Text style={styles.metaLabel}>Passenger</Text><Text style={styles.metaVal}>{passenger.name || "-"}</Text></View>
          </View>
          {ride.driverNote ? <Text style={styles.instructions}><Text style={styles.bold}>Instructions:</Text> {ride.driverNote}</Text> : null}
        </View>

        <MapPanel
          pickup={pickup.coordinates ? { address: pickup.address, latitude: pickup.coordinates[1], longitude: pickup.coordinates[0] } : null}
          dropoff={dropoff.coordinates ? { address: dropoff.address, latitude: dropoff.coordinates[1], longitude: dropoff.coordinates[0] } : null}
          height={240}
        />

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Navigation</Text>
          <View style={styles.navBtns}>
            <TouchableOpacity style={styles.navBtn} onPress={() => openMaps(pickup.coordinates?.[1], pickup.coordinates?.[0], pickup.address)}>
              <MaterialCommunityIcons name="directions" size={20} color={Colors.primary} />
              <Text style={styles.navBtnText}>Navigate to pickup</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.navBtn} onPress={() => openMaps(dropoff.coordinates?.[1], dropoff.coordinates?.[0], dropoff.address)}>
              <MaterialCommunityIcons name="directions" size={20} color={Colors.accentDark} />
              <Text style={styles.navBtnText}>Navigate to destination</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.actions}>
          {status === "accepted" && (
            <TouchableOpacity style={[styles.primaryBtn, actioning && { opacity: 0.7 }]} disabled={actioning} onPress={onArrive}>
              {actioning ? <ActivityIndicator color="#fff" /> : <><MaterialCommunityIcons name="directions" size={20} color="#fff" style={{ marginRight: 8 }} /><Text style={styles.primaryBtnText}>I arrived at pickup (notify passenger)</Text></>}
            </TouchableOpacity>
          )}
          {status === "arrived" && (
            <TouchableOpacity style={[styles.primaryBtn, actioning && { opacity: 0.7 }]} disabled={actioning} onPress={onConfirm}>
              {actioning ? <ActivityIndicator color="#fff" /> : <><MaterialCommunityIcons name="check-circle-outline" size={20} color="#fff" style={{ marginRight: 8 }} /><Text style={styles.primaryBtnText}>Confirm passenger pickup</Text></>}
            </TouchableOpacity>
          )}
          {status === "picked_up" && (
            <View style={styles.otpBox}>
              <Text style={styles.otpLabel}>Enter OTP to start trip</Text>
              <TextInput style={styles.otpInput} value={otp} onChangeText={setOtp} placeholder="OTP" keyboardType="number-pad" maxLength={6} />
              <TouchableOpacity style={[styles.primaryBtn, actioning && { opacity: 0.7 }]} disabled={actioning} onPress={onStart}>
                {actioning ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>Start trip</Text>}
              </TouchableOpacity>
            </View>
          )}
          {status === "in_progress" && (
            <TouchableOpacity style={[styles.primaryBtn, actioning && { opacity: 0.7 }]} disabled={actioning} onPress={onComplete}>
              {actioning ? <ActivityIndicator color="#fff" /> : <><MaterialCommunityIcons name="flag-checkered" size={20} color="#fff" style={{ marginRight: 8 }} /><Text style={styles.primaryBtnText}>Complete trip</Text></>}
            </TouchableOpacity>
          )}
          {isDone && (
            <View style={styles.doneCard}>
              <MaterialCommunityIcons name={status === "completed" ? "check-circle" : "close-circle"} size={36} color={status === "completed" ? Colors.success : Colors.danger} />
              <Text style={styles.doneText}>{status === "completed" ? "Trip completed. Confirm payment status with the passenger." : "Trip cancelled."}</Text>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: spacing.lg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: spacing.md, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  headerTitle: { fontSize: 17, fontWeight: "800", color: Colors.textPrimary },
  scrollContent: { padding: spacing.md, paddingBottom: 32, gap: 12 },
  statusCard: { backgroundColor: "#fff", borderRadius: radius.lg, padding: spacing.lg },
  statusLabel: { fontSize: 12, color: Colors.textSecondary, fontWeight: "600" },
  statusValue: { fontSize: 18, fontWeight: "800", color: Colors.primary, marginTop: 2 },
  stepTrack: { flexDirection: "row", justifyContent: "space-between", marginTop: 14 },
  stepWrap: { alignItems: "center", flex: 1 },
  stepDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.border, marginBottom: 4 },
  stepDotActive: { backgroundColor: Colors.primary },
  stepText: { fontSize: 9, color: Colors.textSecondary, textAlign: "center" },
  stepTextActive: { color: Colors.primary, fontWeight: "700" },
  card: { backgroundColor: "#fff", borderRadius: radius.lg, padding: spacing.lg, gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: "800", color: Colors.textPrimary },
  routeRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  routeInfo: { flex: 1 },
  routeLabel: { fontSize: 11, color: Colors.textSecondary, fontWeight: "700", textTransform: "uppercase" },
  routeAddr: { fontSize: 15, fontWeight: "700", color: Colors.textPrimary, marginTop: 2 },
  routeMeta: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  metaGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 4 },
  metaItem: { flex: 1, minWidth: "45%" },
  metaLabel: { fontSize: 11, color: Colors.textSecondary },
  metaVal: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary, marginTop: 2 },
  instructions: { fontSize: 13, color: Colors.textPrimary, marginTop: 4, lineHeight: 19 },
  bold: { fontWeight: "800" },
  navBtns: { flexDirection: "row", gap: 10 },
  navBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: Colors.lightGrey, borderRadius: radius.md, padding: 14, borderWidth: 1, borderColor: Colors.border },
  navBtnText: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary },
  actions: { gap: 10 },
  primaryBtn: { backgroundColor: Colors.primary, padding: 15, borderRadius: radius.md, alignItems: "center", justifyContent: "center", flexDirection: "row" },
  primaryBtnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  otpBox: { backgroundColor: Colors.lightGrey, borderRadius: radius.md, padding: 14, gap: 10 },
  otpLabel: { fontSize: 14, fontWeight: "700", color: Colors.textPrimary },
  otpInput: { borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, padding: 12, fontSize: 20, letterSpacing: 6, textAlign: "center", color: Colors.textPrimary, backgroundColor: "#fff" },
  doneCard: { alignItems: "center", gap: 8, backgroundColor: "#fff", borderRadius: radius.lg, padding: spacing.lg },
  doneText: { fontSize: 14, color: Colors.textSecondary, textAlign: "center" },
  err: { color: Colors.danger, fontSize: 16, fontWeight: "700", textAlign: "center" },
});
