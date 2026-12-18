import React, { useCallback, useEffect, useState } from "react";
import { View, Text, FlatList, StyleSheet, RefreshControl, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getDriverRides, getMyEarnings } from "../../services/api";

export function DriverPerformanceScreen() {
  const [rides, setRides] = useState([]);
  const [earnings, setEarnings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [ridesRes, earningsRes] = await Promise.all([getDriverRides(), getMyEarnings().catch(() => ({ data: null }))]);
      setRides((ridesRes.data || []).filter((ride) => ride.status !== "cancelled"));
      setEarnings(earningsRes.data || null);
    } catch {
      setRides([]);
      setEarnings(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const completed = rides.filter((ride) => ride.status === "completed");
  const cancelled = rides.filter((ride) => ride.status === "cancelled");
  const completionRate = rides.length ? Math.round((completed.length / rides.length) * 100) : 0;
  const averageFare = completed.length ? Math.round(completed.reduce((sum, ride) => sum + Number(ride.fare || 0), 0) / completed.length) : 0;
  const totalEarnings = Number(earnings?.totalEarnings || completed.reduce((sum, ride) => sum + Number(ride.fare || 0), 0));

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>Performance</Text>
        <Text style={styles.subtitle}>Your trip and earnings overview</Text>
      </View>

      <FlatList
        data={rides.slice(0, 20)}
        keyExtractor={(item) => String(item._id || item.id)}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
        ListHeaderComponent={
          <>
            {loading ? <ActivityIndicator color={Colors.primary} style={styles.loader} /> : null}
            <View style={styles.grid}>
              <View style={styles.statCard}>
                <MaterialCommunityIcons name="car-outline" size={22} color={Colors.primary} />
                <Text style={styles.statValue}>{rides.length}</Text>
                <Text style={styles.statLabel}>Assigned trips</Text>
              </View>
              <View style={styles.statCard}>
                <MaterialCommunityIcons name="check-circle-outline" size={22} color={Colors.success} />
                <Text style={styles.statValue}>{completed.length}</Text>
                <Text style={styles.statLabel}>Completed</Text>
              </View>
              <View style={styles.statCard}>
                <MaterialCommunityIcons name="trending-up" size={22} color={Colors.accentDark} />
                <Text style={styles.statValue}>{completionRate}%</Text>
                <Text style={styles.statLabel}>Completion rate</Text>
              </View>
              <View style={styles.statCard}>
                <MaterialCommunityIcons name="cash-multiple" size={22} color={Colors.primary} />
                <Text style={styles.statValue}>{averageFare.toLocaleString()}</Text>
                <Text style={styles.statLabel}>Average fare RWF</Text>
              </View>
            </View>

            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Total earnings</Text>
              <Text style={styles.summaryValue}>{totalEarnings.toLocaleString()} RWF</Text>
              <Text style={styles.summaryMeta}>{cancelled.length} cancelled ride{cancelled.length === 1 ? "" : "s"}</Text>
            </View>

            <Text style={styles.sectionTitle}>Recent trips</Text>
          </>
        }
        ListEmptyComponent={!loading ? <Text style={styles.empty}>No trips yet.</Text> : null}
        renderItem={({ item }) => (
          <View style={styles.tripCard}>
            <View style={styles.tripInfo}>
              <Text style={styles.tripPassenger}>{item.passenger?.name || "Passenger"}</Text>
              <Text style={styles.tripRoute}>{item.pickup?.address || "Pickup"} -> {item.dropoff?.address || "Destination"}</Text>
              <Text style={styles.tripMeta}>{item.scheduledTime || item.requestedTime || item.createdAt ? new Date(item.scheduledTime || item.requestedTime || item.createdAt).toLocaleString() : ""}</Text>
            </View>
            <View style={styles.tripRight}>
              <Text style={styles.tripFare}>{Number(item.fare || 0).toLocaleString()} RWF</Text>
              <Text style={[styles.tripStatus, { color: item.status === "completed" ? Colors.success : Colors.primary }]}>{String(item.status || "").replace(/_/g, " ")}</Text>
            </View>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  title: { fontSize: 24, fontWeight: "800", color: Colors.textPrimary },
  subtitle: { fontSize: 13, color: Colors.textSecondary, marginTop: 4 },
  listContent: { padding: spacing.lg, paddingBottom: 28 },
  loader: { marginVertical: spacing.md },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: spacing.sm },
  statCard: { width: "48%", backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: Colors.border },
  statValue: { fontSize: 22, fontWeight: "800", color: Colors.textPrimary, marginTop: 8 },
  statLabel: { fontSize: 11, color: Colors.textSecondary, marginTop: 2 },
  summaryCard: { backgroundColor: Colors.primary, borderRadius: radius.lg, padding: spacing.lg, marginTop: 12 },
  summaryLabel: { color: "rgba(255,255,255,0.82)", fontSize: 12, fontWeight: "600" },
  summaryValue: { color: Colors.white, fontSize: 26, fontWeight: "800", marginTop: 4 },
  summaryMeta: { color: "rgba(255,255,255,0.82)", fontSize: 12, marginTop: 4 },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: Colors.textPrimary, marginTop: spacing.lg, marginBottom: 10 },
  empty: { color: Colors.textSecondary, textAlign: "center", paddingVertical: 24 },
  tripCard: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, marginBottom: 10, gap: 12 },
  tripInfo: { flex: 1 },
  tripPassenger: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary },
  tripRoute: { fontSize: 12, color: Colors.textSecondary, marginTop: 3 },
  tripMeta: { fontSize: 11, color: Colors.textLight, marginTop: 3 },
  tripRight: { alignItems: "flex-end" },
  tripFare: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary },
  tripStatus: { fontSize: 10, fontWeight: "700", marginTop: 3, textTransform: "uppercase" },
});