import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, FlatList, RefreshControl, TextInput, Alert } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getMyEarnings, requestWithdrawal, getWithdrawals } from "../../services/api";

export function DriverEarningsScreen({ navigation }) {
  const [data, setData] = useState(null);
  const [withdrawals, setWithdrawals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);

  const load = useCallback(async () => {
    try {
      setError("");
      const [earn, wd] = await Promise.all([getMyEarnings(), getWithdrawals().catch(() => null)]);
      setData(earn.data || null);
      setWithdrawals(wd?.data || []);
    } catch (e) {
      setError(e.message || "Failed to load earnings");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const doWithdraw = async () => {
    const num = Number(amount);
    if (!num || num <= 0) { Alert.alert("Invalid amount", "Enter a valid withdrawal amount."); return; }
    setWithdrawing(true);
    try {
      await requestWithdrawal(num, "mobile_money");
      setAmount("");
      Alert.alert("Withdrawal request submitted", "It will be processed by support.");
      load();
    } catch (e) {
      Alert.alert("Failed", e.message || "Could not submit withdrawal");
    } finally { setWithdrawing(false); }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}>Back</Text></TouchableOpacity>
        <Text style={styles.title}>Earnings & Financials</Text>
        <View style={{ width: 40 }} />
      </View>
      {error ? <Text style={styles.err}>{error}</Text> : null}
      {loading ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 20 }} /> : data ? (
        <FlatList
          contentContainerStyle={{ padding: spacing.md }}
          data={data.recent || []}
          keyExtractor={(r) => String(r.id)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          ListHeaderComponent={
            <View>
              <View style={styles.card}>
                <Text style={styles.label}>Total earnings (completed)</Text>
                <Text style={styles.big}>{Number(data.totalEarnings || 0).toLocaleString()} RWF</Text>
                <View style={styles.row}>
                  <View style={styles.smallCard}><Text style={styles.label}>Commission (20%)</Text><Text style={styles.val}>{Number(data.commission || 0).toLocaleString()} RWF</Text></View>
                  <View style={styles.smallCard}><Text style={styles.label}>Net earnings</Text><Text style={styles.val}>{Number(data.driverNetEarnings || 0).toLocaleString()} RWF</Text></View>
                </View>
              </View>

              <View style={styles.row}>
                <View style={styles.smallCard}><Text style={styles.label}>Last trip</Text><Text style={styles.val}>{data.lastTripEarnings != null ? `${data.lastTripEarnings} RWF` : "-"}</Text></View>
                <View style={styles.smallCard}><Text style={styles.label}>Total completed trips</Text><Text style={styles.val}>{data.totalTrips || 0}</Text></View>
              </View>

              <View style={styles.row}>
                <View style={styles.smallCard}><Text style={styles.label}>Cash payments</Text><Text style={styles.val}>{Number(data.cashPayments || 0).toLocaleString()} RWF</Text></View>
                <View style={styles.smallCard}><Text style={styles.label}>Mobile money / digital</Text><Text style={styles.val}>{Number(data.mobileMoneyPayments || 0).toLocaleString()} RWF</Text></View>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Period summary</Text>
                <View style={styles.summaryRow}><Text style={styles.label}>Today</Text><Text style={styles.val}>{data.today?.earnings != null ? `${data.today.earnings} RWF (${data.today?.trips || 0} trips)` : "-"}</Text></View>
                <View style={styles.summaryRow}><Text style={styles.label}>This week</Text><Text style={styles.val}>{data.week?.earnings != null ? `${data.week.earnings} RWF (${data.week?.trips || 0} trips)` : "-"}</Text></View>
                <View style={styles.summaryRow}><Text style={styles.label}>This month</Text><Text style={styles.val}>{data.month?.earnings != null ? `${data.month.earnings} RWF (${data.month?.trips || 0} trips)` : "-"}</Text></View>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Withdraw</Text>
                <View style={styles.withdrawRow}>
                  <TextInput style={styles.input} value={amount} onChangeText={setAmount} placeholder="Amount (RWF)" keyboardType="number-pad" />
                  <TouchableOpacity style={styles.withdrawBtn} onPress={doWithdraw} disabled={withdrawing}>
                    {withdrawing ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.withdrawText}>Request</Text>}
                  </TouchableOpacity>
                </View>
                <Text style={styles.label}>Withdrawal history</Text>
                {(withdrawals || []).length === 0 ? <Text style={styles.empty}>No withdrawal requests yet.</Text> : (withdrawals || []).map((w) => (
                  <View key={String(w._id || w.id)} style={styles.wdRow}>
                    <Text style={styles.wdText}>{Number(w.amount || 0).toLocaleString()} RWF</Text>
                    <Text style={[styles.wdStatus, w.status === "approved" ? styles.ok : w.status === "pending" ? styles.pending : styles.fail]}>{String(w.status || "pending")}</Text>
                  </View>
                ))}
              </View>

              <Text style={styles.section}>Transaction statements (completed trips)</Text>
            </View>
          }
          ListEmptyComponent={<Text style={styles.empty}>No completed trips yet.</Text>}
          renderItem={({ item }) => (
            <View style={styles.trip}>
              <Text style={styles.tripFare}>{Number(item.fare || 0).toLocaleString()} RWF</Text>
              <Text style={styles.tripMeta}>{item.paymentMethod || "cash"} • {item.paymentStatus || "pending"} • {new Date(item.rideEndTime || item.createdAt || Date.now()).toLocaleDateString()}</Text>
            </View>
          )}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: spacing.lg, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  back: { color: Colors.primary, fontWeight: "700" },
  title: { fontSize: 16, fontWeight: "800" },
  err: { color: Colors.danger, padding: spacing.md },
  card: { backgroundColor: "#fff", padding: spacing.md, borderRadius: radius.md, marginBottom: 12, borderWidth: 1, borderColor: Colors.border, gap: 10 },
  label: { fontSize: 12, color: Colors.textSecondary },
  big: { fontSize: 24, fontWeight: "800", color: Colors.primary, marginTop: 4 },
  row: { flexDirection: "row", gap: 12 },
  smallCard: { flex: 1, backgroundColor: "#fff", padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: Colors.border },
  val: { fontSize: 15, fontWeight: "800", color: Colors.textPrimary, marginTop: 4 },
  cardTitle: { fontSize: 15, fontWeight: "800", color: Colors.textPrimary },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: Colors.border },
  withdrawRow: { flexDirection: "row", gap: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, padding: 12, color: Colors.textPrimary, backgroundColor: "#fff" },
  withdrawBtn: { backgroundColor: Colors.primary, paddingHorizontal: 16, justifyContent: "center", borderRadius: radius.md },
  withdrawText: { color: "#fff", fontWeight: "800" },
  wdRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border },
  wdText: { fontSize: 14, fontWeight: "700", color: Colors.textPrimary },
  wdStatus: { fontSize: 12, fontWeight: "800" },
  ok: { color: Colors.success },
  pending: { color: Colors.warning },
  fail: { color: Colors.danger },
  section: { fontWeight: "800", marginTop: 8, marginBottom: 8 },
  trip: { backgroundColor: "#fff", padding: 12, borderRadius: 10, marginBottom: 8, borderWidth: 1, borderColor: Colors.border },
  tripFare: { fontWeight: "800" },
  tripMeta: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  empty: { color: Colors.textSecondary, textAlign: "center", marginTop: 12 },
});
