import React, { useCallback, useEffect, useState } from "react";
import { View, Text, FlatList, StyleSheet, RefreshControl, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { AdminMenuButton } from "../../components/AdminMenuButton";
import { getAdminDrivers } from "../../services/api";

export function AdminDriversScreen() {
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await getAdminDrivers();
      setDrivers(res.data || []);
    } catch {
      setDrivers([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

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

      <FlatList
        data={drivers}
        keyExtractor={(item) => String(item._id || item.id)}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
        ListHeaderComponent={loading ? <ActivityIndicator color={Colors.primary} style={styles.loader} /> : null}
        ListEmptyComponent={!loading ? <Text style={styles.empty}>No drivers found.</Text> : null}
        renderItem={({ item }) => (
          <View style={styles.driverCard}>
            <View style={styles.avatar}>
              <MaterialCommunityIcons name="account-tie" size={24} color={Colors.white} />
            </View>
            <View style={styles.info}>
              <Text style={styles.name}>{item.name || "Driver"}</Text>
              <Text style={styles.meta}>{item.phone || "No phone"} • {item.email || "No email"}</Text>
              <Text style={styles.plate}>{item.vehiclePlate || item.plateNumber || "Vehicle not set"}</Text>
            </View>
            <View style={styles.status}>
              <Text style={styles.statusText}>{item.isOnline ? "Online" : "Offline"}</Text>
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
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  headerText: { flex: 1 },
  title: { fontSize: 24, fontWeight: "800", color: Colors.textPrimary },
  subtitle: { fontSize: 13, color: Colors.textSecondary, marginTop: 4 },
  listContent: { padding: spacing.lg, paddingBottom: 28 },
  loader: { marginVertical: spacing.md },
  empty: { color: Colors.textSecondary, textAlign: "center", paddingVertical: 24 },
  driverCard: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, marginBottom: 10, gap: 12 },
  avatar: { width: 46, height: 46, borderRadius: 16, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  info: { flex: 1 },
  name: { fontSize: 15, fontWeight: "800", color: Colors.textPrimary },
  meta: { fontSize: 11, color: Colors.textSecondary, marginTop: 3 },
  plate: { fontSize: 11, color: Colors.primary, fontWeight: "700", marginTop: 3 },
  status: { backgroundColor: Colors.lightGrey, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  statusText: { fontSize: 11, fontWeight: "700", color: Colors.textSecondary },
});