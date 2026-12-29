// Driver sidebar (full screen): a back button, the photo (or a green circle), name and online
// status (tapping opens My account), the active services, then one list of rows: grey icon,
// bold title, grey line under it and an arrow.
import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Image, Modal, Pressable } from "../ui/native";
import { useDrawerStatus } from "@react-navigation/drawer";
import { getDriverAvailability } from "../services/api";
import MaterialCommunityIcons from "../ui/icons";
import { SafeAreaView, useSafeAreaInsets } from "../ui/safeArea";
import { openDriverSetup } from "../components/DriverSetup";
import { Colors } from "../theme/colors";
import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";
import { UnreadBadge } from "../components/chat/UnreadBadge";
import { useLanguage } from "../components/LanguageContext";

const APP_VERSION = require("../../app.json").expo?.version || "1.0.0";
const LOGOUT = "#B91C1C";
const ICON = "#5F6B71";

// root: a full page on the main stack; otherwise a page inside the driver panel.
// sub: the grey line under the title (a function gets the user).
const items = [
  { key: "Home", label: "Home", sub: "Map and ride requests", screen: "DriverHome", icon: "map-marker-radius-outline" },
  { key: "Account", label: "My account", sub: (u) => u?.phone || u?.email || "", screen: "DriverProfile", icon: "account-circle-outline" },
  { key: "Trips", label: "My trips", sub: "Trips insights", screen: "DriverMyRides", icon: "car-outline" },
  { key: "Availability", label: "Availability", sub: "Your working days and hours", screen: "DriverAvailability", icon: "calendar-clock-outline" },
  { key: "Earnings", label: "Earnings", sub: "Today, this week and this month", screen: "DriverEarnings", icon: "cash-multiple" },
  { key: "Performance", label: "Performance", sub: "Ratings and what passengers say", screen: "DriverPerformance", icon: "chart-bar" },
  { key: "Bills", label: "Bills & statements", sub: "Your bills and statements", screen: "MyBills", icon: "receipt", root: true },
  { key: "Messages", label: "Messages", sub: "Chats with passengers and support", screen: "Messages", icon: "message-text-outline", root: true },
  { key: "Documents", label: "Documents Center", sub: "Manage your documents", screen: "DriverDocuments", icon: "file-document-multiple-outline", root: true },
  { key: "Safety", label: "Security & Support", sub: "Safety tools and help", screen: "ClientSafety", icon: "shield-check-outline", root: true },
  { key: "Settings", label: "Settings", sub: "Language, dark mode and sounds", screen: "ClientSettings", icon: "cog-outline", root: true },
  { key: "Privacy", label: "Privacy Policy", screen: "Policies", icon: "eye-outline", root: true },
  { key: "Terms", label: "Terms & Conditions", screen: "Policies", icon: "cog-outline", root: true },
  { key: "About", label: "About", sub: "Version and app details", action: "about", icon: "information-outline" },
  { key: "Logout", label: "Logout", action: "logout", icon: "logout" },
];

export function DriverDrawerContent({ navigation, state }) {
  const { user, logout } = useAuth();
  // Logout stays 3px above the phone's navigation bar (e.g. Samsung on-screen buttons).
  const insets = useSafeAreaInsets();
  const { unread } = useChat();
  const { t } = useLanguage();
  const [about, setAbout] = useState(false);
  const active = state.routeNames[state.index];
  const drawerOpen = useDrawerStatus() === "open";
  const [avail, setAvail] = useState({ isOnline: false, categories: [] });

  // Status and active services, fresh each time the sidebar opens.
  useEffect(() => {
    if (!drawerOpen) return;
    getDriverAvailability().then((r) => { if (r?.data) setAvail({ isOnline: !!r.data.isOnline, categories: Array.isArray(r.data.categories) ? r.data.categories : [] }); }).catch(() => {});
  }, [drawerOpen]);

  const open = (screen, params) => {
    navigation.navigate(screen, params);
    navigation.closeDrawer();
  };
  const press = (item) => {
    if (item.action === "logout") return logout();
    if (item.action === "about") return setAbout(true);
    if (item.action === "permissions") { navigation.closeDrawer(); return openDriverSetup(); }
    return open(item.screen, item.params);
  };

  return (
    <View style={styles.container}>
      <ScrollView style={styles.list} contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(24, insets.bottom + 3) }]} showsVerticalScrollIndicator={false}>
        <SafeAreaView edges={["top"]}>
          <TouchableOpacity onPress={() => navigation.closeDrawer()} style={styles.back} accessibilityRole="button" accessibilityLabel={t("Close menu")} testID="driver-drawer-close">
            <MaterialCommunityIcons name="arrow-left" size={24} color="#1F2A30" keepColor />
          </TouchableOpacity>
        </SafeAreaView>

        {/* Photo (or a green circle), name and status; tapping opens My account. */}
        <TouchableOpacity onPress={() => open("DriverProfile")} activeOpacity={0.85} style={styles.who} accessibilityRole="button" accessibilityLabel={t("My account")}>
          <View style={styles.avatar}>
            {user?.profileImage
              ? <Image source={{ uri: user.profileImage }} style={styles.avatarImg} />
              : <MaterialCommunityIcons name="account" size={78} color="#FFFFFF" keepColor />}
          </View>
          <Text style={styles.name} numberOfLines={1}>{user?.name || t("Driver")}</Text>
          <Text style={styles.status}>{t("Status")}: <Text style={[styles.statusValue, avail.isOnline && styles.statusOn]}>{avail.isOnline ? t("Online") : t("Offline")}</Text></Text>
        </TouchableOpacity>

        {/* The services this driver takes (chosen in Availability). */}
        <Text style={styles.section}>{t("Active services")}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.services}>
          {avail.categories.length ? avail.categories.map((c) => (
            <TouchableOpacity key={String(c)} style={styles.service} onPress={() => open("DriverAvailability")} accessibilityRole="button" testID={`driver-drawer-service-${c}`}>
              <MaterialCommunityIcons name={SERVICE_ICON[String(c).toLowerCase()] || "car-side"} size={34} color={Colors.primaryDark} keepColor />
              <Text style={styles.serviceText} numberOfLines={2} keepColor>{serviceName(c)}</Text>
            </TouchableOpacity>
          )) : (
            <TouchableOpacity style={[styles.service, styles.serviceEmpty]} onPress={() => open("DriverAvailability")} accessibilityRole="button">
              <MaterialCommunityIcons name="plus" size={28} color="#9AA5AB" />
              <Text style={styles.serviceEmptyText}>{t("Choose")}</Text>
            </TouchableOpacity>
          )}
        </ScrollView>

        <View style={styles.rows}>
          {items.map((item) => {
            const on = !item.root && !item.action && item.screen === active;
            const sub = typeof item.sub === "function" ? item.sub(user) : item.sub ? t(item.sub) : "";
            const danger = item.key === "Logout";
            return (
              <TouchableOpacity key={item.key} style={[styles.row, on && styles.rowOn]} onPress={() => press(item)} accessibilityRole="button" accessibilityState={{ selected: on }} testID={`driver-drawer-${item.key}`}>
                <MaterialCommunityIcons name={item.icon} size={24} color={danger ? "#B91C1C" : ROW_ICON} keepColor={danger ? "always" : undefined} style={styles.rowIcon} />
                <View style={styles.flex}>
                  <Text style={[styles.rowTitle, on && styles.rowTitleOn, danger && styles.rowTitleDanger]} keepColor={danger ? "always" : undefined}>{t(item.label)}</Text>
                  {sub ? <Text style={styles.rowSub} numberOfLines={1}>{sub}</Text> : null}
                </View>
                {item.key === "Messages" ? <UnreadBadge count={unread} /> : null}
                <MaterialCommunityIcons name="chevron-right" size={26} color={danger ? "#B91C1C" : "#1F2A30"} keepColor={danger ? "always" : undefined} />
              </TouchableOpacity>
            );
          })}
        </View>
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

// Same names and icons as the Availability page.
const SERVICE_ICON = { car: "car-side", van: "van-passenger", bike: "motorbike", auto: "car-hatchback" };
const SERVICE_NAME = { car: "Car", van: "Van", bike: "Bike", auto: "Auto" };
const serviceName = (c) => SERVICE_NAME[String(c).toLowerCase()] || String(c);

const ROW_ICON = "#9AA5AB";
const GREEN = "#0E9F6E";

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.white },
  flex: { flex: 1, minWidth: 0 },
  list: { flex: 1 },
  listContent: { paddingBottom: 24 },
  back: { marginLeft: 14, marginTop: 12, width: 48, height: 48, borderRadius: 12, backgroundColor: Colors.white, alignItems: "center", justifyContent: "center", elevation: 4, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 5, shadowOffset: { width: 0, height: 2 } },
  who: { alignItems: "center", paddingTop: 22, paddingBottom: 18, paddingHorizontal: 16 },
  avatar: { width: 104, height: 104, borderRadius: 52, backgroundColor: GREEN, alignItems: "flex-end", justifyContent: "center", flexDirection: "row", overflow: "hidden", marginBottom: 12 },
  avatarImg: { width: 104, height: 104 },
  name: { color: Colors.primaryDark, fontSize: 21, fontWeight: "800", textAlign: "center" },
  status: { color: "#1F2A30", fontSize: 15, marginTop: 4 },
  statusValue: { color: "#1F2A30" },
  statusOn: { color: "#15803D", fontWeight: "800" },
  section: { fontSize: 17, fontWeight: "800", color: "#111", paddingHorizontal: 14, marginTop: 6, marginBottom: 10 },
  services: { paddingHorizontal: 12, gap: 10 },
  service: { width: 124, height: 100, borderRadius: 12, backgroundColor: "#E4E6E8", alignItems: "center", justifyContent: "center", padding: 8 },
  serviceText: { marginTop: 6, fontSize: 13, fontWeight: "800", color: Colors.primaryDark, textAlign: "center" },
  serviceEmpty: { backgroundColor: "#EEF0F1" },
  serviceEmptyText: { marginTop: 4, fontSize: 13, color: "#9AA5AB", fontWeight: "700" },
  rows: { marginTop: 26, paddingHorizontal: 24 },
  row: { flexDirection: "row", alignItems: "center", minHeight: 82, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#E6E8EA" },
  rowOn: { backgroundColor: "#F5F7F8" },
  rowIcon: { width: 40, marginLeft: 6, marginRight: 22 },
  rowTitle: { fontSize: 18.5, fontWeight: "800", color: "#111" },
  rowTitleDanger: { color: "#B91C1C" },
  rowTitleOn: { color: Colors.primary },
  rowSub: { fontSize: 15.5, color: "#9AA5AB", marginTop: 3 },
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
