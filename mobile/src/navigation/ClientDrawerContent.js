import React from "react";
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Image } from "../ui/native";
import MaterialCommunityIcons from "../ui/icons";
import { SafeAreaView } from "../ui/safeArea";
import { Colors, spacing, radius } from "../theme/colors";
import { useAuth } from "../context/AuthContext";

const items = [
  { key: "Home", label: "Home", screen: "ClientHome", icon: "home-outline" },
  { key: "Bookings", label: "Bookings", screen: "MyRides", icon: "calendar-outline" },
  { key: "Wallet", label: "Wallet", screen: "Wallet", icon: "wallet-outline" },
  { key: "Notifications", label: "Notifications", screen: "Notifications", icon: "bell-outline" },
  { key: "Promotions", label: "Promotions", screen: "Promotions", icon: "gift-outline" },
  { key: "Profile", label: "Profile", screen: "ClientProfile", icon: "account-outline" },
  { key: "Bills", label: "Bills & receipts", screen: "MyBills", icon: "receipt-text-outline", root: true },
  { key: "Policies", label: "Privacy & terms", screen: "Policies", icon: "file-document-outline", root: true },
];

export function ClientDrawerContent({ navigation, state }) {
  const { user, logout } = useAuth();
  // The passenger pages are tabs inside the sidebar's single "ClientHome" screen,
  // so links go to that tab and the highlight follows the visible tab.
  const panel = state.routes[state.index];
  const tabs = panel?.state;
  const active = tabs?.routes?.[tabs.index ?? 0]?.name || "ClientHome";

  const open = (screen, root) => {
    if (root) navigation.navigate(screen); // a full-page screen on the main stack
    else navigation.navigate("ClientHome", { screen });
    navigation.closeDrawer();
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <View style={styles.logoWrap}>
          <Image source={require("../../assets/direct_ride.png")} style={styles.logoImg} resizeMode="contain" />
        </View>
        <View style={styles.brandTexts}>
          <Text style={styles.brand}>DIRECT RIDE</Text>
          <Text style={styles.tagline}>Passenger panel</Text>
        </View>
      </View>

      <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {items.map((item) => {
          const activeItem = item.screen === active;
          return (
            <TouchableOpacity
              key={item.key}
              style={[styles.item, activeItem && styles.activeItem]}
              onPress={() => open(item.screen, item.root)}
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
            <Text style={styles.avatarText}>{user?.name?.charAt(0)?.toUpperCase() || "P"}</Text>
          </View>
          <View style={styles.userTexts}>
            <Text style={styles.userName} numberOfLines={1}>{user?.name || "Passenger"}</Text>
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
  logoWrap: { width: 42, height: 42, borderRadius: 14 },
  logoImg: { width: 42, height: 42, borderRadius: 14, resizeMode: "contain" },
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
