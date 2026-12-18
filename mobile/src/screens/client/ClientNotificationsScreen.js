import React, { useCallback, useEffect, useState } from "react";
import { View, Text, FlatList, StyleSheet, RefreshControl, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getNotifications, markNotificationsRead } from "../../services/api";

export function ClientNotificationsScreen() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await getNotifications();
      setNotifications(res.data || []);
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

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>Notifications</Text>
        <Text style={styles.subtitle}>Ride updates and account alerts</Text>
      </View>

      <FlatList
        data={notifications}
        keyExtractor={(item) => String(item._id || item.id)}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
        ListHeaderComponent={loading ? <ActivityIndicator color={Colors.primary} style={styles.loader} /> : null}
        ListEmptyComponent={!loading ? <Text style={styles.empty}>No notifications yet.</Text> : null}
        renderItem={({ item }) => (
          <View style={[styles.card, item.read ? styles.cardRead : styles.cardUnread]}>
            <View style={styles.iconWrap}>
              <MaterialCommunityIcons
                name={item.read ? "bell-outline" : "bell-ring"}
                size={22}
                color={item.read ? Colors.textSecondary : Colors.primary}
              />
            </View>
            <View style={styles.content}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.message}>{item.message}</Text>
              {item.createdAt ? <Text style={styles.time}>{new Date(item.createdAt).toLocaleString()}</Text> : null}
            </View>
            {!item.read ? <View style={styles.unreadDot} /> : null}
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
  loader: { marginVertical: spacing.md },
  empty: { color: Colors.textSecondary, paddingVertical: 24, textAlign: "center" },
  card: { flexDirection: "row", alignItems: "flex-start", backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, marginBottom: 10, gap: 12 },
  cardUnread: { borderWidth: 1, borderColor: Colors.primary },
  cardRead: { borderWidth: 1, borderColor: Colors.border },
  iconWrap: { width: 42, height: 42, borderRadius: 14, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center" },
  content: { flex: 1 },
  title: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary },
  message: { fontSize: 12, color: Colors.textSecondary, marginTop: 4, lineHeight: 18 },
  time: { fontSize: 10, color: Colors.textLight, marginTop: 6 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.primary, marginTop: 4 },
});