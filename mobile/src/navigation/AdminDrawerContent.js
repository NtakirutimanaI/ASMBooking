// Admin menu, in the same look as the passenger and driver menus: a dark band with the
// account (tap it for My account), then the sections. Groups, names and order match the
// web console sidebar (web/src/components/Layout.jsx).
import React from "react";
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Image } from "../ui/native";
import MaterialCommunityIcons from "../ui/icons";
import { SafeAreaView } from "../ui/safeArea";
import { Colors } from "../theme/colors";
import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";
import { useLanguage } from "../components/LanguageContext";
import { UnreadBadge } from "../components/chat/UnreadBadge";
import { MapLines } from "../components/BrandBackdrop";
import { HeaderLogo } from "../components/BrandLogo";

const ICON = "#5F6B71";

// root: a page on the main stack; otherwise a page inside the admin panel.
const groups = [
  { group: "Overview", items: [
    { key: "Dashboard", label: "Home", screen: "AdminDashboard", icon: "home-outline" },
    { key: "LiveMap", label: "Live map", screen: "AdminLiveMap", icon: "map-marker-radius-outline" },
  ] },
  { group: "Operations", items: [
    { key: "Trips", label: "Trips", screen: "AdminRides", icon: "map-marker-path" },
    { key: "Users", label: "Users", screen: "AdminUsers", icon: "account-group-outline" },
    { key: "Categories", label: "Vehicle categories", screen: "AdminVehicleCategories", icon: "car-multiple" },
  ] },
  { group: "Finance", items: [
    { key: "Pricing", label: "Pricing & commission", screen: "AdminPricing", icon: "tag-outline" },
    { key: "Payments", label: "Payments", screen: "AdminPayments", icon: "wallet-outline" },
    { key: "Promotions", label: "Promotions", screen: "AdminPromotions", icon: "ticket-percent-outline" },
    { key: "Billing", label: "Bills & statements", screen: "AdminBilling", icon: "receipt-text-outline" },
  ] },
  { group: "Engagement", items: [
    { key: "Messages", label: "Messages", screen: "Messages", icon: "message-text-outline", root: true },
    { key: "Support", label: "Support", screen: "AdminSupport", icon: "headset" },
  ] },
  { group: "System", items: [
    { key: "Reports", label: "Reports", screen: "AdminReports", icon: "chart-line" },
    { key: "Policies", label: "Policies & rules", screen: "AdminPolicies", icon: "file-document-edit-outline" },
    { key: "Settings", label: "Settings", screen: "AdminSettings", icon: "cog-outline" },
  ] },
];


export function AdminDrawerContent({ navigation, state }) {
  const { user, logout } = useAuth();
  const { unread } = useChat();
  const { t } = useLanguage();
  const active = state.routeNames[state.index];

  const open = (screen) => {
    navigation.navigate(screen);
    navigation.closeDrawer();
  };

  return (
    <View style={styles.container}>
      <SafeAreaView edges={["top"]} style={styles.header}>
        <MapLines opacity={0.08} />
        {/* App logo at the very top of the menu, on white so it shows on the dark band */}
        <View style={styles.brandRow}>
          <View style={styles.logoTile}><HeaderLogo size={34} style={styles.flatLogo} /></View>
          <Text style={styles.brandText} keepColor>DIRECT RIDE</Text>
        </View>
        <TouchableOpacity onPress={() => open("AdminProfile")} activeOpacity={0.85} style={styles.who} accessibilityRole="button" accessibilityLabel={t("My account")} testID="admin-drawer-account">
          <View style={styles.avatar}>
            {user?.profileImage
              ? <Image source={{ uri: user.profileImage }} style={styles.avatarImg} />
              : <MaterialCommunityIcons name="account" size={34} color={Colors.primaryDark} keepColor />}
          </View>
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1} keepColor>{user?.name || t("Admin")}</Text>
            {user?.email ? <Text style={styles.email} numberOfLines={1} keepColor>{user.email}</Text> : null}
            <Text style={styles.roleText} keepColor>{t("ADMINISTRATOR")}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color="rgba(255,255,255,0.6)" />
        </TouchableOpacity>
      </SafeAreaView>

      <ScrollView style={styles.flex} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {groups.map((section) => (
          <View key={section.group}>
            <Text style={styles.groupTitle}>{t(section.group)}</Text>
            {section.items.map((item) => {
              const on = !item.root && item.screen === active;
              return (
                <TouchableOpacity key={item.key} style={[styles.item, on && styles.itemOn]} onPress={() => open(item.screen)} accessibilityRole="button" accessibilityState={{ selected: on }} testID={`admin-drawer-${item.key}`}>
                  <MaterialCommunityIcons name={item.icon} size={22} color={on ? Colors.primary : ICON} />
                  <Text style={[styles.itemText, on && styles.itemTextOn]}>{t(item.label)}</Text>
                  {item.key === "Messages" ? <UnreadBadge count={unread} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        ))}

        <View style={styles.divider} />
        <TouchableOpacity style={styles.item} onPress={() => logout()} accessibilityRole="button" testID="admin-drawer-logout">
          <MaterialCommunityIcons name="logout" size={22} color="#B91C1C" />
          <Text style={[styles.itemText, styles.logout]} keepColor>{t("Logout")}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 2 },
  brandText: { color: "#FFFFFF", fontSize: 16, fontWeight: "900", letterSpacing: 1.2 },
  container: { flex: 1, backgroundColor: Colors.white },
  flex: { flex: 1, minWidth: 0 },
  header: { backgroundColor: Colors.primaryDark, overflow: "hidden" },
  who: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 16, paddingHorizontal: 16 },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: Colors.accent, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarImg: { width: 56, height: 56 },
  logoTile: { backgroundColor: "#FFFFFF", borderRadius: 10, padding: 4 },
  flatLogo: { borderRadius: 0 },
  name: { color: Colors.accent, fontSize: 16, fontWeight: "800" },
  email: { color: "rgba(255,255,255,0.75)", fontSize: 12, marginTop: 2 },
  roleText: { color: Colors.accent, fontSize: 10, fontWeight: "800", letterSpacing: 1.4, marginTop: 4 },
  listContent: { paddingVertical: 6, paddingBottom: 24 },
  groupTitle: { fontSize: 10.5, fontWeight: "800", color: "#7A868C", letterSpacing: 1.2, textTransform: "uppercase", paddingHorizontal: 20, paddingTop: 12, paddingBottom: 4 },
  item: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 11, borderLeftWidth: 4, borderLeftColor: "transparent" },
  itemOn: { backgroundColor: "#E0F0F4", borderLeftColor: Colors.accent },
  itemText: { flex: 1, marginLeft: 24, fontSize: 14.5, fontWeight: "600", color: ICON },
  itemTextOn: { color: Colors.primary, fontWeight: "800" },
  logout: { color: "#B91C1C" },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: 8 },
});
