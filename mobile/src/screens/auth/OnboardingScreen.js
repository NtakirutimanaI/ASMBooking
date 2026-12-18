import React, { useState } from "react";
import { View, Text, Image, TouchableOpacity, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";

const slides = [
  {
    icon: "car-outline",
    title: "Your ride, simplified",
    description: "Book a ride to any province, district or village in Rwanda with a clear, local flow.",
  },
  {
    icon: "map-marker-radius",
    title: "Know where you’re going",
    description: "Use GPS, map search or structured locations to set your pickup and drop-off.",
  },
  {
    icon: "shield-check",
    title: "Ride with confidence",
    description: "Track your driver, communicate in-app and manage payment from one place.",
  },
];

export function OnboardingScreen({ navigation }) {
  const [index, setIndex] = useState(0);
  const slide = slides[index];
  const isLast = index === slides.length - 1;

  const next = () => {
    if (isLast) {
      navigation.replace("Login");
      return;
    }
    setIndex((current) => Math.min(current + 1, slides.length - 1));
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <StatusBar style="light" backgroundColor={Colors.primary} />
      <View style={styles.top}>
        <Image source={require("../../../assets/direct_ride.png")} style={styles.logo} resizeMode="contain" />
        <View style={styles.brand}>
          <Text style={styles.appName}>DIRECT RIDE</Text>
          <Text style={styles.tagline}>Fast, reliable rides</Text>
        </View>
      </View>

      <View style={styles.body}>
        <View style={styles.iconWrap}>
          <MaterialCommunityIcons name={slide.icon} size={58} color={Colors.accent} />
        </View>
        <Text style={styles.title}>{slide.title}</Text>
        <Text style={styles.description}>{slide.description}</Text>
        <View style={styles.dots}>
          {slides.map((_, dotIndex) => (
            <View key={dotIndex} style={[styles.dot, dotIndex === index && styles.dotActive]} />
          ))}
        </View>
      </View>

      <View style={styles.footer}>
        <TouchableOpacity style={styles.skipWrap} onPress={() => navigation.replace("Login")}>
          <Text style={styles.skip}>Skip</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={next} activeOpacity={0.85}>
          <Text style={styles.buttonText}>{isLast ? "Get Started" : "Next"}</Text>
          <MaterialCommunityIcons name="arrow-right" size={20} color={Colors.primary} style={styles.buttonIcon} />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  top: { flexDirection: "column", alignItems: "center", paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: 10 },
  logo: { width: 80, height: 80 },
  brand: { alignItems: "center", width: 80 },
  appName: { fontSize: 22, fontWeight: "800", color: "#16a34a", textAlign: "center" },
  tagline: { fontSize: 12, color: "rgba(22,163,74,0.85)", textAlign: "center", marginTop: 2 },
  body: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl },
  iconWrap: {
    width: 148,
    height: 148,
    borderRadius: 74,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xl,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  title: { fontSize: 28, fontWeight: "800", color: Colors.white, textAlign: "center" },
  description: { fontSize: 15, lineHeight: 22, color: "rgba(255,255,255,0.82)", textAlign: "center", marginTop: spacing.md, paddingHorizontal: spacing.lg },
  dots: { flexDirection: "row", alignItems: "center", marginTop: spacing.xl, gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.35)" },
  dotActive: { width: 26, borderRadius: 999, backgroundColor: Colors.accent },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  skipWrap: { paddingVertical: spacing.sm },
  skip: { color: "rgba(255,255,255,0.8)", fontWeight: "600" },
  button: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.accent, borderRadius: radius.md, paddingVertical: 14, paddingHorizontal: 20 },
  buttonText: { color: Colors.primary, fontSize: 15, fontWeight: "800" },
  buttonIcon: { marginLeft: spacing.sm },
});
