import React, { useCallback, useEffect, useState } from "react";
import { View, Text, FlatList, StyleSheet, RefreshControl, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { MapPanel } from "../../components/MapPanel";
import { AdminMenuButton } from "../../components/AdminMenuButton";
import { getAdminRides } from "../../services/api";

export function AdminLiveMapScreen() {
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await getAdminRides();
      setRides(res.data || []);
    } catch {
      setRides([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const active = rides.filter((ride) => !["completed", "cancelled"].includes(ride.status));
  const selected = active[0] || rides[0];
  const pickup = selected?.pickup ? { address: selected.pickup.address, latitude: selected.pickup.coordinates?.[1], longitude: selected.pickup.coordinates?.[0] } : null;
  const dropoff = selected?.dropoff ? { address: selected.dropoff.address, latitude: selected.dropoff.coordinates?.[1], longitude: selected.dropoff.coordinates?.[0] } : null;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <AdminMenuButton />
          <View style={styles.headerText}>
            <Text style={styles.title}>Live Map & Tracking</Text>
            <Text style={styles.subtitle}>Active trips and assigned drivers</Text>
          </View>
        </View>
      </View>

      <View style={styles.content}>
        <MapPanel pickup={pickup} dropoff={dropoff} height={280} />
        {loading ? <ActivityIndicator color={Colors.primary} style={styles.loader} /> : null}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Active rides</Text>
          <Text style={styles.count}>{active.length}</Text>
        </View>
        <FlatList
          data={active}
          keyExtractor={(item) => String(item._id || item.id)}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          ListEmptyComponent={!loading ? <Text style={styles.empty}>No active rides right now.</Text> : null}
          renderItem={({ item }) => (
            <View style={styles.rideCard}>
              <View style={styles.rideIcon}>
                <MaterialCommunityIcons name="car" size={22} color={Colors.primary} />
              </View>
              <View style={styles.rideInfo}>
                <Text style={styles.rideStatus}>{String(item.status || "").replace(/_/g, " ")}</Text>
                <Text style={styles.rideRoute}>{item.pickup?.address || "Pickup"} -> {item.dropoff?.address || "Destination"}</Text>
                <Text style={styles.rideMeta}>{item.driver?.name || "Driver unassigned"} • {item.assignedPlateNumber || "No plate"}</Text>
              </View>
              <Text style={styles.rideFare}>{Number(item.fare || 0).toLocaleString()} RWF</Text>
            </View>
          )}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  headerText: { flex: 1 },
  title: { fontSize: 22, fontWeight: "800", color: Colors.textPrimary },
  subtitle: { fontSize: 13, color: Colors.textSecondary, marginTop: 4 },
  content: { flex: 1, padding: spacing.lg },
  loader: { marginTop: spacing.md },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.lg, marginBottom: 10 },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: Colors.textPrimary },
  count: { fontSize: 12, color: Colors.textSecondary, backgroundColor: Colors.white, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: Colors.border },
  listContent: { paddingBottom: 20 },
  rideCard: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, marginBottom: 10, gap: 12 },
  rideIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center" },
  rideInfo: { flex: 1 },
  rideStatus: { fontSize: 10, color: Colors.primary, fontWeight: "800", textTransform: "uppercase" },
  rideRoute: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary, marginTop: 3 },
  rideMeta: { fontSize: 11, color: Colors.textSecondary, marginTop: 3 },
  rideFare: { fontSize: 13, fontWeight: "800", color: Colors.textPrimary },
  empty: { color: Colors.textSecondary, textAlign: "center", paddingVertical: 20 },
});