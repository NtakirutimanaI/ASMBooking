import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl } from "../../ui/native";
import { StatusBar } from "../../ui/statusBar";
import { useFocusEffect } from "@react-navigation/native";
import { Colors, spacing, radius } from "../../theme/colors";
import { getMyRides } from "../../services/api";

export function ClientScheduledRidesScreen({ navigation }) {
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await getMyRides();
      const list = (res.data || []).filter((r) => r.requestedTime || r.scheduledTime || r.status === "assigned" || r.status === "time_proposed");
      setRides(list);
    } catch {
      setRides([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}>Back</Text></TouchableOpacity>
        <Text style={styles.title}>Scheduled rides</Text>
        <View style={{ width: 40 }} />
      </View>
      {loading ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 24 }} /> : (
        <FlatList
          contentContainerStyle={{ padding: spacing.md }}
          data={rides}
          keyExtractor={(r) => String(r._id || r.id)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          ListEmptyComponent={<Text style={styles.empty}>No scheduled/requested rides yet.</Text>}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.route}>{item.pickup?.address} ? {item.dropoff?.address}</Text>
              <Text style={styles.meta}>Requested: {item.requestedTime || "Not set"}</Text>
              <Text style={styles.meta}>Admin confirmed: {item.scheduledTime || "Not yet"}</Text>
              <Text style={styles.meta}>Status: {item.status}</Text>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: spacing.lg, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  back: { color: Colors.primary, fontWeight: "700" },
  title: { fontSize: 18, fontWeight: "800" },
  empty: { textAlign: "center", color: Colors.textSecondary, marginTop: 24 },
  card: { backgroundColor: "#fff", padding: spacing.md, borderRadius: radius.md, marginBottom: 10, borderWidth: 1, borderColor: Colors.border },
  route: { fontWeight: "700", color: Colors.textPrimary },
  meta: { fontSize: 12, color: Colors.textSecondary, marginTop: 4 },
});
