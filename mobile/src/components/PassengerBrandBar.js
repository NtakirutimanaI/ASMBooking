// The top band of passenger and driver accounts, the same on every page as on Home: menu, the logo in a white circle
// with an orange ring, "Welcome back," and the account owner's first name, and the bell.
// `title` (optional) adds the page's name under it, with a back arrow when `onBack` is given.
import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "../ui/native";
import { SafeAreaView } from "../ui/safeArea";
import { StatusBar } from "../ui/statusBar";
import MaterialCommunityIcons from "../ui/icons";
import { Colors } from "../theme/colors";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "./LanguageContext";
import { HeaderLogo } from "./BrandLogo";
import { MapLines } from "./BrandBackdrop";
import { HamburgerButton } from "./HamburgerButton";
import { NotificationBell } from "./NotificationBell";

// Accounts whose pages show the band: passengers, drivers and administrators.
export const BRANDED_ROLES = ["passenger", "driver", "admin"];

// True on an account whose pages show the band.
export function usePassengerBrand() {
  const { user } = useAuth() || {};
  return BRANDED_ROLES.includes(user?.role);
}

// actions: buttons on the right of the band in place of the bell (administrators: messages and bell).
export function PassengerBrandBar({ title, onBack, right = null, actions = null, testID }) {
  const { user } = useAuth() || {};
  const { t } = useLanguage();
  if (!BRANDED_ROLES.includes(user?.role)) return null;
  const firstName = String(user?.name || "").trim().split(" ")[0];
  return (
    <SafeAreaView edges={["top"]} style={s.header} testID={testID}>
      <StatusBar style="light" backgroundColor={Colors.primaryDark} />
      <MapLines opacity={0.08} />
      <View style={s.topRow}>
        <HamburgerButton color={Colors.white} size={30} style={s.iconBtn} />
        <View style={s.brandCenter}>
          <View style={s.logoCircle} keepColor><HeaderLogo size={30} style={s.flatLogo} /></View>
          <View style={s.hello}>
            <Text style={s.helloSmall} keepColor numberOfLines={1}>{t("Welcome back,")}</Text>
            <Text style={s.helloName} keepColor numberOfLines={1}>{firstName}</Text>
          </View>
        </View>
        {actions || <NotificationBell color={Colors.white} size={27} />}
      </View>
      {title ? (
        <View style={s.titleRow}>
          {onBack ? (
            <TouchableOpacity onPress={onBack} style={s.back} accessibilityRole="button" accessibilityLabel={t("Back")} testID="brand-back">
              <MaterialCommunityIcons name="arrow-left" size={24} color={Colors.white} />
            </TouchableOpacity>
          ) : null}
          <Text style={s.title} keepColor numberOfLines={1}>{t(title)}</Text>
          {right}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

// For React Navigation's `header` option on passenger and driver pages.
export function passengerNavHeader({ navigation, options, route, back }) {
  const title = options?.title ?? route?.name;
  return <PassengerBrandBar title={title} onBack={back ? () => navigation.goBack() : undefined} />;
}

const s = StyleSheet.create({
  header: { backgroundColor: Colors.primaryDark, paddingHorizontal: 16, overflow: "hidden" },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 10, paddingBottom: 14 },
  iconBtn: { padding: 4 },
  brandCenter: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", minWidth: 0 },
  logoCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#FFFFFF", borderWidth: 2.5, borderColor: Colors.accent, alignItems: "center", justifyContent: "center", elevation: 3, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  flatLogo: { borderRadius: 0 },
  hello: { flexShrink: 1, marginLeft: 10 },
  helloSmall: { color: "rgba(255,255,255,0.7)", fontSize: 12.5 },
  helloName: { color: Colors.accent, fontSize: 18, fontWeight: "800" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 12 },
  back: { padding: 2 },
  title: { flex: 1, color: Colors.white, fontSize: 19, fontWeight: "800" },
});
