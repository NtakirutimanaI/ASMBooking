// Making Google Maps work on as many Android phones as possible.
import React, { useCallback, useEffect, useState } from "react";
import { Linking, Platform } from "react-native";
import { View, Text, TouchableOpacity, StyleSheet } from "../ui/native";
import MaterialCommunityIcons from "../ui/icons";
import { Colors } from "../theme/colors";

// Google Maps' newer renderer ("LATEST") can leave the map blank on older Android phones
// (e.g. Samsung Galaxy S9 / S9+, which stop at Android 10). On Android 10 and older the
// maps use the older, widely supported renderer; newer phones keep the default.
export const MAP_COMPAT_PROPS = Platform.OS === "android" && Number(Platform.Version) < 30 ? { googleRenderer: "LEGACY" } : {};

const WAIT_MS = 12000;

// Google Maps on Android needs the phone's "Google Play services"; when it is missing or out
// of date the map stays empty without any error. useMapWatchdog notices a map that has not
// loaded after 12 seconds; <MapFallback> then explains it and offers "Try again" (a fresh map)
// and "Update Google services" (its Play Store page).
//   const map = useMapWatchdog();
//   <MapView key={map.key} onMapReady={map.onReady} … />
//   {map.failed ? <MapFallback onRetry={map.retry} /> : null}
export function useMapWatchdog(enabled = true) {
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled || Platform.OS === "web" || ready) return undefined;
    const timer = setTimeout(() => setFailed(true), WAIT_MS);
    return () => clearTimeout(timer);
  }, [enabled, ready, attempt]);
  const onReady = useCallback(() => { setReady(true); setFailed(false); }, []);
  const retry = useCallback(() => { setReady(false); setFailed(false); setAttempt((a) => a + 1); }, []);
  return { key: `map-${attempt}`, ready, failed, onReady, retry };
}

const openPlayServices = () => {
  Linking.openURL("market://details?id=com.google.android.gms")
    .catch(() => Linking.openURL("https://play.google.com/store/apps/details?id=com.google.android.gms"))
    .catch(() => {});
};

export function MapFallback({ onRetry, style }) {
  return (
    <View style={[StyleSheet.absoluteFill, s.wrap, style]} testID="map-fallback">
      <View style={s.card}>
        <MaterialCommunityIcons name="map-marker-off-outline" size={30} color={Colors.primary} />
        <Text style={s.title}>The map did not load</Text>
        <Text style={s.text}>Check your internet connection. If it still stays empty, update Google Play services and Google Maps on this phone.</Text>
        <View style={s.row}>
          <TouchableOpacity onPress={onRetry} style={[s.btn, s.btnMain]} accessibilityRole="button" testID="map-retry">
            <Text style={s.btnMainText} keepColor>Try again</Text>
          </TouchableOpacity>
          {Platform.OS === "android" ? (
            <TouchableOpacity onPress={openPlayServices} style={s.btn} accessibilityRole="button" testID="map-update-services">
              <Text style={s.btnText}>Update Google services</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center", padding: 16, backgroundColor: "#E8EEF0" },
  card: { width: "100%", maxWidth: 360, backgroundColor: Colors.white, borderRadius: 14, padding: 16, alignItems: "center", gap: 6, elevation: 3 },
  title: { fontSize: 16, fontWeight: "800", color: Colors.textPrimary },
  text: { fontSize: 13, color: Colors.textSecondary, textAlign: "center", lineHeight: 18 },
  row: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8, marginTop: 6 },
  btn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 8, borderWidth: 1.5, borderColor: Colors.primary },
  btnMain: { backgroundColor: Colors.primary },
  btnMainText: { color: Colors.white, fontWeight: "800", fontSize: 13 },
  btnText: { color: Colors.primary, fontWeight: "800", fontSize: 13 },
});
