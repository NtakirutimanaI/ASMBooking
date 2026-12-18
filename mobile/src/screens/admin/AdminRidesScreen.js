import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl, Alert, TextInput, Image, ScrollView } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Colors, spacing, radius } from "../../theme/colors";
import { AdminMenuButton } from "../../components/AdminMenuButton";
import { assignRideDriver, getAdminDrivers, getAdminRides } from "../../services/api";

const FILTERS = ["all", "requested", "assigned", "accepted", "completed", "cancelled"];

export function AdminRidesScreen() {
  const [rides, setRides] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [selectedRideId, setSelectedRideId] = useState(null);
  const [selectedDriverId, setSelectedDriverId] = useState(null);
  const [scheduledTime, setScheduledTime] = useState("08:30");
  const [plateNumber, setPlateNumber] = useState("");
  const [assigning, setAssigning] = useState(false);

  const load = useCallback(async () => {
    try {
      setError("");
      const [ridesRes, driversRes] = await Promise.all([getAdminRides(), getAdminDrivers()]);
      setRides(ridesRes.data || []);
      setDrivers((driversRes.data || []).filter((d) => d.role === "driver"));
    } catch (e) {
      setError(e.message || "Failed to load rides");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => (filter === "all" ? rides : rides.filter((r) => r.status === filter)), [rides, filter]);
  const selectedRide = useMemo(() => rides.find((r) => String(r._id || r.id) === String(selectedRideId)) || null, [rides, selectedRideId]);
  const selectedDriver = useMemo(() => drivers.find((d) => String(d._id) === String(selectedDriverId)) || null, [drivers, selectedDriverId]);

  useEffect(() => {
    if (selectedDriver?.plateNumber) setPlateNumber(selectedDriver.plateNumber);
  }, [selectedDriverId]);

  useEffect(() => {
    if (selectedRide?.requestedTime) setScheduledTime(selectedRide.requestedTime);
  }, [selectedRideId]);

  const statusColor = (s) => (s === "completed" ? Colors.success : s === "cancelled" ? Colors.danger : s === "assigned" ? "#7c3aed" : s === "accepted" ? Colors.primary : Colors.accentDark);

  const assign = async () => {
    if (!selectedRide) { Alert.alert("Select ride", "Select a requested ride first."); return; }
    if (!selectedDriver) { Alert.alert("Select driver", "Select an available driver."); return; }
    if (!scheduledTime.trim()) { Alert.alert("Missing time", "Set pickup time for the driver."); return; }
    setAssigning(true);
    try {
      await assignRideDriver(selectedRide._id || selectedRide.id, {
        driverId: selectedDriver._id,
        scheduledTime: scheduledTime.trim(),
        plateNumber: plateNumber.trim() || selectedDriver.plateNumber || "",
      });
      Alert.alert("Assigned", "Driver and passenger were notified.");
      setSelectedRideId(null);
      setSelectedDriverId(null);
      await load();
    } catch (e) {
      Alert.alert("Assign failed", e.message || "Could not assign driver");
    } finally {
      setAssigning(false);
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <AdminMenuButton />
          <View style={styles.headerText}>
            <Text style={styles.title}>Ride Requests</Text>
            <Text style={styles.subtitle}>Assign driver, plate and pickup time</Text>
          </View>
        </View>
      </View>
      <View style={styles.filters}>
        {FILTERS.map((f) => (
          <TouchableOpacity key={f} style={[styles.filterChip, filter === f && styles.filterChipActive]} onPress={() => setFilter(f)}>
            <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>{f}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? (
        <View style={styles.center}><ActivityIndicator color={Colors.primary} /></View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: 24 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}>
          <View style={styles.assignCard}>
            <Text style={styles.cardTitle}>Assign selected ride</Text>
            <Text style={styles.meta}>Ride: {selectedRide ? `${selectedRide.pickup?.address || "-"} -> ${selectedRide.dropoff?.address || "-"}` : "Select a ride below"}</Text>
            <Text style={styles.meta}>Driver: {selectedDriver ? `${selectedDriver.name} (${selectedDriver.plateNumber || "No plate"})` : "Select a driver"}</Text>
            <Text style={styles.label}>Pickup time (send to passenger and driver)</Text>
            <TextInput style={styles.input} value={scheduledTime} onChangeText={setScheduledTime} placeholder="e.g. 2026-12-15 08:30" />
            <Text style={styles.label}>Car plate number</Text>
            <TextInput style={styles.input} value={plateNumber} onChangeText={setPlateNumber} placeholder="e.g. RAB 123 A" autoCapitalize="characters" />
            <TouchableOpacity style={[styles.assignBtn, assigning && { opacity: 0.7 }]} onPress={assign} disabled={assigning}>
              <Text style={styles.assignBtnText}>{assigning ? "Assigning..." : "Assign driver & notify"}</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.sectionTitle}>Available drivers</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 8 }}>
            {drivers.map((d) => {
              const selected = String(d._id) === String(selectedDriverId);
              return (
                <TouchableOpacity key={d._id} style={[styles.driverCard, selected && styles.driverCardActive]} onPress={() => setSelectedDriverId(d._id)}>
                  {d.profileImage ? <Image source={{ uri: d.profileImage }} style={styles.driverAvatar} /> : <View style={styles.driverAvatarFallback}><Text style={styles.driverAvatarText}>{(d.name || "D").slice(0, 1).toUpperCase()}</Text></View>}
                  <Text style={styles.driverName} numberOfLines={1}>{d.name}</Text>
                  <Text style={styles.driverMeta} numberOfLines={1}>{d.plateNumber || "No plate"}</Text>
                  <Text style={[styles.driverMeta, { color: d.isOnline ? Colors.success : Colors.textLight }]}>{d.isOnline ? "Online" : "Offline"}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text style={styles.sectionTitle}>Ride requests</Text>
          {filtered.length === 0 ? <Text style={styles.empty}>No rides for this filter.</Text> : filtered.map((item) => {
            const passenger = item.passenger?.name || "Passenger";
            const driver = item.driver?.name || "Unassigned";
            const pickup = item.pickup?.address || "-";
            const dropoff = item.dropoff?.address || "-";
            const selected = String(item._id || item.id) === String(selectedRideId);
            return (
              <TouchableOpacity key={String(item._id || item.id)} style={[styles.rideCard, selected && styles.rideCardActive]} onPress={() => setSelectedRideId(item._id || item.id)}>
                <View style={styles.rideInfo}>
                  <Text style={styles.rideRoute}>{passenger} {"->"} {driver}</Text>
                  <Text style={styles.rideMeta}>{pickup} {"->"} {dropoff}</Text>
                  <Text style={styles.rideMetaSmall}>Distance: {item.distance || 0} km • Fare: {item.fare || 0} RWF</Text>
                  <Text style={styles.rideMetaSmall}>Requested: {item.requestedTime || "-"} {item.scheduledTime ? `• Assigned: ${item.scheduledTime}` : ""}</Text>
                  {item.assignedPlateNumber || item.driver?.plateNumber ? <Text style={styles.rideMetaSmall}>Plate: {item.assignedPlateNumber || item.driver?.plateNumber}</Text> : null}
                </View>
                <View style={styles.rideRight}>
                  <Text style={[styles.rideStatus, { color: statusColor(item.status) }]}>{item.status}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { padding: spacing.lg, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  headerText: { flex: 1 },
  title: { fontSize: 20, fontWeight: "700", color: Colors.textPrimary },
  subtitle: { fontSize: 12, color: Colors.textSecondary, marginTop: 4 },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8, padding: spacing.md, paddingBottom: 8 },
  filterChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: "#eef2f7" },
  filterChipActive: { backgroundColor: Colors.primary },
  filterText: { fontSize: 12, color: Colors.textSecondary, fontWeight: "600", textTransform: "capitalize" },
  filterTextActive: { color: "#fff" },
  error: { color: Colors.danger, paddingHorizontal: spacing.md, paddingBottom: 8 },
  center: { padding: 32, alignItems: "center" },
  assignCard: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: Colors.border, marginBottom: spacing.md },
  cardTitle: { fontSize: 15, fontWeight: "800", color: Colors.textPrimary, marginBottom: 6 },
  meta: { fontSize: 12, color: Colors.textSecondary, marginTop: 4 },
  label: { fontSize: 12, fontWeight: "700", color: Colors.textSecondary, marginTop: 10, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, padding: 10, backgroundColor: "#fff", color: Colors.textPrimary },
  assignBtn: { marginTop: 12, backgroundColor: Colors.primary, padding: 12, borderRadius: radius.md, alignItems: "center" },
  assignBtnText: { color: "#fff", fontWeight: "700" },
  sectionTitle: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary, marginBottom: 8, marginTop: 4 },
  driverCard: { width: 110, backgroundColor: Colors.white, borderRadius: radius.md, padding: 10, borderWidth: 1, borderColor: Colors.border, alignItems: "center" },
  driverCardActive: { borderColor: Colors.primary, backgroundColor: "#eff6ff" },
  driverAvatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: "#e5e7eb", marginBottom: 8 },
  driverAvatarFallback: { width: 52, height: 52, borderRadius: 26, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  driverAvatarText: { color: "#fff", fontWeight: "800", fontSize: 18 },
  driverName: { fontSize: 12, fontWeight: "700", color: Colors.textPrimary, textAlign: "center" },
  driverMeta: { fontSize: 11, color: Colors.textSecondary, marginTop: 2, textAlign: "center" },
  empty: { textAlign: "center", color: Colors.textSecondary, padding: 24 },
  rideCard: { backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, marginBottom: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderWidth: 1, borderColor: Colors.border },
  rideCardActive: { borderColor: Colors.primary, backgroundColor: "#f8fbff" },
  rideInfo: { flex: 1, paddingRight: 10 },
  rideRoute: { fontSize: 14, fontWeight: "600", color: Colors.textPrimary },
  rideMeta: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  rideMetaSmall: { fontSize: 11, color: Colors.textLight, marginTop: 4 },
  rideRight: { alignItems: "flex-end" },
  rideStatus: { fontSize: 11, fontWeight: "700", marginTop: 4, textTransform: "uppercase" },
});
