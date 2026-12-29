// Green "Call" button with a phone icon: opens the phone's dialer on the given number.
// useSupportPhone() gives the DIRECT RIDE support number set by the admin (Settings > Contact).
import React, { useEffect, useState } from "react";
import { TouchableOpacity, Text, Linking, Alert, StyleSheet } from "../ui/native";
import MaterialCommunityIcons from "../ui/icons";
import { getAuthConfig } from "../services/api";

const GREEN = "#15803D";
let cachedSupportPhone = null;

export const dial = (phone) => {
  const number = String(phone || "").replace(/[^\d+]/g, "");
  if (!number) return;
  Linking.openURL(`tel:${number}`).catch(() => Alert.alert("Call", String(phone)));
};

export function useSupportPhone() {
  const [phone, setPhone] = useState(cachedSupportPhone || "");
  useEffect(() => {
    let alive = true;
    getAuthConfig()
      .then((r) => { cachedSupportPhone = r.data?.contact?.phone || ""; if (alive) setPhone(cachedSupportPhone); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  return phone;
}

// icon: only the round phone icon (chat header). Otherwise a pill with the icon and "Call".
export function CallButton({ phone, label = "Call", icon = false, style, testID }) {
  if (!phone) return null;
  if (icon) {
    return (
      <TouchableOpacity onPress={() => dial(phone)} style={[styles.round, style]} accessibilityRole="button" accessibilityLabel={`${label} ${phone}`} testID={testID} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
        <MaterialCommunityIcons name="phone" size={20} color="#FFFFFF" keepColor />
      </TouchableOpacity>
    );
  }
  return (
    <TouchableOpacity onPress={() => dial(phone)} style={[styles.pill, style]} accessibilityRole="button" accessibilityLabel={`${label} ${phone}`} testID={testID}>
      <MaterialCommunityIcons name="phone" size={16} color="#FFFFFF" keepColor />
      <Text style={styles.pillText} keepColor>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  round: { width: 38, height: 38, borderRadius: 19, backgroundColor: GREEN, alignItems: "center", justifyContent: "center" },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: GREEN, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 },
  pillText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
});
