// What a passenger sees on the home screen right after signing up (or the first time on this
// phone), in this order:
//   1. Location permission (the phone's own dialog),
//   2. Notification permission (the phone's own dialog, Android 13 and later),
//   3. "Save your way to pay" (MTN MoMo / Airtel Money number, Cash or Wallet) for quicker
//      payments. Shown until it is saved or "Never show this again" is ticked.
import React, { useEffect, useState } from "react";
import { Modal, PermissionsAndroid, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from "../ui/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { SafeAreaView } from "../ui/safeArea";
import MaterialCommunityIcons from "../ui/icons";
import { Colors } from "../theme/colors";
import { useAuth } from "../context/AuthContext";
import { updateProfile } from "../services/api";
import { PAYMENT_METHODS, networkProblem } from "../constants/payments";

const askedKey = (uid) => `directride:firstRun:${uid}`;
const neverKey = (uid) => `directride:payPrompt:never:${uid}`;
let promptedThisSession = false; // the payment prompt appears at most once per app start

// One location request at a time: the home screen and these prompts share it, so the phone
// shows its dialog only once.
let locationAsk = null;
export function requestLocationOnce() {
  if (!locationAsk) {
    locationAsk = Location.requestForegroundPermissionsAsync().finally(() => { setTimeout(() => { locationAsk = null; }, 500); });
  }
  return locationAsk;
}
async function askLocation() {
  try {
    const now = await Location.getForegroundPermissionsAsync();
    if (now.status === "undetermined" || (now.status !== "granted" && now.canAskAgain)) await requestLocationOnce();
  } catch { /* never block the app */ }
}

async function askNotifications() {
  if (Platform.OS !== "android" || Number(Platform.Version) < 33) return; // older Android: allowed by default
  try {
    const perm = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (!perm) return;
    if (!(await PermissionsAndroid.check(perm))) await PermissionsAndroid.request(perm);
  } catch { /* never block the app */ }
}

export function FirstRunPrompts() {
  const { user, setUser } = useAuth();
  const uid = String(user?._id || user?.id || "");
  const [showPay, setShowPay] = useState(false);

  useEffect(() => {
    if (!uid || user?.role !== "passenger") return undefined;
    let off = false;
    (async () => {
      // 1 and 2: the permission questions, once per account on this phone.
      if (Platform.OS !== "web" && !(await AsyncStorage.getItem(askedKey(uid)))) {
        await askLocation();
        if (off) return;
        await askNotifications();
        await AsyncStorage.setItem(askedKey(uid), new Date().toISOString());
      }
      // 3: saved way to pay.
      if (off || promptedThisSession || user?.paymentPrefs?.method) return;
      if (await AsyncStorage.getItem(neverKey(uid))) return;
      promptedThisSession = true;
      setShowPay(true);
    })();
    return () => { off = true; };
  }, [uid]);

  if (!showPay) return null;
  return (
    <PaymentPrompt
      user={user}
      onClose={async (never) => {
        setShowPay(false);
        if (never) await AsyncStorage.setItem(neverKey(uid), "1");
      }}
      onSaved={(u) => { setShowPay(false); if (u) setUser(u); }}
    />
  );
}

function PaymentPrompt({ user, onClose, onSaved }) {
  const [never, setNever] = useState(true);
  const [form, setForm] = useState(null); // shown after "Yes please"
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const m = PAYMENT_METHODS.find((x) => x.key === form?.method);

  const save = async () => {
    setError("");
    if (m?.mobile) {
      const p = networkProblem(form.method, form.phone);
      if (p) { setError(p); return; }
    }
    setBusy(true);
    try {
      const res = await updateProfile({ paymentPrefs: { method: form.method, phone: m?.mobile ? form.phone.trim() : "" } });
      onSaved(res.data);
    } catch (e) {
      setError(e.message || "Could not save. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible animationType="fade" onRequestClose={() => onClose(never)}>
      <SafeAreaView style={s.page} edges={["top", "bottom"]}>
        <TouchableOpacity style={s.close} onPress={() => onClose(never)} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} testID="pay-prompt-close">
          <MaterialCommunityIcons name="close" size={28} color="#1F2A30" />
        </TouchableOpacity>
        <View style={s.center}>
          <View style={s.card}>
            {!form ? (
              <>
                <View style={s.art}>
                  <MaterialCommunityIcons name="cellphone-check" size={120} color="#A8A8A8" keepColor />
                </View>
                <Text style={s.text}>DIRECT RIDE now lets you save your mobile money number (MTN MoMo or Airtel Money) for seamless payments. Would you like to add your payment details?</Text>
                <View style={s.footer}>
                  <Pressable style={s.never} onPress={() => setNever((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: never }} hitSlop={6}>
                    <MaterialCommunityIcons name={never ? "checkbox-marked" : "checkbox-blank-outline"} size={26} color={never ? Colors.primary : "#8A9499"} keepColor />
                    <Text style={s.neverText}>Never show this again</Text>
                  </Pressable>
                  <Text style={s.yes} onPress={() => setForm({ method: "mtn_momo", phone: user?.phone && !networkProblem("mtn_momo", user.phone) ? `0${String(user.phone).replace(/\D/g, "").slice(-9)}` : "" })} accessibilityRole="button" suppressHighlighting testID="pay-prompt-yes">Yes please</Text>
                </View>
              </>
            ) : (
              <>
                <Text style={s.title}>How will you pay?</Text>
                <View style={s.methods}>
                  {PAYMENT_METHODS.map((x) => (
                    <TouchableOpacity key={x.key} style={[s.method, form.method === x.key && s.methodOn]} onPress={() => { setForm({ ...form, method: x.key }); setError(""); }} accessibilityRole="radio" accessibilityState={{ selected: form.method === x.key }}>
                      <MaterialCommunityIcons name={x.icon} size={20} color={form.method === x.key ? Colors.primary : "#6B767C"} keepColor />
                      <Text style={[s.methodText, form.method === x.key && s.methodTextOn]}>{x.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                {m?.mobile ? (
                  <View style={s.field}>
                    <Text style={s.label}>{m.label} number</Text>
                    <TextInput style={s.input} value={form.phone} onChangeText={(v) => { setForm({ ...form, phone: v }); setError(""); }}
                      placeholder={form.method === "mtn_momo" ? "078 123 4567" : "073 123 4567"} placeholderTextColor="#9AA5AB" keyboardType="phone-pad" testID="pay-prompt-phone" />
                  </View>
                ) : <Text style={s.hint}>{m?.hint}. You can change this when you pay.</Text>}
                {error ? <Text style={s.error}>{error}</Text> : null}
                <View style={s.footer}>
                  <Text style={s.back} onPress={() => setForm(null)} suppressHighlighting>Back</Text>
                  <Text style={[s.yes, busy && { opacity: 0.5 }]} onPress={busy ? undefined : save} accessibilityRole="button" suppressHighlighting testID="pay-prompt-save">{busy ? "Saving…" : "Save"}</Text>
                </View>
              </>
            )}
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#E4E4E4" },
  close: { position: "absolute", top: 46, left: 22, zIndex: 2 },
  center: { flex: 1, justifyContent: "center", paddingHorizontal: 18 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 6, paddingHorizontal: 20, paddingTop: 28, paddingBottom: 8, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  art: { alignItems: "center", justifyContent: "center", height: 220 },
  text: { fontSize: 15, color: "#6B767C", lineHeight: 22, marginTop: 12 },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: "#ECEFF1", marginTop: 16, paddingVertical: 14 },
  never: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 },
  neverText: { fontSize: 15, color: "#8A9499" },
  yes: { fontSize: 15.5, fontWeight: "700", color: Colors.primary },
  back: { fontSize: 15.5, fontWeight: "600", color: "#8A9499" },
  title: { fontSize: 18, fontWeight: "800", color: "#1F2A30", marginBottom: 14 },
  methods: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  method: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: "#DDE3E7", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, width: "48%" },
  methodOn: { borderColor: Colors.primary, backgroundColor: "#EFF7F9" },
  methodText: { fontSize: 14, color: "#3D484E", fontWeight: "600" },
  methodTextOn: { color: Colors.primary, fontWeight: "800" },
  field: { marginTop: 16 },
  label: { fontSize: 13.5, fontWeight: "700", color: "#1F2A30" },
  input: { height: 46, borderBottomWidth: 1, borderBottomColor: "#DDE3E7", fontSize: 15, color: "#1F2A30", ...(Platform.OS === "web" ? { outlineStyle: "none" } : null) },
  hint: { marginTop: 14, fontSize: 13.5, color: "#6B767C" },
  error: { marginTop: 10, fontSize: 12.5, color: Colors.danger },
});
