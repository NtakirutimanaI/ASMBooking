import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, TextInput, Alert, ActivityIndicator, Image, Platform, ScrollView } from "../../ui/native";
import * as ImagePicker from "expo-image-picker";
import { Colors, spacing, radius } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { updateProfile } from "../../services/api";
import { ChangePassword } from "../../components/account/ChangePassword";
import { useLanguage } from "../../components/LanguageContext";

// Admin > My account (tap the account in the menu): photo, name, phone and password.
export function AdminProfileScreen() {
  const { user, setUser } = useAuth();
  const { t } = useLanguage();
  const [pwOpen, setPwOpen] = useState(false);
  const [name, setName] = useState(user?.name || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [photo, setPhoto] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { setName(user?.name || ""); setPhone(user?.phone || ""); }, [user]);
  const initials = (name || "A").split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "A";
  const avatarUri = photo?.uri || user?.profileImage || "";

  const pickPhoto = async () => {
    try {
      if (Platform.OS !== "web") {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) { Alert.alert("Permission needed", "Allow photo access to upload a profile picture."); return; }
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
      if (!result.canceled && result.assets?.[0]) {
        const a = result.assets[0];
        setPhoto({ uri: a.uri, name: a.fileName || "profile.jpg", type: a.mimeType || "image/jpeg" });
      }
    } catch (e) { Alert.alert("Photo error", e.message || "Could not open photo library."); }
  };

  const save = async () => {
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    if (!trimmedName) { Alert.alert("Missing name", "Name is required."); return; }
    setSaving(true);
    try {
      const payload = { name: trimmedName, phone: trimmedPhone };
      if (photo) payload.profileImage = photo;
      const res = await updateProfile(payload);
      setUser({ ...user, ...(res.data || {}), name: trimmedName, phone: trimmedPhone });
      setPhoto(null);
      Alert.alert("Saved", "Profile updated successfully.");
    } catch (e) { Alert.alert("Update failed", e.message || "Could not update profile"); }
    finally { setSaving(false); }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.band}>
        <TouchableOpacity onPress={pickPhoto} style={styles.avatarWrap} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={t("Change profile picture")}>
          {avatarUri ? <Image source={{ uri: avatarUri }} style={styles.avatarImg} /> : <View style={styles.avatar}><Text style={styles.avatarText} keepColor>{initials}</Text></View>}
          <View style={styles.cameraBadge}><Text style={styles.cameraBadgeText} keepColor>{t("Edit")}</Text></View>
        </TouchableOpacity>
        <Text style={styles.bandName} numberOfLines={1} keepColor>{user?.name || t("Admin")}</Text>
        <Text style={styles.bandEmail} numberOfLines={1} keepColor>{user?.email || ""}</Text>
        <Text style={styles.bandRole} keepColor>{t("ADMINISTRATOR")}</Text>
      </View>

      <Text style={styles.group}>{t("Profile")}</Text>
      <View style={styles.card}>
        <Text style={styles.label}>{t("Full name")}</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder={t("Your name")} />
        <Text style={styles.label}>{t("Phone")}</Text>
        <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder={t("Phone number")} keyboardType="phone-pad" />
        <Text style={styles.label}>{t("Email")}</Text>
        <TextInput style={[styles.input, styles.readOnly]} value={user?.email || ""} editable={false} placeholder="No email on file" />
        <TouchableOpacity style={[styles.saveBtn, saving && { opacity: 0.7 }]} onPress={save} disabled={saving} testID="admin-profile-save">
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText} keepColor>{t("SAVE")}</Text>}
        </TouchableOpacity>
      </View>

      <Text style={styles.group}>{t("Security")}</Text>
      <TouchableOpacity style={styles.row} onPress={() => setPwOpen(!pwOpen)} accessibilityRole="button" testID="admin-profile-password">
        <Text style={styles.rowText}>{user?.hasPassword === false ? t("Set a password") : t("Edit password")}</Text>
        <Text style={styles.chev}>{pwOpen ? "−" : "+"}</Text>
      </TouchableOpacity>
      {pwOpen ? <View style={styles.card}><ChangePassword user={user} setUser={setUser} done={() => setPwOpen(false)} /></View> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F6F7" },
  content: { paddingBottom: 30, width: "100%", maxWidth: 700, alignSelf: "center" },
  band: { backgroundColor: Colors.primaryDark, alignItems: "center", paddingVertical: 20, paddingHorizontal: 16 },
  avatarWrap: { position: "relative" },
  avatar: { width: 84, height: 84, borderRadius: 42, backgroundColor: Colors.accent, alignItems: "center", justifyContent: "center" },
  avatarImg: { width: 84, height: 84, borderRadius: 42, backgroundColor: "#ECEFF1" },
  avatarText: { color: Colors.primaryDark, fontSize: 28, fontWeight: "900" },
  cameraBadge: { position: "absolute", bottom: -2, right: -6, backgroundColor: Colors.white, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  cameraBadgeText: { fontSize: 10, fontWeight: "800", color: Colors.primary },
  bandName: { marginTop: 10, color: Colors.accent, fontSize: 18, fontWeight: "800" },
  bandEmail: { color: "rgba(255,255,255,0.75)", fontSize: 13, marginTop: 2 },
  bandRole: { color: Colors.accent, fontSize: 10, fontWeight: "800", letterSpacing: 1.4, marginTop: 6 },
  group: { backgroundColor: "#E4E4E4", paddingHorizontal: 20, paddingVertical: 9, fontSize: 13, fontWeight: "800", color: "#4B575D", textTransform: "uppercase", letterSpacing: 0.4 },
  card: { backgroundColor: Colors.white, padding: spacing.md },
  label: { fontSize: 12.5, color: "#7A868C", marginBottom: 5, fontWeight: "700" },
  input: { borderWidth: 1, borderColor: "#ECEEEF", borderRadius: radius.md, padding: 11, marginBottom: 12, color: Colors.textPrimary, backgroundColor: "#F6F8F9" },
  readOnly: { color: "#7A868C" },
  saveBtn: { backgroundColor: Colors.primary, height: 46, borderRadius: 4, alignItems: "center", justifyContent: "center", marginTop: 2 },
  saveText: { color: "#fff", fontWeight: "800", fontSize: 15, letterSpacing: 0.4 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 52, paddingHorizontal: 20, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#ECEEEF" },
  rowText: { fontSize: 15.5, color: Colors.textPrimary },
  chev: { fontSize: 20, color: "#7A868C" },
});
