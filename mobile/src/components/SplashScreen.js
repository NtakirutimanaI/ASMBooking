import React from "react";
import { View, Text, Image, ActivityIndicator, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Colors, spacing, radius } from "../theme/colors";

export function SplashScreen({ loading = true }) {
  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.content}>
        <View style={styles.logoWrap}>
          <Image source={require("../../assets/direct_ride.png")} style={styles.logo} resizeMode="contain" />
        </View>
        <Text style={styles.appName}>DIRECT RIDE</Text>
        <Text style={styles.tagline}>Fast, reliable rides</Text>
        {loading ? <ActivityIndicator size="small" color={Colors.accent} style={styles.loader} /> : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  content: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl },
  logoWrap: { width: 140, height: 140, borderRadius: 32, backgroundColor: Colors.white, alignItems: "center", justifyContent: "center", padding: 20 },
  logo: { width: "100%", height: "100%" },
  appName: { fontSize: 32, fontWeight: "800", color: "#16a34a", marginTop: spacing.lg },
  tagline: { fontSize: 15, color: "rgba(255,255,255,0.82)", marginTop: spacing.xs },
  loader: { marginTop: spacing.lg },
});
