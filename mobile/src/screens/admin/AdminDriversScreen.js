import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl, ActivityIndicator, TextInput, Alert, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { AdminMenuButton } from "../../components/AdminMenuButton";
import { getAdminDrivers, approveDriver, rejectDriver, updateAdminUser } from "../../services/api";

export function AdminDriversScreen() {
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await getAdminDrivers();
      setDrivers(res.data || []);
    } catch (e) {
      setError(e.message || "Failed to load drivers");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return drivers;
    return drivers.filter((d) =>
      [d.name, d.email, d.phone, d.vehiclePlate, d.plateNumber, d.vehicleModel, d.driverCode].some(
        (v) => String(v || "").toLowerCase().includes(q)
      )
    );
  }, [drivers, query]);

  const verifyStatusColor = (status) => {
    switch (String(status || "pending").toLowerCase()) {
      case "approved": return { bg: "#E5F7EC", text: "#138744" };
      case "pending": return { bg: "#FFF4DD", text: "#A96A00" };
      case "rejected": return { bg: "#FDECEC", text: "#C43D3D" };
      default: return { bg: "#EEF1EF", text: "#53635A" };
    }
  };

  const handleApprove = async (driver) => {
    const id = driver._id || driver.id;
    setSavingId(id);
    try {
      await approveDriver(id);
      Alert.alert("Approved", "Driver has been verified and can go online.");
      await load();
    } catch (e) {
      Alert.alert("Approve failed", e.message || "Could not approve driver");
    } finally {
      setSavingId(null);
    }
  };

  const handleReject = async (driver) => {
    const id = driver._id || driver.id;
    const { reason } = await new Promise((resolve) => {
      Alert.alert("Reject Driver", "Enter rejection reason:", [
        { text: "Cancel", style: "cancel" },
        { text: "Submit", onPress: () => resolve({ reason: "" }), style: "destructive" },
      ]);
    });
    if (!reason || !reason.trim()) return;
    setSavingId(id);
    try {
      await rejectDriver(id, reason.trim());
      Alert.alert("Rejected", "Driver application has been rejected.");
      await load();
    } catch (e) {
      Alert.alert("Reject failed", e.message || "Could not reject driver");
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleOnline = async (driver) => {
    const id = driver._id || driver.id;
    setSavingId(id);
    try {
      await updateAdminUser(id, { isOnline: !driver.isOnline });
      await load();
    } catch (e) {
      Alert.alert("Update failed", e.message || "Could not update availability");
    } finally {
      setSavingId(null);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <AdminMenuButton />
          <View style={styles.headerText}>
            <Text style={styles.title}>Drivers & Vehicles</Text>
            <Text style={styles.subtitle}>Registered drivers and vehicle assignments</Text>
          </View>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <MaterialCommunityIcons name="magnify" size={20} color={Colors.textLight} style={styles.searchIcon} />
        <TextInput
          style={styles.search}
          value={query}
          onChangeText={setQuery}
          placeholder="Search name, vehicle, plate..."
          autoCapitalize="none"
        />
        {query ? (
          <TouchableOpacity onPress={() => setQuery("")} style={styles.clearBtn} accessibilityLabel="Clear search">
            <MaterialCommunityIcons name="close" size={18} color={Colors.textLight} />
          </TouchableOpacity>
        ) : null}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={Colors.primary} /></View>
      ) : (
        <FlatList
          contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: 28 }}
          data={filtered}
          keyExtractor={(item) => String(item._id || item.id)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          ListEmptyComponent={<Text style={styles.empty}>No drivers found.</Text>}
          renderItem={({ item }) => {
            const id = item._id || item.id;
            const busy = savingId === id;
            const statusStyle = verifyStatusColor(item.verificationStatus);
            return (
              <View style={styles.driverCard} key={id}>
                <View style={styles.driverInfo}>
                  <View style={styles.avatarWrap}>
                    <View style={[styles.avatar, { backgroundColor: item.isOnline ? Colors.success : Colors.textLight }]}>
                      <Text style={styles.avatarText}>{(item.name || "D").slice(0, 1).toUpperCase()}</Text>
                    </View>
                    {item.isOnline ? (
                      <View style={styles.onlineBadge} />
                    ) : null}
                  </View>
                  <View style={styles.driverDetails}>
                    <Text style={styles.driverName}>{item.name || "Driver"}</Text>
                    <Text style={styles.driverMeta}>{item.email || "No email"} • {item.phone || "No phone"}</Text>
                    <Text style={styles.driverMeta}>{item.vehicleModel || "Vehicle not set"} • {item.plateNumber || item.vehiclePlate || "No plate"}</Text>
                    <View style={styles.statusRow}>
                      <View style={[styles.statusBadge, { backgroundColor: statusStyle.bg }]}>
                        <Text style={[styles.statusText, { color: statusStyle.text }]}>{item.verificationStatus || "Pending"}</Text>
                      </View>
                      <View style={styles.onlineStatus}>
                        <View style={[styles.statusDot, { backgroundColor: item.isOnline ? Colors.success : "#AAB2B8" }]} />
                        <Text style={styles.onlineText}>{item.isOnline ? "Online" : "Offline"}</Text>
                      </View>
                    </View>
                  </View>
                </View>
                <View style={styles.actions}>
                  {item.verificationStatus === "pending" ? (
                    <View style={styles.iconRow}>
                      <TouchableOpacity style={[styles.iconBtn, styles.approveBtn]} onPress={() => handleApprove(item)} disabled={busy} accessibilityLabel="Approve driver">
                        <MaterialCommunityIcons name="check" size={18} color="#fff" />
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.iconBtn, styles.rejectBtn]} onPress={() => handleReject(item)} disabled={busy} accessibilityLabel="Reject driver">
                        <MaterialCommunityIcons name="close" size={18} color="#fff" />
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <View style={styles.iconRow}>
                      <TouchableOpacity style={[styles.iconBtn, styles.toggleBtn]} onPress={() => handleToggleOnline(item)} disabled={busy} accessibilityLabel="Toggle online status">
                        <MaterialCommunityIcons name={item.isOnline ? "power" : "power-off"} size={18} color={item.isOnline ? Colors.success : Colors.textSecondary} />
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.iconBtn, styles.editBtn]} onPress={() => Alert.alert("Coming soon", "Edit driver profile")} accessibilityLabel="Edit driver">
                        <MaterialCommunityIcons name="pencil" size={18} color={Colors.primary} />
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  headerText: { flex: 1 },
  title: { fontSize: 24, fontWeight: "800", color: Colors.textPrimary },
  subtitle: { fontSize: 13, color: Colors.textSecondary, marginTop: 4 },
  searchWrap: { padding: spacing.md, paddingBottom: 8, position: "relative", justifyContent: "center" },
  searchIcon: { position: "absolute", left: 28, zIndex: 2, fontSize: 18, color: Colors.textLight },
  search: { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, paddingVertical: 12, paddingLeft: 38, paddingRight: 40, fontSize: 14 },
  clearBtn: { position: "absolute", right: 24, zIndex: 2, width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  error: { color: Colors.danger, paddingHorizontal: spacing.md, paddingBottom: 8 },
  center: { padding: 32, alignItems: "center" },
  empty: { textAlign: "center", color: Colors.textSecondary, padding: 24 },
  driverCard: { backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, marginBottom: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderWidth: 1, borderColor: Colors.border },
  driverInfo: { flex: 1, paddingRight: 12 },
  avatarWrap: { position: "relative", flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 46, height: 46, borderRadius: 16, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  onlineBadge: { position: "absolute", bottom: 2, right: 2, width: 14, height: 14, borderRadius: 8, backgroundColor: Colors.success, borderWidth: 2, borderColor: "#fff" },
  driverDetails: { flex: 1, marginLeft: 8 },
  driverName: { fontSize: 15, fontWeight: "800", color: Colors.textPrimary },
  driverMeta: { fontSize: 11, color: Colors.textSecondary, marginTop: 3 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  statusText: { fontSize: 11, fontWeight: "700", textTransform: "capitalize" },
  onlineStatus: { flexDirection: "row", alignItems: "center", gap: 6 },
  statusDot: { width: 7, height: 7, borderRadius: 5 },
  onlineText: { fontSize: 10, fontWeight: "700", color: Colors.textSecondary },
  actions: { alignItems: "flex-end", justifyContent: "center" },
  iconRow: { flexDirection: "row", gap: 8 },
  iconBtn: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  approveBtn: { backgroundColor: Colors.success },
  rejectBtn: { backgroundColor: Colors.danger },
  toggleBtn: { backgroundColor: "#f3f4f6" },
  editBtn: { backgroundColor: "#eef2ff" },
});
