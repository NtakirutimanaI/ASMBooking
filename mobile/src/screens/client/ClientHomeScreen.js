// Passenger home: a menu button, the notifications bell and "Your destination" on top, the
// live map with the cars around the passenger, a button to re-centre the map and "Add place".
// Everything else (booking options, payment, vouchers, rides, wallet, support) is on the
// Book Ride page or in the sidebar.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { HeaderLogo } from "../../components/BrandLogo";
import { View, Text, TouchableOpacity, StyleSheet, Alert, useWindowDimensions } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { StatusBar } from "../../ui/statusBar";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import * as Location from "expo-location";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../components/LanguageContext";
import { FirstRunPrompts, requestLocationOnce } from "../../components/FirstRunPrompts";
import { MapPanel } from "../../components/MapPanel";
import { MapLines } from "../../components/BrandBackdrop";
import { getNearbyDrivers } from "../../services/api";
import { NotificationBell } from "../../components/NotificationBell";
import { reverseGeocode } from "../../services/maps";

// Kigali centre until the phone's position is known, so nearby cars still show.
const KIGALI = { latitude: -1.9441, longitude: 30.0619 };
const TRACK_EVERY_MS = 8000; // how often the cars on the map are refreshed
const NEARBY_KM = 3;
// Saved in Settings > Favorite places; each one gets a round button on the map.
const FAVORITES = [
  { key: "home", label: "Home", icon: "home" },
  { key: "work", label: "Work", icon: "office-building" },
  { key: "school", label: "School", icon: "school" },
];
// Short names for the round buttons. "Home" elsewhere means the start page ("Accueil"), so
// these are written out per language instead of going through the dictionary.
const PLACE_NAMES = {
  en: { home: "Home", work: "Work", school: "School" },
  fr: { home: "Domicile", work: "Travail", school: "École" },
  rw: { home: "Mu rugo", work: "Ku kazi", school: "Ku ishuri" },
};

export function ClientHomeScreen() {
  const navigation = useNavigation();
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const { width } = useWindowDimensions();
  // Three round buttons must fit across any phone.
  const circle = Math.min(100, Math.round(width * 0.22));
  const circleStyle = { width: circle, height: circle, borderRadius: circle / 2 };
  const names = PLACE_NAMES[language] || PLACE_NAMES.en;

  const [me, setMe] = useState({ ...KIGALI, address: "", province: "", district: "", village: "", located: false });
  const [centerKey, setCenterKey] = useState(0);
  const [cars, setCars] = useState([]);
  const meRef = useRef(me);
  meRef.current = me;

  const openDrawer = () => {
    if (typeof navigation.openDrawer === "function") navigation.openDrawer();
    else navigation.dispatch?.({ type: "OPEN_DRAWER" });
  };
  // "Your destination" opens the From / To page; "Add place" opens Settings (favourite places).
  // destination: a saved place, filled in as "To:" on the From / To page.
  const planTrip = (destination) => navigation.navigate("PlanTrip", { from: Date.now(), pickup: me.located && me.address ? me : null, destination: destination || null });
  const favorites = user?.favoritePlaces || {};
  const saved = FAVORITES.filter((f) => Number.isFinite(Number(favorites[f.key]?.latitude))).map((f) => ({ ...f, place: favorites[f.key] }));

  // Where the passenger is. Quiet when called on its own; the locate button reports problems.
  const locate = useCallback(async (loud = false) => {
    try {
      const { status } = await requestLocationOnce();
      if (status !== "granted") {
        if (loud) Alert.alert(t("Location"), t("Please allow location access to center the map."));
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = pos.coords;
      setMe((prev) => ({ ...prev, latitude, longitude, located: true }));
      setCenterKey((k) => k + 1);
      const geo = await reverseGeocode(latitude, longitude).catch(() => null);
      if (geo) setMe((prev) => ({ ...prev, address: geo.address || "", province: geo.province || "", district: geo.district || "", village: geo.village || "" }));
    } catch {
      if (loud) Alert.alert(t("Location"), t("Could not get current location. Enable GPS on your device."));
    }
  }, [t]);

  useEffect(() => { locate(false); }, [locate]);

  // Live cars: refreshed every few seconds while Home is on screen.
  const trackCars = useCallback(async () => {
    const { latitude, longitude } = meRef.current;
    try {
      const res = await getNearbyDrivers(latitude, longitude, NEARBY_KM);
      setCars((res.data || []).map((d) => ({
        id: d._id,
        name: d.name,
        vehicle: d.vehicleType || "Car",
        plate: d.plateNumber || "",
        distance: d.distance != null ? `${d.distance} km` : "",
        lastLocation: d.lastLocation,
        heading: d.lastLocation?.heading,
      })));
    } catch {
      // Keep the cars already shown; the next refresh tries again.
    }
  }, []);

  useEffect(() => { trackCars(); }, [me.latitude, me.longitude, trackCars]);

  useFocusEffect(useCallback(() => {
    trackCars();
    const timer = setInterval(trackCars, TRACK_EVERY_MS);
    return () => clearInterval(timer);
  }, [trackCars]));

  return (
    <View style={styles.page}>
      <StatusBar style="light" backgroundColor={Colors.primaryDark} />
      {/* After sign-up: location, notifications, then saving a way to pay. */}
      <FirstRunPrompts />

      <SafeAreaView edges={["top"]} style={styles.header}>
        <MapLines opacity={0.08} />
        <View style={styles.topRow}>
          <TouchableOpacity onPress={openDrawer} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t("Open menu")} testID="home-menu">
            <MaterialCommunityIcons name="menu" size={30} color={Colors.white} />
          </TouchableOpacity>
          <HeaderLogo size={40} />
          <NotificationBell color={Colors.white} size={27} />
        </View>
        <TouchableOpacity onPress={() => planTrip()} activeOpacity={0.9} style={styles.search} accessibilityRole="button" testID="home-destination">
          <MaterialCommunityIcons name="map-marker" size={24} color="#9AA5AB" />
          <View style={styles.searchLine} />
          <Text style={styles.searchText}>{t("Your destination")}</Text>
        </TouchableOpacity>
      </SafeAreaView>

      <View style={styles.mapWrap}>
        <MapPanel bare pickup={me} nearbyDrivers={cars} centerKey={centerKey} style={StyleSheet.absoluteFill} />
        <TouchableOpacity onPress={() => locate(true)} style={styles.locateBtn} accessibilityRole="button" accessibilityLabel={t("Center map on GPS location")} testID="home-locate">
          <MaterialCommunityIcons name="crosshairs-gps" size={24} color="#5F6B71" />
        </TouchableOpacity>
        <View style={styles.places} pointerEvents="box-none">
          {saved.map((p) => (
            <TouchableOpacity key={p.key} onPress={() => planTrip(p.place)} style={[styles.addPlace, circleStyle]} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={`${names[p.key]}: ${p.place.address}`} testID={`home-place-${p.key}`}>
              <MaterialCommunityIcons name={p.icon} size={30} color="#9AA5AB" />
              <Text style={styles.addPlaceText} numberOfLines={1}>{names[p.key]}</Text>
            </TouchableOpacity>
          ))}
          {saved.length < FAVORITES.length ? (
            <TouchableOpacity onPress={() => navigation.navigate("ClientSettings")} style={[styles.addPlace, circleStyle]} activeOpacity={0.85} accessibilityRole="button" testID="home-add-place">
              <MaterialCommunityIcons name="map-marker-plus" size={30} color="#9AA5AB" />
              <Text style={styles.addPlaceText}>{t("Add place")}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.primaryDark },
  header: { backgroundColor: Colors.primaryDark, paddingHorizontal: 20, paddingBottom: 46, overflow: "hidden" },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 14, paddingBottom: 22 },
  iconBtn: { padding: 4 },
  search: { height: 50, borderRadius: 4, backgroundColor: Colors.white, flexDirection: "row", alignItems: "center", paddingHorizontal: 14 },
  searchLine: { width: 1, height: 30, backgroundColor: "#E1E5E8", marginHorizontal: 14 },
  searchText: { flex: 1, color: "#8A969C", fontSize: 15.5, fontWeight: "600" },
  mapWrap: { flex: 1, backgroundColor: "#EEF1F3" },
  locateBtn: { position: "absolute", top: 18, right: 14, width: 44, height: 44, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.92)", alignItems: "center", justifyContent: "center", elevation: 3 },
  places: { position: "absolute", left: 0, right: 0, bottom: 26, flexDirection: "row", justifyContent: "space-evenly", paddingHorizontal: 12 },
  addPlace: { width: 100, height: 100, borderRadius: 50, backgroundColor: Colors.white, alignItems: "center", justifyContent: "center", elevation: 6, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
  addPlaceText: { marginTop: 4, color: Colors.primary, fontSize: 13, fontWeight: "700" },
});
