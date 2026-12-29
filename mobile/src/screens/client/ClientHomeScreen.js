// Passenger home: a menu button, the notifications bell and "Your destination" on top, the
// live map with the cars around the passenger, a button to re-centre the map and "Add place".
// Everything else (booking options, payment, vouchers, rides, wallet, support) is on the
// Book Ride page or in the sidebar.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { HeaderLogo } from "../../components/BrandLogo";
import { View, Text, TouchableOpacity, Pressable, StyleSheet, Alert, useWindowDimensions } from "../../ui/native";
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
import { getNearbyDrivers, getMyRides, updateProfile } from "../../services/api";
import { PlacePicker } from "../../components/PlacePicker";
import { SlideUpIn } from "../../components/Motion";

// A completed trip from the last 7 days that the passenger has not rated yet (newest first).
const RATE_WITHIN_MS = 7 * 24 * 3600 * 1000;
const unratedTrip = (rides) => (rides || [])
  .filter((r) => r.status === "completed" && r.driver && typeof r.driver === "object" && !r.ratedByPassenger && Date.now() - new Date(r.rideEndTime || r.updatedAt || r.createdAt).getTime() < RATE_WITHIN_MS)
  .sort((a, b) => new Date(b.rideEndTime || b.createdAt) - new Date(a.rideEndTime || a.createdAt))[0] || null;
const skippedRatings = new Set(); // "Later" hides a reminder until the app is opened again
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
  const { user, setUser } = useAuth();
  // "Add place": choose Home, Work or School (the ones not saved yet), then the place; saved to
  // the account straight away (also shown in Settings > Favourite places).
  const [adding, setAdding] = useState(""); // home | work | school
  const [savingPlace, setSavingPlace] = useState(false);
  const firstName = String(user?.name || "").trim().split(" ")[0];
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
  const missing = FAVORITES.filter((f) => !saved.some((x) => x.key === f.key));
  const addPlace = () => {
    if (missing.length === 1) { setAdding(missing[0].key); return; }
    Alert.alert(t("Add place"), t("Which place do you want to add?"), [
      ...missing.map((f) => ({ text: names[f.key], onPress: () => setAdding(f.key) })),
      { text: t("Cancel"), style: "cancel" },
    ]);
  };
  const savePlace = async (kind, place) => {
    setAdding("");
    if (!place) return;
    setSavingPlace(true);
    try {
      const res = await updateProfile({ favoritePlaces: { [kind]: place } });
      if (res?.data) setUser(res.data);
    } catch (e) {
      Alert.alert(t("Add place"), e.message || t("Could not save. Try again."));
    } finally { setSavingPlace(false); }
  };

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

  // Reminder to rate the last trip (opens Ride details, where the rating card is).
  const [toRate, setToRate] = useState(null);
  useFocusEffect(useCallback(() => {
    let alive = true;
    getMyRides().then((res) => { if (alive) { const r = unratedTrip(res?.data || res); setToRate(r && !skippedRatings.has(String(r._id)) ? r : null); } }).catch(() => {});
    return () => { alive = false; };
  }, []));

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
          {/* Logo (white circle, orange ring), "Welcome back" and the name, centred between the menu and the bell, as on the driver's page */}
          <View style={styles.brandCenter}>
            <View style={styles.logoCircle} keepColor><HeaderLogo size={30} style={styles.flatLogo} /></View>
            <View style={styles.hello}>
              <Text style={styles.helloSmall} keepColor numberOfLines={1}>{t("Welcome back,")}</Text>
              <Text style={styles.helloName} keepColor numberOfLines={1}>{firstName}</Text>
            </View>
          </View>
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
        {toRate ? (
          <SlideUpIn key={String(toRate._id)} style={styles.rateBanner}>
            <TouchableOpacity onPress={() => navigation.navigate("ClientRideDetails", { rideId: toRate._id })} style={styles.rateMain} accessibilityRole="button" testID="home-rate-trip">
              <View style={styles.rateIcon}><MaterialCommunityIcons name="star" size={22} color={Colors.accent} keepColor /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rateTitle} numberOfLines={1}>{t("Rate your trip with {0}", { 0: String(toRate.driver.name || "").split(" ")[0] || t("your driver") })}</Text>
                <Text style={styles.rateSub} numberOfLines={1}>{t("Tap to give stars. It takes a few seconds.")}</Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={22} color={Colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { skippedRatings.add(String(toRate._id)); setToRate(null); }} style={styles.rateClose} accessibilityRole="button" accessibilityLabel={t("Later")} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <MaterialCommunityIcons name="close" size={18} color="#7A868C" />
            </TouchableOpacity>
          </SlideUpIn>
        ) : null}
        <TouchableOpacity onPress={() => locate(true)} style={styles.locateBtn} accessibilityRole="button" accessibilityLabel={t("Center map on GPS location")} testID="home-locate">
          <MaterialCommunityIcons name="crosshairs-gps" size={24} color="#5F6B71" />
        </TouchableOpacity>
        <View style={styles.places} pointerEvents="box-none">
          {saved.map((p) => (
            <Pressable key={p.key} onPress={() => planTrip(p.place)} style={({ pressed }) => [styles.addPlace, circleStyle, pressed && styles.addPlacePressed]} accessibilityRole="button" accessibilityLabel={`${names[p.key]}: ${p.place.address}`} testID={`home-place-${p.key}`}>
              <MaterialCommunityIcons name={p.icon} size={30} color={Colors.primaryDark} keepColor />
              <Text style={styles.addPlaceText} numberOfLines={1} keepColor>{names[p.key]}</Text>
            </Pressable>
          ))}
          {saved.length < FAVORITES.length ? (
            <Pressable onPress={addPlace} disabled={savingPlace} style={({ pressed }) => [styles.addPlace, circleStyle, pressed && styles.addPlacePressed]} accessibilityRole="button" testID="home-add-place">
              <MaterialCommunityIcons name="map-marker-plus" size={30} color={Colors.primaryDark} keepColor />
              <Text style={styles.addPlaceText} keepColor>{t("Add place")}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <PlacePicker
        visible={!!adding}
        title={adding ? `${t("Add place")}: ${names[adding]}` : t("Add place")}
        start={me?.located ? me : undefined}
        onClose={() => setAdding("")}
        onPick={(place) => savePlace(adding, place)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  rateBanner: { position: "absolute", top: 12, left: 12, right: 12, flexDirection: "row", alignItems: "center", backgroundColor: "#FFFFFF", borderRadius: 14, paddingLeft: 12, borderWidth: 1, borderColor: "#F2D48A", elevation: 4, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, zIndex: 5 },
  rateMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  rateIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#FFF4D6", alignItems: "center", justifyContent: "center" },
  rateTitle: { fontSize: 15, fontWeight: "800", color: Colors.textPrimary },
  rateSub: { fontSize: 12.5, color: "#6B767C", marginTop: 1 },
  rateClose: { padding: 12 },
  logoCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#FFFFFF", borderWidth: 2.5, borderColor: Colors.accent, alignItems: "center", justifyContent: "center", elevation: 3, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  flatLogo: { borderRadius: 0 },
  page: { flex: 1, backgroundColor: Colors.primaryDark },
  header: { backgroundColor: Colors.primaryDark, paddingHorizontal: 16, paddingBottom: 16, overflow: "hidden" },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 10, paddingBottom: 14 },
  iconBtn: { padding: 4 },
  brandCenter: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", minWidth: 0 },
  hello: { flexShrink: 1, marginLeft: 10 },
  helloSmall: { color: "rgba(255,255,255,0.7)", fontSize: 12.5 },
  helloName: { color: Colors.accent, fontSize: 18, fontWeight: "800" },
  search: { height: 54, borderRadius: 4, backgroundColor: Colors.white, flexDirection: "row", alignItems: "center", paddingHorizontal: 14 },
  searchLine: { width: 1, height: 30, backgroundColor: "#E1E5E8", marginHorizontal: 14 },
  searchText: { flex: 1, color: "#8A969C", fontSize: 15.5, fontWeight: "600" },
  mapWrap: { flex: 1, backgroundColor: "#EEF1F3" },
  locateBtn: { position: "absolute", top: 18, right: 14, width: 44, height: 44, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.92)", alignItems: "center", justifyContent: "center", elevation: 3 },
  places: { position: "absolute", left: 0, right: 0, bottom: 26, flexDirection: "row", justifyContent: "space-evenly", paddingHorizontal: 12 },
  addPlace: { width: 100, height: 100, borderRadius: 50, backgroundColor: Colors.accent, alignItems: "center", justifyContent: "center", elevation: 6, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
  // Pressed: a green ring (the app green) round the yellow circle.
  addPlacePressed: { borderWidth: 4, borderColor: "#15803D", opacity: 0.92 },
  addPlaceText: { marginTop: 4, color: Colors.primaryDark, fontSize: 13, fontWeight: "700" },
});
