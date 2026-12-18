import React, { useCallback, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl, Alert } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getDriverRides, acceptRide, arriveRide, confirmPickup, startTrip, completeRide, getNotifications } from "../../services/api";

export function DriverMyRidesScreen() {
  const navigation = useNavigation();
  const parentNav = navigation.getParent();
  const [rides, setRides] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const [ridesRes, notifRes] = await Promise.all([getDriverRides(), getNotifications().catch(() => ({ data: [] }))]);
      setRides((ridesRes.data || []).filter((r) => r.status !== "cancelled"));
      setNotifications((notifRes.data || []).slice(0, 6));
    } catch (e) {
      setError(e.message || "Failed to load rides");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]));

  const act = async (fn, id, msg) => {
    try { await fn(id); load(); } catch (e) { Alert.alert(msg, e.message || "Action failed"); }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}>
        <Text style={styles.title}>My Missions</Text>
        <Text style={styles.subtitle}>Missions assigned by DIRECT RIDE admin</Text>
      </View>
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
                <Text style={styles.noticeTitle}>Admin notifications</Text>
              </View>
              {notifications.map((n) => <Text key={n._id || n.title + n.createdAt} style={styles.noticeMsg}>• {n.title}: {n.message}</Text>)}
            </View>
          ) : null}
          ListEmptyComponent={<Text style={styles.empty}>No assigned missions yet.</Text>}
          renderItem={({ item }) => {
            const key = item._id || item.id;
            const canAccept = item.status === "assigned" || item.status === "requested" || item.status === "time_proposed";
            return (
              <View style={styles.rideCard}>
                <View style={styles.rideInfo}>
                  <Text style={styles.ridePassenger}>{item.passenger?.name || "Passenger"}</Text>
                  <Text style={styles.rideRoute}>{item.pickup?.address || "-"} {"->"} {item.dropoff?.address || "-"}</Text>
                  <Text style={styles.rideMeta}>Pickup time (admin): {item.scheduledTime || item.requestedTime || "Not specified"}</Text>
                  <Text style={styles.rideMeta}>Distance: {item.distance || 0} km • Fare: {item.fare || 0} RWF</Text>
                  {item.assignedPlateNumber ? <Text style={styles.plate}>Car plate: {item.assignedPlateNumber}</Text> : null}
                  <Text style={styles.rideMeta}>Passenger phone: {item.passenger?.phone || "-"}</Text>
                  {item.statusHistory && item.statusHistory.length > 0 ? (
                    <Text style={styles.hist}>Last: {String(item.statusHistory[item.statusHistory.length - 1]?.status || "").replace(/_/g, " ")}</Text>
                  ) : null}
                </View>
                <View style={styles.rideRight}>
                  <Text style={[styles.ridePrice, { color: item.status === "completed" ? Colors.success : Colors.primary }]}>{item.fare ?? 0} RWF</Text>
                  <Text style={[styles.rideStatus, { color: item.status === "completed" ? Colors.success : item.status === "cancelled" ? Colors.danger : Colors.accentDark }]}>{String(item.status || "").replace(/_/g, " ")}</Text>
                  <TouchableOpacity style={styles.chatBtn} onPress={() => parentNav?.navigate("DriverChat", { rideId: key })}>
                    <MaterialCommunityIcons name="chat-outline" size={14} color="#0369a1" />
                    <Text style={styles.chatText}>Chat</Text>
                  </TouchableOpacity>
                  {canAccept ? <TouchableOpacity style={styles.acceptButton} onPress={() => act(acceptRide, key, "Accept failed")}><Text style={styles.acceptText}>Accept</Text></TouchableOpacity> : null}
{item.status === "accepted" ? <TouchableOpacity style={styles.stepBtn} onPress={() => act(arriveRide, key, "Failed")}><Text style={styles.acceptText}>Arrived</Text></TouchableOpacity> : null}
                  {item.status === "arrived" ? <TouchableOpacity style={styles.stepBtn} onPress={() => act(confirmPickup, key, "Failed")}><Text style={styles.acceptText}>Confirm pickup</Text></TouchableOpacity> : null}
                  {item.status === "picked_up" ? <TouchableOpacity style={styles.stepBtn} onPress={() => act(startTrip, key, "Failed")}><Text style={styles.acceptText}>Start trip</Text></TouchableOpacity> : null}
                  {item.status === "in_progress" ? <TouchableOpacity style={[styles.acceptButton, { backgroundColor: Colors.success }]} onPress={() => act(completeRide, key, "Complete failed")}><Text style={styles.acceptText}>Complete</Text></TouchableOpacity> : null}
                </View>
              </View>
            );
          }}
        />
      )}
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
  rideCard: { backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, marginBottom: 12, flexDirection: "row", justifyContent: "space-between", elevation: 1 },
  rideInfo: { flex: 1, paddingRight: 10 },
  ridePassenger: { fontSize: 14, fontWeight: "600", color: Colors.textPrimary },
  rideRoute: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  rideMeta: { fontSize: 12, color: Colors.textLight, marginTop: 4 },
  plate: { fontSize: 12, color: Colors.textPrimary, marginTop: 4, fontWeight: "700" },
  hist: { fontSize: 11, color: Colors.textSecondary, marginTop: 6, fontStyle: "italic" },
  rideRight: { alignItems: "flex-end", width: 130 },
  ridePrice: { fontSize: 15, fontWeight: "700" },
  rideStatus: { fontSize: 10, fontWeight: "700", marginTop: 4, textTransform: "uppercase" },
  chatBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#e0f2fe", borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 6, marginTop: 6 },
  chatText: { color: "#0369a1", fontSize: 11, fontWeight: "700" },
  acceptButton: { backgroundColor: Colors.primary, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8, marginTop: 6, minWidth: 110, alignItems: "center" },
  stepBtn: { backgroundColor: "#0f766e", borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8, marginTop: 6, minWidth: 110, alignItems: "center" },
  acceptText: { color: Colors.white, fontSize: 12, fontWeight: "700" },
});

