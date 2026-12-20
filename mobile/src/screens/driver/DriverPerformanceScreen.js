import React, { useCallback, useState } from "react";
import {
  View, Text, FlatList, StyleSheet, ActivityIndicator, SafeAreaView, StatusBar,
  RefreshControl,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getDriverRides, getMyEarnings } from "../../services/api";

const NAVY = "#101C32";
const GREEN = "#16A34A";
const LIGHT_GREEN = "#DCFCE7";
const BACKGROUND = "#F5F7FA";
const MUTED = "#64748B";
const BORDER = "#E2E8F0";
const WHITE = "#FFFFFF";
const ORANGE = "#D97706";
const BLUE = "#2563EB";

const formatMoney = (value) =>
  value == null ? "--" : `${Number(value).toLocaleString()} RWF`;

export function DriverPerformanceScreen() {
  const [rides, setRides] = useState([]);
  const [earnings, setEarnings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [ridesRes, earningsRes] = await Promise.all([
        getDriverRides(),
        getMyEarnings().catch(() => ({ data: null })),
      ]);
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

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const allRides = rides;
  const completed = allRides.filter((ride) => ride.status === "completed");
  const cancelled = allRides.filter((ride) => ride.status === "cancelled");
  const completionRate = allRides.length
    ? Math.round((completed.length / allRides.length) * 100)
    : 0;
  const averageFare = completed.length
    ? Math.round(completed.reduce((sum, ride) => sum + Number(ride.fare || 0), 0) / completed.length)
    : 0;
  const totalEarnings = Number(
    earnings?.totalEarnings ||
    completed.reduce((sum, ride) => sum + Number(ride.fare || 0), 0)
  );

  const statCard = ({ icon, iconColor, value, label }) => (
    <View style={styles.statCard}>
      <MaterialCommunityIcons name={icon} size={22} color={iconColor} />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={WHITE} />
      <View style={styles.header}>
        <Text style={styles.title}>Performance</Text>
        <Text style={styles.subtitle}>Your trip and earnings overview</Text>
      </View>

      <FlatList
        data={rides.slice(0, 20)}
        keyExtractor={(item) => String(item._id || item.id)}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[GREEN]} />
        }
        ListHeaderComponent={
          <>
            {loading ? <ActivityIndicator color={Colors.primary} style={styles.loader} /> : null}
            <View style={styles.grid}>
              <statCard icon="car-outline" iconColor={Colors.primary} value={allRides.length} label="Assigned trips" />
              <statCard icon="check-circle-outline" iconColor={GREEN} value={completed.length} label="Completed" />
              <statCard icon="trending-up" iconColor={ORANGE} value={`${completionRate}%`} label="Completion rate" />
              <statCard icon="cash-multiple" iconColor={BLUE} value={averageFare.toLocaleString()} label="Average fare RWF" />
            </View>

            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Total earnings</Text>
              <Text style={styles.summaryValue}>{formatMoney(totalEarnings)}</Text>
              <Text style={styles.summaryMeta}>
                {cancelled.length} cancelled ride{cancelled.length === 1 ? "" : "s"}
              </Text>
            </View>

            <Text style={styles.sectionTitle}>Recent trips</Text>
          </>
        }
        ListEmptyComponent={!loading ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <MaterialCommunityIcons name="map-marker-path-outline" size={48} color="#94A3B8" />
            </View>
            <Text style={styles.emptyTitle}>No trips yet</Text>
            <Text style={styles.emptyDescription}>Your accepted and completed rides will appear here.</Text>
          </View>
        ) : null}
        renderItem={({ item }) => (
          <View style={styles.tripCard}>
            <View style={styles.tripInfo}>
              <Text style={styles.tripPassenger}>{item.passenger?.name || "Passenger"}</Text>
              <Text style={styles.tripRoute}>{item.pickup?.address || "Pickup"} → {item.dropoff?.address || "Destination"}</Text>
              <Text style={styles.tripMeta}>
                {item.scheduledTime || item.requestedTime || item.createdAt
                  ? new Date(item.scheduledTime || item.requestedTime || item.createdAt).toLocaleString()
                  : ""}
              </Text>
            </View>
            <View style={styles.tripRight}>
              <Text style={styles.tripFare}>{formatMoney(item.fare)}</Text>
              <Text style={[styles.tripStatus, { color: item.status === "completed" ? GREEN : Colors.primary }]}>
                {String(item.status || "").replace(/_/g, " ").toUpperCase()}
              </Text>
            </View>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },

  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: WHITE,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },

  title: {
    fontSize: 24,
    fontWeight: "800",
    color: NAVY,
  },

  subtitle: {
    fontSize: 13,
    color: MUTED,
    marginTop: 4,
  },

  listContent: {
    padding: spacing.lg,
    paddingBottom: 28,
  },

  loader: {
    marginVertical: spacing.md,
  },

  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: spacing.sm,
  },

  statCard: {
    width: "48%",
    backgroundColor: Colors.white,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },

  statValue: {
    fontSize: 22,
    fontWeight: "800",
    color: Colors.textPrimary,
    marginTop: 8,
  },

  statLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 2,
  },

  summaryCard: {
    backgroundColor: NAVY,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginTop: 12,
  },

  summaryLabel: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 12,
    fontWeight: "600",
  },

  summaryValue: {
    color: Colors.white,
    fontSize: 26,
    fontWeight: "800",
    marginTop: 4,
  },

  summaryMeta: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 12,
    marginTop: 4,
  },

  sectionTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: NAVY,
    marginTop: spacing.lg,
    marginBottom: 10,
  },

  emptyState: {
    alignItems: "center",
    paddingVertical: 60,
  },

  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },

  emptyTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: NAVY,
  },

  emptyDescription: {
    fontSize: 13,
    color: MUTED,
    textAlign: "center",
    lineHeight: 20,
  },

  tripCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.white,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: 10,
    gap: 12,
  },

  tripInfo: {
    flex: 1,
  },

  tripPassenger: {
    fontSize: 14,
    fontWeight: "800",
    color: NAVY,
  },

  tripRoute: {
    fontSize: 12,
    color: MUTED,
    marginTop: 3,
  },

  tripMeta: {
    fontSize: 11,
    color: MUTED,
    marginTop: 3,
  },

  tripRight: {
    alignItems: "flex-end",
  },

  tripFare: {
    fontSize: 14,
    fontWeight: "800",
    color: NAVY,
  },

  tripStatus: {
    fontSize: 10,
    fontWeight: "700",
    marginTop: 3,
    textTransform: "uppercase",
  },
});
