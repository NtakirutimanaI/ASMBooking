import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, TextInput, Alert, ActivityIndicator, Image, Platform, ScrollView } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as ImagePicker from "expo-image-picker";
import { Colors, spacing, radius } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { updateProfile, getVerificationStatus } from "../../services/api";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";

export function DriverProfileScreen({ navigation }) {
  const { user, logout, setUser } = useAuth();
  const [name, setName] = useState(user?.name || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [photo, setPhoto] = useState(null);
  const [saving, setSaving] = useState(false);
  const [verification, setVerification] = useState(null);

  useEffect(() => {
    setName(user?.name || "");
    setPhone(user?.phone || "");
    getVerificationStatus().then((res) => setVerification(res.data || null)).catch(() => {});
  }, [user]);
  const initials = (name || "D").split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "D";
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
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}>
        <TouchableOpacity style={styles.back} onPress={() => navigation.goBack()}><Text style={styles.backText}>{"<"}</Text></TouchableOpacity>
        <Text style={styles.title}>Driver Profile</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.md, paddingBottom: 30 }}>
        {verification && verification.verificationStatus !== "approved" && (
          <View style={styles.statusCard}>
            <MaterialCommunityIcons name={verification.verificationStatus === "rejected" ? "alert-circle-outline" : "shield-alert-outline"} size={28} color={verification.verificationStatus === "rejected" ? Colors.danger : Colors.accentDark} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.statusTitle}>{verification.verificationStatus === "rejected" ? "Application rejected" : "Verification pending"}</Text>
              <Text style={styles.statusText}>{verification.verificationStatus === "rejected" ? (verification.rejectionReason || "Contact support.") : "Submit or complete your driver application to receive bookings."}</Text>
            </View>
            <TouchableOpacity onPress={() => navigation?.navigate("DriverRegistration")}><Text style={styles.statusCta}>{verification.verificationStatus === "rejected" ? "Resubmit" : "Apply"}</Text></TouchableOpacity>
          </View>
        )}
        <View style={styles.card}>
          <View style={styles.avatarRow}>
            <TouchableOpacity onPress={pickPhoto} style={styles.avatarWrap} activeOpacity={0.8}>
              {avatarUri ? <Image source={{ uri: avatarUri }} style={styles.avatarImg} /> : <View style={styles.avatar}><Text style={styles.avatarText}>{initials}</Text></View>}
              <View style={styles.cameraBadge}><Text style={styles.cameraBadgeText}>Edit</Text></View>
            </TouchableOpacity>
            <View style={styles.avatarInfo}>
              <Text style={styles.avatarName}>{user?.name || "Driver"}</Text>
              <Text style={styles.avatarEmail}>{user?.email || ""}</Text>
              <TouchableOpacity onPress={pickPhoto}><Text style={styles.changePhoto}>Change profile picture</Text></TouchableOpacity>
            </View>
          </View>
          <View style={styles.divider} />
          <Text style={styles.label}>Full name</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Your name" />
          <Text style={styles.label}>Phone</Text>
          <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="Phone number" keyboardType="phone-pad" />
          <Text style={styles.label}>Email</Text>
          <TextInput style={[styles.input, styles.readOnly]} value={user?.email || ""} editable={false} />
          <TouchableOpacity style={[styles.saveBtn, saving && { opacity: 0.7 }]} onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save Profile</Text>}
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity style={styles.logoutItem} onPress={logout}><Text style={styles.logoutText}>Log Out</Text></TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  back: { padding: 8 },
  backText: { fontSize: 24, color: Colors.textPrimary },
  title: { fontSize: 20, fontWeight: "700", color: Colors.textPrimary, flex: 1 },
  card: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.lg },
  statusCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff7ed", borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md, borderWidth: 1, borderColor: "#fed7aa" },
  statusTitle: { fontSize: 14, fontWeight: "800", color: "#9a3412" },
  statusText: { fontSize: 12, color: "#9a3412", marginTop: 2 },
  statusCta: { color: Colors.primary, fontWeight: "800", fontSize: 13 },
  avatarRow: { flexDirection: "row", alignItems: "center" },
  avatarWrap: { position: "relative" },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  avatarImg: { width: 72, height: 72, borderRadius: 36, backgroundColor: "#e5e7eb" },
  avatarText: { color: Colors.white, fontSize: 24, fontWeight: "700" },
  cameraBadge: { position: "absolute", bottom: -2, right: -2, backgroundColor: Colors.accent, borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 2, borderColor: "#fff" },
  cameraBadgeText: { fontSize: 9, fontWeight: "800", color: "#111827" },
  avatarInfo: { marginLeft: spacing.md, flex: 1 },
  avatarName: { fontSize: 18, fontWeight: "700", color: Colors.textPrimary },
  avatarEmail: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  changePhoto: { marginTop: 8, color: Colors.primary, fontWeight: "700", fontSize: 13 },
  divider: { height: 1, backgroundColor: Colors.divider, marginVertical: spacing.lg },
  label: { fontSize: 13, color: Colors.textSecondary, marginBottom: 6, fontWeight: "600" },
  input: { borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, padding: 12, marginBottom: 12, color: Colors.textPrimary, backgroundColor: "#fff" },
  readOnly: { backgroundColor: "#f8fafc", color: Colors.textSecondary },
  saveBtn: { backgroundColor: Colors.primary, padding: 14, borderRadius: radius.md, alignItems: "center", marginTop: 4 },
  saveText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  logoutItem: { paddingVertical: 10 },
  logoutText: { fontSize: 15, color: Colors.danger, fontWeight: "600" },
});
