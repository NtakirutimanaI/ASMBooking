import React, { useCallback, useEffect, useState } from "react";
import { View, Text, TouchableOpacity, FlatList, StyleSheet, RefreshControl, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { getMyRides } from "../../services/api";

export function ClientWalletScreen() {
  const { user } = useAuth();
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await getMyRides();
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

  const paidRides = rides.filter((ride) => ride.paymentStatus === "paid");
  const totalPaid = paidRides.reduce((sum, ride) => sum + Number(ride.fare || 0), 0);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>Wallet</Text>
        <Text style={styles.subtitle}>Payments and ride history</Text>
      </View>

      <FlatList
        data={paidRides}
        keyExtractor={(item) => String(item._id || item.id)}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
        ListHeaderComponent={
          <>
            <View style={styles.summaryCard}>
              <View style={styles.summaryIcon}>
                <MaterialCommunityIcons name="wallet-outline" size={28} color={Colors.white} />
              </View>
              <View style={styles.summaryText}>
                <Text style={styles.summaryLabel}>Total paid</Text>
                <Text style={styles.summaryValue}>{totalPaid.toLocaleString()} RWF</Text>
                <Text style={styles.summaryMeta}>{paidRides.length} paid ride{paidRides.length === 1 ? "" : "s"}</Text>
              </View>
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Payment methods</Text>
            </View>
            <View style={styles.methodGrid}>
              {["Cash", "Card", "Mobile money", "Wallet"].map((method) => (
                <View key={method} style={styles.methodCard}>
                  <MaterialCommunityIcons name="credit-card-outline" size={20} color={Colors.primary} />
                  <Text style={styles.methodText}>{method}</Text>
                </View>
              ))}
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Paid rides</Text>
            </View>
            {loading ? <ActivityIndicator color={Colors.primary} style={styles.loader} /> : null}
          </>
        }
        ListEmptyComponent={!loading ? <Text style={styles.empty}>No paid rides yet. Your completed payments will appear here.</Text> : null}
        renderItem={({ item }) => (
          <View style={styles.transactionCard}>
            <View style={styles.transactionIcon}>
              <MaterialCommunityIcons name="car" size={22} color={Colors.primary} />
            </View>
            <View style={styles.transactionInfo}>
              <Text style={styles.transactionRoute}>{item.pickup?.address || "Pickup"} -> {item.dropoff?.address || "Destination"}</Text>
              <Text style={styles.transactionMeta}>{item.requestedTime || (item.createdAt ? new Date(item.createdAt).toLocaleDateString() : "")}</Text>
              <Text style={styles.transactionStatus}>{item.paymentStatus || "pending"}</Text>
            </View>
            <Text style={styles.transactionAmount}>{Number(item.fare || 0).toLocaleString()} RWF</Text>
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
  summaryCard: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.primary, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  summaryIcon: { width: 54, height: 54, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  summaryText: { flex: 1 },
  summaryLabel: { color: "rgba(255,255,255,0.82)", fontSize: 12, fontWeight: "600" },
  summaryValue: { color: Colors.white, fontSize: 24, fontWeight: "800", marginTop: 2 },
  summaryMeta: { color: "rgba(255,255,255,0.82)", fontSize: 12, marginTop: 2 },
  sectionHeader: { marginTop: spacing.lg, marginBottom: 10 },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: Colors.textPrimary },
  methodGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  methodCard: { width: "48%", backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: Colors.border },
  methodText: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary },
  loader: { marginTop: spacing.md },
  empty: { color: Colors.textSecondary, paddingVertical: 20, textAlign: "center" },
  transactionCard: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, marginBottom: 10, gap: 12 },
  transactionIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center" },
  transactionInfo: { flex: 1 },
  transactionRoute: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary },
  transactionMeta: { fontSize: 11, color: Colors.textSecondary, marginTop: 3 },
  transactionStatus: { fontSize: 10, color: Colors.success, fontWeight: "700", marginTop: 3, textTransform: "capitalize" },
  transactionAmount: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary },
});