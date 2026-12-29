// The DIRECT RIDE page kit: the look of the passenger pages, shared by the driver and admin
// pages so every part of the app feels the same. A white header (menu or back, title, bell),
// a dark summary band with gold figures, outlined tabs, grey group titles, list rows,
// 46-high buttons, status pills and empty states.
import React from "react";
import { HeaderLogo } from "../BrandLogo";
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { StatusBar } from "../../ui/statusBar";
import { useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { HamburgerButton } from "../HamburgerButton";
import { NotificationBell } from "../NotificationBell";
import { PassengerBrandBar } from "../PassengerBrandBar";
import { useAuth } from "../../context/AuthContext";

export const GREY = "#7A868C";
export const LINE = "#ECEEEF";
export const SOFT = "#E0F0F4"; // light brand tint behind icons

// menu: the sidebar button; otherwise a back arrow. right: extra buttons before the bell.
// bandActions (passenger, driver and admin accounts): buttons on the right of the blue band, in
// place of the bell; `right` is then not repeated on the title row.
export function PageHeader({ title, menu = false, onBack, right = null, bell = true, bandActions = null, testID }) {
  const navigation = useNavigation();
  const { user } = useAuth() || {};
  // Drivers and administrators: the blue band of the passenger pages (menu, logo, "Welcome back",
  // bell), then the page's name on a white row, with a back arrow on pages opened from another page.
  if (user?.role === "driver" || user?.role === "admin") {
    return (
      <>
        <PassengerBrandBar testID={testID} actions={bandActions} />
        <View style={k.subHeader}>
          {menu ? null : (
            <TouchableOpacity onPress={onBack || (() => navigation.goBack())} style={k.back} accessibilityRole="button" accessibilityLabel="Back" testID="page-back">
              <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
            </TouchableOpacity>
          )}
          <Text style={[k.title, menu && k.titleAlone]} numberOfLines={1}>{title}</Text>
          {bandActions ? null : right}
        </View>
      </>
    );
  }
  return (
    <>
      <StatusBar style="dark" backgroundColor={Colors.white} />
      <SafeAreaView edges={["top"]} style={k.header} testID={testID}>
        {menu ? (
          <HamburgerButton />
        ) : (
          <TouchableOpacity onPress={onBack || (() => navigation.goBack())} style={k.back} accessibilityRole="button" accessibilityLabel="Back" testID="page-back">
            <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
          </TouchableOpacity>
        )}
        <HeaderLogo size={30} style={k.logo} />
        <Text style={k.title} numberOfLines={1}>{title}</Text>
        {right}
        {bell ? <NotificationBell /> : null}
      </SafeAreaView>
    </>
  );
}

// items: [{ value, label }]
export function SummaryBand({ items, style }) {
  return (
    <View style={[k.summary, style]}>
      {items.filter(Boolean).map((it) => (
        <View key={it.label} style={k.stat}>
          <Text style={k.statValue} numberOfLines={1} keepColor>{it.value}</Text>
          <Text style={k.statLabel} numberOfLines={1} keepColor>{it.label}</Text>
        </View>
      ))}
    </View>
  );
}

// tabs: [[key, label, count?]]
export function Tabs({ tabs, value, onChange, style }) {
  return (
    <View style={[k.tabs, style]}>
      {tabs.map(([key, label, count]) => {
        const on = value === key;
        return (
          <TouchableOpacity key={key} onPress={() => onChange(key)} style={[k.tab, on && k.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }} testID={`tab-${key}`}>
            <Text style={[k.tabText, on && k.tabTextOn]} numberOfLines={1} keepColor>{label}{count != null ? ` (${count})` : ""}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function GroupTitle({ title, action, onAction }) {
  return (
    <View style={k.group}>
      <Text style={k.groupText}>{title}</Text>
      {action ? <TouchableOpacity onPress={onAction} accessibilityRole="button"><Text style={k.groupAction} keepColor>{action}</Text></TouchableOpacity> : null}
    </View>
  );
}

export function Row({ icon, iconColor = Colors.primary, iconBg = SOFT, title, sub, right, onPress, chevron = !!onPress, testID, children }) {
  const Box = onPress ? TouchableOpacity : View;
  return (
    <Box onPress={onPress} style={k.row} accessibilityRole={onPress ? "button" : undefined} testID={testID}>
      {icon ? <View style={[k.icon, { backgroundColor: iconBg }]}><MaterialCommunityIcons name={icon} size={20} color={iconColor} /></View> : null}
      <View style={k.flex}>
        {title ? <Text style={k.rowTitle} numberOfLines={2}>{title}</Text> : null}
        {sub ? <Text style={k.rowSub} numberOfLines={2}>{sub}</Text> : null}
        {children}
      </View>
      {right}
      {chevron ? <MaterialCommunityIcons name="chevron-right" size={22} color={GREY} /> : null}
    </Box>
  );
}

// tone: primary | accent | danger | outline
export function Button({ title, onPress, loading, disabled, tone = "primary", icon, style, testID }) {
  const bg = { primary: Colors.primary, accent: Colors.accent, danger: Colors.danger, outline: Colors.white }[tone];
  const fg = tone === "outline" ? Colors.primary : tone === "accent" ? Colors.primaryDark : Colors.white;
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled || loading} style={[k.btn, { backgroundColor: bg }, tone === "outline" && k.btnOutline, (disabled || loading) && k.btnSoft, style]} accessibilityRole="button" testID={testID}>
      {loading ? <ActivityIndicator color={fg} /> : (
        <>
          {icon ? <MaterialCommunityIcons name={icon} size={19} color={fg} /> : null}
          <Text style={[k.btnText, { color: fg }]} numberOfLines={1} keepColor>{title}</Text>
        </>
      )}
    </TouchableOpacity>
  );
}

export function Pill({ label, color = Colors.primary, soft = SOFT, style }) {
  return <View style={[k.pill, { backgroundColor: soft }, style]}><Text style={[k.pillText, { color }]} keepColor>{label}</Text></View>;
}

export function Empty({ icon, title, sub, children }) {
  return (
    <View style={k.empty}>
      <View style={k.emptyIcon}><MaterialCommunityIcons name={icon} size={38} color={Colors.primary} /></View>
      <Text style={k.emptyTitle}>{title}</Text>
      {sub ? <Text style={k.emptySub}>{sub}</Text> : null}
      {children}
    </View>
  );
}

// Ride / trip status colours, the same everywhere.
export const STATUS_TONE = {
  requested: { color: "#B45309", soft: "#FEF3C7" },
  pending: { color: "#B45309", soft: "#FEF3C7" },
  time_proposed: { color: "#B45309", soft: "#FEF3C7" },
  assigned: { color: Colors.primary, soft: SOFT },
  accepted: { color: Colors.primary, soft: SOFT },
  arrived: { color: Colors.primary, soft: SOFT },
  picked_up: { color: "#15803D", soft: "#DCFCE7" },
  in_progress: { color: "#15803D", soft: "#DCFCE7" },
  completed: { color: "#15803D", soft: "#DCFCE7" },
  paid: { color: "#15803D", soft: "#DCFCE7" },
  cancelled: { color: "#B91C1C", soft: "#FEE2E2" },
  rejected: { color: "#B91C1C", soft: "#FEE2E2" },
};
export const statusLabel = (s) => String(s || "").replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
export function StatusPill({ status, style }) {
  const tone = STATUS_TONE[status] || { color: GREY, soft: "#EEF1F2" };
  return <Pill label={statusLabel(status)} color={tone.color} soft={tone.soft} style={style} />;
}

export const kit = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.white },
  card: { backgroundColor: Colors.white, borderRadius: 10, borderWidth: 1, borderColor: LINE, padding: 14 },
  padded: { paddingHorizontal: 16, paddingVertical: 12 },
});

const k = StyleSheet.create({
  logo: { marginRight: 10 },
  flex: { flex: 1, minWidth: 0 },
  header: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.white, paddingHorizontal: 12, minHeight: 50, elevation: 3, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, zIndex: 2 },
  back: { width: 44, height: 50, justifyContent: "center", paddingLeft: 4 },
  subHeader: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.white, paddingHorizontal: 12, minHeight: 50, borderBottomWidth: 1, borderBottomColor: LINE },
  titleAlone: { marginLeft: 6 },
  title: { flex: 1, fontSize: 18, fontWeight: "600", color: Colors.textPrimary, marginLeft: 4 },
  summary: { flexDirection: "row", backgroundColor: Colors.primaryDark, paddingVertical: 10, paddingHorizontal: 8 },
  stat: { flex: 1, alignItems: "center", paddingHorizontal: 2 },
  statValue: { fontSize: 18, fontWeight: "900", color: Colors.accent },
  statLabel: { fontSize: 12, color: "#C9DCE2", marginTop: 2 },
  tabs: { flexDirection: "row", gap: 4, padding: 4, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#E6E8E9" },
  tab: { flex: 1, height: 40, borderRadius: 4, borderWidth: 1, borderColor: Colors.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  tabOn: { backgroundColor: Colors.primary },
  tabText: { fontSize: 14, color: Colors.primary },
  tabTextOn: { color: Colors.white, fontWeight: "700" },
  group: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#E4E4E4", paddingHorizontal: 20, paddingVertical: 10 },
  groupText: { fontSize: 13, fontWeight: "800", color: "#4B575D", textTransform: "uppercase", letterSpacing: 0.4 },
  groupAction: { fontSize: 13, fontWeight: "800", color: Colors.primary },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56, paddingHorizontal: 20, paddingVertical: 8, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: LINE },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: 15.5, color: Colors.textPrimary, fontWeight: "600" },
  rowSub: { fontSize: 12.5, color: GREY, marginTop: 2 },
  btn: { height: 46, borderRadius: 4, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 14 },
  btnOutline: { borderWidth: 1.5, borderColor: Colors.primary },
  btnSoft: { opacity: 0.6 },
  btnText: { fontSize: 15, fontWeight: "800", letterSpacing: 0.4 },
  pill: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 9 },
  pillText: { fontSize: 11.5, fontWeight: "800" },
  empty: { alignItems: "center", paddingTop: 40, paddingHorizontal: 30, paddingBottom: 20 },
  emptyIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: SOFT, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, marginTop: 18, textAlign: "center" },
  emptySub: { fontSize: 14, color: GREY, marginTop: 6, textAlign: "center", lineHeight: 20 },
});
