// Loading look used across the app: only the DIRECT RIDE logo on a white circle with a turning
// gold ring around it (no background, no text).
//   <BrandLoader full />      a page is loading (centred in the space it is given)
//   <BrandLoader />           a list, card or section is loading
//   <BrandLoader overlay />   over the page you are on while the next page loads (PageShell)
// `label` is kept for screen readers only.
// While a newly opened page shows its first loaders, the page stays hidden and the loader is
// shown over the previous page instead (components/PageShell.js).
import React, { useContext, useEffect, useRef } from "react";
import { View, Image, Animated, Easing, StyleSheet } from "../ui/native";
import { Colors } from "../theme/colors";
import { PageLoadContext } from "./pageLoadContext";

export function BrandLoader({ full = false, overlay = false, label = "Loading...", style }) {
  const spin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const page = useContext(PageLoadContext);

  // Tell the page shell a first load is still running (not for the overlay itself).
  useEffect(() => (overlay || !page ? undefined : page.register()), [overlay, page]);

  useEffect(() => {
    const turning = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: true }));
    const breathing = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    turning.start();
    breathing.start();
    return () => { turning.stop(); breathing.stop(); };
  }, [spin, pulse]);

  const big = full || overlay;
  const size = big ? 84 : 60;
  const ring = size + (big ? 18 : 14);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] });

  return (
    <View
      keepColor
      style={[overlay ? null : full ? styles.full : styles.panel, style]}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
    >
      <View style={{ width: ring, height: ring, alignItems: "center", justifyContent: "center" }}>
        <Animated.View
          keepColor
          style={[styles.ring, { width: ring, height: ring, borderRadius: ring / 2, borderWidth: big ? 4 : 3, transform: [{ rotate }] }]}
        />
        <Animated.View
          keepColor
          style={[styles.badge, { width: size, height: size, borderRadius: size / 2, padding: size * 0.17, transform: [{ scale }] }]}
        >
          <Image source={require("../../assets/direct_ride.png")} style={styles.logo} resizeMode="contain" />
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" },
  panel: { height: 150, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" },
  ring: { position: "absolute", borderColor: "rgba(0,86,108,0.14)", borderTopColor: Colors.accent, borderRightColor: Colors.accent },
  badge: {
    backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center",
    shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5,
  },
  logo: { width: "100%", height: "100%" },
});
