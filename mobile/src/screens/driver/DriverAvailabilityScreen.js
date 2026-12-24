import React, { useCallback, useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Alert, TextInput, ActivityIndicator, ScrollView } from "../../ui/native";
import MaterialCommunityIcons from "../../ui/icons";
import { PageHeader } from "../../components/ui/Kit";
import { useLanguage } from "../../components/LanguageContext";
import { spacing, radius } from "../../theme/colors";
import { getDriverAvailability, toggleAvailability } from "../../services/api";

const NAVY = "#003D50";
const GREEN = "#00566C";
const BACKGROUND = "#F5F6F7";
const MUTED = "#7A868C";
const BORDER = "#ECEEEF";
const WHITE = "#FFFFFF";

const SERVICE_CATEGORIES = [
  { key: "car", label: "Car", icon: "car" },
  { key: "van", label: "Van", icon: "van-passenger" },
  { key: "bike", label: "Bike", icon: "motorbike" },
  { key: "auto", label: "Auto", icon: "car-hatchback" },
];

export function DriverAvailabilityScreen() {
  const { t } = useLanguage();
  const [availabilityFrom, setAvailabilityFrom] = useState("08:00");
  const [availabilityTo, setAvailabilityTo] = useState("18:00");
  const [categories, setCategories] = useState(["car"]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const availRes = await getDriverAvailability().catch(() => null);
      if (availRes?.data) {
        const d = availRes.data;
        if (d.availabilityFrom) setAvailabilityFrom(d.availabilityFrom);
        if (d.availabilityTo) setAvailabilityTo(d.availabilityTo);
        if (Array.isArray(d.categories)) setCategories(d.categories);
      }
    } catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async (patch) => {
    setSaving(true);
    try {
      // The online status is not sent: it is switched on Home and stays as it is.
      const res = await toggleAvailability({ availabilityFrom, availabilityTo, categories, ...patch });
      const d = res.data || {};
      if (d.availabilityFrom) setAvailabilityFrom(d.availabilityFrom);
      if (d.availabilityTo) setAvailabilityTo(d.availabilityTo);
      if (Array.isArray(d.categories)) setCategories(d.categories);
      Alert.alert("Saved", "Availability updated.");
    } catch (e) {
      Alert.alert("Update failed", e.message || "Could not update availability");
    } finally { setSaving(false); }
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
    // Saved at once, online or not (going online is on Home).
    save({ categories: updated });
  };

  return (
    <View style={styles.container}>
      <PageHeader title={t("Availability")} menu />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={GREEN} />
          </View>
        ) : (
          <>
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
                        size={24}
                        color={active ? WHITE : NAVY}
                      />
                      <Text style={[styles.categoryText, active && styles.categoryTextActive]} numberOfLines={1}>
                        {t(category.label)}
                      </Text>
                      {active && <MaterialCommunityIcons name="check-circle" size={15} color={WHITE} style={styles.categoryCheck} />}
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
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

  // The four categories side by side on one row, each the same width.
  categoryList: {
    flexDirection: "row",
    gap: 8,
  },

  categoryChip: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 10,
    paddingHorizontal: 4,
    paddingVertical: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },

  categoryChipActive: {
    backgroundColor: GREEN,
    borderColor: GREEN,
  },

  categoryCheck: {
    position: "absolute",
    top: 4,
    right: 4,
  },

  categoryText: {
    fontSize: 12.5,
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
