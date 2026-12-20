import React, { useCallback, useEffect, useState } from "react";
import {
  View, Text, TouchableOpacity, Switch, StyleSheet, Alert, TextInput,
  ActivityIndicator, ScrollView, SafeAreaView, StatusBar,
} from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getDriverAvailability, toggleAvailability, getVerificationStatus } from "../../services/api";

const NAVY = "#101C32";
const GREEN = "#16A34A";
const LIGHT_GREEN = "#DCFCE7";
const BACKGROUND = "#F5F7FA";
const MUTED = "#64748B";
const BORDER = "#E2E8F0";
const WHITE = "#FFFFFF";
const RED = "#DC2626";

const SERVICE_CATEGORIES = [
  { key: "car", label: "Car", icon: "car" },
  { key: "van", label: "Van", icon: "van-passenger" },
  { key: "bike", label: "Bike", icon: "motorbike" },
  { key: "auto", label: "Auto", icon: "car-hatchback" },
];

export function DriverAvailabilityScreen() {
  const [isOnline, setIsOnline] = useState(false);
  const [availabilityFrom, setAvailabilityFrom] = useState("08:00");
  const [availabilityTo, setAvailabilityTo] = useState("18:00");
  const [categories, setCategories] = useState(["car"]);
  const [verification, setVerification] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const isVerified = verification?.verificationStatus === "approved";

  const load = useCallback(async () => {
    try {
      const [availRes, verRes] = await Promise.all([
        getDriverAvailability().catch(() => null),
        getVerificationStatus().catch(() => null),
      ]);
      if (availRes?.data) {
        const d = availRes.data;
        setIsOnline(!!d.isOnline);
        if (d.availabilityFrom) setAvailabilityFrom(d.availabilityFrom);
        if (d.availabilityTo) setAvailabilityTo(d.availabilityTo);
        if (Array.isArray(d.categories)) setCategories(d.categories);
      }
      if (verRes?.data) setVerification(verRes.data);
    } catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async (patch) => {
    setSaving(true);
    try {
      const res = await toggleAvailability({ isOnline, availabilityFrom, availabilityTo, categories, ...patch });
      const d = res.data || {};
      if (d.isOnline !== undefined) setIsOnline(!!d.isOnline);
      if (d.availabilityFrom) setAvailabilityFrom(d.availabilityFrom);
      if (d.availabilityTo) setAvailabilityTo(d.availabilityTo);
      if (Array.isArray(d.categories)) setCategories(d.categories);
      Alert.alert("Saved", "Availability updated.");
    } catch (e) {
      Alert.alert("Update failed", e.message || "Could not update availability");
    } finally { setSaving(false); }
  };

  const setOnline = async (value) => {
    if (value && !isVerified) {
      Alert.alert(
        "Verification required",
        "Your driver account must be approved before you can go online."
      );
      return;
    }
    setIsOnline(value);
    save({ isOnline: value });
  };

  const toggleCategory = (key) => {
    const updated = categories.includes(key)
      ? categories.filter((c) => c !== key)
      : [...categories, key];
    if (updated.length === 0) {
      Alert.alert("Select a service", "You must select at least one service category.");
      return;
    }
    setCategories(updated);
    if (isOnline) {
      save({ isOnline: true, categories: updated });
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={WHITE} />
      <View style={styles.header}>
        <Text style={styles.title}>Availability</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={GREEN} />
          </View>
        ) : (
          <>
            {/* VERIFICATION STATUS */}
            {verification && verification.verificationStatus !== "approved" && (
              <View style={styles.verificationBanner}>
                <View style={styles.verificationIcon}>
                  <MaterialCommunityIcons
                    name={verification.verificationStatus === "rejected" ? "alert-circle-outline" : "shield-alert-outline"}
                    size={24}
                    color="#C2410C"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.verificationTitle}>
                    {verification.verificationStatus === "rejected" ? "Application rejected" : "Verification pending"}
                  </Text>
                  <Text style={styles.verificationDescription}>
                    {verification.verificationStatus === "rejected"
                      ? verification.rejectionReason || "Please review and resubmit your documents."
                      : "Complete your driver registration to go online."}
                  </Text>
                </View>
              </View>
            )}

            {/* ONLINE STATUS */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Driver status</Text>
                <Text style={styles.sectionSubtitle}>
                  {isOnline ? "Online — receiving ride requests" : "Offline — ride requests paused"}
                </Text>
              </View>

              <View style={styles.toggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.toggleLabel}>Available for rides</Text>
                  <Text style={styles.toggleSubtitle}>
                    {isOnline ? "You're online and accepting ride requests." : "Go online when you're ready to drive."}
                  </Text>
                </View>
                <Switch
                  value={isOnline}
                  onValueChange={setOnline}
                  trackColor={{ false: "#CBD5E1", true: "#86EFAC" }}
                  thumbColor={isOnline ? GREEN : "#F8FAFC"}
                  disabled={saving || !isVerified}
                />
              </View>

              {!isVerified && (
                <View style={styles.unverifiedNote}>
                  <MaterialCommunityIcons name="shield-alert-outline" size={16} color="#D97706" />
                  <Text style={styles.unverifiedText}>
                    Complete verification to go online.
                  </Text>
                </View>
              )}
            </View>

            {/* SERVICE CATEGORIES */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Preferred service categories</Text>
                <Text style={styles.sectionSubtitle}>
                  Select at least one category you can serve.
                </Text>
              </View>
              <View style={styles.categoryList}>
                {SERVICE_CATEGORIES.map((category) => {
                  const active = categories.includes(category.key);
                  return (
                    <TouchableOpacity
                      key={category.key}
                      style={[styles.categoryChip, active && styles.categoryChipActive]}
                      onPress={() => toggleCategory(category.key)}
                      disabled={saving}
                      activeOpacity={0.8}
                    >
                      <MaterialCommunityIcons
                        name={category.icon}
                        size={19}
                        color={active ? WHITE : NAVY}
                      />
                      <Text style={[styles.categoryText, active && styles.categoryTextActive]}>
                        {category.label}
                      </Text>
                      {active && <MaterialCommunityIcons name="check-circle" size={14} color={WHITE} />}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* TIME WINDOW */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Working hours</Text>
                <Text style={styles.sectionSubtitle}>
                  Set your daily availability window.
                </Text>
              </View>
              <Text style={styles.label}>Available from (HH:MM)</Text>
              <TextInput
                style={styles.input}
                value={availabilityFrom}
                onChangeText={setAvailabilityFrom}
                placeholder="08:00"
                keyboardType="numeric"
                maxLength={5}
              />
              <Text style={styles.label}>Available to (HH:MM)</Text>
              <TextInput
                style={styles.input}
                value={availabilityTo}
                onChangeText={setAvailabilityTo}
                placeholder="18:00"
                keyboardType="numeric"
                maxLength={5}
              />
              <TouchableOpacity style={styles.saveBtn} onPress={() => save({ availabilityFrom, availabilityTo })} disabled={saving}>
                {saving ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <>
                    <MaterialCommunityIcons name="content-save-outline" size={20} color="#fff" style={styles.saveIcon} />
                    <Text style={styles.saveText}>Save working hours</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            <View style={styles.noteBox}>
              <MaterialCommunityIcons name="information-outline" size={18} color={MUTED} />
              <Text style={styles.noteText}>
                If a passenger requests a ride outside your working window, you can propose an alternative time from the trip screen.
              </Text>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },

  header: {
    padding: spacing.lg,
    backgroundColor: WHITE,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },

  title: {
    fontSize: 20,
    fontWeight: "900",
    color: NAVY,
  },

  scrollContent: {
    padding: spacing.md,
    paddingBottom: 40,
  },

  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  verificationBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFF7ED",
    borderWidth: 1,
    borderColor: "#FED7AA",
    padding: 13,
    borderRadius: 16,
    marginBottom: 16,
    gap: 10,
  },

  verificationIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#FFEDD5",
    alignItems: "center",
    justifyContent: "center",
  },

  verificationTitle: {
    color: "#9A3412",
    fontSize: 13,
    fontWeight: "900",
  },

  verificationDescription: {
    color: "#9A3412",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },

  card: {
    backgroundColor: WHITE,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 16,
  },

  cardHeader: {
    marginBottom: 14,
  },

  sectionTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: NAVY,
  },

  sectionSubtitle: {
    color: MUTED,
    fontSize: 11,
    marginTop: 4,
  },

  toggleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  toggleLabel: {
    fontSize: 14,
    fontWeight: "800",
    color: NAVY,
  },

  toggleSubtitle: {
    fontSize: 11,
    color: MUTED,
    marginTop: 2,
  },

  unverifiedNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
    backgroundColor: "#FEF3C7",
    borderRadius: radius.md,
    padding: 10,
    borderWidth: 1,
    borderColor: "#FDE68A",
  },

  unverifiedText: {
    color: "#92400E",
    fontSize: 11,
    fontWeight: "700",
  },

  categoryList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  categoryChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },

  categoryChipActive: {
    backgroundColor: GREEN,
    borderColor: GREEN,
  },

  categoryText: {
    fontSize: 11,
    color: NAVY,
    fontWeight: "800",
  },

  categoryTextActive: {
    color: WHITE,
  },

  label: {
    fontSize: 13,
    color: MUTED,
    fontWeight: "700",
    marginTop: 12,
    marginBottom: 6,
  },

  input: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: radius.md,
    padding: 12,
    color: NAVY,
    backgroundColor: WHITE,
  },

  saveBtn: {
    backgroundColor: GREEN,
    padding: 14,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    marginTop: 4,
  },

  saveIcon: {
    marginRight: 8,
  },

  saveText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 13,
  },

  noteBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: "#F1F5F9",
    borderRadius: radius.md,
    padding: 12,
    marginTop: 16,
    borderWidth: 1,
    borderColor: BORDER,
  },

  noteText: {
    color: MUTED,
    fontSize: 12,
    lineHeight: 18,
    flex: 1,
  },
});
