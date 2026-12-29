// "Setup Required": what a driver sees the first time the driver app opens for that account on
// this phone (a new driver, or an account an admin has just made a driver). It explains the
// permissions the driver app uses and asks for them with one button:
//   - Location: matching with passengers and showing the car during trips. "While using the app"
//     is asked here; after setup the Background Location notice (over the driver home) asks for
//     "Allow all the time", used while online or on a trip (services/backgroundLocation.js,
//     installed app only: Expo Go cannot run background location on Android).
//   - Notifications: new ride requests and updates (the phone asks on Android 13 and later).
//   - Display over apps (optional, Android): opens this app's "Display over other apps" page and,
//     back from it, asks the driver whether it is on (Android gives apps no way to read it
//     without native code). Phones without the page (Android Go) are told and continue. The app
//     does not show anything over other apps yet; the text says so.
//   - Battery optimization (optional, Android): opens the phone's battery settings so the phone
//     is less likely to stop the app while the driver is online. The app cannot read this
//     setting back, so the card shows "Opened" once the settings page was shown.
// Grant Permissions shows the phone's own questions over the screen (notifications, then
// location), then the app's own windows for Display over other apps and Battery
// optimization (Skip / Open Settings). After the last window the app goes on to the driver home
// (the permissions page is not shown again, whatever was allowed); "Continue anyway" skips it all.
// The sidebar's "App permissions" link opens it again.
import React, { useCallback, useEffect, useState } from "react";
import { Alert, AppState, Image, Linking, Modal, PermissionsAndroid, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, ActivityIndicator } from "../ui/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { SafeAreaView } from "../ui/safeArea";
import MaterialCommunityIcons from "../ui/icons";
import { Colors } from "../theme/colors";
import { useAuth } from "../context/AuthContext";
import * as IntentLauncher from "expo-intent-launcher";
import Constants from "expo-constants";
import { backgroundPermission, requestBackgroundLocation, isBackgroundSupported } from "../services/backgroundLocation";
import { refreshBackgroundLocation } from "../services/driverLocation";

const doneKey = (uid) => `directride:driverSetup:${uid}`;
const disclosedKey = (uid) => `directride:driverLocationNotice:${uid}`;
// Display over other apps: "on" (the driver said it is on, or Android before 6 where it always
// is) or "skipped". Android gives apps no way to read this setting without native code, so
// after Settings the driver is asked whether it is on.
const overlayKey = (uid) => `directride:driverOverlay:${uid}`;

// The sidebar's "App permissions" link opens this screen again at any time.
const openers = new Set();
export function openDriverSetup() { openers.forEach((fn) => fn()); }
const TINT = "#FBF1D6"; // the app yellow, very light, behind each icon
const needsNotificationAsk = Platform.OS === "android" && Number(Platform.Version) >= 33;

async function locationAllowed() {
  try { return (await Location.getForegroundPermissionsAsync()).status === "granted"; } catch { return false; }
}
async function notificationsAllowed() {
  if (!needsNotificationAsk) return true; // older Android: allowed by default
  try { return await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS); } catch { return false; }
}
// This app's own "Display over other apps" page (Expo Go: Expo Go's page, the app running the
// code). Resolves when the driver comes back. "granted": Android before 6, always allowed;
// "returned": back from the page; "unsupported": the phone has no such page (e.g. Android Go).
const APP_PACKAGE = Constants.executionEnvironment === "storeClient" ? "host.exp.exponent" : Constants.expoConfig?.android?.package || "";
async function openOverlaySettings() {
  if (Platform.OS !== "android") return "unsupported";
  if (Number(Platform.Version) < 23) return "granted";
  const action = "android.settings.action.MANAGE_OVERLAY_PERMISSION";
  try { await IntentLauncher.startActivityAsync(action, APP_PACKAGE ? { data: `package:${APP_PACKAGE}` } : {}); return "returned"; } catch { /* try the list of apps */ }
  try { await IntentLauncher.startActivityAsync(action); return "returned"; } catch { return "unsupported"; }
}
async function openBatterySettings() {
  try { await Linking.sendIntent("android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS"); return true; } catch { /* not on every phone */ }
  try { await Linking.openSettings(); return true; } catch { return false; }
}

const ITEMS = [
  { key: "location", icon: "map-marker", title: "Location", text: "Needed to match you with passengers and to show your car to them during a trip. With \"Allow all the time\", also while the app is in the background and you are online or on a trip." },
  { key: "notifications", icon: "bell-ring", title: "Notifications", text: "So you hear about new ride requests and important updates straight away." },
  { key: "overlay", icon: "layers", title: "Display over apps (Optional)", text: "For showing incoming ride requests on top of other apps. The app does not use this yet: ride requests come as notifications and on the Home screen. (May not be supported on all phones.)", android: true },
  { key: "battery", icon: "battery-charging", title: "Ignore battery optimization (Optional)", text: "Opens your phone's battery settings, so the phone is less likely to close the app while you are online and waiting for trips.", android: true },
];

export function DriverSetup() {
  const { user } = useAuth();
  const uid = String(user?._id || user?.id || "");
  const [visible, setVisible] = useState(false);
  const [state, setState] = useState({ location: false, notifications: false, overlay: false, battery: false });
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false); // Grant Permissions was pressed
  const [disclose, setDisclose] = useState(false); // the location notice over the driver home
  const [leaving, setLeaving] = useState(false); // the short logo screen before the driver app
  const [step, setStep] = useState(null); // the app's own window after the phone's questions: "overlay", then "battery"
  const [overlayPhase, setOverlayPhase] = useState(null); // null | "returned" (is it on?) | "unsupported" | "opening"

  const refresh = useCallback(async () => {
    const [location, notifications, overlay] = await Promise.all([locationAllowed(), notificationsAllowed(), AsyncStorage.getItem(overlayKey(uid)).catch(() => null)]);
    setState((s) => ({ ...s, location, notifications, overlay: overlay === "on" }));
    return location && notifications;
  }, [uid]);

  const finish = useCallback(async () => {
    await AsyncStorage.setItem(doneKey(uid), new Date().toISOString()).catch(() => {});
    setStep(null);
    setAsked(false);
    // A white page with the logo and a turning circle, then the driver app.
    setLeaving(true);
    setTimeout(async () => {
      setLeaving(false); setVisible(false);
      // Then, over the driver home, the Background Location notice: each time the setup ends,
      // unless location "all the time" is already allowed.
      if (!(await backgroundPermission()).granted) setDisclose(true);
    }, 1500);
  }, [uid]);

  useEffect(() => {
    if (!uid || user?.role !== "driver" || Platform.OS === "web") return undefined;
    let off = false;
    AsyncStorage.getItem(doneKey(uid)).then((done) => { if (!off && !done) { setVisible(true); refresh(); } }).catch(() => {});
    return () => { off = true; };
  }, [uid, user?.role, refresh]);

  useEffect(() => {
    const open = () => { setVisible(true); refresh(); };
    openers.add(open);
    return () => { openers.delete(open); };
  }, [refresh]);

  // Coming back from the phone's settings: show what is allowed now.
  useEffect(() => {
    if (!visible) return undefined;
    // Once Grant Permissions was pressed, the screen closes by itself when both are allowed.
    // (Not while one of the step windows is still to come.)
    const sub = AppState.addEventListener("change", async (s) => { if (s === "active" && (await refresh()) && asked && !step) finish(); });
    return () => sub.remove();
  }, [visible, refresh, asked, step, finish]);

  const grant = async () => {
    setBusy(true);
    try {
      // The phone's own questions, over this screen: notifications first, then location.
      if (needsNotificationAsk && !(await notificationsAllowed())) {
        try { await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS); } catch { /* ignore */ }
      }
      if (!(await locationAllowed())) {
        try { await Location.requestForegroundPermissionsAsync(); } catch { /* the app asks again later */ }
      }
      setAsked(true);
      await refresh();
      // Then the two optional phone settings, each in a small window (Android only).
      if (Platform.OS === "android") setStep("overlay");
      else await complete();
    } finally {
      setBusy(false);
    }
  };

  // After the last step the driver goes on to the app (the logo screen, then the driver home),
  // allowed or not: the permissions page is not shown again. What is still off can be allowed
  // later from the sidebar's "App permissions".
  const complete = async () => { setStep(null); setOverlayPhase(null); await refresh(); await finish(); };
  // From the setup page (Grant Permissions) the windows follow each other; opened alone from a
  // card ("Open setting"), a window just closes at the end.
  const [single, setSingle] = useState(false);
  const nextStep = (from) => {
    setOverlayPhase(null);
    if (single) { setSingle(false); setStep(null); refresh(); return; }
    if (from === "overlay") setStep("battery"); else complete();
  };
  const overlayAnswer = async (value) => {
    await AsyncStorage.setItem(overlayKey(uid), value).catch(() => {});
    if (value === "on") setState((st) => ({ ...st, overlay: true }));
    nextStep("overlay");
  };
  const stepOpen = async (key) => {
    if (key === "overlay") {
      setOverlayPhase("opening");
      const r = await openOverlaySettings();
      if (r === "granted") return overlayAnswer("on");
      setOverlayPhase(r); // "returned": ask whether it is on now; "unsupported": say so
      return undefined;
    }
    if (await openBatterySettings()) setState((st) => ({ ...st, battery: true }));
    nextStep(key); // the next window is waiting when the driver comes back from the settings
    return undefined;
  };

  const openOne = async (key) => {
    if (key === "battery") { if (await openBatterySettings()) setState((s) => ({ ...s, battery: true })); return; }
    if (key === "overlay") { setSingle(true); setOverlayPhase(null); setStep("overlay"); return; }
    Linking.openSettings().catch(() => {});
  };

  // Background Location notice. AGREE starts the phone's real permission steps (while using the
  // app, then "Allow all the time"); the result is read back from the phone, never assumed.
  const settingsAlert = (title, message) => Alert.alert(title, message, [
    { text: "Not now", style: "cancel" },
    { text: "Open settings", onPress: () => Linking.openSettings().catch(() => {}) },
  ]);
  const answerNotice = async (agree) => {
    setDisclose(false);
    await AsyncStorage.setItem(disclosedKey(uid), agree ? "agreed" : "denied").catch(() => {});
    if (!agree) return; // DENY: the app keeps sharing the location while it is open
    let result;
    try { result = await requestBackgroundLocation(); } catch { result = "background-denied"; }
    if (result === "granted") { refreshBackgroundLocation(); return; }
    if (result === "unsupported") {
      Alert.alert("Background location", isBackgroundSupported()
        ? "This phone does not allow background location for the app. Your location is shared while the app is open."
        : "Background location works in the installed DIRECT RIDE app. In this test app (Expo Go) your location is shared while the app is open.");
      return;
    }
    if (result === "foreground-blocked") return settingsAlert("Location is off", "Allow location for DIRECT RIDE in your phone settings to go online and receive trips.");
    if (result === "background-blocked" || result === "background-denied") {
      return settingsAlert("Allow all the time", "To share your location while the app is in the background, open Settings > Permissions > Location and choose \"Allow all the time\".");
    }
    return undefined; // "while using the app" was refused: the app asks again next time
  };

  // Back from the phone's settings: if "Allow all the time" is on now, start the background
  // sharing (only while online or on a trip; services/backgroundLocation.js decides).
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") refreshBackgroundLocation(); });
    return () => sub.remove();
  }, []);

  if (disclose) {
    // Over the driver home (map, menu, zoom and GO ONLINE stay visible behind it).
    return (
      <Modal visible transparent animationType="fade" onRequestClose={() => answerNotice(false)} statusBarTranslucent>
        <View style={s.bgDim} keepColor="always" testID="driver-location-notice">
          <View style={s.bgCard} keepColor="always">
            <MaterialCommunityIcons name="map-marker" size={74} color={BG_BLUE} keepColor="always" />
            <Text style={s.bgTitle} keepColor="always">Background Location</Text>
            <Text style={s.bgText} keepColor="always">DIRECT RIDE collects location data to enable tracking of your vehicle and matching you with nearby ride requests even when the app is closed or not in use.</Text>
            <View style={s.bgRow}>
              <TouchableOpacity onPress={() => answerNotice(false)} style={s.bgDeny} accessibilityRole="button" testID="driver-location-deny"><Text style={s.bgDenyText} keepColor="always">DENY</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => answerNotice(true)} style={s.bgAgree} keepColor="always" accessibilityRole="button" testID="driver-location-agree"><Text style={s.bgAgreeText} keepColor="always">AGREE</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    );
  }
  if (!visible) return null;
  if (leaving) {
    return (
      <Modal visible animationType="fade" onRequestClose={() => {}} statusBarTranslucent>
        <View style={s.leave} keepColor testID="driver-setup-loading" accessibilityRole="progressbar" accessibilityLabel="Loading">
          <View style={s.leaveTile}><Image source={require("../../assets/direct_ride.png")} style={s.leaveLogo} resizeMode="contain" /></View>
          <ActivityIndicator size="large" color="#3B82C4" style={s.leaveSpin} />
        </View>
      </Modal>
    );
  }
  const items = ITEMS.filter((i) => !i.android || Platform.OS === "android");
  return (
    <Modal visible animationType="fade" onRequestClose={() => {}} statusBarTranslucent>
      <View style={s.page} testID="driver-setup">
        <SafeAreaView edges={["top"]} style={s.header}>
          <Text style={s.headerTitle}>Setup Required</Text>
        </SafeAreaView>
        <ScrollView style={s.flex} contentContainerStyle={s.content}>
          <Text style={s.heading}>We need a few permissions to get you on the road.</Text>
          <Text style={s.lead}>To receive ride requests and share your position during trips, please allow the following.</Text>
          {items.map((it) => {
            const ok = state[it.key];
            return (
              <View key={it.key} style={s.card} testID={`driver-setup-${it.key}`}>
                <View style={s.iconWrap}><MaterialCommunityIcons name={it.icon} size={26} color={Colors.accentDark} keepColor /></View>
                <View style={s.flex}>
                  <Text style={s.cardTitle}>{it.title}</Text>
                  <Text style={s.cardText}>{it.text}</Text>
                  {ok ? (
                    <View style={s.okRow}><MaterialCommunityIcons name="check-circle" size={16} color="#15803D" keepColor /><Text style={s.okText} keepColor>{it.key === "battery" || it.key === "overlay" ? "Opened" : "Allowed"}</Text></View>
                  ) : it.key === "battery" || it.key === "overlay" ? (
                    <TouchableOpacity onPress={() => openOne(it.key)} style={s.linkBtn} accessibilityRole="button" testID={`driver-setup-open-${it.key}`}><Text style={s.linkText}>{it.key === "battery" ? "Open battery settings" : "Open setting"}</Text></TouchableOpacity>
                  ) : null}
                </View>
              </View>
            );
          })}
        </ScrollView>
        <SafeAreaView edges={["bottom"]} style={s.footer}>
          {asked && !(state.location && state.notifications) ? (
            <View style={s.missing} testID="driver-setup-missing">
              <Text style={s.missingText}>Some permissions were not allowed. You can allow them in the phone settings.</Text>
              <TouchableOpacity onPress={() => Linking.openSettings().catch(() => {})} accessibilityRole="button" testID="driver-setup-settings"><Text style={s.linkText}>Open settings</Text></TouchableOpacity>
            </View>
          ) : null}
          <TouchableOpacity onPress={grant} disabled={busy} style={[s.button, busy && s.buttonBusy]} accessibilityRole="button" testID="driver-setup-grant">
            {busy ? <ActivityIndicator color={Colors.primaryDark} /> : <Text style={s.buttonText} keepColor>Grant Permissions</Text>}
          </TouchableOpacity>
          <TouchableOpacity onPress={finish} style={s.skip} accessibilityRole="button" testID="driver-setup-continue">
            <Text style={s.skipText}>Continue anyway</Text>
          </TouchableOpacity>
        </SafeAreaView>
        {/* The app's own windows after the phone's questions, over this page, in the middle. */}
        {step ? (
          <View style={s.stepsRoot} pointerEvents="box-none">
          <View style={s.dim} keepColor="always" testID={`driver-setup-step-${step}`}>
            <View style={s.dialog} keepColor="always">
              <View style={s.dialogIcon} keepColor="always">
                <MaterialCommunityIcons name={step === "overlay" ? "layers" : "battery-charging"} size={34} color="#111111" keepColor="always" />
              </View>
              <Text style={s.dialogTitle} keepColor="always">{step === "overlay" ? "Display Over Other Apps" : "Ignore Battery Optimization"}</Text>
              <View style={s.dialogPill} keepColor="always"><Text style={s.dialogPillText} keepColor="always">Optional</Text></View>
              {step === "overlay" && overlayPhase === "returned" ? (
                <Text style={s.dialogText} keepColor="always">{"Is 'Allow display over other apps' turned on for DIRECT RIDE now?\n\nAndroid does not let the app read this setting, so please tell us. You can open Settings again or tap 'Skip' to continue without it."}</Text>
              ) : step === "overlay" && overlayPhase === "unsupported" ? (
                <Text style={s.dialogText} keepColor="always">{"This phone does not offer the 'Display over other apps' setting (for example Android Go). You can continue without it: ride requests still come as notifications and on the Home screen."}</Text>
              ) : (
                <Text style={s.dialogText} keepColor="always">
                  {step === "overlay"
                    ? "Please enable 'Allow display over other apps' in the next screen. It will let DIRECT RIDE show incoming rides over other apps in a coming version; for now ride requests come as notifications.\n\nNote: If this feature is not supported on your phone (e.g. Android Go), you can tap 'Skip' to continue."
                    : "On the next screen, choose 'Don't optimize' or 'Unrestricted' for the app, so the phone is less likely to close it while you are online and waiting for trips.\n\nNote: these settings look different on each phone. Tap 'Skip' if you cannot find it."}
                </Text>
              )}
              <View style={s.dialogActions}>
                {step === "overlay" && overlayPhase === "unsupported" ? (
                  <TouchableOpacity onPress={() => overlayAnswer("skipped")} style={s.dialogBtn} keepColor="always" accessibilityRole="button" testID="driver-setup-step-continue"><Text style={s.dialogBtnText} keepColor="always">Continue</Text></TouchableOpacity>
                ) : step === "overlay" && overlayPhase === "returned" ? (
                  <>
                    <TouchableOpacity onPress={() => overlayAnswer("on")} style={s.dialogBtn} keepColor="always" accessibilityRole="button" testID="driver-setup-step-on"><Text style={s.dialogBtnText} keepColor="always">It's on</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => stepOpen("overlay")} style={s.dialogOutline} keepColor="always" accessibilityRole="button" testID="driver-setup-step-retry"><Text style={s.dialogOutlineText} keepColor="always">Open again</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => overlayAnswer("skipped")} style={s.dialogSkip} accessibilityRole="button" testID="driver-setup-step-skip"><Text style={s.dialogSkipText} keepColor="always">Skip</Text></TouchableOpacity>
                  </>
                ) : (
                  <>
                    <TouchableOpacity onPress={() => stepOpen(step)} disabled={overlayPhase === "opening"} style={[s.dialogBtn, overlayPhase === "opening" && s.buttonBusy]} keepColor="always" accessibilityRole="button" testID="driver-setup-step-open"><Text style={s.dialogBtnText} keepColor="always">Open Settings</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => (step === "overlay" ? overlayAnswer("skipped") : nextStep(step))} style={s.dialogSkip} accessibilityRole="button" testID="driver-setup-step-skip"><Text style={s.dialogSkipText} keepColor="always">Skip</Text></TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const BG_BLUE = "#4A8BD0"; // the Background Location notice (pin and AGREE)
const s = StyleSheet.create({
  // Display over other apps / battery windows (as in the design: white card, dark overlay).
  dim: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  dialog: { width: "100%", maxWidth: 380, alignSelf: "center", alignItems: "center", backgroundColor: "#FFFFFF", borderRadius: 24, paddingHorizontal: 24, paddingTop: 28, paddingBottom: 18, elevation: 12, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
  dialogIcon: { width: 68, height: 68, borderRadius: 34, backgroundColor: Colors.accent, alignItems: "center", justifyContent: "center", marginBottom: 16 },
  dialogTitle: { fontSize: 21, fontWeight: "800", color: "#111111", lineHeight: 27, textAlign: "center" },
  dialogPill: { marginTop: 8, marginBottom: 14, backgroundColor: "#FFF1E6", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 3 },
  dialogPillText: { color: "#C2410C", fontSize: 12, fontWeight: "800", letterSpacing: 0.4 },
  dialogText: { fontSize: 14.5, color: "#4B4B4B", lineHeight: 22, textAlign: "center" },
  dialogActions: { alignSelf: "stretch", marginTop: 22, gap: 10 },
  dialogBtn: { alignSelf: "stretch", backgroundColor: Colors.accent, borderRadius: 12, height: 50, alignItems: "center", justifyContent: "center", elevation: 2, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  dialogBtnText: { color: "#111111", fontSize: 16, fontWeight: "800" },
  dialogOutline: { alignSelf: "stretch", borderRadius: 12, height: 48, borderWidth: 1.5, borderColor: "#111111", alignItems: "center", justifyContent: "center" },
  dialogOutlineText: { color: "#111111", fontSize: 15, fontWeight: "700" },
  dialogSkip: { alignSelf: "center", paddingVertical: 8, paddingHorizontal: 16 },
  dialogSkipText: { color: "#6E6E6E", fontSize: 15, fontWeight: "600" },
  // Background Location notice over the driver home.
  bgDim: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", paddingHorizontal: 50 },
  bgCard: { width: "100%", maxWidth: 400, backgroundColor: "#FFFFFF", borderRadius: 26, paddingHorizontal: 26, paddingTop: 32, paddingBottom: 30, alignItems: "center", elevation: 8 },
  bgTitle: { fontSize: 22, fontWeight: "800", color: "#000000", marginTop: 14, textAlign: "center" },
  bgText: { fontSize: 15.5, color: "#333333", lineHeight: 24, textAlign: "center", marginTop: 14 },
  bgRow: { alignSelf: "stretch", flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 18, marginTop: 30 },
  bgDeny: { paddingVertical: 10, paddingHorizontal: 12 },
  bgDenyText: { color: "#7A7A7A", fontSize: 16, letterSpacing: 0.5 },
  bgAgree: { backgroundColor: BG_BLUE, borderRadius: 10, height: 48, paddingHorizontal: 30, alignItems: "center", justifyContent: "center", elevation: 3 },
  bgAgreeText: { color: "#FFFFFF", fontSize: 16, letterSpacing: 0.5 },
  page: { flex: 1, backgroundColor: "#F8F9FA" },
  flex: { flex: 1 },
  // The permission windows: always in the middle of the screen (left, right, top and bottom).
  stepsRoot: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  header: { backgroundColor: "#EAF3F6", alignItems: "center", paddingTop: 8, paddingBottom: 14 },
  headerTitle: { fontSize: 22, fontWeight: "800", color: "#1F2A30" },
  content: { padding: 20, paddingBottom: 28, gap: 14 },
  heading: { fontSize: 26, fontWeight: "900", color: "#2F3A40", lineHeight: 32 },
  lead: { fontSize: 15, color: "#6B767C", lineHeight: 22, marginBottom: 8 },
  card: { flexDirection: "row", gap: 14, backgroundColor: Colors.white, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#ECEFF1", elevation: 2, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  iconWrap: { width: 52, height: 52, borderRadius: 26, backgroundColor: TINT, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 17, fontWeight: "800", color: "#1F2A30", marginBottom: 4 },
  cardText: { fontSize: 14, color: "#6B767C", lineHeight: 20 },
  okRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 8 },
  okText: { color: "#15803D", fontWeight: "800", fontSize: 13 },
  linkBtn: { marginTop: 8, alignSelf: "flex-start" },
  linkText: { color: Colors.primary, fontWeight: "800", fontSize: 13 },
  footer: { alignItems: "center", paddingTop: 12, paddingBottom: 14, backgroundColor: "#F8F9FA", borderTopWidth: 1, borderTopColor: "#ECEFF1" },
  button: { minWidth: 220, paddingHorizontal: 28, height: 50, borderRadius: 10, backgroundColor: Colors.accent, alignItems: "center", justifyContent: "center" },
  buttonBusy: { opacity: 0.7 },
  noticeCard: { alignItems: "center", paddingTop: 30 },
  noticeTitle: { fontSize: 22, fontWeight: "900", color: "#111", marginTop: 14, marginBottom: 12, textAlign: "center" },
  noticeText: { fontSize: 15.5, color: "#333", lineHeight: 23, textAlign: "center" },
  denyText: { color: "#7A868C", fontSize: 15, fontWeight: "600", letterSpacing: 0.4 },
  agreeBtn: { backgroundColor: Colors.primary, borderRadius: 10, paddingHorizontal: 28, height: 48, alignItems: "center", justifyContent: "center", elevation: 2 },
  agreeText: { color: Colors.white, fontSize: 15, fontWeight: "700", letterSpacing: 0.4 },
  leave: { flex: 1, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  leaveTile: { width: 126, height: 126, borderRadius: 26, backgroundColor: Colors.accent, alignItems: "center", justifyContent: "center", padding: 18, marginTop: 120 },
  leaveLogo: { width: "100%", height: "100%" },
  leaveSpin: { marginTop: 26, transform: [{ scale: 1.25 }] },
  skip: { marginTop: 14, paddingVertical: 4 },
  skipText: { color: "#6B767C", fontSize: 15, textDecorationLine: "underline" },
  missing: { alignItems: "center", gap: 4, paddingHorizontal: 20, marginBottom: 10 },
  missingText: { color: "#B45309", fontSize: 13, textAlign: "center" },
  buttonText: { color: Colors.primaryDark, fontSize: 16, fontWeight: "800" },
});
