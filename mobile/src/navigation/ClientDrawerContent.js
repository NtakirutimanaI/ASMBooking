// Passenger sidebar: photo, name and email on a dark band; the pages with icons; then
// Settings (language, dark mode), About and Logout as plain text links.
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

const APP_VERSION = require("../../app.json").expo?.version || "1.0.0";
const LOGOUT = "#B91C1C";
const ICON = "#5F6B71";

// screen: a tab inside the passenger panel; root: a full page on the main stack.
const items = [
  { key: "Home", label: "Home", screen: "ClientHome", icon: "map-marker-radius" },
  { key: "Shuttle", label: "Airport Shuttle", screen: "AirportShuttle", icon: "airplane", root: true },
  { key: "Bookings", label: "My bookings", screen: "MyRides", icon: "calendar-check" },
  { key: "Payments", label: "Payments", screen: "Wallet", icon: "credit-card-outline" },
  { key: "History", label: "Trip history", screen: "TripHistory", icon: "history", root: true },
  { key: "Bills", label: "Bills & receipts", screen: "MyBills", icon: "receipt", root: true },
  { key: "Promotions", label: "Promotions", screen: "Promotions", icon: "star-circle" },
  { key: "Messages", label: "Messages", screen: "Messages", icon: "message-text", root: true },
  { key: "Account", label: "My account", screen: "ClientEditProfile", icon: "account-circle", root: true },
  { key: "Safety", label: "Safety & support", screen: "ClientSafety", icon: "phone", root: true },
];

export function ClientDrawerContent({ navigation, state }) {
  const { user, logout } = useAuth();
  const { unread } = useChat();
  const [sheet, setSheet] = useState(""); // "about" | ""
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
    <View style={styles.container}>
      <SafeAreaView edges={["top"]} style={styles.header}>
        <MapLines opacity={0.08} />
        {/* App logo at the very top of the menu */}
        <View style={styles.brandRow}>
          <View style={styles.logoTile}><HeaderLogo size={34} style={styles.flatLogo} /></View>
          <Text style={styles.brandText} keepColor>DIRECT RIDE</Text>
        </View>
        <TouchableOpacity onPress={() => open("ClientEditProfile", true)} activeOpacity={0.85} style={styles.who} accessibilityRole="button" accessibilityLabel="My account">
          <View style={styles.avatar}>
            {user?.profileImage
              ? <Image source={{ uri: user.profileImage }} style={styles.avatarImg} />
              : <MaterialCommunityIcons name="account" size={70} color="#C9CED1" />}
          </View>
          <Text style={styles.name} numberOfLines={1} keepColor>{user?.name || "Passenger"}</Text>
          {user?.email ? <Text style={styles.email} numberOfLines={1} keepColor>{user.email}</Text> : null}
        </TouchableOpacity>
      </SafeAreaView>

      <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {items.map((item) => {
          const on = item.screen === active;
          return (
            <TouchableOpacity key={item.key} style={[styles.item, on && styles.itemOn]} onPress={() => open(item.screen, item.root)} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <MaterialCommunityIcons name={item.icon} size={24} color={on ? Colors.primary : ICON} />
              <Text style={[styles.itemText, on && styles.itemTextOn]}>{item.label}</Text>
              {item.key === "Messages" ? <UnreadBadge count={unread} /> : null}
            </TouchableOpacity>
          );
        })}

        <View style={styles.divider} />

        <TouchableOpacity style={styles.link} onPress={() => open("ClientSettings", true)} accessibilityRole="button">
          <Text style={styles.linkText}>Settings</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.link} onPress={() => setSheet("about")} accessibilityRole="button">
          <Text style={styles.linkText}>About</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.item} onPress={() => logout()} accessibilityRole="button" testID="drawer-logout">
          <MaterialCommunityIcons name="logout" size={24} color={LOGOUT} />
          <Text style={[styles.itemText, styles.logout]} keepColor>Logout</Text>
        </TouchableOpacity>
      </ScrollView>

      <AboutSheet visible={sheet === "about"} onClose={() => setSheet("")} onPolicies={() => { setSheet(""); open("Policies", true); }} />
    </View>
  );
}

function Sheet({ visible, onClose, title, children }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>{title}</Text>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Close"><MaterialCommunityIcons name="close" size={22} color={ICON} /></TouchableOpacity>
          </View>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function AboutSheet({ visible, onClose, onPolicies }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="About">
      <View style={styles.about}>
        <Image source={require("../../assets/direct_ride.png")} style={styles.aboutLogo} resizeMode="contain" />
        <Text style={styles.aboutName}>DIRECT RIDE</Text>
        <Text style={styles.aboutText}>Fast, reliable rides</Text>
        <Text style={styles.aboutText}>Version {APP_VERSION}</Text>
      </View>
      <TouchableOpacity style={[styles.option, styles.optionTop]} onPress={onPolicies} accessibilityRole="button">
        <Text style={styles.optionText}>Privacy & terms</Text>
        <MaterialCommunityIcons name="chevron-right" size={22} color={ICON} />
      </TouchableOpacity>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  logoTile: { backgroundColor: "#FFFFFF", borderRadius: 10, padding: 4 },
  flatLogo: { borderRadius: 0 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 2 },
  brandText: { color: "#FFFFFF", fontSize: 15, fontWeight: "900", letterSpacing: 1.2 },
  container: { flex: 1, backgroundColor: Colors.white },
  header: { backgroundColor: Colors.primaryDark, overflow: "hidden" },
  who: { alignItems: "center", paddingTop: 18, paddingBottom: 26, paddingHorizontal: 16 },
  avatar: { width: 96, height: 96, borderRadius: 48, backgroundColor: "#ECEFF1", alignItems: "center", justifyContent: "center", overflow: "hidden", marginBottom: 14 },
  avatarImg: { width: 96, height: 96 },
  name: { color: Colors.accent, fontSize: 19, fontWeight: "800", textAlign: "center" },
  email: { color: "rgba(255,255,255,0.75)", fontSize: 13, marginTop: 4, textAlign: "center" },
  list: { flex: 1 },
  listContent: { paddingVertical: 10, paddingBottom: 24 },
  item: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 15 },
  itemOn: { backgroundColor: Colors.lightGrey },
  itemText: { flex: 1, marginLeft: 32, fontSize: 15, fontWeight: "600", color: ICON },
  itemTextOn: { color: Colors.primary, fontWeight: "800" },
  logout: { color: LOGOUT },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: 10 },
  link: { paddingHorizontal: 20, paddingVertical: 15 },
  linkText: { fontSize: 15, fontWeight: "600", color: ICON },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 24 },
  card: { backgroundColor: Colors.white, borderRadius: 12, padding: 20 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  cardTitle: { fontSize: 19, fontWeight: "800", color: Colors.textPrimary },
  group: { fontSize: 12, fontWeight: "800", color: Colors.textSecondary, marginTop: 6, marginBottom: 2, textTransform: "uppercase" },
  option: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: Colors.border },
  optionTop: { marginTop: 8, borderBottomWidth: 0 },
  optionText: { fontSize: 15, color: Colors.textPrimary },
  optionTextOn: { color: Colors.primary, fontWeight: "800" },
  about: { alignItems: "center", paddingVertical: 10 },
  aboutLogo: { width: 72, height: 72, marginBottom: 8 },
  aboutName: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary },
  aboutText: { fontSize: 13, color: Colors.textSecondary, marginTop: 3 },
});
