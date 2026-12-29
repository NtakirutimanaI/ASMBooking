// Safety & support (sidebar): SOS, sharing the trip, emergency contacts, and every way to reach
// DIRECT RIDE support (chat, email, call, website). Support is only here in the passenger app.
import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Alert, ScrollView, TextInput, ActivityIndicator, Linking, Platform, KeyboardAvoidingView } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { StatusBar } from "../../ui/statusBar";
import MaterialCommunityIcons from "../../ui/icons";
import * as Location from "expo-location";
import { Colors } from "../../theme/colors";
import { sendSos, shareTripSafety, getTrustedContacts, addTrustedContact, deleteTrustedContact, getAuthConfig } from "../../services/api";
import { useLanguage } from "../../components/LanguageContext";
import { NotificationBell } from "../../components/NotificationBell";
import { EmailComposer } from "../../components/chat/EmailComposer";
import { phoneProblem } from "../../components/auth/AuthUI";
import { BrandLoader } from "../../components/BrandLoader";
import { CallButton, dial } from "../../components/CallButton";
import { PassengerBrandBar, usePassengerBrand } from "../../components/PassengerBrandBar";

const GREY = "#7A868C";
const MAX_CONTACTS = 5;

export function ClientSafetyScreen({ navigation }) {
  const { t } = useLanguage();
  const brand = usePassengerBrand();
  const [busy, setBusy] = useState(""); // "sos" | "share" | "add" | contact id
  const [contacts, setContacts] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", relation: "" });
  const [formError, setFormError] = useState("");
  const [contact, setContact] = useState({ website: "", email: "", phone: "" });
  const [emailOpen, setEmailOpen] = useState(false);

  const load = useCallback(async () => {
    try { const res = await getTrustedContacts(); setContacts(res.data || []); } catch { setContacts([]); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { getAuthConfig().then((r) => setContact({ website: "", email: "", phone: "", ...(r.data?.contact || {}) })).catch(() => {}); }, []);

  const coords = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") return { latitude: null, longitude: null };
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      return { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
    } catch { return { latitude: null, longitude: null }; }
  };

  const onSos = () => {
    Alert.alert(t("Send SOS?"), t("DIRECT RIDE is alerted at once with your location."), [
      { text: t("Cancel"), style: "cancel" },
      { text: t("SEND SOS"), style: "destructive", onPress: async () => {
        setBusy("sos");
        try {
          const c = await coords();
          await sendSos({ message: "Emergency SOS from DIRECT RIDE app", latitude: c.latitude, longitude: c.longitude });
          Alert.alert(t("SOS sent"), t("DIRECT RIDE has been alerted. Stay where it is safe; we will contact you."));
        } catch (e) {
          Alert.alert(t("SOS"), e.message || t("Could not send the SOS. Call the police on 112."));
        } finally { setBusy(""); }
      } },
    ]);
  };

  const onShare = async () => {
    setBusy("share");
    try {
      const c = await coords();
      await shareTripSafety({ message: "Sharing my live context via DIRECT RIDE (manual share).", latitude: c.latitude, longitude: c.longitude });
      Alert.alert(t("Trip shared"), t("Your trip and location were recorded for your emergency contacts."));
    } catch (e) {
      Alert.alert(t("Share my trip"), e.message || t("Could not share the trip."));
    } finally { setBusy(""); }
  };

  const addContact = async () => {
    if (form.name.trim().length < 2) { setFormError(t("Enter the contact's name.")); return; }
    const p = phoneProblem(form.phone);
    if (p) { setFormError(t(p)); return; }
    setBusy("add"); setFormError("");
    try {
      await addTrustedContact({ name: form.name.trim(), phone: form.phone.trim(), relation: form.relation.trim() });
      setForm({ name: "", phone: "", relation: "" });
      setAdding(false);
      load();
    } catch (e) {
      setFormError(e.message || t("Could not add the contact."));
    } finally { setBusy(""); }
  };

  const removeContact = (c) => Alert.alert(t("Remove contact"), c.name, [
    { text: t("Cancel"), style: "cancel" },
    { text: t("Remove"), style: "destructive", onPress: async () => {
      setBusy(String(c._id || c.id));
      try { await deleteTrustedContact(c._id || c.id); load(); } catch (e) { Alert.alert(t("Remove contact"), e.message || ""); } finally { setBusy(""); }
    } },
  ]);

  const open = (url) => Linking.openURL(url).catch(() => Alert.alert(t("Safety & support"), url));
  const list = contacts || [];

  return (
    <View style={styles.page}>
      <StatusBar style="dark" backgroundColor={Colors.white} />
      <PassengerBrandBar />
      <SafeAreaView edges={brand ? [] : ["top"]} style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel={t("Back")} testID="safety-back">
          <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>{t("Safety & support")}</Text>
        {brand ? null : <NotificationBell />}
      </SafeAreaView>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {/* Emergency */}
          <View style={styles.hero}>
            <TouchableOpacity onPress={onSos} disabled={busy === "sos"} style={styles.sos} accessibilityRole="button" accessibilityLabel={t("Send SOS")} testID="safety-sos">
              {busy === "sos" ? <ActivityIndicator color={Colors.white} /> : (
                <>
                  <MaterialCommunityIcons name="alarm-light" size={30} color={Colors.white} />
                  <Text style={styles.sosText} keepColor>SOS</Text>
                </>
              )}
            </TouchableOpacity>
            <View style={styles.flex}>
              <Text style={styles.heroTitle}>{t("In danger?")}</Text>
              <Text style={styles.heroSub}>{t("Tap SOS to alert DIRECT RIDE with your location. For police, call 112.")}</Text>
              <TouchableOpacity onPress={() => open("tel:112")} style={styles.police} accessibilityRole="button" testID="safety-112">
                <MaterialCommunityIcons name="phone" size={15} color={Colors.danger} />
                <Text style={styles.policeText} keepColor>{t("Call 112")}</Text>
              </TouchableOpacity>
            </View>
          </View>

          <Row icon="share-variant" label={t("Share my trip")} sub={t("Record your trip and location for your contacts")} onPress={onShare} busy={busy === "share"} testID="safety-share" />

          {/* Emergency contacts */}
          <Group title={t("Emergency contacts")} right={`${list.length}/${MAX_CONTACTS}`} />
          {contacts === null ? <BrandLoader /> : null}
          {list.map((c) => (
            <View key={String(c._id || c.id)} style={styles.row}>
              <View style={styles.initial}><Text style={styles.initialText} keepColor>{String(c.name || "?").slice(0, 1).toUpperCase()}</Text></View>
              <View style={styles.flex}>
                <Text style={styles.rowLabel} numberOfLines={1}>{c.name}{c.relation ? <Text style={styles.rowSub}>{`  ·  ${c.relation}`}</Text> : null}</Text>
                <Text style={styles.rowSub}>{c.phone}</Text>
              </View>
              <TouchableOpacity onPress={() => open(`tel:${c.phone}`)} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t("Call")}>
                <MaterialCommunityIcons name="phone-outline" size={20} color={Colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => removeContact(c)} disabled={busy === String(c._id || c.id)} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t("Remove")}>
                <MaterialCommunityIcons name="trash-can-outline" size={20} color={GREY} />
              </TouchableOpacity>
            </View>
          ))}
          {contacts !== null && !list.length && !adding ? <Text style={styles.note}>{t("Add people we can alert when you use SOS.")}</Text> : null}
          {adding ? (
            <View style={styles.form}>
              <TextInput value={form.name} onChangeText={(v) => { setForm({ ...form, name: v }); setFormError(""); }} placeholder={t("Name")} placeholderTextColor="#9AA5AB" style={styles.input} autoCapitalize="words" testID="safety-contact-name" />
              <TextInput value={form.phone} onChangeText={(v) => { setForm({ ...form, phone: v }); setFormError(""); }} placeholder={t("Phone number")} placeholderTextColor="#9AA5AB" keyboardType="phone-pad" style={styles.input} testID="safety-contact-phone" />
              <TextInput value={form.relation} onChangeText={(v) => setForm({ ...form, relation: v })} placeholder={t("Relation (optional)")} placeholderTextColor="#9AA5AB" style={styles.input} testID="safety-contact-relation" />
              {formError ? <Text style={styles.error}>{formError}</Text> : null}
              <View style={styles.formBtns}>
                <TouchableOpacity onPress={() => { setAdding(false); setFormError(""); }} style={[styles.btn, styles.btnLine]}><Text style={styles.btnLineText} keepColor>{t("Cancel")}</Text></TouchableOpacity>
                <TouchableOpacity onPress={addContact} disabled={busy === "add"} style={[styles.btn, styles.btnMain]} testID="safety-contact-save">
                  {busy === "add" ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.btnMainText} keepColor>{t("SAVE")}</Text>}
                </TouchableOpacity>
              </View>
            </View>
          ) : list.length < MAX_CONTACTS && contacts !== null ? (
            <TouchableOpacity onPress={() => setAdding(true)} style={styles.row} accessibilityRole="button" testID="safety-contact-add">
              <MaterialCommunityIcons name="account-plus-outline" size={22} color={Colors.primary} style={styles.rowIcon} />
              <Text style={[styles.rowLabel, styles.addText]} keepColor>{t("Add emergency contact")}</Text>
            </TouchableOpacity>
          ) : null}

          {/* Support */}
          <Group title={t("Support")} />
          <Row icon="headset" label={t("Chat with support")} sub={t("Usually answered within minutes")} onPress={() => navigation.navigate("ChatRoom", { support: true })} testID="safety-chat" />
          <Row icon="email-outline" label={t("Email support")} sub={contact.email || t("We reply to your email address")} onPress={() => setEmailOpen(true)} testID="safety-email" />
          {contact.phone ? <Row icon="phone-outline" label={t("Call support")} sub={contact.phone} onPress={() => dial(contact.phone)} right={<CallButton phone={contact.phone} label={t("Call")} testID="safety-call-btn" />} testID="safety-call" /> : null}
          {contact.website ? <Row icon="web" label={t("Visit our website")} sub={contact.website.replace(/^https?:\/\//, "")} onPress={() => open(contact.website)} testID="safety-website" /> : null}
        </ScrollView>
      </KeyboardAvoidingView>

      <EmailComposer visible={emailOpen} to={null} onClose={() => setEmailOpen(false)} />
    </View>
  );
}

function Group({ title, right }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupText}>{title}</Text>
      {right ? <Text style={styles.groupText}>{right}</Text> : null}
    </View>
  );
}

function Row({ icon, label, sub, onPress, busy, right, testID }) {
  return (
    <TouchableOpacity style={styles.row} onPress={onPress} disabled={busy} accessibilityRole="button" testID={testID}>
      <MaterialCommunityIcons name={icon} size={22} color={GREY} style={styles.rowIcon} />
      <View style={styles.flex}>
        <Text style={styles.rowLabel} numberOfLines={1}>{label}</Text>
        {sub ? <Text style={styles.rowSub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {busy ? <ActivityIndicator color={Colors.primary} /> : right || <MaterialCommunityIcons name="chevron-right" size={20} color={GREY} />}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.white },
  flex: { flex: 1, minWidth: 0 },
  header: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.white, paddingHorizontal: 16, elevation: 3, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, zIndex: 2 },
  back: { width: 48, height: 50, justifyContent: "center" },
  title: { flex: 1, fontSize: 18, fontWeight: "600", color: Colors.textPrimary },
  scroll: { paddingBottom: 40 },
  hero: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 20, paddingVertical: 12, backgroundColor: "#FDF2F2" },
  sos: { width: 88, height: 88, borderRadius: 44, backgroundColor: "#DC2626", alignItems: "center", justifyContent: "center", borderWidth: 5, borderColor: "#FECACA" },
  sosText: { color: Colors.white, fontSize: 16, fontWeight: "900", letterSpacing: 1, marginTop: 1 },
  heroTitle: { fontSize: 17, fontWeight: "800", color: Colors.textPrimary },
  heroSub: { fontSize: 13.5, lineHeight: 19, color: "#5A6469", marginTop: 3 },
  police: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", marginTop: 8, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, borderWidth: 1, borderColor: "#FCA5A5", backgroundColor: Colors.white },
  policeText: { color: Colors.danger, fontSize: 13, fontWeight: "800" },
  group: { flexDirection: "row", justifyContent: "space-between", backgroundColor: "#E4E4E4", paddingHorizontal: 20, paddingVertical: 10 },
  groupText: { fontSize: 15, color: GREY },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: 20, paddingVertical: 8, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#ECEEEF" },
  rowIcon: { marginRight: 18 },
  rowLabel: { fontSize: 15.5, color: Colors.textPrimary },
  rowSub: { fontSize: 12.5, color: GREY, marginTop: 2 },
  addText: { color: Colors.primary, fontWeight: "700" },
  initial: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#E0F0F4", alignItems: "center", justifyContent: "center", marginRight: 4 },
  initialText: { color: Colors.primary, fontWeight: "800", fontSize: 15 },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  note: { fontSize: 14, color: GREY, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 4 },
  form: { paddingHorizontal: 20, paddingVertical: 14, gap: 4, backgroundColor: "#FAFAFA", borderBottomWidth: 1, borderBottomColor: "#ECEEEF" },
  input: { fontSize: 16, color: Colors.textPrimary, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#DDE1E3", ...(Platform.OS === "web" ? { outlineStyle: "none" } : null) },
  error: { color: Colors.danger, fontSize: 13, marginTop: 6 },
  formBtns: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 12 },
  btn: { height: 42, minWidth: 96, paddingHorizontal: 16, borderRadius: 4, alignItems: "center", justifyContent: "center" },
  btnMain: { backgroundColor: Colors.primary },
  btnMainText: { color: Colors.white, fontSize: 15, fontWeight: "800" },
  btnLine: { borderWidth: 1, borderColor: "#CFE0E5" },
  btnLineText: { color: Colors.primary, fontSize: 15, fontWeight: "700" },
});
