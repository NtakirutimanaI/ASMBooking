import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, RefreshControl, Image, useWindowDimensions } from "../../ui/native";
import MaterialCommunityIcons from "../../ui/icons";
import MapPanel from "../../components/MapPanel";
import { StatusBar } from "../../ui/statusBar";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { getAdminStats } from "../../services/api";

const GREEN = "#078743";
const LIGHT_GREEN = "#E9F7EE";
const TEXT = "#17212B";
const MUTED = "#78858D";
const BLUE = "#1976D2";
const AMBER = "#D68A00";
const RED = "#DC4444";
const PURPLE = "#7C3AED";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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

const SectionHeader = ({ title, action, onPress }) => (
  <View style={styles.sectionHeader}>
    <Text style={styles.sectionTitle} numberOfLines={1}>{title}</Text>
    {action ? (
      <TouchableOpacity onPress={onPress} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={styles.sectionAction}>
        <Text style={styles.seeAll} numberOfLines={1}>{action}</Text>
        <MaterialCommunityIcons name="chevron-right" size={16} color={GREEN} />
      </TouchableOpacity>
    ) : null}
  </View>
);

// Compact figure card: icon on the left, value and label on the right, fixed height.
const StatCard = ({ label, value, icon, color = GREEN, width, onPress }) => (
  <View style={[styles.cell, { width }]}>
  <TouchableOpacity activeOpacity={onPress ? 0.7 : 1} disabled={!onPress} onPress={onPress} style={styles.statCard}>
    <View style={[styles.statIcon, { backgroundColor: color + "1A" }]}>
      <MaterialCommunityIcons name={icon} size={18} color={color} />
    </View>
    <View style={styles.statContent}>
      <Text style={[styles.statValue, { color, fontSize: valueSize(value) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={2}>{label}</Text>
    </View>
  </TouchableOpacity>
  </View>
);

// Ride status split as one stacked bar with a legend (works the same on every screen size).
const RideStatusBar = ({ data }) => {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <View>
      <View style={styles.stackBar}>
        {total ? data.filter((d) => d.value).map((d) => (
          <View key={d.label} style={{ flex: d.value, backgroundColor: d.color }} />
        )) : <View style={{ flex: 1, backgroundColor: "#E9EEEB" }} />}
      </View>
      <View style={styles.legend}>
        {data.map((d) => (
          <View key={d.label} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: d.color }]} />
            <Text style={styles.legendText} numberOfLines={1}>{d.label}</Text>
            <Text style={styles.legendValue}>{d.value} · {total ? Math.round((d.value / total) * 100) : 0}%</Text>
          </View>
        ))}
      </View>
    </View>
  );
};

// Last six months of revenue; bars share the card width.
const RevenueBars = ({ data }) => {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <View style={styles.bars}>
      {data.map((d) => (
        <View key={d.key} style={styles.barCol}>
          <Text style={styles.barValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{d.value ? (d.value >= 1000 ? `${Math.round(d.value / 1000)}k` : d.value) : "0"}</Text>
          <View style={styles.barTrack}>
            <View style={[styles.barFill, { height: `${Math.max((d.value / max) * 100, d.value ? 4 : 0)}%` }]} />
          </View>
          <Text style={styles.barLabel}>{d.label}</Text>
        </View>
      ))}
    </View>
  );
};

const QUICK_ACTIONS = [
  { route: "AdminUsers", icon: "account-group-outline", title: "Passengers", text: "Manage passenger accounts" },
  { route: "AdminDrivers", icon: "card-account-details-outline", title: "Drivers", text: "Verify and manage drivers" },
  { route: "AdminRides", icon: "map-marker-path", title: "Bookings", text: "Manage passenger trips" },
  { route: "AdminPayments", icon: "credit-card-outline", title: "Payments", text: "Transactions and payouts" },
  { route: "AdminReports", icon: "chart-line", title: "Reports", text: "Business analytics" },
  { route: "AdminSupport", icon: "headset", title: "Support", text: "Complaints and assistance" },
  { route: "AdminPricing", icon: "tag-outline", title: "Pricing", text: "Fares and promotions" },
  { route: "AdminNotifications", icon: "bell-outline", title: "Notifications", text: "Send messages to users" },
  { route: "AdminSecurity", icon: "shield-lock-outline", title: "Security", text: "Roles and permissions" },
  { route: "AdminSettings", icon: "cog-outline", title: "Settings", text: "System configuration" },
];

export function AdminDashboardScreen({ navigation }) {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [lastSync, setLastSync] = useState(null);
  const statGrid = useGrid(150);
  const actionGrid = useGrid(150);

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await getAdminStats();
      setStats(res.data || {});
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
  const completionRate = totalBookings ? Math.round((completed / totalBookings) * 100) : 0;
  const cancellationRate = totalBookings ? Math.round((cancelled / totalBookings) * 100) : 0;
  const onlineDrivers = stats?.onlineDrivers ?? 0;
  const offlineDrivers = stats?.offlineDrivers ?? 0;
  const driverLocations = stats?.onlineDriverLocations ?? [];
  const connected = !!stats && !error;
  const source = stats?.source === "database" ? "MongoDB" : stats?.source ? "Offline data file" : "Unknown";

  const rideStatusData = [
    { label: "Completed", value: completed, color: GREEN },
    { label: "Active", value: active, color: BLUE },
    { label: "Cancelled", value: cancelled, color: RED },
    { label: "Pending", value: pending, color: AMBER },
  ];

  // Last six calendar months, oldest first, zero where there was no revenue.
  const revenueByMonth = {};
  (stats?.monthlyRevenue || []).forEach((m) => { revenueByMonth[m.label] = m.revenue || 0; });
  const now = new Date();
  const revenueData = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return { key, label: MONTHS[d.getMonth()], value: revenueByMonth[key] || 0 };
  });

  return (
    <View style={styles.container}>
      <StatusBar style="dark" backgroundColor="#FFFFFF" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} />}
      >
        <View style={styles.welcomeCard}>
          <Image source={require("../../../assets/direct_ride.png")} style={styles.brandLogo} resizeMode="contain" />
          <View style={styles.welcomeText}>
            <Text style={styles.welcomeTitle} numberOfLines={1}>Welcome back, {user?.name || "Admin"}</Text>
            <Text style={styles.welcomeSub} numberOfLines={1}>Monitor your platform performance</Text>
          </View>
          <View style={[styles.liveBadge, { backgroundColor: connected ? LIGHT_GREEN : "#F1F5F9" }]}>
            <View style={[styles.liveDot, { backgroundColor: connected ? GREEN : MUTED }]} />
            <Text style={[styles.liveText, { color: connected ? GREEN : MUTED }]}>{connected ? "LIVE" : "OFFLINE"}</Text>
          </View>
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity onPress={load}><Text style={styles.retryText}>Retry</Text></TouchableOpacity>
          </View>
        ) : null}

        <SectionHeader title="Platform Overview" />
        <View style={styles.grid}>
          <StatCard width={statGrid.cardWidth} label="Passengers" value={count(stats?.totalPassengers)} icon="account-group-outline" onPress={() => go("AdminUsers")} />
          <StatCard width={statGrid.cardWidth} label="Drivers" value={count(stats?.totalDrivers)} icon="card-account-details-outline" color={BLUE} onPress={() => go("AdminDrivers")} />
          <StatCard width={statGrid.cardWidth} label="Verified Drivers" value={count(stats?.verifiedDrivers)} icon="check-decagram-outline" onPress={() => go("AdminDrivers")} />
          <StatCard width={statGrid.cardWidth} label="Pending Applications" value={count(stats?.pendingApplications)} icon="clock-outline" color={AMBER} onPress={() => go("AdminDrivers")} />
          <StatCard width={statGrid.cardWidth} label="Online Drivers" value={count(onlineDrivers)} icon="access-point" onPress={() => go("AdminLiveMap")} />
          <StatCard width={statGrid.cardWidth} label="Offline Drivers" value={count(offlineDrivers)} icon="access-point-off" color={MUTED} onPress={() => go("AdminLiveMap")} />
          <StatCard width={statGrid.cardWidth} label="Active Rides" value={count(active)} icon="car-clock" color={BLUE} onPress={() => go("AdminRides")} />
          <StatCard width={statGrid.cardWidth} label="Completed Rides" value={count(completed)} icon="flag-checkered" onPress={() => go("AdminRides")} />
          <StatCard width={statGrid.cardWidth} label="Cancelled Rides" value={count(cancelled)} icon="close-circle-outline" color={RED} onPress={() => go("AdminRides")} />
          <StatCard width={statGrid.cardWidth} label="Pending Rides" value={count(pending)} icon="timer-sand" color={AMBER} onPress={() => go("AdminRides")} />
          <StatCard width={statGrid.cardWidth} label="Total Revenue" value={money(stats?.totalRevenue)} icon="cash-multiple" color={PURPLE} onPress={() => go("AdminPayments")} />
          <StatCard width={statGrid.cardWidth} label="Open Complaints" value={count(stats?.complaints)} icon="message-alert-outline" color={RED} onPress={() => go("AdminSupport")} />
        </View>

        <SectionHeader title="Ride Status Distribution" />
        <View style={styles.card}>
          <RideStatusBar data={rideStatusData} />
        </View>

        <SectionHeader title="Monthly Revenue (RWF)" action="Reports" onPress={() => go("AdminReports")} />
        <View style={styles.card}>
          <RevenueBars data={revenueData} />
        </View>

        <SectionHeader title="Live Driver Monitoring" action="View Map" onPress={() => go("AdminLiveMap")} />
        <View style={styles.card}>
          <View style={styles.mapContainer}>
            <MapPanel pickup={null} dropoff={null} driver={null} nearbyDrivers={driverLocations} height={200} />
          </View>
          <View style={styles.mapStats}>
            <View style={styles.mapStatItem}><View style={[styles.statusDot, { backgroundColor: GREEN }]} /><Text style={styles.mapStatText}>Online: {onlineDrivers}</Text></View>
            <View style={styles.mapStatItem}><View style={[styles.statusDot, { backgroundColor: "#AAB2B8" }]} /><Text style={styles.mapStatText}>Offline: {offlineDrivers}</Text></View>
            <View style={styles.mapStatItem}><View style={[styles.statusDot, { backgroundColor: BLUE }]} /><Text style={styles.mapStatText}>Active: {active}</Text></View>
          </View>
        </View>

        <SectionHeader title="Financial Overview" action="Payments" onPress={() => go("AdminPayments")} />
        <View style={styles.card}>
          {[
            ["Total Customer Payments", stats?.totalRevenue, "cash-multiple"],
            ["Platform Revenue", stats?.platformRevenue, "percent-outline"],
            ["Driver Earnings", stats?.driverEarnings, "steering"],
            ["Pending Withdrawals", stats?.pendingWithdrawals, "bank-transfer-out"],
          ].map(([label, value, icon], i) => (
            <View key={label} style={[styles.financeRow, i > 0 && styles.rowDivider]}>
              <MaterialCommunityIcons name={icon} size={18} color={GREEN} />
              <Text style={styles.financeLabel} numberOfLines={1}>{label}</Text>
              <Text style={styles.financeValue} numberOfLines={1}>{money(value)}</Text>
            </View>
          ))}
        </View>

        <SectionHeader title="Ride Performance" />
        <View style={styles.card}>
          <View style={styles.rateRow}>
            <View style={styles.rateItem}>
              <Text style={styles.rateLabel}>Booking Completion Rate</Text>
              <Text style={[styles.rateValue, { color: GREEN }]}>{completionRate}%</Text>
            </View>
            <View style={styles.rateItem}>
              <Text style={styles.rateLabel}>Cancellation Rate</Text>
              <Text style={[styles.rateValue, { color: RED }]}>{cancellationRate}%</Text>
            </View>
          </View>
          <View style={styles.progressBackground}>
            <View style={[styles.progressFill, { width: `${completionRate}%` }]} />
          </View>
          <View style={styles.perfRow}>
            {[["Total Bookings", totalBookings], ["Completed", completed], ["Cancelled", cancelled], ["Active", active], ["Pending", pending]].map(([label, value]) => (
              <View key={label} style={styles.perfItem}>
                <Text style={styles.perfNumber} numberOfLines={1} adjustsFontSizeToFit>{count(value)}</Text>
                <Text style={styles.perfLabel} numberOfLines={2}>{label}</Text>
              </View>
            ))}
          </View>
        </View>

        <SectionHeader title="Management & Quick Actions" />
        <View style={styles.grid}>
          {QUICK_ACTIONS.map((a) => (
            <View key={a.route} style={[styles.cell, { width: actionGrid.cardWidth }]}>
            <TouchableOpacity style={styles.actionCard} onPress={() => go(a.route)} accessibilityRole="button" accessibilityLabel={a.title}>
              <View style={styles.actionIconBox}><MaterialCommunityIcons name={a.icon} size={18} color={GREEN} /></View>
              <View style={styles.actionText}>
                <Text style={styles.actionTitle} numberOfLines={1}>{a.title}</Text>
                <Text style={styles.actionDescription} numberOfLines={1}>{a.text}</Text>
              </View>
            </TouchableOpacity>
            </View>
          ))}
        </View>

        <SectionHeader title="System Status" />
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
  container: { flex: 1, backgroundColor: "#F5F7F6" },
  loadingContainer: { flex: 1, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", gap: 15 },
  loadingLogo: { width: 96, height: 96 },
  loadingText: { color: GREEN, fontSize: 13 },
  scrollContent: { padding: 14, paddingBottom: 36, width: "100%", maxWidth: 900, alignSelf: "center" },
  welcomeCard: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#FFFFFF", borderRadius: 12, padding: 10, borderWidth: 1, borderColor: "#E9EEEB" },
  brandLogo: { width: 36, height: 36, borderRadius: 8 },
  welcomeText: { flex: 1, minWidth: 0 },
  welcomeTitle: { fontSize: 15, fontWeight: "800", color: TEXT },
  welcomeSub: { fontSize: 11, color: MUTED, marginTop: 2 },
  liveBadge: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 5, borderRadius: 20, gap: 5 },
  liveDot: { width: 7, height: 7, borderRadius: 5 },
  liveText: { fontSize: 10, fontWeight: "800" },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 16, marginBottom: 8, gap: 8 },
  sectionTitle: { flex: 1, fontSize: 15, fontWeight: "800", color: TEXT },
  sectionAction: { flexDirection: "row", alignItems: "center" },
  seeAll: { fontSize: 12, fontWeight: "700", color: GREEN },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
  cell: { paddingHorizontal: 4, paddingBottom: 8 },
  statCard: { height: 64, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#FFFFFF", borderRadius: 12, paddingHorizontal: 8, borderWidth: 1, borderColor: "#E9EEEB" },
  statIcon: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  statContent: { flex: 1, minWidth: 0 },
  statValue: { fontSize: 17, fontWeight: "900" },
  statLabel: { fontSize: 10.5, color: MUTED, lineHeight: 13 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#E9EEEB" },
  stackBar: { flexDirection: "row", height: 14, borderRadius: 7, overflow: "hidden" },
  legend: { flexDirection: "row", flexWrap: "wrap", marginTop: 10, rowGap: 6 },
  legendItem: { width: "50%", flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 6 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { flex: 1, fontSize: 11.5, color: TEXT, fontWeight: "600" },
  legendValue: { fontSize: 11, color: MUTED },
  bars: { flexDirection: "row", height: 140, gap: 8 },
  barCol: { flex: 1, alignItems: "center" },
  barValue: { fontSize: 10, fontWeight: "700", color: TEXT, height: 14 },
  barTrack: { flex: 1, width: "70%", maxWidth: 34, justifyContent: "flex-end", backgroundColor: "#F1F5F3", borderRadius: 6, overflow: "hidden" },
  barFill: { width: "100%", backgroundColor: Colors.primary, borderRadius: 6 },
  barLabel: { fontSize: 10, color: MUTED, marginTop: 4 },
  mapContainer: { height: 200, borderRadius: 10, overflow: "hidden", backgroundColor: "#E9F0EA" },
  mapStats: { flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: 8, paddingTop: 10 },
  mapStatItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  statusDot: { width: 7, height: 7, borderRadius: 5 },
  mapStatText: { fontSize: 11, color: MUTED, fontWeight: "600" },
  rowDivider: { borderTopWidth: 1, borderTopColor: "#EDF0EE" },
  financeRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9 },
  financeLabel: { flex: 1, color: MUTED, fontSize: 12.5 },
  financeValue: { fontSize: 14, fontWeight: "800", color: TEXT, flexShrink: 0, maxWidth: "50%" },
  rateRow: { flexDirection: "row", gap: 12 },
  rateItem: { flex: 1 },
  rateLabel: { fontSize: 11.5, color: MUTED },
  rateValue: { fontSize: 19, fontWeight: "900", marginTop: 2 },
  progressBackground: { height: 8, backgroundColor: "#E9F0EA", borderRadius: 8, marginTop: 10, overflow: "hidden" },
  progressFill: { height: 8, backgroundColor: GREEN, borderRadius: 8 },
  perfRow: { flexDirection: "row", marginTop: 12 },
  perfItem: { flex: 1, alignItems: "center", paddingHorizontal: 2 },
  perfNumber: { fontSize: 16, fontWeight: "800", color: TEXT },
  perfLabel: { fontSize: 10, color: MUTED, marginTop: 2, textAlign: "center" },
  actionCard: { height: 56, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#FFFFFF", paddingHorizontal: 8, borderRadius: 12, borderWidth: 1, borderColor: "#E9EEEB" },
  actionIconBox: { width: 28, height: 28, backgroundColor: LIGHT_GREEN, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  actionText: { flex: 1, minWidth: 0 },
  actionTitle: { fontSize: 13, fontWeight: "800", color: TEXT },
  actionDescription: { fontSize: 10.5, color: MUTED, marginTop: 1 },
  systemRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 9, gap: 10 },
  systemLabel: { fontSize: 12, color: MUTED },
  systemValue: { flexShrink: 1, fontSize: 12, fontWeight: "700", textAlign: "right" },
  errorBox: { padding: 12, borderRadius: 9, backgroundColor: "#FFF0F0", marginTop: 10 },
  errorText: { color: "#B42318", fontSize: 12 },
  retryText: { color: GREEN, fontWeight: "800", marginTop: 7 },
  footer: { textAlign: "center", color: MUTED, fontSize: 10, marginTop: 22 },
});
