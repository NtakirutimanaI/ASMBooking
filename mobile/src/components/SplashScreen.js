// Opening screen shown when the app starts: map lines, the DIRECT RIDE logo in the centre and a
// city skyline along the bottom. Shown while the saved sign-in is checked, then the app moves on.
import React from "react";
import { View, Image, StyleSheet } from "../ui/native";
import { StatusBar } from "../ui/statusBar";
import { Colors } from "../theme/colors";
import { MapLines, Skyline } from "./BrandBackdrop";

export function SplashScreen() {
  return (
    <View style={styles.container} accessibilityLabel="DIRECT RIDE is starting">
      <StatusBar style="light" backgroundColor={Colors.primaryDark} />
      <MapLines />
      <View style={styles.center}>
        <View style={styles.badge}>
          <Image source={require("../../assets/direct_ride.png")} style={styles.logo} resizeMode="contain" />
        </View>
      </View>
      <Skyline color={Colors.primaryDark} height={84} style={styles.skyline} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  badge: {
    width: 132, height: 132, borderRadius: 66, backgroundColor: Colors.white,
    alignItems: "center", justifyContent: "center", padding: 22,
    shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  logo: { width: "100%", height: "100%" },
  skyline: { position: "absolute", left: 0, right: 0, bottom: 0 },
});
