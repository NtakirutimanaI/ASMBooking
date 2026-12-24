import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, RefreshControl, Image, useWindowDimensions } from "../../ui/native";
import MaterialCommunityIcons from "../../ui/icons";
import { StatusBar } from "../../ui/statusBar";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { getAdminStats, getAdminRides } from "../../services/api";
import { AdminPerformance } from "./AdminPerformance";
import { SummaryBand } from "../../components/ui/Kit";

const GREEN = "#00566C";
const LIGHT_GREEN = "#E0F0F4";
const TEXT = "#1F2A30";
const MUTED = "#7A868C";
const BLUE = "#00708A";
const AMBER = "#B45309";
const RED = "#B91C1C";
const PURPLE = "#003D50";

const money = (value) => `${Number(value || 0).toLocaleString()} RWF`;
// Long figures (e.g. "1,250,000 RWF") get a smaller font so they fit a half-width card.
const valueSize = (v) => { const n = String(v ?? "").length; return n > 13 ? 11.5 : n > 9 ? 13 : n > 7 ? 15 : 17; };
const count = (value) => Number(value || 0).toLocaleString();

// Column count for the card grids: 2 on phones, more on tablets. Widths are percentages
// so the grid always fits, whatever the scrollbar or screen size.
const useGrid = (minCard) => {
  const { width } = useWindowDimensions();
  const inner = Math.min(width, 900) - 28;
  const columns = Math.max(2, Math.floor((inner + 8) / (minCard + 8)));
  return { columns, cardWidth: `${100 / columns}%` };
};

// onToggle: the whole bar opens or closes its section (arrow on the right).
const SectionHeader = ({ title, action, onPress, right, style, onToggle, open }) => {
  const Bar = onToggle ? TouchableOpacity : View;
  return (
  <Bar style={[styles.sectionHeader, style]} {...(onToggle ? { onPress: onToggle, activeOpacity: 0.8, accessibilityRole: "button", accessibilityState: { expanded: !!open } } : {})}>
    <Text style={styles.sectionTitle} numberOfLines={1}>{title}</Text>
    {right || null}
    {onToggle ? <MaterialCommunityIcons name={open ? "chevron-up" : "chevron-down"} size={22} color={GREEN} /> : null}
    {action ? (
      <TouchableOpacity onPress={onPress} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={styles.sectionAction}>
        <Text style={styles.seeAll} numberOfLines={1}>{action}</Text>
        <MaterialCommunityIcons name="chevron-right" size={16} color={GREEN} />
      </TouchableOpacity>
    ) : null}
  </Bar>
  );
};

// Compact figure card: icon on the left, value and label on the right, fixed height.
const StatCard = ({ label, value, icon, width, onPress }) => (
  <View style={[styles.cell, { width }]}>
  <TouchableOpacity activeOpacity={onPress ? 0.7 : 1} disabled={!onPress} onPress={onPress} style={styles.statCard}>
    <View style={styles.statIcon}>
      <MaterialCommunityIcons name={icon} size={17} color="#C9DCE2" />
    </View>
    <View style={styles.statContent}>
      <Text style={[styles.statValue, { color: "#F5A800", fontSize: valueSize(value) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={2}>{label}</Text>
    </View>
  </TouchableOpacity>
  </View>
);



export function AdminDashboardScreen({ navigation }) {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [lastSync, setLastSync] = useState(null);
  const [overviewOpen, setOverviewOpen] = useState(false); // closed: a short summary; open: every figure
  const statGrid = useGrid(150);

  const load = useCallback(async () => {
    try {
      setError("");
      const [res, list] = await Promise.all([getAdminStats(), getAdminRides().catch(() => null)]);
      setStats(res.data || {});
      if (list) setRides(list.data || []);
      setLastSync(new Date());
    } catch (e) {
      setError(e.message || "Failed to load dashboard");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
    const interval = setInterval(load, 30000);
    return () => clearInterval(interval);
  }, [load]);

  const onRefresh = () => { setRefreshing(true); load(); };
  const go = (route) => navigation.navigate(route);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <StatusBar style="dark" />
        <Image source={require("../../../assets/direct_ride.png")} style={styles.loadingLogo} resizeMode="contain" />
        <ActivityIndicator size="large" color={GREEN} />
        <Text style={styles.loadingText}>Loading dashboard...</Text>
      </View>
    );
  }

  const totalBookings = stats?.totalBookings ?? 0;
  const completed = stats?.completedRides ?? 0;
  const cancelled = stats?.cancelledRides ?? 0;
  const active = stats?.activeRides ?? 0;
  const pending = Math.max(totalBookings - completed - cancelled - active, 0);
  const onlineDrivers = stats?.onlineDrivers ?? 0;
  const offlineDrivers = stats?.offlineDrivers ?? 0;
  const connected = !!stats && !error;
  const source = stats?.source === "database" ? "MongoDB" : stats?.source ? "Offline data file" : "Unknown";



  return (
    <View style={styles.container}>
      <StatusBar style="dark" backgroundColor="#FFFFFF" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} />}
      >
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity onPress={load}><Text style={styles.retryText}>Retry</Text></TouchableOpacity>
          </View>
        ) : null}

        <SectionHeader
          title="Overview"
          style={styles.firstSection}
          right={(
            <View style={[styles.liveBadge, { backgroundColor: connected ? LIGHT_GREEN : "#F1F5F9" }]}>
              <View style={[styles.liveDot, { backgroundColor: connected ? GREEN : MUTED }]} />
              <Text style={[styles.liveText, { color: connected ? GREEN : MUTED }]}>{connected ? "LIVE" : "OFFLINE"}</Text>
            </View>
          )}
          onToggle={() => setOverviewOpen((v) => !v)}
          open={overviewOpen}
        />
        {!overviewOpen ? (
          <TouchableOpacity activeOpacity={0.9} onPress={() => setOverviewOpen(true)} accessibilityRole="button" accessibilityLabel="Show all figures" testID="admin-overview-summary">
            <SummaryBand style={styles.summary} items={[
              { value: count(stats?.totalPassengers), label: "Passengers" },
              { value: count(stats?.totalDrivers), label: "Drivers" },
              { value: count(active), label: "Active rides" },
              { value: Number(stats?.totalRevenue || 0) >= 100000 ? `${Math.round(Number(stats.totalRevenue) / 1000).toLocaleString()}k` : count(stats?.totalRevenue), label: "RWF revenue" },
            ]} />
          </TouchableOpacity>
        ) : (
        <View style={styles.grid}>
          <StatCard width={statGrid.cardWidth} label="Passengers" value={count(stats?.totalPassengers)} icon="account-group-outline" onPress={() => navigation.navigate("AdminUsers", { tab: "passenger" })} />
          <StatCard width={statGrid.cardWidth} label="Drivers" value={count(stats?.totalDrivers)} icon="card-account-details-outline" color={BLUE} onPress={() => navigation.navigate("AdminUsers", { tab: "drivers" })} />
          <StatCard width={statGrid.cardWidth} label="Verified Drivers" value={count(stats?.verifiedDrivers)} icon="check-decagram-outline" onPress={() => navigation.navigate("AdminUsers", { tab: "drivers" })} />
          <StatCard width={statGrid.cardWidth} label="Pending Applications" value={count(stats?.pendingApplications)} icon="clock-outline" color={AMBER} onPress={() => navigation.navigate("AdminUsers", { tab: "drivers" })} />
          <StatCard width={statGrid.cardWidth} label="Online Drivers" value={count(onlineDrivers)} icon="access-point" onPress={() => go("AdminLiveMap")} />
          <StatCard width={statGrid.cardWidth} label="Offline Drivers" value={count(offlineDrivers)} icon="access-point-off" color={MUTED} onPress={() => go("AdminLiveMap")} />
          <StatCard width={statGrid.cardWidth} label="Active Rides" value={count(active)} icon="car-clock" color={BLUE} onPress={() => go("AdminRides")} />
          <StatCard width={statGrid.cardWidth} label="Completed Rides" value={count(completed)} icon="flag-checkered" onPress={() => go("AdminRides")} />
          <StatCard width={statGrid.cardWidth} label="Cancelled Rides" value={count(cancelled)} icon="close-circle-outline" color={RED} onPress={() => go("AdminRides")} />
          <StatCard width={statGrid.cardWidth} label="Pending Rides" value={count(pending)} icon="timer-sand" color={AMBER} onPress={() => go("AdminRides")} />
          <StatCard width={statGrid.cardWidth} label="Total Revenue" value={money(stats?.totalRevenue)} icon="cash-multiple" color={PURPLE} onPress={() => go("AdminPayments")} />
          <StatCard width={statGrid.cardWidth} label="Open Complaints" value={count(stats?.complaints)} icon="message-alert-outline" color={RED} onPress={() => go("AdminSupport")} />
        </View>
        )}

        <SectionHeader title="Performance" />
        <AdminPerformance rides={rides} stats={stats || {}} />

        <SectionHeader title="System status" />
        <View style={styles.card}>
          {[
            ["API Connection", connected ? "Connected" : "Disconnected", connected ? GREEN : "#B42318"],
            ["Database Connection", source, TEXT],
            ["Last Sync", lastSync ? lastSync.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : "-", TEXT],
            ["Admin Account", user?.email || "Administrator", TEXT],
          ].map(([label, value, color], i) => (
            <View key={label} style={[styles.systemRow, i > 0 && styles.rowDivider]}>
              <Text style={styles.systemLabel} numberOfLines={1}>{label}</Text>
              <Text style={[styles.systemValue, { color }]} numberOfLines={1}>{value}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.footer}>DIRECT RIDE © {new Date().getFullYear()}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { borderRadius: 10, marginBottom: 4 },
  container: { flex: 1, backgroundColor: "#F5F6F7" },
  loadingContainer: { flex: 1, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", gap: 15 },
  loadingLogo: { width: 96, height: 96 },
  loadingText: { color: GREEN, fontSize: 13 },
  scrollContent: { padding: 14, paddingBottom: 36, width: "100%", maxWidth: 900, alignSelf: "center" },
  liveBadge: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 5, borderRadius: 20, gap: 5 },
  liveDot: { width: 7, height: 7, borderRadius: 5 },
  liveText: { fontSize: 10, fontWeight: "800" },
  firstSection: { marginTop: 4 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, backgroundColor: "#E4E4E4", borderRadius: 6, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 8, marginTop: 14 },
  sectionTitle: { flex: 1, fontSize: 13, fontWeight: "800", color: "#4B575D", textTransform: "uppercase", letterSpacing: 0.4 },
  sectionAction: { flexDirection: "row", alignItems: "center" },
  seeAll: { fontSize: 12, fontWeight: "700", color: GREEN },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
  cell: { paddingHorizontal: 4, paddingBottom: 8 },
  statCard: { height: 64, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#003D50", borderRadius: 10, paddingHorizontal: 10 },
  statIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.12)" },
  statContent: { flex: 1, minWidth: 0 },
  statValue: { fontSize: 17, fontWeight: "900" },
  statLabel: { fontSize: 10.5, color: "#C9DCE2", lineHeight: 13 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 10, padding: 12, borderWidth: 1, borderColor: "#ECEEEF" },
  rowDivider: { borderTopWidth: 1, borderTopColor: "#ECEEEF" },
  systemRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 9, gap: 10 },
  systemLabel: { fontSize: 12, color: MUTED },
  systemValue: { flexShrink: 1, fontSize: 12, fontWeight: "700", textAlign: "right" },
  errorBox: { padding: 12, borderRadius: 9, backgroundColor: "#FFF0F0", marginTop: 10 },
  errorText: { color: "#B42318", fontSize: 12 },
  retryText: { color: GREEN, fontWeight: "800", marginTop: 7 },
  footer: { textAlign: "center", color: MUTED, fontSize: 10, marginTop: 22 },
});
