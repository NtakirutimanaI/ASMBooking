// Driver sidebar, the same design as the passenger sidebar: photo, name and email on a dark
// band (tapping it opens My account); the pages with icons; then About and Logout.
import React, { useState } from "react";
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Image, Modal, Pressable } from "../ui/native";
import MaterialCommunityIcons from "../ui/icons";
import { SafeAreaView } from "../ui/safeArea";
import { Colors } from "../theme/colors";
import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";
import { UnreadBadge } from "../components/chat/UnreadBadge";
import { MapLines } from "../components/BrandBackdrop";
import { HeaderLogo } from "../components/BrandLogo";
import { useLanguage } from "../components/LanguageContext";

const APP_VERSION = require("../../app.json").expo?.version || "1.0.0";
const LOGOUT = "#B91C1C";
const ICON = "#5F6B71";

// root: a full page on the main stack; otherwise a page inside the driver panel.
const items = [
  { key: "Home", label: "Home", screen: "DriverHome", icon: "map-marker-radius" },
  { key: "Trips", label: "My trips", screen: "DriverMyRides", icon: "calendar-check" },
  { key: "Availability", label: "Availability", screen: "DriverAvailability", icon: "calendar-clock" },
  { key: "Earnings", label: "Earnings", screen: "DriverEarnings", icon: "cash-multiple" },
  { key: "Performance", label: "Performance", screen: "DriverPerformance", icon: "chart-bar" },
  { key: "Bills", label: "Bills & statements", screen: "MyBills", icon: "receipt", root: true },
  { key: "Messages", label: "Messages", screen: "Messages", icon: "message-text", root: true },
  { key: "Account", label: "My account", screen: "DriverProfile", icon: "account-circle" },
  { key: "Safety", label: "Security & Support", screen: "ClientSafety", icon: "shield-check-outline", root: true },
  { key: "Settings", label: "Settings", screen: "ClientSettings", icon: "cog-outline", root: true },
];

export function DriverDrawerContent({ navigation, state }) {
  const { user, logout } = useAuth();
  const { unread } = useChat();
  const { t } = useLanguage();
  const [about, setAbout] = useState(false);
  const active = state.routeNames[state.index];

  const open = (screen) => {
    navigation.navigate(screen);
    navigation.closeDrawer();
  };

  return (
    <View style={styles.container}>
      <SafeAreaView edges={["top"]} style={styles.header}>
        <MapLines opacity={0.08} />
        {/* App logo at the very top of the menu */}
        <View style={styles.brandRow}>
          <View style={styles.logoTile}><HeaderLogo size={34} style={styles.flatLogo} /></View>
          <Text style={styles.brandText} keepColor>DIRECT RIDE</Text>
        </View>
        <TouchableOpacity onPress={() => open("DriverProfile")} activeOpacity={0.85} style={styles.who} accessibilityRole="button" accessibilityLabel={t("My account")}>
          <View style={styles.avatar}>
            {user?.profileImage
              ? <Image source={{ uri: user.profileImage }} style={styles.avatarImg} />
              : <MaterialCommunityIcons name="account" size={70} color="#C9CED1" />}
          </View>
          <Text style={styles.name} numberOfLines={1} keepColor>{user?.name || t("Driver")}</Text>
          {user?.email ? <Text style={styles.email} numberOfLines={1} keepColor>{user.email}</Text> : null}
          <View style={styles.role}><Text style={styles.roleText} keepColor>{t("DRIVER PARTNER")}</Text></View>
        </TouchableOpacity>
      </SafeAreaView>

      <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {items.map((item) => {
          const on = !item.root && item.screen === active;
          return (
            <TouchableOpacity key={item.key} style={[styles.item, on && styles.itemOn]} onPress={() => open(item.screen)} accessibilityRole="button" accessibilityState={{ selected: on }} testID={`driver-drawer-${item.key}`}>
              <MaterialCommunityIcons name={item.icon} size={24} color={on ? Colors.primary : ICON} />
              <Text style={[styles.itemText, on && styles.itemTextOn]}>{t(item.label)}</Text>
              {item.key === "Messages" ? <UnreadBadge count={unread} /> : null}
            </TouchableOpacity>
          );
        })}

        <View style={styles.divider} />

        <TouchableOpacity style={styles.link} onPress={() => setAbout(true)} accessibilityRole="button">
          <Text style={styles.linkText}>{t("About")}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.item} onPress={() => logout()} accessibilityRole="button" testID="driver-drawer-logout">
          <MaterialCommunityIcons name="logout" size={24} color={LOGOUT} />
          <Text style={[styles.itemText, styles.logout]} keepColor>{t("Logout")}</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={about} transparent animationType="fade" onRequestClose={() => setAbout(false)}>
        <Pressable style={styles.backdrop} onPress={() => setAbout(false)} accessibilityLabel={t("Close")}>
          <Pressable style={styles.card} onPress={() => {}}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>{t("About")}</Text>
              <TouchableOpacity onPress={() => setAbout(false)} accessibilityLabel={t("Close")}><MaterialCommunityIcons name="close" size={22} color={ICON} /></TouchableOpacity>
            </View>
            <View style={styles.about}>
              <Image source={require("../../assets/direct_ride.png")} style={styles.aboutLogo} resizeMode="contain" />
              <Text style={styles.aboutName}>DIRECT RIDE</Text>
              <Text style={styles.aboutText}>{t("Driver partner")}</Text>
              <Text style={styles.aboutText}>{t("Version")} {APP_VERSION}</Text>
            </View>
            <TouchableOpacity style={styles.option} onPress={() => { setAbout(false); open("Policies"); }} accessibilityRole="button">
              <Text style={styles.optionText}>{t("Privacy & terms")}</Text>
              <MaterialCommunityIcons name="chevron-right" size={22} color={ICON} />
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  logoTile: { backgroundColor: "#FFFFFF", borderRadius: 10, padding: 4 },
  flatLogo: { borderRadius: 0 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 2 },
  brandText: { color: "#FFFFFF", fontSize: 15, fontWeight: "900", letterSpacing: 1.2 },
  container: { flex: 1, backgroundColor: Colors.white },
  header: { backgroundColor: Colors.primaryDark, overflow: "hidden" },
  who: { alignItems: "center", paddingTop: 18, paddingBottom: 20, paddingHorizontal: 16 },
  avatar: { width: 96, height: 96, borderRadius: 48, backgroundColor: "#ECEFF1", alignItems: "center", justifyContent: "center", overflow: "hidden", marginBottom: 14 },
  avatarImg: { width: 96, height: 96 },
  name: { color: Colors.accent, fontSize: 19, fontWeight: "800", textAlign: "center" },
  email: { color: "rgba(255,255,255,0.75)", fontSize: 13, marginTop: 4, textAlign: "center" },
  role: { marginTop: 10, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, borderWidth: 1, borderColor: "rgba(245,168,0,0.6)" },
  roleText: { color: Colors.accent, fontSize: 10.5, fontWeight: "800", letterSpacing: 1.4 },
  list: { flex: 1 },
  listContent: { paddingVertical: 10, paddingBottom: 24 },
  item: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 14 },
  itemOn: { backgroundColor: Colors.lightGrey },
  itemText: { flex: 1, marginLeft: 32, fontSize: 15, fontWeight: "600", color: ICON },
  itemTextOn: { color: Colors.primary, fontWeight: "800" },
  logout: { color: LOGOUT },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: 10 },
  link: { paddingHorizontal: 20, paddingVertical: 14 },
  linkText: { fontSize: 15, fontWeight: "600", color: ICON },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 24 },
  card: { backgroundColor: Colors.white, borderRadius: 12, padding: 20 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  cardTitle: { fontSize: 19, fontWeight: "800", color: Colors.textPrimary },
  about: { alignItems: "center", paddingVertical: 10 },
  aboutLogo: { width: 72, height: 72, marginBottom: 8 },
  aboutName: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary },
  aboutText: { fontSize: 13, color: Colors.textSecondary, marginTop: 3 },
  option: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 13, marginTop: 8 },
  optionText: { fontSize: 15, color: Colors.textPrimary },
});
