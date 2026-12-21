import React from "react";
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Image } from "../ui/native";
import MaterialCommunityIcons from "../ui/icons";
import { SafeAreaView } from "../ui/safeArea";
import { Colors, spacing, radius } from "../theme/colors";
import { useAuth } from "../context/AuthContext";

const items = [
  { key: "Dashboard", label: "Dashboard", screen: "AdminDashboard", icon: "view-dashboard-outline" },
  { key: "Live Map & Tracking", label: "Live Map & Tracking", screen: "AdminLiveMap", icon: "map-marker-radius-outline" },
  { key: "Passengers", label: "Passengers", screen: "AdminUsers", icon: "account-group-outline" },
  { key: "Drivers & Vehicles", label: "Drivers & Vehicles", screen: "AdminDrivers", icon: "truck-outline" },
  { key: "Vehicle Categories", label: "Vehicle Categories", screen: "AdminVehicleCategories", icon: "car-multiple" },
  { key: "Bookings & Trips", label: "Bookings & Trips", screen: "AdminRides", icon: "calendar-outline" },
  { key: "Payments & Finance", label: "Payments & Finance", screen: "AdminPayments", icon: "credit-card-outline" },
  { key: "Billing & Reports", label: "Billing & Reports", screen: "AdminBilling", icon: "receipt-text-outline" },
  { key: "Pricing & Promotions", label: "Pricing & Promotions", screen: "AdminPricing", icon: "tag-outline" },
  { key: "Customer Support", label: "Customer Support", screen: "AdminSupport", icon: "headset" },
  { key: "Notifications", label: "Notifications", screen: "AdminNotifications", icon: "bell-outline" },
  { key: "Reports & Analytics", label: "Reports & Analytics", screen: "AdminReports", icon: "chart-line" },
  { key: "Security & Permissions", label: "Security & Permissions", screen: "AdminSecurity", icon: "shield-lock-outline" },
  { key: "Policies & Rules", label: "Policies & Rules", screen: "AdminPolicies", icon: "file-document-edit-outline" },
  { key: "System Settings", label: "System Settings", screen: "AdminSettings", icon: "cog-outline" },
];

export function AdminDrawerContent({ navigation, state }) {
  const { user, logout } = useAuth();
  const active = state.routeNames[state.index];

  const open = (screen) => {
    navigation.navigate(screen);
    navigation.closeDrawer();
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Image source={require("../../assets/direct_ride.png")} style={styles.logoImage} />
        <View style={styles.brandTexts}>
          <Text style={styles.brand}>DIRECT RIDE</Text>
          <Text style={styles.tagline}>Admin panel</Text>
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
            <Text style={styles.avatarText}>{user?.name?.charAt(0)?.toUpperCase() || "A"}</Text>
          </View>
          <View style={styles.userTexts}>
            <Text style={styles.userName} numberOfLines={1}>{user?.name || "Admin"}</Text>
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
  logoImage: { width: 42, height: 42, borderRadius: 14, backgroundColor: Colors.primary },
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