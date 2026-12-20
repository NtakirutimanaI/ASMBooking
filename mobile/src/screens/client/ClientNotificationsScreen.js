import React, { useCallback, useEffect, useState } from "react";
import { View, Text, FlatList, StyleSheet, RefreshControl, ActivityIndicator, TouchableOpacity, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getNotifications, markNotificationsRead } from "../../services/api";

export function ClientNotificationsScreen() {
  const navigation = useNavigation();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await getNotifications();
      const data = (res.data || []).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      setNotifications(data);
    } catch {
      setNotifications([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!loading && notifications.length > 0) {
      markNotificationsRead().catch(() => {});
    }
  }, [loading, notifications]);

  const sanitizeMessage = (msg) => {
    if (!msg) return "";
    // Never expose OTPs or verification codes in notification history
    return String(msg).replace(/\b\d{4,6}\b/g, "[code]");
  };

  const onPressNotification = (item) => {
    if (item.ride) {
      navigation.navigate("ClientRideDetails", { rideId: item.ride });
    }
  };

  const getIconName = (title) => {
    const t = String(title || "").toLowerCase();
    if (t.includes("assign") || t.includes("match")) return "taxi";
    if (t.includes("cancel")) return "cancel";
    if (t.includes("complet") || t.includes("done")) return "check-circle";
    if (t.includes("payment") || t.includes("pay")) return "cash";
    if (t.includes("request")) return "clock-outline";
    return "bell";
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>Ride Updates</Text>
        <Text style={styles.subtitle}>Notifications and booking alerts</Text>
      </View>

      <FlatList
        data={notifications}
        keyExtractor={(item) => String(item._id || item.id)}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
        ListHeaderComponent={loading ? <ActivityIndicator color={Colors.primary} style={styles.loader} /> : null}
        ListEmptyComponent={!loading ? (
          <View style={styles.emptyCenter}>
            <MaterialCommunityIcons name="bell-off" size={48} color={Colors.textLight} />
            <Text style={styles.emptyTitle}>No ride updates</Text>
            <Text style={styles.emptySub}>You will receive notifications about your bookings here.</Text>
          </View>
        ) : null}
        renderItem={({ item }) => (
          <TouchableOpacity style={[styles.card, item.read ? styles.cardRead : styles.cardUnread]} onPress={() => onPressNotification(item)}>
            <View style={styles.iconWrap}>
              <MaterialCommunityIcons
                name={getIconName(item.title)}
                size={22}
                color={item.read ? Colors.textSecondary : Colors.primary}
              />
            </View>
            <View style={styles.content}>
              <View style={styles.notifHeaderRow}>
                <Text style={[styles.title, item.read && { color: Colors.textSecondary }]}>{item.title}</Text>
                {item.ride && (
                  <Text style={styles.rideRef}>Booking #{String(item.ride).slice(-6).toUpperCase()}</Text>
                )}
              </View>
              <Text style={[styles.message, item.read && { color: Colors.textSecondary }]}>{sanitizeMessage(item.message)}</Text>
              {item.createdAt ? <Text style={styles.time}>{new Date(item.createdAt).toLocaleString()}</Text> : null}
            </View>
            {!item.read ? <View style={styles.unreadDot} /> : null}
          </TouchableOpacity>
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
  loader: { marginVertical: spacing.md },
  emptyCenter: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, marginTop: spacing.md },
  emptySub: { fontSize: 13, color: Colors.textSecondary, marginTop: 4, textAlign: "center" },
  empty: { color: Colors.textSecondary, paddingVertical: 24, textAlign: "center" },
  card: { flexDirection: "row", alignItems: "flex-start", backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, marginBottom: 10, gap: 12 },
  cardUnread: { borderWidth: 1, borderColor: Colors.primary },
  cardRead: { borderWidth: 1, borderColor: Colors.border },
  iconWrap: { width: 42, height: 42, borderRadius: 14, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center" },
  content: { flex: 1 },
  notifHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 },
  title: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary },
  rideRef: { fontSize: 11, fontWeight: "700", color: Colors.primary, marginLeft: 8 },
  message: { fontSize: 12, color: Colors.textSecondary, marginTop: 4, lineHeight: 18 },
  time: { fontSize: 10, color: Colors.textLight, marginTop: 6 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.primary, marginTop: 4 },
});
