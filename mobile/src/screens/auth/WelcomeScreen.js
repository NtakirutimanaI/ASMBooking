// First screen for signed-out users: the DIRECT RIDE logo, name and tagline over map lines and a
// city skyline, then a large "Sign up" button and a "Login" link.
import React from "react";
import { View, Text, Image, TouchableOpacity, StyleSheet } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { StatusBar } from "../../ui/statusBar";
import { Colors } from "../../theme/colors";
import { MapLines, Skyline } from "../../components/BrandBackdrop";

export function WelcomeScreen({ navigation }) {
  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor={Colors.primaryDark} />
      <View style={styles.hero}>
        <MapLines />
        <SafeAreaView edges={["top"]} style={styles.brand}>
          <View style={styles.badge}>
            <Image source={require("../../../assets/direct_ride.png")} style={styles.logo} resizeMode="contain" />
          </View>
          <Text style={styles.name}>DIRECT RIDE</Text>
          <Text style={styles.tagline}>Fast, reliable rides</Text>
        </SafeAreaView>
        <Skyline color={Colors.primaryDark} height={80} style={styles.skyline} />
      </View>

      <SafeAreaView edges={["bottom"]} style={styles.actions}>
        <TouchableOpacity
          style={styles.signUp}
          onPress={() => navigation.navigate("Register")}
          accessibilityRole="button"
          testID="welcome-signup"
        >
          <Text style={styles.signUpText}>SIGN UP</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.login}
          onPress={() => navigation.navigate("Login")}
          accessibilityRole="button"
          testID="welcome-login"
        >
          <Text style={styles.loginText}>Login</Text>
        </TouchableOpacity>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primaryDark },
  hero: { flex: 1, backgroundColor: Colors.primary, overflow: "hidden" },
  brand: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 70, paddingHorizontal: 24 },
  badge: {
    width: 120, height: 120, borderRadius: 60, backgroundColor: Colors.white,
    alignItems: "center", justifyContent: "center", padding: 20,
    shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  logo: { width: "100%", height: "100%" },
  name: { marginTop: 14, fontSize: 34, fontWeight: "800", color: Colors.white, letterSpacing: 0.5 },
  tagline: { marginTop: 4, fontSize: 15, color: "rgba(255,255,255,0.75)" },
  skyline: { position: "absolute", left: 0, right: 0, bottom: 0 },
  actions: { backgroundColor: Colors.primaryDark, paddingHorizontal: 20, paddingTop: 48, paddingBottom: 28 },
  signUp: { height: 56, borderRadius: 6, backgroundColor: Colors.accent, alignItems: "center", justifyContent: "center" },
  signUpText: { fontSize: 17, fontWeight: "800", color: Colors.primaryDark, letterSpacing: 0.6 },
  login: { height: 56, alignItems: "center", justifyContent: "center", marginTop: 12 },
  loginText: { fontSize: 17, fontWeight: "700", color: Colors.white },
});
