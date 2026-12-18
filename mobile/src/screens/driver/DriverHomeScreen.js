import React, { useEffect, useState, useCallback } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Linking, Image, ScrollView, Alert, Switch, ActivityIndicator, RefreshControl } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { MapPanel } from "../../components/MapPanel";
import { updateLocation, toggleAvailability, getDriverAvailability, getDriverRides, getMyEarnings, getVerificationStatus } from "../../services/api";
import { reverseGeocode } from "../../services/maps";

const SERVICE_CATEGORIES = [
  { key: "car", label: "Car", icon: "car" },
  { key: "van", label: "Van", icon: "bus" },
  { key: "bike", label: "Bike", icon: "motorbike" },
  { key: "auto", label: "Auto", icon: "car-hatchback" },
];

export function DriverHomeScreen({ navigation }) {
  const { user } = useAuth();
  const name = user?.name || "Driver";
  const [loc, setLoc] = useState({ address: "Detecting your location...", latitude: null, longitude: null });
  const [isOnline, setIsOnline] = useState(false);
  const [categories, setCategories] = useState(["car"]);
  const [rides, setRides] = useState([]);
  const [earnings, setEarnings] = useState(null);
  const [verification, setVerification] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const shareLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const geo = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
      setLoc({ address: geo?.address || "Current location", latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      await updateLocation({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
    } catch {}
  };

  const loadData = useCallback(async () => {
    try {
      const [avail, ridesRes, earnRes] = await Promise.all([
        getDriverAvailability().catch(() => null),
        getDriverRides().catch(() => null),
        getMyEarnings().catch(() => null),
      ]);
      if (avail?.data) {
        setIsOnline(!!avail.data.isOnline);
        if (avail.data.categories) setCategories(avail.data.categories);
      }
      if (ridesRes?.data) setRides(ridesRes.data);
      if (earnRes?.data) setEarnings(earnRes.data);
      const verRes = await getVerificationStatus().catch(() => null);
      if (verRes?.data) setVerification(verRes.data);
    } catch {}
    finally { setLoading(false); setRefreshing(false); }
  }, []);

  useEffect(() => {
    shareLocation();
    loadData();
    const t = setInterval(() => { shareLocation(); if (isOnline) loadData(); }, 30000);
    return () => clearInterval(t);
  }, [isOnline]);

  const setOnline = async (v) => {
    setIsOnline(v);
    try {
      const res = await toggleAvailability({ isOnline: v, categories });
      if (res?.data?.isOnline !== undefined) setIsOnline(!!res.data.isOnline);
    } catch { Alert.alert("Error", "Could not update online status."); }
  };

  const toggleCategory = (key) => {
    setCategories((p) => {
      const has = p.includes(key);
      return has ? p.filter((c) => c !== key) : [...p, key];
    });
  };

  const openDrawer = () => {
    if (typeof navigation.openDrawer === "function") navigation.openDrawer();
    else navigation.dispatch?.({ type: "OPEN_DRAWER" });
  };

  const pendingRequest = rides.find((r) => r.status === "requested");
  const upcoming = rides.filter((r) => ["accepted", "arrived", "picked_up", "in_progress"].includes(r.status));
  const completed = rides.filter((r) => r.status === "completed");
  const cancelled = rides.filter((r) => r.status === "cancelled");

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      <View style={styles.header}>
        <TouchableOpacity onPress={openDrawer} style={styles.menuBtn} accessibilityLabel="Open menu">
          <MaterialCommunityIcons name="menu" size={28} color={Colors.textPrimary} />
        </TouchableOpacity>
        <View style={styles.brandGroup}>
          <Image source={require("../../../assets/direct_ride.png")} style={styles.brandLogo} resizeMode="contain" />
          <View style={styles.brandTexts}>
            <Text style={styles.brand}>DIRECT RIDE Driver</Text>
            <Text style={styles.sub}>Fast, reliable rides</Text>
          </View>
        </View>
        <View style={[styles.onlineBadge, { backgroundColor: isOnline ? Colors.success : Colors.textLight }]}>
          <Text style={styles.onlineText}>{isOnline ? "ONLINE" : "OFFLINE"}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: spacing.md, paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadData(); }} />}
      >
        <Text style={styles.name}>{name}</Text>
        <View style={styles.liveRow}>
          <MaterialCommunityIcons name="map-marker-radius" size={18} color="#166534" />
          <Text style={styles.liveLoc}> {loc.address}</Text>
        </View>

        {verification && verification.verificationStatus !== "approved" && (
          <TouchableOpacity style={styles.verifyBanner} onPress={() => navigation?.navigate("DriverRegistration")}>
            <MaterialCommunityIcons name={verification.verificationStatus === "rejected" ? "alert-circle-outline" : "shield-alert-outline"} size={24} color={Colors.accentDark} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.verifyTitle}>{verification.verificationStatus === "rejected" ? "Application rejected" : "Pending verification"}</Text>
              <Text style={styles.verifySub}>{verification.verificationStatus === "rejected" ? (verification.rejectionReason || "Contact support.") : "Complete your driver registration to go online."}</Text>
            </View>
            <Text style={styles.verifyCta}>{verification.verificationStatus === "rejected" ? "Resubmit" : "Register"}</Text>
          </TouchableOpacity>
        )}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Availability</Text>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>{isOnline ? "Online — receiving bookings" : "Offline — paused"}</Text>
            <Switch value={isOnline} onValueChange={setOnline} disabled={loading} trackColor={{ false: Colors.border, true: Colors.success }} />
          </View>
          <Text style={styles.label}>Preferred service categories</Text>
          <View style={styles.catRow}>
            {SERVICE_CATEGORIES.map((c) => {
              const active = categories.includes(c.key);
              return (
                <TouchableOpacity key={c.key} style={[styles.catChip, active && styles.catChipActive]} onPress={() => toggleCategory(c.key)} disabled={!isOnline}>
                  <MaterialCommunityIcons name={c.icon} size={18} color={active ? "#fff" : Colors.primary} />
                  <Text style={[styles.catText, active && styles.catTextActive]}>{c.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <MapPanel pickup={loc.latitude ? { address: loc.address, latitude: loc.latitude, longitude: loc.longitude } : { address: "Kigali, Rwanda", latitude: -1.9441, longitude: 30.0619 }} height={200} />

        <View style={styles.row}>
          <View style={styles.smallCard}><Text style={styles.label}>Today</Text><Text style={styles.val}>{earnings?.today?.earnings != null ? `${earnings.today.earnings} RWF` : "-"}</Text><Text style={styles.meta}>{earnings?.today?.trips || 0} trips</Text></View>
          <View style={styles.smallCard}><Text style={styles.label}>This week</Text><Text style={styles.val}>{earnings?.week?.earnings != null ? `${earnings.week.earnings} RWF` : "-"}</Text><Text style={styles.meta}>{earnings?.week?.trips || 0} trips</Text></View>
        </View>
        <View style={styles.row}>
          <View style={styles.smallCard}><Text style={styles.label}>This month</Text><Text style={styles.val}>{earnings?.month?.earnings != null ? `${earnings.month.earnings} RWF` : "-"}</Text><Text style={styles.meta}>{earnings?.month?.trips || 0} trips</Text></View>
          <View style={styles.smallCard}><Text style={styles.label}>Net earnings</Text><Text style={styles.val}>{earnings?.driverNetEarnings != null ? `${earnings.driverNetEarnings} RWF` : "-"}</Text><Text style={styles.meta}>after {earnings?.commission || 0} commission</Text></View>
        </View>

        <View style={styles.row}>
          <View style={styles.smallCard}><Text style={styles.label}>Completed</Text><Text style={styles.val}>{completed.length}</Text></View>
          <View style={styles.smallCard}><Text style={styles.label}>Cancelled</Text><Text style={styles.val}>{cancelled.length}</Text></View>
          <View style={styles.smallCard}><Text style={styles.label}>Rating</Text><Text style={styles.val}>{user?.rating ? user.rating.toFixed(1) : "0.0"} ★</Text></View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Upcoming / active trips</Text>
          {upcoming.length === 0 ? <Text style={styles.empty}>No active trips.</Text> : upcoming.map((r) => (
            <TouchableOpacity key={String(r._id || r.id)} style={styles.tripRow} onPress={() => navigation?.navigate("DriverTrip", { rideId: r._id || r.id })}>
              <MaterialCommunityIcons name="map-marker-path" size={20} color={Colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.tripRoute}>{r.pickup?.address || "-"} → {r.dropoff?.address || "-"}</Text>
                <Text style={styles.tripMeta}>{String(r.status || "").replace(/_/g, " ")} • {Number(r.fare || 0).toLocaleString()} RWF</Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={20} color={Colors.textSecondary} />
            </TouchableOpacity>
          ))}
        </View>

        {pendingRequest && (
          <TouchableOpacity style={styles.requestCard} onPress={() => navigation?.navigate("DriverRideRequests")}>
            <MaterialCommunityIcons name="bell-badge-outline" size={28} color={Colors.accent} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.requestTitle}>New ride request</Text>
              <Text style={styles.requestSub}>{pendingRequest.pickup?.address || "-"} → {pendingRequest.dropoff?.address || "-"}</Text>
            </View>
            <Text style={styles.requestFare}>{Number(pendingRequest.fare || 0).toLocaleString()} RWF</Text>
          </TouchableOpacity>
        )}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Driver tools</Text>
          <TouchableOpacity style={styles.actionButton} onPress={() => navigation?.navigate("DriverRideRequests")}>
            <MaterialCommunityIcons name="bell-outline" size={20} color={Colors.primary} />
            <Text style={styles.actionText}>Ride Requests ({pendingRequest ? "1 new" : "0"})</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionButton} onPress={() => navigation?.navigate("DriverTrip")}>
            <MaterialCommunityIcons name="map-marker-path" size={20} color={Colors.primary} />
            <Text style={styles.actionText}>Trip Management</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionButton} onPress={() => navigation?.navigate("DriverAvailability")}>
            <MaterialCommunityIcons name="calendar-clock" size={20} color={Colors.primary} />
            <Text style={styles.actionText}>Availability / Time window</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionButton} onPress={() => navigation?.navigate("DriverMyRides")}>
            <MaterialCommunityIcons name="history" size={20} color={Colors.primary} />
            <Text style={styles.actionText}>My Rides</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionButton} onPress={() => navigation?.navigate("DriverEarnings")}>
            <MaterialCommunityIcons name="cash-multiple" size={20} color={Colors.primary} />
            <Text style={styles.actionText}>Earnings & Withdrawals</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionButton} onPress={() => navigation?.navigate("DriverPerformance")}>
            <MaterialCommunityIcons name="chart-bar" size={20} color={Colors.primary} />
            <Text style={styles.actionText}>Performance</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionButton} onPress={() => navigation?.navigate("DriverProfile")}>
            <MaterialCommunityIcons name="account-tie" size={20} color={Colors.primary} />
            <Text style={styles.actionText}>Profile / Documents</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: 8 },
  menuBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  brandRow: { flexDirection: "row", alignItems: "center", flex: 1, gap: 10 },
  brandGroup: { alignItems: "center", gap: 6 },
  brandTexts: { alignItems: "center", width: 64 },
  brandLogo: { width: 64, height: 64, borderRadius: 16 },
  brand: { fontSize: 20, color: "#16a34a", fontWeight: "800", textAlign: "center" },
  sub: { fontSize: 11, color: "rgba(22,163,74,0.85)", textAlign: "center", marginTop: 2 },
  onlineBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  onlineText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  name: { fontSize: 22, fontWeight: "700", color: Colors.textPrimary, marginTop: 8 },
  liveRow: { flexDirection: "row", alignItems: "center", marginTop: 6, marginBottom: 8, flexWrap: "wrap" },
  liveLoc: { fontSize: 12, color: "#166534", fontWeight: "600", flex: 1 },
  card: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.lg, marginTop: spacing.md },
  cardTitle: { fontSize: 16, fontWeight: "700", color: Colors.textPrimary, marginBottom: 12 },
  toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  toggleLabel: { fontSize: 14, fontWeight: "600", color: Colors.textPrimary, flex: 1, marginRight: 8 },
  label: { fontSize: 12, color: Colors.textSecondary, fontWeight: "600", marginTop: 4, marginBottom: 6 },
  catRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  catChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: Colors.border, backgroundColor: "#fff" },
  catChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  catText: { fontSize: 12, fontWeight: "600", color: Colors.textPrimary },
  catTextActive: { color: "#fff" },
  row: { flexDirection: "row", gap: 12, marginTop: 12 },
  smallCard: { flex: 1, backgroundColor: "#fff", padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: Colors.border },
  label: { fontSize: 11, color: Colors.textSecondary },
  val: { fontSize: 16, fontWeight: "800", color: Colors.textPrimary, marginTop: 4 },
  meta: { fontSize: 11, color: Colors.textSecondary, marginTop: 2 },
  empty: { color: Colors.textSecondary, fontSize: 13 },
  tripRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  tripRoute: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary },
  tripMeta: { fontSize: 11, color: Colors.textSecondary, marginTop: 2 },
  requestCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff7ed", borderRadius: radius.lg, padding: spacing.lg, marginTop: spacing.md, borderWidth: 1, borderColor: "#fed7aa" },
  requestTitle: { fontSize: 15, fontWeight: "800", color: "#9a3412" },
  requestSub: { fontSize: 12, color: "#9a3412", marginTop: 2 },
  requestFare: { fontSize: 14, fontWeight: "800", color: "#9a3412" },
  verifyBanner: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff7ed", borderRadius: radius.lg, padding: spacing.md, marginTop: spacing.md, borderWidth: 1, borderColor: "#fed7aa" },
  verifyTitle: { fontSize: 14, fontWeight: "800", color: "#9a3412" },
  verifySub: { fontSize: 12, color: "#9a3412", marginTop: 2 },
  verifyCta: { color: Colors.primary, fontWeight: "800", fontSize: 13 },
  actionButton: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#f8fafc", borderRadius: radius.md, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: Colors.border },
  actionText: { fontSize: 14, fontWeight: "600", color: Colors.textPrimary, flex: 1 },
});
