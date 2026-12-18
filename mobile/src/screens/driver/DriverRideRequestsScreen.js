import React, { useEffect, useState, useCallback } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput, Alert, ActivityIndicator, FlatList } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getDriverRides, acceptRide, rejectRide } from "../../services/api";

export function DriverRideRequestsScreen({ navigation }) {
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [rejectingId, setRejectingId] = useState(null);
  const [reason, setReason] = useState("");
  const [actioning, setActioning] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await getDriverRides();
      setRides(res.data || []);
    } catch {}
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const requestRides = rides.filter((r) => ["requested", "accepted", "arrived"].includes(r.status));

  const onAccept = (ride) => {
    Alert.alert("Accept ride", `Accept ride from ${ride.passenger?.name || "passenger"} to ${ride.dropoff?.address || "destination"}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Accept", onPress: () => accept(ride) },
    ]);
  };

  const accept = (ride) => {
    setActioning(true);
    acceptRide(ride._id || ride.id)
      .then(() => { Alert.alert("Ride accepted", "Navigate to the pickup location."); load(); })
      .catch((e) => Alert.alert("Failed", e.message || "Could not accept ride"))
      .finally(() => setActioning(false));
  };

  const confirmReject = (ride) => {
    if (!reason.trim()) { Alert.alert("Reason required", "Please provide a reason for rejection."); return; }
    setActioning(true);
    rejectRide(ride._id || ride.id, reason.trim())
      .then(() => { setReason(""); setRejectingId(null); Alert.alert("Ride rejected", "The passenger will be notified."); load(); })
      .catch((e) => Alert.alert("Failed", e.message || "Could not reject ride"))
      .finally(() => setActioning(false));
  };

  const openTrip = (ride) => navigation?.navigate("DriverTrip", { rideId: ride._id || ride.id });

  const renderCard = (ride) => (
    <View key={String(ride._id || ride.id)} style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.statusPill}>{String(ride.status || "").replace(/_/g, " ")}</Text>
        <Text style={styles.fare}>{Number(ride.fare || 0).toLocaleString()} RWF</Text>
      </View>
      <View style={styles.routeRow}>
        <MaterialCommunityIcons name="map-marker-radius" size={18} color={Colors.primary} />
        <View style={styles.routeInfo}><Text style={styles.routeLabel}>Pickup</Text><Text style={styles.routeAddr}>{ride.pickup?.address || "-"}</Text></View>
      </View>
      <View style={styles.routeRow}>
        <MaterialCommunityIcons name="flag-checkered" size={18} color={Colors.accentDark} />
        <View style={styles.routeInfo}><Text style={styles.routeLabel}>Destination</Text><Text style={styles.routeAddr}>{ride.dropoff?.address || "-"}</Text></View>
      </View>
      <View style={styles.metaGrid}>
        <View style={styles.metaItem}><Text style={styles.metaLabel}>Distance to pickup</Text><Text style={styles.metaVal}>{ride.distance ? `${ride.distance} km` : "-"}</Text></View>
        <View style={styles.metaItem}><Text style={styles.metaLabel}>Est. trip distance</Text><Text style={styles.metaVal}>{ride.distance ? `${ride.distance} km` : "-"}</Text></View>
        <View style={styles.metaItem}><Text style={styles.metaLabel}>Passenger</Text><Text style={styles.metaVal}>{ride.passenger?.name || "-"}</Text></View>
        <View style={styles.metaItem}><Text style={styles.metaLabel}>Payment</Text><Text style={styles.metaVal}>{ride.paymentMethod || "cash"}</Text></View>
      </View>
      {ride.driverNote ? <Text style={styles.instructions}><Text style={styles.bold}>Instructions:</Text> {ride.driverNote}</Text> : null}

      {rejectingId === String(ride._id || ride.id) ? (
        <View style={styles.rejectBox}>
          <Text style={styles.label}>Reason for rejection</Text>
          <TextInput style={styles.input} value={reason} onChangeText={setReason} placeholder="e.g. Too far away" multiline numberOfLines={2} />
          <View style={styles.rejectActions}>
            <TouchableOpacity style={styles.secondaryBtn} onPress={() => setRejectingId(null)} disabled={actioning}><Text style={styles.secondaryText}>Cancel</Text></TouchableOpacity>
            <TouchableOpacity style={styles.dangerBtn} onPress={() => confirmReject(ride)} disabled={actioning}>
              {actioning ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.dangerText}>Reject ride</Text>}
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={styles.actions}>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => onAccept(ride)} disabled={actioning}>
            {actioning ? <ActivityIndicator color="#fff" size="small" /> : <><MaterialCommunityIcons name="check" size={20} color="#fff" style={{ marginRight: 8 }} /><Text style={styles.primaryBtnText}>Accept ride</Text></>}
          </TouchableOpacity>
          <View style={styles.row}>
            <TouchableOpacity style={styles.secondaryBtn} onPress={() => openTrip(ride)}><Text style={styles.secondaryText}>View directions</Text></TouchableOpacity>
            <TouchableOpacity style={styles.dangerOutline} onPress={() => { setRejectingId(String(ride._id || ride.id)); setReason(""); }}><MaterialCommunityIcons name="close" size={18} color={Colors.danger} /><Text style={styles.dangerText}>Reject</Text></TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation?.goBack()}><MaterialCommunityIcons name="chevron-left" size={24} color={Colors.textPrimary} /></TouchableOpacity>
        <Text style={styles.headerTitle}>Ride Requests</Text>
        <View style={{ width: 24 }} />
      </View>
      {loading ? <View style={styles.center}><ActivityIndicator color={Colors.primary} /></View> : (
        <FlatList
          data={requestRides}
          keyExtractor={(r) => String(r._id || r.id)}
          contentContainerStyle={styles.scrollContent}
          refreshControl={{ refreshing: loading, onRefresh: load }}
          ListEmptyComponent={<Text style={styles.empty}>No ride requests right now.</Text>}
          renderItem={({ item }) => renderCard(item)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: spacing.md, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  headerTitle: { fontSize: 17, fontWeight: "800", color: Colors.textPrimary },
  scrollContent: { padding: spacing.md, paddingBottom: 32, gap: 12 },
  card: { backgroundColor: "#fff", borderRadius: radius.lg, padding: spacing.lg, gap: 10, borderWidth: 1, borderColor: Colors.border },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  statusPill: { fontSize: 11, fontWeight: "700", color: Colors.primary, backgroundColor: Colors.lightGrey, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, textTransform: "capitalize" },
  fare: { fontSize: 16, fontWeight: "800", color: Colors.textPrimary },
  routeRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  routeInfo: { flex: 1 },
  routeLabel: { fontSize: 11, color: Colors.textSecondary, fontWeight: "700", textTransform: "uppercase" },
  routeAddr: { fontSize: 14, fontWeight: "700", color: Colors.textPrimary, marginTop: 1 },
  metaGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metaItem: { flex: 1, minWidth: "45%" },
  metaLabel: { fontSize: 11, color: Colors.textSecondary },
  metaVal: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary, marginTop: 2 },
  instructions: { fontSize: 13, color: Colors.textPrimary, lineHeight: 19 },
  bold: { fontWeight: "800" },
  actions: { gap: 10 },
  row: { flexDirection: "row", gap: 10 },
  primaryBtn: { backgroundColor: Colors.primary, padding: 14, borderRadius: radius.md, alignItems: "center", justifyContent: "center", flexDirection: "row" },
  primaryBtnText: { color: "#fff", fontWeight: "800" },
  secondaryBtn: { flex: 1, padding: 12, borderRadius: radius.md, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center" },
  secondaryText: { color: Colors.textPrimary, fontWeight: "700" },
  dangerBtn: { flex: 1, padding: 12, borderRadius: radius.md, backgroundColor: Colors.danger, alignItems: "center", justifyContent: "center", flexDirection: "row" },
  dangerText: { color: "#fff", fontWeight: "800" },
  dangerOutline: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, padding: 12, borderRadius: radius.md, backgroundColor: "#fef2f2", borderWidth: 1, borderColor: "#fecaca" },
  rejectBox: { backgroundColor: Colors.lightGrey, borderRadius: radius.md, padding: 12, gap: 10 },
  label: { fontSize: 13, color: Colors.textSecondary, fontWeight: "600" },
  input: { borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, padding: 12, color: Colors.textPrimary, backgroundColor: "#fff" },
  rejectActions: { flexDirection: "row", gap: 10 },
  empty: { color: Colors.textSecondary, textAlign: "center", marginTop: 40, fontSize: 14 },
});
