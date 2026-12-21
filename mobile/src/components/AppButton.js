import React from "react";
import { TouchableOpacity, Text, ActivityIndicator, StyleSheet } from "../ui/native";
import { Colors } from "../theme/colors";

export function AppButton({ title, onPress, loading = false, outline = false, style }) {
  return (
    <TouchableOpacity
      style={[
        styles.button,
        outline && styles.outline,
        loading && styles.disabled,
        style,
      ]}
      onPress={onPress}
      disabled={loading}
      activeOpacity={0.88}
    >
      {loading ? <ActivityIndicator size="small" color={outline ? Colors.primary : Colors.white} /> : <Text style={[styles.text, outline && styles.outlineText]}>{title}</Text>}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  outline: {
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: Colors.primary,
  },
  disabled: { opacity: 0.7 },
  text: { color: Colors.white, fontSize: 15, fontWeight: "700" },
  outlineText: { color: Colors.primary },
});