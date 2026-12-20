import React, { useCallback, useEffect, useMemo, useState } from "react";

import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Image,
  Dimensions,
  Platform,
} from "react-native";

import MapPanel from "../../components/MapPanel";
import { SafeAreaView } from "react-native-safe-area-context";

import { StatusBar } from "expo-status-bar";

import { Colors, spacing, radius } from "../../theme/colors";
import { getAdminStats } from "../../services/api";

const { width } = Dimensions.get("window");
const cardWidth = (width - 100) / 3;

const GREEN = "#078743";
const DARK_GREEN = "#064B2B";
const LIGHT_GREEN = "#E9F7EE";
const TEXT = "#17212B";
const MUTED = "#78858D";
const BLUE = Colors.primary;
const BLUE_LIGHT = "#EAF2FF";

// ------------------------------------
// PIE CHART COMPONENT
// ------------------------------------

const PieChart = ({ data, total, size = 160, colors }) => {
  // Calculate percentages that sum to 100%
  let segments = data.map((item) => {
    const pct = total ? Math.round((item.value / total) * 100) : 0;
    return { ...item, pct, color: colors[data.indexOf(item) % colors.length] };
  });

  // Adjust largest segment so percentages sum to 100%
  if (segments.length > 0) {
    const sum = segments.reduce((s, seg) => s + seg.pct, 0);
    const diff = 100 - sum;
    if (diff !== 0) {
      const maxIdx = segments.reduce((maxIdx, seg, idx) => (seg.value > segments[maxIdx].value ? idx : maxIdx), 0);
      segments[maxIdx].pct += diff;
    }
  }

  const ringWidth = size * 0.14;
  let startAngle = -90;
  segments = segments.map((seg) => {
    const deg = total ? (seg.value / total) * 360 : 0;
    const segment = { ...seg, start: startAngle, end: startAngle + deg, deg };
    startAngle += deg;
    return segment;
  });

  const centerSize = size * 0.5;

  return (
    <View style={styles.pieContainer}>
      <View style={[styles.pieWrap, { width: size, height: size }]}>
        <View style={[styles.pieCenter, { width: centerSize, height: centerSize }]}>
          <Text style={styles.pieTotal}>{total}</Text>
          <Text style={styles.pieTotalLabel}>Total</Text>
        </View>
        {segments.map((seg, i) => {
          const slices = [];
          let remaining = seg.deg;
          let currentStart = seg.start;
          while (remaining > 0) {
            const sliceDeg = Math.min(remaining, 180);
            slices.push(
              <View key={`${i}-${slices.length}`} style={[
                styles.pieSlice,
                { width: size, height: size / 2, transform: [{ rotate: `${currentStart}deg` }] },
              ]}>
                <View style={[
                  styles.pieBorder,
                  { width: size, height: size, borderRadius: size / 2, borderColor: seg.color, borderWidth: ringWidth },
                ]} />
              </View>
            );
            currentStart += sliceDeg;
            remaining -= sliceDeg;
          }
          return slices;
        })}
      </View>
      <View style={styles.pieLegend}>
        {segments.map((slice) => (
          <View key={slice.label} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: slice.color }]} />
            <Text style={styles.legendText}>{slice.label}</Text>
            <Text style={styles.legendValue}>{slice.pct}%</Text>
          </View>
        ))}
      </View>
    </View>
  );
};

// ------------------------------------
// BAR CHART COMPONENT
// ------------------------------------

const BarChart = ({ data, height = 200, color = BLUE }) => {
  const max = Math.max(...data.map((d) => d.value), 1);
  const barWidth = 40;
  const gap = 16;

  return (
    <View style={styles.barContainer}>
      <View style={styles.barSvgWrap}>
        {data.map((d, i) => {
          const barHeight = (d.value / max) * (height - 40);
          const x = i * (barWidth + gap) + gap / 2;
          return (
            <View key={i} style={[styles.barItem, { left: x }]}>
              <View style={[styles.barFill, { height: barHeight, backgroundColor: color }]} />
              <Text style={styles.barLabel}>{d.label}</Text>
              <Text style={styles.barValue}>{d.value}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
};

// ------------------------------------
// STATISTICS CARD
// ------------------------------------

const StatCard = ({
  label,
  value,
  icon,
  color = GREEN,
  background = LIGHT_GREEN,
  trend,
}) => (
  <View style={[styles.statCard, { borderLeftWidth: 4, borderLeftColor: color }]}>
    <View style={[styles.statIcon, { backgroundColor: background }]}>
      <Text style={[styles.statIconText, { color }]}>{icon}</Text>
    </View>
    <View style={styles.statContent}>
      <Text style={[styles.statLabel, { color: MUTED }]}>{label}</Text>
      <Text style={[styles.statValue, { color }]}>{value ?? 0}</Text>
      {trend && <Text style={[styles.statTrend, { color: trend > 0 ? GREEN : Colors.danger }]}>{trend > 0 ? "+" : ""}{trend}% vs last month</Text>}
    </View>
  </View>
);

// ------------------------------------
// SECTION HEADER
// ------------------------------------

const SectionHeader = ({ title, action, onPress }) => (
  <View style={styles.sectionHeader}>
    <Text style={styles.sectionTitle}>{title}</Text>
    {action ? (
      <TouchableOpacity onPress={onPress}>
        <Text style={styles.seeAll}>{action} →</Text>
      </TouchableOpacity>
    ) : null}
  </View>
);

// ------------------------------------
// FORMAT MONEY
// ------------------------------------

const money = value => `RWF ${Number(value || 0).toLocaleString()}`;

// ------------------------------------
// MAIN DASHBOARD
// ------------------------------------

export function AdminDashboardScreen({ navigation }) {
  const [stats, setStats] = useState(null);
  const [rideStatusData, setRideStatusData] = useState([]);
  const [monthlyRevenue, setMonthlyRevenue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await getAdminStats();
      setStats(res.data);

      const rides = res.data.recentRides || [];
      const statusCounts = rides.reduce((acc, r) => {
        acc[r.status] = (acc[r.status] || 0) + 1;
        return acc;
      }, {});
      setRideStatusData([
        { label: "Completed", value: statusCounts.completed || 0 },
        { label: "Active", value: statusCounts.active || statusCounts.accepted || 0 },
        { label: "Cancelled", value: statusCounts.cancelled || 0 },
        { label: "Pending", value: statusCounts.requested || 0 },
      ]);

      const months = res.data.monthlyRevenue || [];
      setMonthlyRevenue(months);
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

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const totalBookings = stats?.totalBookings ?? stats?.totalRides ?? 0;
  const completed = stats?.completedRides ?? 0;
  const cancelled = stats?.cancelledRides ?? 0;
  const pendingRides = stats?.pendingRides ?? 0;
  const completionRate = totalBookings ? Math.round((completed / totalBookings) * 100) : 0;
  const cancellationRate = totalBookings ? Math.round((cancelled / totalBookings) * 100) : 0;
  const onlineDrivers = stats?.onlineDrivers ?? 0;
  const offlineDrivers = stats?.offlineDrivers ?? 0;
  const driverLocations = stats?.onlineDriverLocations ?? [];
  const activeTrips = stats?.activeTrips ?? [];

  const totalRidesValue = rideStatusData.reduce((s, d) => s + d.value, 0);

  // Build all 12 months with month names, zero for months without data
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthlyMap = {};
  (monthlyRevenue || []).forEach((m) => {
    const d = new Date(m.label + "-01");
    if (!isNaN(d.getTime())) {
      monthlyMap[d.getMonth()] = m.revenue || 0;
    }
  });
  const revenueData = monthNames.map((label, i) => ({
    label,
    value: monthlyMap[i] ?? 0,
  }));

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <StatusBar style="dark" />
        <Image source={require("../../../assets/direct_ride.png")} style={styles.loadingLogo} resizeMode="contain" />
        <ActivityIndicator size="large" color={GREEN} />
        <Text style={styles.loadingText}>Loading Direct Ride Dashboard...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="dark" backgroundColor="#FFFFFF" />

      <View style={styles.header}>
        <View style={styles.headerTop}>
          <View style={styles.brandGroup}>
            <Image source={require("../../../assets/direct_ride.png")} style={styles.brandLogo} resizeMode="contain" />
            <View>
              <Text style={styles.brand}>DIRECT RIDE</Text>
              <Text style={styles.brandTagline}>Ride Smart. Live Better.</Text>
            </View>
          </View>
          <View style={styles.welcomeSection}>
            <Text style={styles.welcomeText}>Welcome back, Admin</Text>
            <Text style={styles.title}>Dashboard Overview</Text>
            <Text style={styles.subtitle}>Monitor your platform performance</Text>
          </View>
          <TouchableOpacity style={styles.notificationButton} onPress={() => navigation.navigate("AdminNotifications")}>
            <Text style={styles.notificationIcon}>♧</Text>
            <View style={styles.notificationDot} />
          </TouchableOpacity>
        </View>
        <View style={styles.liveBadgeRow}>
          <View style={[styles.liveBadge, { backgroundColor: stats ? LIGHT_GREEN : "#F1F5F9" }]}>
            <View style={[styles.liveDot, { backgroundColor: stats ? GREEN : MUTED }]} />
            <Text style={[styles.liveText, { color: stats ? GREEN : MUTED }]}>
              {stats ? "LIVE" : "OFFLINE"}
            </Text>
          </View>
        </View>
      </View>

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

        {stats?.source === "fallback" ? (
          <View style={styles.warningBox}>
            <Text style={styles.warningText}>Showing fallback data. Database not connected.</Text>
          </View>
        ) : null}

        <SectionHeader title="Platform Overview" />
        <View style={styles.statsGrid}>
          <StatCard label="Passengers" value={stats?.totalPassengers ?? 0} icon="♙" trend={12} />
          <StatCard label="Drivers" value={stats?.totalDrivers ?? 0} icon="🚘" color="#1976D2" background="#EAF2FF" trend={8} />
          <StatCard label="Verified Drivers" value={stats?.verifiedDrivers ?? 0} icon="✓" color="#078743" trend={15} />
          <StatCard label="Pending Applications" value={stats?.pendingApplications ?? 0} icon="◷" color="#D68A00" background="#FFF4DF" trend={-5} />
          <StatCard label="Online Drivers" value={onlineDrivers} icon="●" color="#078743" trend={10} />
          <StatCard label="Offline Drivers" value={offlineDrivers} icon="○" color="#AAB2B8" background="#F1F5F9" trend={-8} />
          <StatCard label="Active Rides" value={stats?.activeRides ?? 0} icon="⌖" color="#1976D2" background="#EAF2FF" trend={20} />
          <StatCard label="Completed Rides" value={completed} icon="✓" color="#078743" trend={18} />
          <StatCard label="Cancelled Rides" value={cancelled} icon="×" color="#DC4444" background="#FFF0F0" trend={-10} />
          <StatCard label="Pending Rides" value={pendingRides} icon="◷" color="#F5A800" background="#FFF4DF" trend={-5} />
          <StatCard label="Total Revenue" value={money(stats?.totalRevenue ?? 0)} icon="₣" color="#7C3AED" background="#F3E8FF" trend={25} />
        </View>

        <View style={styles.chartsSection}>
          <View style={styles.chartCard}>
            <SectionHeader title="Ride Status Distribution" />
            <PieChart data={rideStatusData} total={totalRidesValue} size={150} colors={[GREEN, "#1976D2", "#DC4444", "#F5A800"]} />
          </View>
          <View style={styles.chartCard}>
            <SectionHeader title="Monthly Revenue (RWF)" />
            <BarChart data={revenueData} height={180} color={BLUE} />
          </View>
        </View>

        <SectionHeader title="Live Driver Monitoring" action="View Map" onPress={() => navigation.navigate("AdminLiveMap")} />
        <View style={styles.mapCard}>
          <View style={styles.mapHeader}>
            <View>
              <Text style={styles.mapTitle}>Driver Locations</Text>
              <Text style={styles.mapSubtitle}>Live GPS monitoring</Text>
            </View>
            <View style={styles.mapLiveBadge}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>Live</Text>
            </View>
          </View>
          <View style={styles.mapContainer}>
            <MapPanel
              pickup={null}
              dropoff={null}
              driver={null}
              nearbyDrivers={driverLocations}
              height={245}
            />
          </View>
          <View style={styles.mapStats}>
            <View style={styles.mapStatItem}>
              <View style={[styles.statusDot, { backgroundColor: GREEN }]} />
              <Text style={styles.mapStatText}>Online: {onlineDrivers}</Text>
            </View>
            <View style={styles.mapStatItem}>
              <View style={[styles.statusDot, { backgroundColor: "#AAB2B8" }]} />
              <Text style={styles.mapStatText}>Offline: {offlineDrivers}</Text>
            </View>
            <View style={styles.mapStatItem}>
              <View style={[styles.statusDot, { backgroundColor: "#1976D2" }]} />
              <Text style={styles.mapStatText}>Active: {stats?.activeRides ?? 0}</Text>
            </View>
          </View>
        </View>

        <SectionHeader title="Financial Overview" />
        <View style={styles.financeCard}>
          <View style={styles.financeRow}>
            <View>
              <Text style={styles.financeLabel}>Total Customer Payments</Text>
              <Text style={styles.financeValue}>{money(stats?.totalRevenue ?? 0)}</Text>
            </View>
            <Text style={styles.financeIcon}>₣</Text>
          </View>
          <View style={styles.financeDivider} />
          <View style={styles.financeRow}>
            <View>
              <Text style={styles.financeLabel}>Platform Revenue</Text>
              <Text style={styles.financeValue}>{money(stats?.platformRevenue ?? 0)}</Text>
            </View>
            <Text style={styles.financeIcon}>%</Text>
          </View>
          <View style={styles.financeDivider} />
          <View style={styles.financeRow}>
            <View>
              <Text style={styles.financeLabel}>Driver Earnings</Text>
              <Text style={styles.financeValue}>{money(stats?.driverEarnings ?? 0)}</Text>
            </View>
            <Text style={styles.financeIcon}>🚘</Text>
          </View>
          <View style={styles.financeDivider} />
          <View style={styles.financeRow}>
            <View>
              <Text style={styles.financeLabel}>Pending Withdrawals</Text>
              <Text style={styles.financeValue}>{money(stats?.pendingWithdrawals ?? 0)}</Text>
            </View>
            <Text style={styles.financeIcon}>↗</Text>
          </View>
          <TouchableOpacity style={styles.financeButton} onPress={() => navigation.navigate("AdminFinance")}>
            <Text style={styles.financeButtonText}>Manage Payments & Finance →</Text>
          </TouchableOpacity>
        </View>

        <SectionHeader title="Ride Performance" />
        <View style={styles.performanceCard}>
          <View style={styles.performanceHeader}>
            <View>
              <Text style={styles.performanceTitle}>Booking Completion Rate</Text>
              <Text style={styles.performancePercentage}>{completionRate}%</Text>
            </View>
            <View>
              <Text style={styles.performanceTitle}>Cancellation Rate</Text>
              <Text style={styles.performancePercentage}>{cancellationRate}%</Text>
            </View>
          </View>
          <View style={styles.progressBackground}>
            <View style={[styles.progressFill, { width: `${completionRate}%` }]} />
          </View>
          <View style={styles.performanceStats}>
            <View>
              <Text style={styles.performanceNumber}>{totalBookings}</Text>
              <Text style={styles.performanceLabel}>Total Bookings</Text>
            </View>
            <View>
              <Text style={styles.performanceNumber}>{completed}</Text>
              <Text style={styles.performanceLabel}>Completed</Text>
            </View>
            <View>
              <Text style={styles.performanceNumber}>{cancelled}</Text>
              <Text style={styles.performanceLabel}>Cancelled</Text>
            </View>
            <View>
              <Text style={styles.performanceNumber}>{stats?.activeRides ?? 0}</Text>
              <Text style={styles.performanceLabel}>Active</Text>
            </View>
            <View>
              <Text style={styles.performanceNumber}>{pendingRides}</Text>
              <Text style={styles.performanceLabel}>Pending</Text>
            </View>
          </View>
        </View>

        <SectionHeader title="Management & Quick Actions" />
        <View style={styles.actionsGrid}>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate("AdminUsers")}>
            <View style={styles.actionIconBox}><Text style={styles.actionIcon}>♙</Text></View>
            <Text style={styles.actionTitle}>Passengers</Text>
            <Text style={styles.actionDescription}>Manage passenger accounts</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate("AdminDrivers")}>
            <View style={styles.actionIconBox}><Text style={styles.actionIcon}>🚘</Text></View>
            <Text style={styles.actionTitle}>Drivers</Text>
            <Text style={styles.actionDescription}>Verify and manage drivers</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate("AdminRides")}>
            <View style={styles.actionIconBox}><Text style={styles.actionIcon}>⌖</Text></View>
            <Text style={styles.actionTitle}>Bookings</Text>
            <Text style={styles.actionDescription}>Manage passenger trips</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate("AdminFinance")}>
            <View style={styles.actionIconBox}><Text style={styles.actionIcon}>₣</Text></View>
            <Text style={styles.actionTitle}>Payments</Text>
            <Text style={styles.actionDescription}>Transactions and payouts</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate("AdminReports")}>
            <View style={styles.actionIconBox}><Text style={styles.actionIcon}>▥</Text></View>
            <Text style={styles.actionTitle}>Reports</Text>
            <Text style={styles.actionDescription}>Business analytics</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate("AdminSupport")}>
            <View style={styles.actionIconBox}><Text style={styles.actionIcon}>☏</Text></View>
            <Text style={styles.actionTitle}>Support</Text>
            <Text style={styles.actionDescription}>Complaints and assistance</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate("AdminPricing")}>
            <View style={styles.actionIconBox}><Text style={styles.actionIcon}>🏷</Text></View>
            <Text style={styles.actionTitle}>Pricing</Text>
            <Text style={styles.actionDescription}>Fares and promotions</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate("AdminSecurity")}>
            <View style={styles.actionIconBox}><Text style={styles.actionIcon}>🛡</Text></View>
            <Text style={styles.actionTitle}>Security</Text>
            <Text style={styles.actionDescription}>Roles and permissions</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate("AdminSettings")}>
            <View style={styles.actionIconBox}><Text style={styles.actionIcon}>⚙</Text></View>
            <Text style={styles.actionTitle}>Settings</Text>
            <Text style={styles.actionDescription}>System configuration</Text>
          </TouchableOpacity>
        </View>

        <SectionHeader title="System Status" />
        <View style={styles.systemCard}>
          <View style={styles.systemRow}>
            <Text style={styles.systemLabel}>API Connection</Text>
            <Text style={stats ? styles.systemConnected : styles.systemDisconnected}>
              {stats ? "● Connected" : "○ Disconnected"}
            </Text>
          </View>
          <View style={styles.systemRow}>
            <Text style={styles.systemLabel}>Database Connection</Text>
            <Text style={styles.systemValue}>{stats?.source === "database" ? "MongoDB" : stats?.source === "fallback" ? "Fallback (JSON)" : "Unknown"}</Text>
          </View>
          <View style={styles.systemRow}>
            <Text style={styles.systemLabel}>Backend Availability</Text>
            <Text style={stats ? styles.systemConnected : styles.systemDisconnected}>{stats ? "Online" : "Offline"}</Text>
          </View>
          <View style={styles.systemRow}>
            <Text style={styles.systemLabel}>Last Sync</Text>
            <Text style={styles.systemValue}>{new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</Text>
          </View>
          <View style={styles.systemRow}>
            <Text style={styles.systemLabel}>Admin Account</Text>
            <Text style={styles.systemValue}>Administrator</Text>
          </View>
        </View>

        <Text style={styles.footer}>DIRECT RIDE © {new Date().getFullYear()}{"\n"}Ride Smart. Live Better.</Text>
      </ScrollView>
    </View>
  );
}

// ------------------------------------
// STYLES
// ------------------------------------

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F6" },
  loadingContainer: { flex: 1, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", gap: 15 },
  loadingLogo: { width: 110, height: 110 },
  loadingText: { color: GREEN, fontSize: 13 },
  header: { backgroundColor: "#FFFFFF", paddingHorizontal: 17, paddingTop: 12, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: "#E8EDE9" },
  headerTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16, marginBottom: 12 },
  brandGroup: { flexDirection: "row", alignItems: "center", gap: 8 },
  brandLogo: { width: 42, height: 42, borderRadius: 10 },
  brand: { fontSize: 16, fontWeight: "900", color: GREEN },
  brandTagline: { fontSize: 9, color: MUTED, marginTop: 2 },
  notificationButton: { width: 38, height: 38, borderRadius: 20, backgroundColor: "#F2F6F3", alignItems: "center", justifyContent: "center" },
  notificationIcon: { fontSize: 21, color: DARK_GREEN },
  notificationDot: { position: "absolute", top: 7, right: 8, width: 8, height: 8, borderRadius: 5, backgroundColor: "#E53E3E" },
  welcomeSection: { flexDirection: "column", gap: 2 },
  welcomeText: { color: MUTED, fontSize: 12 },
  title: { fontSize: 21, fontWeight: "800", color: TEXT, marginTop: 2 },
  subtitle: { color: MUTED, fontSize: 12, marginTop: 2 },
  liveBadgeRow: { flexDirection: "row", justifyContent: "flex-end", marginTop: 8 },
  liveBadge: { flexDirection: "row", alignItems: "center", backgroundColor: LIGHT_GREEN, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 20, gap: 5 },
  liveDot: { width: 7, height: 7, backgroundColor: GREEN, borderRadius: 5 },
  liveText: { fontSize: 10, fontWeight: "800", color: GREEN },
  scrollContent: { padding: 15, paddingBottom: 40 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 17, marginBottom: 12 },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: TEXT },
  seeAll: { fontSize: 11, fontWeight: "700", color: GREEN },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 },
  statCard: { width: cardWidth, backgroundColor: "#FFFFFF", borderRadius: 13, padding: 11, minHeight: 110, borderWidth: 1, borderColor: "#E9EEEB", elevation: 1 },
  statIcon: { width: 31, height: 31, borderRadius: 17, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  statIconText: { fontSize: 17, fontWeight: "800" },
  statContent: { flex: 1 },
  statLabel: { fontSize: 10, color: MUTED, marginTop: 2 },
  statValue: { fontSize: 18, fontWeight: "900", marginTop: 2 },
  statTrend: { fontSize: 9, marginTop: 4 },
  pieContainer: { flex: 1, alignItems: "center", padding: 10 },
  pieWrap: { position: "relative", alignItems: "center", justifyContent: "center", marginBottom: 10 },
  pieCenter: { position: "absolute", alignItems: "center", justifyContent: "center" },
  pieTotal: { fontSize: 18, fontWeight: "800", color: TEXT },
  pieTotalLabel: { fontSize: 10, color: MUTED },
  pieSlice: { position: "absolute", top: 0, left: 0, overflow: "hidden" },
  pieBorder: { position: "absolute", top: 0, left: 0, borderRadius: 999, borderStyle: "solid", borderColor: "transparent" },
  pieLegend: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 12 },
  legendItem: { alignItems: "center", minWidth: 70 },
  legendDot: { width: 10, height: 10, borderRadius: 5, marginBottom: 4 },
  legendText: { fontSize: 10, fontWeight: "600", color: TEXT },
  legendValue: { fontSize: 9, color: MUTED },
  barContainer: { flex: 1, padding: 10 },
  barSvgWrap: { width: "100%", height: 180, position: "relative" },
  barItem: { position: "absolute", bottom: 40, width: 40, alignItems: "center" },
  barFill: { width: "100%", backgroundColor: BLUE, borderRadius: 4 },
  barLabel: { fontSize: 9, color: MUTED, marginTop: 4, textAlign: "center" },
  barValue: { fontSize: 10, fontWeight: "700", color: TEXT, textAlign: "center" },
  chartsSection: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 12, marginBottom: 16 },
  chartCard: { width: "48%", backgroundColor: "#FFFFFF", borderRadius: 14, padding: 15, borderWidth: 1, borderColor: "#E8EDE9" },
  mapCard: { backgroundColor: "#FFFFFF", borderRadius: 14, padding: 12, borderWidth: 1, borderColor: "#E8EDE9" },
  mapHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  mapTitle: { fontSize: 14, fontWeight: "800", color: TEXT },
  mapSubtitle: { fontSize: 11, color: MUTED, marginTop: 4 },
  mapLiveBadge: { flexDirection: "row", alignItems: "center", backgroundColor: LIGHT_GREEN, padding: 7, borderRadius: 15, gap: 5 },
  mapContainer: { height: 245, borderRadius: 11, overflow: "hidden", backgroundColor: "#E9F0EA" },
  mapStats: { flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: 8, paddingTop: 13 },
  mapStatItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  statusDot: { width: 7, height: 7, borderRadius: 5 },
  mapStatText: { fontSize: 10, color: MUTED, fontWeight: "600" },
  financeCard: { backgroundColor: "#FFFFFF", padding: 15, borderRadius: 13, borderWidth: 1, borderColor: "#E9EEEB" },
  financeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 11 },
  financeLabel: { color: MUTED, fontSize: 12 },
  financeValue: { fontSize: 17, fontWeight: "800", color: TEXT, marginTop: 5 },
  financeIcon: { fontSize: 23, color: GREEN, fontWeight: "800" },
  financeDivider: { height: 1, backgroundColor: "#EDF0EE" },
  financeButton: { backgroundColor: DARK_GREEN, borderRadius: 9, padding: 13, alignItems: "center", marginTop: 14 },
  financeButtonText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  performanceCard: { backgroundColor: "#FFFFFF", padding: 16, borderRadius: 13, borderWidth: 1, borderColor: "#E9EEEB" },
  performanceHeader: { flexDirection: "row", justifyContent: "space-between" },
  performanceTitle: { fontSize: 12, color: MUTED },
  performancePercentage: { fontSize: 19, fontWeight: "900", color: GREEN },
  progressBackground: { height: 9, backgroundColor: "#E9F0EA", borderRadius: 10, marginTop: 15, overflow: "hidden" },
  progressFill: { height: 9, backgroundColor: GREEN, borderRadius: 10 },
  performanceStats: { flexDirection: "row", justifyContent: "space-between", marginTop: 20 },
  performanceNumber: { fontSize: 19, fontWeight: "800", color: TEXT },
  performanceLabel: { fontSize: 10, color: MUTED, marginTop: 5 },
  actionsGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 },
  actionCard: { width: cardWidth, backgroundColor: "#FFFFFF", padding: 12, borderRadius: 13, borderWidth: 1, borderColor: "#E9EEEB" },
  actionIconBox: { width: 37, height: 37, backgroundColor: LIGHT_GREEN, borderRadius: 10, alignItems: "center", justifyContent: "center", marginBottom: 10 },
  actionIcon: { fontSize: 20, color: GREEN },
  actionTitle: { fontSize: 13, fontWeight: "800", color: TEXT },
  actionDescription: { fontSize: 10, color: MUTED, marginTop: 5, lineHeight: 15 },
  systemCard: { backgroundColor: "#FFFFFF", padding: 15, borderRadius: 13, borderWidth: 1, borderColor: "#E9EEEB" },
  systemRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#F0F2F0", gap: 10 },
  systemLabel: { fontSize: 11, color: MUTED },
  systemValue: { fontSize: 11, color: TEXT, fontWeight: "700" },
  systemConnected: { fontSize: 11, color: GREEN, fontWeight: "800" },
  systemDisconnected: { fontSize: 11, color: "#B42318", fontWeight: "800" },
  errorBox: { padding: 12, borderRadius: 9, backgroundColor: "#FFF0F0", marginBottom: 10 },
  errorText: { color: "#B42318", fontSize: 12 },
  retryText: { color: GREEN, fontWeight: "800", marginTop: 7 },
  warningBox: { padding: 12, borderRadius: 9, backgroundColor: "#FFF4DF", marginBottom: 10 },
  warningText: { color: "#9A5B00", fontSize: 11 },
  footer: { textAlign: "center", color: MUTED, fontSize: 10, lineHeight: 18, marginTop: 25 },
});
