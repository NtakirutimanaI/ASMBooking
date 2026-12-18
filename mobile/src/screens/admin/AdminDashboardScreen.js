import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, RefreshControl, Image } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Colors, spacing, radius } from "../../theme/colors";
import { AdminMenuButton } from "../../components/AdminMenuButton";
import { getAdminStats } from "../../services/api";

const StatCard = ({ label, value, tone = Colors.primary }) => (
  <View style={styles.statCard}>
    <Text style={styles.statLabel}>{label}</Text>
    <Text style={[styles.statValue, { color: tone }]}>{value}</Text>
  </View>
);

export function AdminDashboardScreen({ navigation }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await getAdminStats();
      setStats(res.data);
    } catch (e) {
      setError(e.message || "Failed to load stats");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const onRefresh = () => { setRefreshing(true); load(); };

  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}>
        <View style={styles.menuWrap}>
          <AdminMenuButton />
        </View>
        <View style={styles.brandRow}>
          <View style={styles.brandGroup}>
          <Image source={require("../../../assets/direct_ride.png")} style={styles.brandLogo} resizeMode="contain" />
          <View style={styles.brandTexts}>
            <Text style={styles.brand}>DIRECT RIDE</Text>
            <Text style={styles.brandTagline}>Fast, reliable rides</Text>
          </View>
        </View>
        </View>
        <Text style={styles.title}>Admin Dashboard</Text>
        <Text style={styles.subtitle}>Overview and quick actions</Text>
      </View>
      {loading ? (
        <View style={styles.center}><ActivityIndicator color={Colors.primary} /><Text style={styles.muted}>Loading dashboard...</Text></View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />} showsVerticalScrollIndicator={false}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {stats?.source === "fallback" ? <Text style={styles.banner}>Showing fallback data (database not connected).</Text> : null}
          <View style={styles.statsGrid}>
            <StatCard label="Total Users" value={stats?.totalUsers ?? 0} />
            <StatCard label="Drivers" value={stats?.totalDrivers ?? 0} tone={Colors.success} />
            <StatCard label="Passengers" value={stats?.totalPassengers ?? 0} tone={Colors.accentDark} />
            <StatCard label="Total Rides" value={stats?.totalRides ?? 0} />
            <StatCard label="Completed" value={stats?.completedRides ?? 0} tone={Colors.success} />
            <StatCard label="Completion Rate" value={`${stats?.totalRides ? Math.round((stats.completedRides / stats.totalRides) * 100) : 0}%`} tone={Colors.primary} />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Quick Actions</Text>
            <View style={styles.actionsRow}>
              <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate("AdminUsers")}>
                <Text style={styles.actionIcon}>U</Text>
                <Text style={styles.actionText}>Manage Users</Text>
                <Text style={styles.actionHint}>View and change roles</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate("AdminRides")}>
                <Text style={styles.actionIcon}>R</Text>
                <Text style={styles.actionText}>Manage Rides</Text>
                <Text style={styles.actionHint}>Track ride statuses</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>System Status</Text>
            <View style={styles.statusCard}>
              <Text style={styles.statusRow}>API: <Text style={styles.statusOk}>Connected</Text></Text>
              <Text style={styles.statusRow}>Data source: <Text style={styles.statusVal}>{stats?.source === "local" ? "Local data store (persistent)" : stats?.source === "fallback" ? "In-memory (not persisted)" : "MongoDB"}</Text></Text>
              <Text style={styles.statusRow}>Admin account: <Text style={styles.statusVal}>info@directride.com</Text></Text>
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { padding: spacing.lg, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border, position: "relative" },
  menuWrap: { position: "absolute", top: 16, left: 16 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10, paddingRight: 56 },
  brandGroup: { alignItems: "center", gap: 6 },
  brandTexts: { alignItems: "center", width: 64 },
  brandLogo: { width: 64, height: 64, borderRadius: 16 },
  brand: { fontSize: 20, fontWeight: "800", color: "#16a34a", textAlign: "center" },
  brandTagline: { fontSize: 11, color: "rgba(22,163,74,0.85)", textAlign: "center", marginTop: 2, letterSpacing: 0.3 },
  title: { fontSize: 22, fontWeight: "700", color: Colors.textPrimary },
  subtitle: { fontSize: 13, color: Colors.textSecondary, marginTop: 4 },
  center: { padding: 32, alignItems: "center", gap: 10 },
  muted: { color: Colors.textSecondary },
  error: { color: Colors.danger, paddingHorizontal: spacing.md, paddingTop: spacing.md },
  banner: { margin: spacing.md, marginBottom: 0, backgroundColor: "#fff7ed", color: "#9a3412", padding: 10, borderRadius: radius.sm, fontSize: 12 },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  statCard: { width: "48%", backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, elevation: 1 },
  statLabel: { fontSize: 12, color: Colors.textSecondary },
  statValue: { fontSize: 24, fontWeight: "800", marginTop: 4 },
  section: { paddingHorizontal: spacing.md, marginTop: 8, marginBottom: 8 },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: Colors.textPrimary, marginBottom: 12 },
  actionsRow: { flexDirection: "row", gap: 10 },
  actionCard: { flex: 1, backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, elevation: 1 },
  actionIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#eef2ff", color: Colors.primary, textAlign: "center", textAlignVertical: "center", lineHeight: 34, fontWeight: "800", marginBottom: 8 },
  actionText: { fontSize: 14, fontWeight: "700", color: Colors.textPrimary },
  actionHint: { fontSize: 12, color: Colors.textSecondary, marginTop: 4 },
  statusCard: { backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, gap: 8 },
  statusRow: { fontSize: 13, color: Colors.textSecondary },
  statusOk: { color: Colors.success, fontWeight: "700" },
  statusVal: { color: Colors.textPrimary, fontWeight: "600" },
});
