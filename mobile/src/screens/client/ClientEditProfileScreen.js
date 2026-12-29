// My account (sidebar): profile picture, first and last name and phone number. A new phone
// number, or one not yet confirmed, is verified with an SMS code before it is saved.
// The email is shown but changed only through support (Safety & support).
import React, { useEffect, useMemo, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Image, ActivityIndicator, Platform, KeyboardAvoidingView } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { StatusBar } from "../../ui/statusBar";
import * as ImagePicker from "expo-image-picker";
import MaterialCommunityIcons from "../../ui/icons";
import { NotificationBell } from "../../components/NotificationBell";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../components/LanguageContext";
import { MapLines } from "../../components/BrandBackdrop";
import { PhoneField } from "../../components/auth/CountryFields";
import { PhoneVerification } from "../../components/auth/PhoneVerification";
import { phoneProblem } from "../../components/auth/AuthUI";
import { COUNTRIES, DEFAULT_COUNTRY, internationalPhone } from "../../constants/countries";
import { sendPhoneCode, updateProfile } from "../../services/api";
import { showAlert } from "../../utils/dialog";
import { PassengerBrandBar, usePassengerBrand } from "../../components/PassengerBrandBar";

const GREY = "#7A868C";

// "+250787832490" -> { dial: "250", local: "0787832490" }
const splitPhone = (phone) => {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return { dial: DEFAULT_COUNTRY.dial, local: "" };
  const match = COUNTRIES.filter((c) => digits.startsWith(c.dial)).sort((a, b) => b.dial.length - a.dial.length)[0];
  if (!match) return { dial: DEFAULT_COUNTRY.dial, local: digits };
  return { dial: match.dial, local: `0${digits.slice(match.dial.length)}` };
};
const splitName = (name) => {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  return { first: parts[0] || "", last: parts.slice(1).join(" ") };
};

export function ClientEditProfileScreen({ navigation }) {
  const { user, setUser } = useAuth();
  const { t } = useLanguage();
  const brand = usePassengerBrand();
  const start = useMemo(() => ({ ...splitName(user?.name), ...splitPhone(user?.phone) }), [user?.name, user?.phone]);
  const [first, setFirst] = useState(start.first);
  const [last, setLast] = useState(start.last);
  const [dial, setDial] = useState(start.dial);
  const [local, setLocal] = useState(start.local);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [sms, setSms] = useState(null); // { phone, delivery, resendAfterSeconds } while confirming a new number
  const [editing, setEditing] = useState(false); // details are read-only until EDIT is tapped

  useEffect(() => { setFirst(start.first); setLast(start.last); setDial(start.dial); setLocal(start.local); }, [start]);

  const fullName = `${first.trim()} ${last.trim()}`.trim();
  const fullPhone = internationalPhone(dial, local);
  const nameChanged = fullName !== String(user?.name || "").trim();
  const phoneChanged = (fullPhone || "") !== (user?.phone || "");
  const changed = nameChanged || phoneChanged;

  const pickPhoto = async () => {
    try {
      if (Platform.OS !== "web") {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) { showAlert(t("Permission needed"), t("Allow photo access to change your profile picture.")); return; }
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
      const a = result.canceled ? null : result.assets?.[0];
      if (!a) return;
      setUploading(true);
      const res = await updateProfile({ profileImage: { uri: a.uri, name: a.fileName || "profile.jpg", type: a.mimeType || "image/jpeg" } });
      setUser(res.data);
    } catch (e) {
      showAlert(t("Profile picture"), e.message || t("Could not update the picture."));
    } finally { setUploading(false); }
  };

  const check = () => {
    const e = {};
    if (first.trim().length < 1) e.first = t("Enter your first name.");
    if (fullName.length < 2 || fullName.length > 50) e.last = t("Your name must be 2 to 50 characters.");
    if (phoneChanged) e.phone = phoneProblem(fullPhone) || "";
    if (phoneChanged && !fullPhone) e.phone = t("Enter your phone number.");
    Object.keys(e).forEach((k) => { if (!e[k]) delete e[k]; });
    setErrors(e);
    return !Object.keys(e).length;
  };

  const finish = async (extra = {}) => {
    const res = await updateProfile({ ...(nameChanged ? { name: fullName } : {}), ...extra });
    setUser(res.data);
    setSms(null);
    setEditing(false);
    showAlert(t("Profile"), t("Your details were saved."));
  };

  // The account's own number, not confirmed yet: send it a code.
  const verifyMine = async () => {
    setSaving(true);
    try {
      const res = await sendPhoneCode(user.phone);
      setSms(res.data || { phone: user.phone });
    } catch (e) {
      setErrors({ phone: e.message });
    } finally { setSaving(false); }
  };

  // Leave edit mode without saving: put the saved details back.
  const cancelEdit = () => {
    setFirst(start.first); setLast(start.last); setDial(start.dial); setLocal(start.local);
    setErrors({}); setEditing(false);
  };

  const save = async () => {
    if (!changed) { setEditing(false); showAlert(t("Profile"), t("Nothing was changed.")); return; }
    if (!check()) return;
    setSaving(true);
    try {
      if (phoneChanged) {
        // The new number gets a code first; the details are saved once it is confirmed.
        const res = await sendPhoneCode(fullPhone);
        setSms(res.data || { phone: fullPhone });
      } else {
        await finish();
      }
    } catch (e) {
      if (phoneChanged) setErrors({ phone: e.message }); else showAlert(t("Profile"), e.message);
    } finally { setSaving(false); }
  };

  return (
    <View style={styles.page}>
      <StatusBar style="dark" backgroundColor={Colors.white} />
      <PassengerBrandBar />
      <SafeAreaView edges={brand ? [] : ["top"]} style={styles.header}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel={t("Back")} testID="profile-back">
            <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headTitle}>{t("My account")}</Text>
          {brand ? null : <NotificationBell />}
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.band}>
            <MapLines opacity={0.08} />
            <TouchableOpacity onPress={pickPhoto} style={styles.avatar} accessibilityRole="button" accessibilityLabel={t("Edit profile picture")}>
              {user?.profileImage ? <Image source={{ uri: user.profileImage }} style={styles.avatarImg} /> : <MaterialCommunityIcons name="account" size={74} color="#A9B1B5" />}
              {uploading ? <View style={styles.avatarBusy}><ActivityIndicator color={Colors.white} /></View> : null}
            </TouchableOpacity>
            <TouchableOpacity onPress={pickPhoto} accessibilityRole="button" testID="profile-photo">
              <Text style={styles.photoLink} keepColor>{t("Edit profile picture")}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.form}>
            {sms ? (
              <PhoneVerification
                phone={sms.phone || fullPhone}
                delivery={sms.delivery}
                resendAfter={sms.resendAfterSeconds || 60}
                onVerified={(phoneToken, phone) => finish({ phone: phone || fullPhone, phoneToken })}
                onChangeNumber={() => setSms(null)}
                verifyLabel={t("Verify and save")}
              />
            ) : (
              <>
                <Line label={t("First name")} editable={editing} value={first} onChangeText={(v) => { setFirst(v); setErrors({}); }} error={errors.first} autoCapitalize="words" placeholder={t("e.g. Grace")} testID="profile-first" />
                <Line label={t("Last name")} editable={editing} value={last} onChangeText={(v) => { setLast(v); setErrors({}); }} error={errors.last} autoCapitalize="words" placeholder={t("e.g. Uwase")} testID="profile-last" />
                <View pointerEvents={editing ? "auto" : "none"}>
                <PhoneField label={t("Phone number")} editable={editing} dial={dial} onDialChange={(c) => { setDial(c.dial); setErrors({}); }} value={local} onChangeText={(v) => { setLocal(v); setErrors({}); }} error={errors.phone} testID="profile-phone" />
                </View>
                {user?.phone && !phoneChanged ? (
                  user?.phoneVerified ? (
                    <View style={styles.verified}><MaterialCommunityIcons name="check-decagram" size={16} color="#15803D" /><Text style={styles.verifiedText} keepColor>{t("Phone verified")}</Text></View>
                  ) : (
                    <TouchableOpacity onPress={verifyMine} disabled={saving} style={styles.verified} accessibilityRole="button" testID="profile-verify">
                      <MaterialCommunityIcons name="alert-circle-outline" size={16} color="#B45309" />
                      <Text style={styles.unverifiedText} keepColor>{t("Phone not verified")} · </Text>
                      <Text style={styles.verifyLink} keepColor>{t("Verify now")}</Text>
                    </TouchableOpacity>
                  )
                ) : null}
                <Line label={t("Email")} value={user?.email || ""} placeholder={t("No email on file")} editable={false} hint={t("To change your email, write to us from Safety & support.")} />

                {/* EDIT opens the details; then SAVE or CANCEL */}
                {!editing ? (
                  <TouchableOpacity onPress={() => setEditing(true)} style={styles.editBtn} accessibilityRole="button" testID="profile-edit">
                    <MaterialCommunityIcons name="pencil-outline" size={18} color={Colors.primary} />
                    <Text style={styles.editText} keepColor>{t("EDIT")}</Text>
                  </TouchableOpacity>
                ) : (
                  <>
                    <TouchableOpacity onPress={save} disabled={saving} style={[styles.saveBtn, saving && styles.saveSoft]} accessibilityRole="button" accessibilityState={{ disabled: saving }} testID="profile-save">
                      {saving ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.saveText} keepColor>{phoneChanged ? t("SAVE AND VERIFY NUMBER") : t("SAVE")}</Text>}
                    </TouchableOpacity>
                    <TouchableOpacity onPress={cancelEdit} disabled={saving} style={styles.cancelBtn} accessibilityRole="button" testID="profile-cancel">
                      <Text style={styles.cancelText} keepColor>{t("CANCEL")}</Text>
                    </TouchableOpacity>
                  </>
                )}
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// A field as in the screenshots: bold label, value, a thin line under it.
function Line({ label, error, hint, editable = true, ...props }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...props}
        editable={editable}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.input, !editable && styles.inputLocked, focused && styles.inputFocused, !!error && styles.inputError]}
        placeholderTextColor={Colors.textLight}
        accessibilityLabel={label}
      />
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.white },
  flex: { flex: 1 },
  header: { backgroundColor: Colors.white, paddingHorizontal: 16 },
  back: { width: 48, height: 50, justifyContent: "center" },
  headTitle: { flex: 1, fontSize: 18, fontWeight: "600", color: Colors.textPrimary },
  verified: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: -12, marginBottom: 22 },
  verifiedText: { fontSize: 13.5, fontWeight: "700", color: "#15803D" },
  unverifiedText: { fontSize: 13.5, fontWeight: "700", color: "#B45309" },
  verifyLink: { fontSize: 13.5, fontWeight: "800", color: Colors.primary, textDecorationLine: "underline" },
  scroll: { paddingBottom: 40 },
  band: { backgroundColor: Colors.primaryDark, alignItems: "center", paddingVertical: 14, overflow: "hidden" },
  avatar: { width: 92, height: 92, borderRadius: 46, backgroundColor: "#E2E5E7", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarImg: { width: 92, height: 92 },
  avatarBusy: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "center", justifyContent: "center" },
  photoLink: { color: Colors.accent, fontSize: 15, fontWeight: "700", marginTop: 16 },
  form: { paddingHorizontal: 20, paddingTop: 16 },
  field: { marginBottom: 22 },
  label: { fontSize: 15, fontWeight: "700", color: Colors.textPrimary, marginBottom: 6 },
  input: { fontSize: 15.5, color: Colors.textPrimary, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#DDE1E3" },
  inputLocked: { color: Colors.textPrimary },
  inputFocused: { borderBottomColor: Colors.primary, borderBottomWidth: 1.5 },
  inputError: { borderBottomColor: Colors.danger },
  error: { color: Colors.danger, fontSize: 12, marginTop: 5 },
  hint: { color: GREY, fontSize: 12, marginTop: 5 },
  saveBtn: { height: 46, borderRadius: 6, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center", marginTop: 8 },
  saveSoft: { opacity: 0.6 },
  saveText: { color: Colors.white, fontSize: 16, fontWeight: "800", letterSpacing: 0.4 },
  editBtn: { height: 46, borderRadius: 6, borderWidth: 1.5, borderColor: Colors.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 8 },
  editText: { color: Colors.primary, fontSize: 16, fontWeight: "800", letterSpacing: 0.4 },
  cancelBtn: { height: 44, borderRadius: 6, alignItems: "center", justifyContent: "center", marginTop: 8, borderWidth: 1, borderColor: "#CBD2D6" },
  cancelText: { color: "#5B6870", fontSize: 15, fontWeight: "800", letterSpacing: 0.4 },
  saveHint: { marginTop: 8, textAlign: "center", color: "#7A868C", fontSize: 12 },
});
