import React, { useEffect, useState } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, TextInput, Alert, ActivityIndicator,
  Image, Platform, ScrollView, SafeAreaView, StatusBar,
} from "../../ui/native";
import * as ImagePicker from "expo-image-picker";
import { Colors, spacing, radius } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { updateProfile, getVerificationStatus, getMyVehicleCategories } from "../../services/api";
import MaterialCommunityIcons from "../../ui/icons";

const NAVY = "#101C32";
const GREEN = "#16A34A";
const LIGHT_GREEN = "#DCFCE7";
const BACKGROUND = "#F5F7FA";
const MUTED = "#64748B";
const BORDER = "#E2E8F0";
const WHITE = "#FFFFFF";
const RED = "#DC2626";

export function DriverProfileScreen({ navigation }) {
  const { user, logout, setUser } = useAuth();
  const [name, setName] = useState(user?.name || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [photo, setPhoto] = useState(null);
  const [saving, setSaving] = useState(false);
  const [verification, setVerification] = useState(null);
  const [fleet, setFleet] = useState(null);

  useEffect(() => {
    setName(user?.name || "");
    setPhone(user?.phone || "");
    getVerificationStatus()
      .then((res) => setVerification(res.data || null))
      .catch(() => {});
    // Vehicle categories this driver can serve and vehicles registered to them by an administrator.
    getMyVehicleCategories()
      .then((res) => setFleet(res.data || null))
      .catch(() => setFleet(null));
  }, [user]);

  const initials = (name || "D")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase() || "D";
  const avatarUri = photo?.uri || user?.profileImage || "";

  const pickPhoto = async () => {
    try {
      if (Platform.OS !== "web") {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert("Permission needed", "Allow photo access to upload a profile picture.");
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled && result.assets?.[0]) {
        const a = result.assets[0];
        setPhoto({ uri: a.uri, name: a.fileName || "profile.jpg", type: a.mimeType || "image/jpeg" });
      }
    } catch (e) {
      Alert.alert("Photo error", e.message || "Could not open photo library.");
    }
  };

  const save = async () => {
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    if (!trimmedName) {
      Alert.alert("Missing name", "Name is required.");
      return;
    }
    setSaving(true);
    try {
      const payload = { name: trimmedName, phone: trimmedPhone };
      if (photo) payload.profileImage = photo;
      const res = await updateProfile(payload);
      setUser({ ...user, ...(res.data || {}), name: trimmedName, phone: trimmedPhone });
      setPhoto(null);
      Alert.alert("Saved", "Profile updated successfully.");
    } catch (e) {
      Alert.alert("Update failed", e.message || "Could not update profile");
    } finally {
      setSaving(false);
    }
  };

  const isVerified = verification?.verificationStatus === "approved";

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={WHITE} />
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()} accessibilityLabel="Go back">
          <MaterialCommunityIcons name="chevron-left" size={24} color={NAVY} />
        </TouchableOpacity>
        <Text style={styles.title}>Driver Profile</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.md, paddingBottom: 30 }} showsVerticalScrollIndicator={false}>
        {verification && !isVerified && (
          <View style={styles.statusCard}>
            <MaterialCommunityIcons
              name={verification.verificationStatus === "rejected" ? "alert-circle-outline" : "shield-alert-outline"}
              size={28}
              color={verification.verificationStatus === "rejected" ? RED : "#D97706"}
            />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.statusTitle}>
                {verification.verificationStatus === "rejected" ? "Application rejected" : "Verification pending"}
              </Text>
              <Text style={styles.statusText}>
                {verification.verificationStatus === "rejected"
                  ? verification.rejectionReason || "Contact support."
                  : "Submit or complete your driver application to receive bookings."}
              </Text>
            </View>
            <TouchableOpacity onPress={() => navigation?.navigate("DriverRegistration")}>
              <Text style={styles.statusCta}>
                {verification.verificationStatus === "rejected" ? "Resubmit" : "Apply"}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {fleet ? (
          <View style={[styles.card, { marginBottom: spacing.md }]} testID="driver-vehicle-categories">
            <Text style={styles.fleetTitle}>My vehicle categories</Text>
            {fleet.categories.length ? (
              <View style={styles.fleetChips}>
                {fleet.categories.map((c) => (
                  <View key={c._id} style={styles.fleetChip}>
                    <MaterialCommunityIcons name={c.icon || "car"} size={14} color={GREEN} />
                    <Text style={styles.fleetChipText}>{c.name} · {c.capacity} seats</Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.fleetMuted}>You are not matched to any vehicle category yet. An administrator registers your vehicle in a category.</Text>
            )}
            {fleet.vehicles.length ? fleet.vehicles.map((v) => (
              <View key={v._id} style={styles.fleetVehicle}>
                <MaterialCommunityIcons name="car-info" size={18} color={NAVY} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.fleetPlate}>{v.plateNumber}{v.status !== "active" ? ` (${v.status})` : ""}</Text>
                  <Text style={styles.fleetMuted}>{[v.make, v.model, v.color].filter(Boolean).join(" · ") || "Vehicle"} · {v.categoryName}{v.capacity ? ` · ${v.capacity} seats` : ""}</Text>
                </View>
              </View>
            )) : fleet.registeredVehicleType ? <Text style={styles.fleetMuted}>Matched by the vehicle type in your application ({fleet.registeredVehicleType}).</Text> : null}
          </View>
        ) : null}

        <View style={styles.card}>
          <View style={styles.avatarRow}>
            <TouchableOpacity onPress={pickPhoto} style={styles.avatarWrap} activeOpacity={0.8}>
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
              ) : (
                <View style={styles.avatar}><Text style={styles.avatarText}>{initials}</Text></View>
              )}
              <View style={styles.cameraBadge}>
                <Text style={styles.cameraBadgeText}>Edit</Text>
              </View>
            </TouchableOpacity>
            <View style={styles.avatarInfo}>
              <Text style={styles.avatarName}>{user?.name || "Driver"}</Text>
              <Text style={styles.avatarEmail}>{user?.email || ""}</Text>
              <TouchableOpacity onPress={pickPhoto}>
                <Text style={styles.changePhoto}>Change profile picture</Text>
              </TouchableOpacity>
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

          <TouchableOpacity style={styles.logoutItem} onPress={logout}>
            <Text style={styles.logoutText}>Log Out</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fleetTitle: { fontSize: 15, fontWeight: "900", color: NAVY, marginBottom: 8 },
  fleetChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 6 },
  fleetChip: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: LIGHT_GREEN, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  fleetChipText: { fontSize: 12, fontWeight: "700", color: "#166534" },
  fleetVehicle: { flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, borderTopColor: BORDER, paddingTop: 8, marginTop: 8 },
  fleetPlate: { fontSize: 14, fontWeight: "800", color: NAVY },
  fleetMuted: { fontSize: 12, color: MUTED, lineHeight: 17 },
  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.lg,
    backgroundColor: WHITE,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },

  backButton: {
    padding: 6,
  },

  title: {
    fontSize: 20,
    fontWeight: "900",
    color: NAVY,
    flex: 1,
  },

  card: {
    backgroundColor: WHITE,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },

  statusCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFF7ED",
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: "#FED7AA",
  },

  statusTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#9A3412",
  },

  statusText: {
    fontSize: 12,
    color: "#9A3412",
    marginTop: 2,
  },

  statusCta: {
    color: NAVY,
    fontWeight: "800",
    fontSize: 13,
  },

  avatarRow: {
    flexDirection: "row",
    alignItems: "center",
  },

  avatarWrap: {
    position: "relative",
  },

  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: NAVY,
    alignItems: "center",
    justifyContent: "center",
  },

  avatarImg: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#e5e7eb",
  },

  avatarText: {
    color: WHITE,
    fontSize: 24,
    fontWeight: "700",
  },

  cameraBadge: {
    position: "absolute",
    bottom: -2,
    right: -2,
    backgroundColor: "#F5A800",
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 2,
    borderColor: "#fff",
  },

  cameraBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: "#111827",
  },

  avatarInfo: {
    marginLeft: spacing.md,
    flex: 1,
  },

  avatarName: {
    fontSize: 18,
    fontWeight: "700",
    color: NAVY,
  },

  avatarEmail: {
    fontSize: 13,
    color: MUTED,
    marginTop: 2,
  },

  changePhoto: {
    marginTop: 8,
    color: NAVY,
    fontWeight: "700",
    fontSize: 13,
  },

  divider: {
    height: 1,
    backgroundColor: BORDER,
    marginVertical: spacing.lg,
  },

  label: {
    fontSize: 13,
    color: MUTED,
    marginBottom: 6,
    fontWeight: "600",
  },

  input: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 12,
    color: NAVY,
    backgroundColor: WHITE,
  },

  readOnly: {
    backgroundColor: "#F1F5F9",
    color: MUTED,
  },

  saveBtn: {
    backgroundColor: NAVY,
    padding: 14,
    borderRadius: radius.md,
    alignItems: "center",
    marginTop: 4,
  },

  saveText: {
    color: WHITE,
    fontWeight: "700",
    fontSize: 15,
  },

  logoutItem: {
    paddingVertical: 10,
  },

  logoutText: {
    fontSize: 15,
    color: RED,
    fontWeight: "600",
  },
});
