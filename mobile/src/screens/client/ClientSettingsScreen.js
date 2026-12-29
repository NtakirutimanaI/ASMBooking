// Settings for passengers and drivers (Settings in the sidebar; passengers also reach it from
// "Add place" on Home). Passengers: favourite places, privacy, password. Drivers: password
// (Security & support is its own sidebar item). Everyone: language, dark mode and the legal
// pages for their role.
import React, { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Switch, Alert } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { StatusBar } from "../../ui/statusBar";
import MaterialCommunityIcons from "../../ui/icons";
import { NotificationBell } from "../../components/NotificationBell";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../components/LanguageContext";
import { PlacePicker } from "../../components/PlacePicker";
import { PolicyViewer, usePublishedPolicies } from "../../components/policies/PolicyUI";
import { updateProfile } from "../../services/api";
import { ChangePassword } from "../../components/account/ChangePassword";
import { AppPreferences } from "../../components/AppPreferences";
import { PassengerBrandBar, usePassengerBrand } from "../../components/PassengerBrandBar";

const GREY = "#7A868C";
const FAVORITES = [
  { key: "home", add: "Add home address", label: "Home address", icon: "home" },
  { key: "work", add: "Add work address", label: "Work address", icon: "office-building" },
  { key: "school", add: "Add school address", label: "School address", icon: "school" },
];

export function ClientSettingsScreen({ navigation }) {
  const { user, setUser, logout } = useAuth();
  const { t } = useLanguage();
  const brand = usePassengerBrand();
  const [editing, setEditing] = useState(""); // favourite being chosen: home | work | school
  const [open, setOpen] = useState(""); // "password"
  const [busy, setBusy] = useState("");
  const [policy, setPolicy] = useState(null);
  const isDriver = user?.role === "driver";
  const policies = usePublishedPolicies(isDriver ? "driver" : "passenger");
  const favorites = user?.favoritePlaces || {};


  const save = async (key, patch) => {
    setBusy(key);
    try {
      const res = await updateProfile(patch);
      setUser(res.data);
    } catch (e) {
      Alert.alert(t("Settings"), e.message || t("Could not save. Try again."));
    } finally { setBusy(""); }
  };

  const setFavorite = (kind, place) => { setEditing(""); save(kind, { favoritePlaces: { [kind]: place } }); };
  const favoriteMenu = (f) => {
    if (!favorites[f.key]) { setEditing(f.key); return; }
    Alert.alert(t(f.label), favorites[f.key].address, [
      { text: t("Cancel"), style: "cancel" },
      { text: t("Remove"), style: "destructive", onPress: () => save(f.key, { favoritePlaces: { [f.key]: null } }) },
      { text: t("Change"), onPress: () => setEditing(f.key) },
    ]);
  };

  const showPolicy = (type) => {
    const p = policies.policies.find((x) => x.type === type) || (type === "terms" ? policies.policies.find((x) => x.type === "rules") : null);
    if (p) setPolicy(p); else navigation.navigate("Policies");
  };

  const toggle = (key) => setOpen((v) => (v === key ? "" : key));

  return (
    <View style={styles.page}>
      <StatusBar style="dark" backgroundColor={Colors.white} />
      <PassengerBrandBar />
      <SafeAreaView edges={brand ? [] : ["top"]} style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel={t("Back")} testID="settings-back">
          <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.title, { flex: 1 }]}>{t("Settings")}</Text>
        {brand ? null : <NotificationBell />}
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {!isDriver ? (
          <>
            <Group title="Favorite places" />
            {FAVORITES.map((f) => {
              const place = favorites[f.key];
              return (
                <Row key={f.key} icon={f.icon} onPress={() => favoriteMenu(f)} busy={busy === f.key} testID={`settings-fav-${f.key}`}
                  label={place ? t(f.label) : t(f.add)} sub={place?.address} />
              );
            })}
          </>
        ) : null}

        <Group title={isDriver ? "Security" : "Security and Privacy"} />
        {!isDriver ? (
          <Row label={t("Allow drivers to call me")} sub={t("Drivers on your trips can see your phone number.")} chevron={false}
            right={<Switch value={user?.allowDriverCalls !== false} disabled={busy === "calls"} onValueChange={(v) => save("calls", { allowDriverCalls: v })} trackColor={{ true: Colors.primary }} testID="settings-calls" />} />
        ) : null}
        <Row label={user?.hasPassword === false ? t("Set a password") : t("Edit password")} onPress={() => toggle("password")} chevron={open === "password" ? "chevron-up" : "chevron-right"} testID="settings-password" />
        {open === "password" ? <View style={styles.panel}><ChangePassword user={user} setUser={setUser} done={() => setOpen("")} /></View> : null}

        <AppPreferences />

        <Group title="Legal" />
        <Row label={t("Terms and conditions")} onPress={() => showPolicy("terms")} testID="settings-terms" />
        <Row label={t("Privacy policy")} onPress={() => showPolicy("privacy")} testID="settings-privacy" />

      </ScrollView>

      <PlacePicker
        visible={!!editing}
        title={t(FAVORITES.find((f) => f.key === editing)?.add || "Add place")}
        start={favorites[editing] || null}
        onClose={() => setEditing("")}
        onPick={(place) => setFavorite(editing, place)}
      />
      <PolicyViewer policy={policy} onClose={() => setPolicy(null)} />
    </View>
  );
}

function Group({ title }) {
  const { t } = useLanguage();
  return <View style={styles.group}><Text style={styles.groupText}>{t(title)}</Text></View>;
}

function Row({ icon, label, sub, onPress, right, chevron = "chevron-right", busy, testID }) {
  const body = (
    <>
      {icon ? <MaterialCommunityIcons name={icon} size={22} color={GREY} style={styles.rowIcon} /> : null}
      <View style={styles.flex}>
        <Text style={styles.rowLabel} numberOfLines={1}>{label}</Text>
        {sub ? <Text style={styles.rowSub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {busy ? <Text style={styles.rowSub}>…</Text> : right || (chevron ? <MaterialCommunityIcons name={chevron} size={20} color={GREY} /> : null)}
    </>
  );
  if (!onPress) return <View style={styles.row} testID={testID}>{body}</View>;
  return <TouchableOpacity style={styles.row} onPress={onPress} accessibilityRole="button" testID={testID}>{body}</TouchableOpacity>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.white },
  header: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.white, paddingHorizontal: 16, elevation: 3, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, zIndex: 2 },
  back: { width: 48, height: 50, justifyContent: "center" },
  title: { fontSize: 18, fontWeight: "600", color: Colors.textPrimary },
  scroll: { paddingBottom: 40 },
  flex: { flex: 1, minWidth: 0 },
  group: { backgroundColor: "#E4E4E4", paddingHorizontal: 20, paddingVertical: 10 },
  groupText: { fontSize: 15, color: GREY },
  row: { flexDirection: "row", alignItems: "center", minHeight: 52, paddingHorizontal: 20, paddingVertical: 8, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#ECEEEF" },
  rowIcon: { marginRight: 28 },
  rowLabel: { fontSize: 15.5, color: Colors.textPrimary },
  rowSub: { fontSize: 12, color: GREY, marginTop: 2 },
  panel: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: "#FAFAFA" },
});
