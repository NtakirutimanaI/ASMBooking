import React from "react";
import { View, Text, StyleSheet, Image } from "../ui/native";
import { Colors } from "../theme/colors";

export function BrandLogo({ light = false, size = "normal" }) {
  const isCompact = size === "compact";
  return (
    <View style={[styles.container, isCompact && styles.compactContainer]}>
      <Image source={require("../../assets/direct_ride.png")} style={[styles.logo, isCompact && styles.logoCompact]} resizeMode="contain" />
      <View style={styles.texts}>
        <Text style={[styles.name, isCompact && styles.compactName, light && styles.lightName]}>DIRECT RIDE</Text>
        <Text style={[styles.tagline, light && styles.lightTagline]}>Fast, reliable rides</Text>
      </View>
    </View>
  );
}

// The small logo shown in every top bar (passenger, driver and admin).
export function HeaderLogo({ size = 34, style }) {
  return (
    <Image source={require("../../assets/direct_ride.png")} style={[{ width: size, height: size, borderRadius: size * 0.26 }, style]} resizeMode="contain" accessibilityLabel="DIRECT RIDE" />
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "center", gap: 8 },
  compactContainer: { alignItems: "center", gap: 6 },
  logo: { width: 72, height: 72, borderRadius: 20 },
  logoCompact: { width: 48, height: 48, borderRadius: 14 },
  texts: { alignItems: "center" },
  name: { fontSize: 24, fontWeight: "800", color: "#16a34a", textAlign: "center", letterSpacing: 0.2 },
  compactName: { fontSize: 18, color: "#16a34a", textAlign: "center" },
  tagline: { fontSize: 12, color: "rgba(22,163,74,0.85)", textAlign: "center", marginTop: 2 },
  lightName: { color: "#16a34a" },
  lightTagline: { color: "rgba(22,163,74,0.82)" },
});