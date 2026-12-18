import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, Switch, StyleSheet, Alert, TextInput, ActivityIndicator, ScrollView } from "react-native";
import { StatusBar } from "expo-status-bar";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getDriverAvailability, toggleAvailability } from "../../services/api";

export function DriverAvailabilityScreen() {
  const [isOnline, setIsOnline] = useState(false);
  const [availabilityFrom, setAvailabilityFrom] = useState("08:00");
  const [availabilityTo, setAvailabilityTo] = useState("18:00");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await getDriverAvailability();
        const d = res.data || {};
        setIsOnline(!!d.isOnline);
        if (d.availabilityFrom) setAvailabilityFrom(d.availabilityFrom);
        if (d.availabilityTo) setAvailabilityTo(d.availabilityTo);
      } catch {}
      finally { setLoading(false); }
    })();
  }, []);

  const save = async (patch) => {
    setSaving(true);
    try {
      const res = await toggleAvailability({ isOnline, availabilityFrom, availabilityTo, ...patch });
      const d = res.data || {};
      if (d.isOnline !== undefined) setIsOnline(!!d.isOnline);
      if (d.availabilityFrom) setAvailabilityFrom(d.availabilityFrom);
      if (d.availabilityTo) setAvailabilityTo(d.availabilityTo);
      if (patch.isOnline !== undefined || patch.availabilityFrom || patch.availabilityTo) Alert.alert("Saved", "Availability updated.");
    } catch (e) {
      Alert.alert("Update failed", e.message || "Could not update availability");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}><Text style={styles.title}>Availability</Text></View>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.titleText}>Set your availability</Text>
          <Text style={styles.subtitle}>Go online and set the time window when you can accept rides.</Text>
          {loading ? <ActivityIndicator color={Colors.primary} /> : (
            <>
              <View style={styles.toggleRow}>
                <Text style={styles.toggleLabel}>Online</Text>
                <Switch value={isOnline} onValueChange={(v) => { setIsOnline(v); save({ isOnline: v }); }} disabled={saving} trackColor={{ false: Colors.border, true: Colors.success }} />
              </View>
              <Text style={styles.statusText}>{isOnline ? "You are online and available for rides." : "You are offline. Ride requests are paused."}</Text>

              <Text style={styles.label}>Available from (HH:MM)</Text>
              <TextInput style={styles.input} value={availabilityFrom} onChangeText={setAvailabilityFrom} placeholder="08:00" />
              <Text style={styles.label}>Available to (HH:MM)</Text>
              <TextInput style={styles.input} value={availabilityTo} onChangeText={setAvailabilityTo} placeholder="18:00" />

              <TouchableOpacity style={styles.saveBtn} onPress={() => save({ availabilityFrom, availabilityTo })} disabled={saving}>
                {saving ? <ActivityIndicator size="small" color="#fff" /> : (
                  <>
                    <MaterialCommunityIcons name="content-save-outline" size={20} color="#fff" style={styles.saveIcon} />
                    <Text style={styles.saveText}>Save Availability Time</Text>
                  </>
                )}
              </TouchableOpacity>
              <Text style={styles.note}>If a passenger requests a time outside your window, open the ride and propose another time.</Text>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { padding: spacing.lg, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  title: { fontSize: 20, fontWeight: "700", color: Colors.textPrimary },
  scrollContent: { padding: spacing.md, paddingBottom: 32, flexGrow: 1 },
  card: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.lg },
  titleText: { fontSize: 20, fontWeight: "700", color: Colors.textPrimary, marginBottom: 8 },
  subtitle: { fontSize: 14, color: Colors.textSecondary, marginBottom: 16 },
  toggleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  toggleLabel: { fontSize: 18, fontWeight: "600", color: Colors.textPrimary },
  statusText: { fontSize: 13, color: Colors.textSecondary, marginTop: 12, marginBottom: 12, lineHeight: 18 },
  label: { fontSize: 13, color: Colors.textSecondary, marginBottom: 6, fontWeight: "600" },
  input: { borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, padding: 12, marginBottom: 12, color: Colors.textPrimary, backgroundColor: "#fff" },
  saveBtn: { backgroundColor: Colors.primary, padding: 14, borderRadius: radius.md, alignItems: "center", marginTop: 4, flexDirection: "row", justifyContent: "center" },
  saveIcon: { marginRight: 8 },
  saveText: { color: "#fff", fontWeight: "700" },
  note: { fontSize: 12, color: Colors.textSecondary, marginTop: 12, lineHeight: 18 },
});
