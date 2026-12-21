import React from "react";
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from "../ui/native";
import MaterialCommunityIcons from "../ui/icons";
import { SafeAreaView } from "../ui/safeArea";
import { Colors, spacing, radius } from "../theme/colors";
import { useAuth } from "../context/AuthContext";

const items = [
  { key: "Home", label: "Home", screen: "DriverHome", icon: "home-outline" },
  { key: "My Rides", label: "My Rides", screen: "DriverMyRides", icon: "map-marker-outline" },
  { key: "Availability", label: "Availability", screen: "DriverAvailability", icon: "calendar-clock-outline" },
  { key: "Earnings", label: "Earnings", screen: "DriverEarnings", icon: "cash" },
  { key: "Performance", label: "Performance", screen: "DriverPerformance", icon: "chart-bar" },
  { key: "Profile", label: "Profile", screen: "DriverProfile", icon: "account-outline" },
  { key: "Bills", label: "Bills & statements", screen: "MyBills", icon: "receipt-text-outline" },
  { key: "Policies", label: "Privacy & terms", screen: "Policies", icon: "file-document-outline" },
];

export function DriverDrawerContent({ navigation, state }) {
  const { user, logout } = useAuth();
  const active = state.routeNames[state.index];

  const open = (screen) => {
    navigation.navigate(screen);
    navigation.closeDrawer();
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <View style={styles.logoWrap}>
          <MaterialCommunityIcons name="map-marker" size={26} color={Colors.accent} />
        </View>
        <View style={styles.brandTexts}>
          <Text style={styles.brand}>DIRECT RIDE</Text>
          <Text style={styles.tagline}>Driver panel</Text>
        </View>
      </View>

      <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {items.map((item) => {
          const activeItem = item.screen === active;
          return (
            <TouchableOpacity
              key={item.key}
              style={[styles.item, activeItem && styles.activeItem]}
              onPress={() => open(item.screen)}
              accessibilityRole="button"
            >
              <MaterialCommunityIcons name={item.icon} size={21} color={activeItem ? Colors.primary : Colors.textSecondary} />
              <Text style={[styles.itemText, activeItem && styles.activeItemText]}>{item.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.userRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{user?.name?.charAt(0)?.toUpperCase() || "D"}</Text>
          </View>
          <View style={styles.userTexts}>
            <Text style={styles.userName} numberOfLines={1}>{user?.name || "Driver"}</Text>
            <Text style={styles.userEmail} numberOfLines={1}>{user?.email || ""}</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.logoutButton} onPress={() => { logout(); }}>
          <MaterialCommunityIcons name="logout" size={18} color={Colors.white} />
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.white },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border },
  logoWrap: { width: 42, height: 42, borderRadius: 14, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  brandTexts: { flex: 1 },
  brand: { fontSize: 17, fontWeight: "800", color: Colors.textPrimary },
  tagline: { fontSize: 11, color: Colors.textSecondary, marginTop: 2 },
  list: { flex: 1 },
  listContent: { padding: spacing.sm },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 13, borderRadius: radius.md, marginVertical: 2 },
  activeItem: { backgroundColor: Colors.lightGrey },
  itemText: { fontSize: 14, color: Colors.textSecondary, fontWeight: "600", flex: 1 },
  activeItemText: { color: Colors.primary, fontWeight: "800" },
  footer: { padding: spacing.md, borderTopWidth: 1, borderTopColor: Colors.border, gap: 10 },
  userRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  avatarText: { color: Colors.white, fontWeight: "800" },
  userTexts: { flex: 1 },
  userName: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary },
  userEmail: { fontSize: 11, color: Colors.textSecondary, marginTop: 1 },
  logoutButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: Colors.danger, borderRadius: radius.md, paddingVertical: 11 },
  logoutText: { color: Colors.white, fontWeight: "800", fontSize: 13 },
});
