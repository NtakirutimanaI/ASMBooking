// "Your destination" on Home opens this page: From (where the driver picks you up) and To.
// Type to search, or use the pick-from-map tool. NEXT goes to Book Ride with both filled in.
// The first time, two tips point at the pickup and at the map tool.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator, Keyboard, Alert } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { StatusBar } from "../../ui/statusBar";
import { useFocusEffect } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Svg, { Path } from "react-native-svg";
import * as Location from "expo-location";
import MaterialCommunityIcons from "../../ui/icons";
import { NotificationBell } from "../../components/NotificationBell";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../components/LanguageContext";
import { requestLocationOnce } from "../../components/FirstRunPrompts";
import { reverseGeocode, searchPlaces } from "../../services/maps";
import { MapPicker, resolvePlace } from "../../components/PlacePicker";

const KIGALI = { latitude: -1.9441, longitude: 30.0619 };
const GREY = "#9AA5AB";
const tipsKey = (uid) => `directride:tips:planTrip:${uid}`;
const placesKey = (uid) => `directride:places:${uid}`;
const hasCoords = (p) => !!p && Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude));

export function ClientPlanTripScreen({ navigation, route }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const uid = String(user?._id || user?.id || "me");

  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [field, setField] = useState(""); // the field being typed in: "from" | "to" | ""
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [saved, setSaved] = useState([]);
  const [picking, setPicking] = useState(""); // pick-from-map for "from" | "to"
  const [tip, setTip] = useState(0); // 0 none, 1 "Your pickup", 2 "Pick from map"
  const toInput = useRef(null);

  // Positions of what the tips point at, measured on this page.
  const [box, setBox] = useState({ page: null, header: null, from: null, to: null, tool: null });
  const measure = (key) => (e) => { const l = e.nativeEvent.layout; setBox((b) => ({ ...b, [key]: l })); };

  const locateMe = useCallback(async () => {
    try {
      const { status } = await requestLocationOnce();
      if (status !== "granted") return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = pos.coords;
      const geo = await reverseGeocode(latitude, longitude).catch(() => null);
      setFrom({ address: geo?.address || t("Current location"), latitude, longitude, province: geo?.province || "", district: geo?.district || "", village: geo?.village || "" });
    } catch { /* the passenger can type the pickup */ }
  }, [t]);

  // Each visit starts fresh: pickup from Home (or GPS), no destination yet.
  const visit = route?.params?.from;
  useEffect(() => {
    const p = route?.params?.pickup;
    setTo(hasCoords(route?.params?.destination) ? route.params.destination : null);
    setField(""); setQuery(""); setResults([]);
    if (hasCoords(p) && p.address) setFrom({ address: p.address, latitude: p.latitude, longitude: p.longitude, province: p.province || "", district: p.district || "", village: p.village || "" });
    else { setFrom(null); locateMe(); }
  }, [visit]); // eslint-disable-line react-hooks/exhaustive-deps

  // Favourite places from Settings (on the account), then places saved earlier on this phone.
  const favorites = user?.favoritePlaces || {};
  useFocusEffect(useCallback(() => {
    const fav = [["home", "Home address"], ["work", "Work address"], ["school", "School address"]]
      .filter(([k]) => hasCoords(favorites[k]))
      .map(([k, label]) => ({ ...favorites[k], id: `fav-${k}`, label: t(label), kind: k }));
    AsyncStorage.getItem(placesKey(uid))
      .then((raw) => setSaved([...fav, ...((JSON.parse(raw || "[]") || []).filter(hasCoords))]))
      .catch(() => setSaved(fav));
    AsyncStorage.getItem(tipsKey(uid)).then((seen) => { if (!seen) setTip(1); }).catch(() => {});
  }, [uid, JSON.stringify(favorites)])); // eslint-disable-line react-hooks/exhaustive-deps

  const endTips = () => { setTip(0); AsyncStorage.setItem(tipsKey(uid), new Date().toISOString()).catch(() => {}); };
  const nextTip = () => (tip >= 2 ? endTips() : setTip(tip + 1));

  // Search as the passenger types.
  useEffect(() => {
    if (!field) return undefined;
    const q = query.trim();
    if (q.length < 2) { setResults([]); setSearching(false); return undefined; }
    let live = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const list = await searchPlaces(q, { near: from || KIGALI });
        if (live) setResults(list || []);
      } catch { if (live) setResults([]); } finally { if (live) setSearching(false); }
    }, 350);
    return () => { live = false; clearTimeout(timer); };
  }, [query, field]); // eslint-disable-line react-hooks/exhaustive-deps

  const startTyping = (which) => { setField(which); setQuery(""); setResults([]); };
  const set = (which, place) => {
    if (which === "from") setFrom(place); else setTo(place);
    setField(""); setQuery(""); setResults([]); Keyboard.dismiss();
  };

  const choose = async (item) => {
    const place = await resolvePlace(item);
    if (!place) { Alert.alert(t("Location not found"), t("Could not get map coordinates for this place. Try another.")); return; }
    set(field || "to", place);
  };

  const next = () => {
    if (!hasCoords(from)) { Alert.alert(t("Pickup needed"), t("Choose where the driver should pick you up.")); return; }
    if (!hasCoords(to)) { startTyping("to"); setTimeout(() => toInput.current?.focus(), 50); return; }
    // A voucher chosen in Promotions goes on to the trip map, which applies it.
    navigation.navigate("TripMap", { from: Date.now(), pickup: from, destination: to, ...(route?.params?.voucherCode ? { voucherCode: route.params.voucherCode } : {}) });
  };

  const typing = (which) => field === which;
  const list = field ? results : saved;
  const ready = hasCoords(from) && hasCoords(to);

  // Where each tip's circle goes, from the measured rows.
  let spot = null;
  if (tip && box.page && box.header && box.from && box.to) {
    if (tip === 1) spot = { x: box.from.x + box.from.width * 0.62, y: box.header.y + box.from.y + box.from.height / 2, r: 118 };
    else if (box.tool) spot = { x: box.to.x + box.tool.x + box.tool.width / 2, y: box.header.y + box.to.y + box.tool.y + box.tool.height / 2, r: 76 };
  }

  return (
    <View style={styles.page} onLayout={measure("page")}>
      <StatusBar style="dark" backgroundColor={Colors.white} />
      <SafeAreaView edges={["top"]} style={styles.header} onLayout={measure("header")}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel={t("Back")} testID="trip-back">
            <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
          </TouchableOpacity>
          <NotificationBell />
        </View>

        <View style={styles.row} onLayout={measure("from")}>
          <MaterialCommunityIcons name="crosshairs-gps" size={22} color={GREY} />
          <Text style={styles.label}>{t("From:")}</Text>
          {typing("from") ? (
            <TextInput autoFocus value={query} onChangeText={setQuery} placeholder={t("Pickup address")} style={styles.input} returnKeyType="search" testID="trip-from-input" />
          ) : (
            <TouchableOpacity style={styles.valueWrap} onPress={() => startTyping("from")} accessibilityRole="button" testID="trip-from">
              <Text style={[styles.value, !from && styles.placeholder]} numberOfLines={1}>{from?.address || t("Finding your location...")}</Text>
            </TouchableOpacity>
          )}
          {typing("from") ? (
            <TouchableOpacity onPress={() => { setField(""); locateMe(); Keyboard.dismiss(); }} style={styles.tool} accessibilityLabel={t("Use my location")}>
              <MaterialCommunityIcons name="crosshairs-gps" size={20} color={Colors.primary} />
            </TouchableOpacity>
          ) : null}
        </View>
        <View style={styles.sep} />
        <View style={styles.row} onLayout={measure("to")}>
          <MaterialCommunityIcons name="map-marker" size={22} color={GREY} />
          <Text style={styles.label}>{t("To:")}</Text>
          {typing("to") ? (
            <TextInput ref={toInput} autoFocus value={query} onChangeText={setQuery} placeholder={t("Destination")} style={styles.input} returnKeyType="search" testID="trip-to-input" />
          ) : (
            <TouchableOpacity style={styles.valueWrap} onPress={() => startTyping("to")} accessibilityRole="button" testID="trip-to">
              <Text style={[styles.value, !to && styles.placeholderTo]} numberOfLines={1}>{to?.address || t("Destination")}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onLayout={measure("tool")} onPress={() => { Keyboard.dismiss(); setPicking(field || "to"); }} style={styles.tool} accessibilityRole="button" accessibilityLabel={t("Pick from map")} testID="trip-pick-map">
            <MaterialCommunityIcons name="map-search-outline" size={23} color={Colors.primary} />
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      <ScrollView style={styles.body} contentContainerStyle={styles.bodyIn} keyboardShouldPersistTaps="handled">
        {field && searching ? <ActivityIndicator color={Colors.primary} style={styles.spin} /> : null}
        {!field && saved.length ? <Text style={styles.group}>{t("Saved places")}</Text> : null}
        {list.map((item, i) => (
          <TouchableOpacity key={`${item.id || item.label || i}-${i}`} style={styles.result} onPress={() => (field ? choose(item) : set("to", item))} accessibilityRole="button">
            <MaterialCommunityIcons name={field ? "map-marker-outline" : ({ home: "home", work: "office-building", school: "school" }[item.kind] || "star-outline")} size={22} color={GREY} />
            <View style={styles.resultTexts}>
              <Text style={styles.resultMain} numberOfLines={1}>{item.main || item.label || item.description}</Text>
              <Text style={styles.resultSub} numberOfLines={1}>{item.secondary || item.address || ""}</Text>
            </View>
          </TouchableOpacity>
        ))}
        {field && !searching && query.trim().length >= 2 && !results.length ? <Text style={styles.empty}>{t("No places found. Try another name or pick from map.")}</Text> : null}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity onPress={next} style={[styles.next, !ready && styles.nextSoft]} activeOpacity={0.88} accessibilityRole="button" testID="trip-next">
          <Text style={styles.nextText} keepColor>{t("NEXT")}</Text>
        </TouchableOpacity>
      </View>

      {spot ? <Tip spot={spot} page={box.page} step={tip} onNext={nextTip} /> : null}

      <MapPicker
        visible={!!picking}
        start={(picking === "from" ? from : to) || from || KIGALI}
        title={picking === "from" ? t("Your pickup") : t("Pick from map")}
        onClose={() => setPicking("")}
        onPick={(place) => { const which = picking; setPicking(""); set(which, place); }}
      />
    </View>
  );
}

// A dark layer with a round window over the thing being explained.
function Tip({ spot, page, step, onNext }) {
  const { t } = useLanguage();
  const { width: w, height: h } = page;
  const { x, y, r } = spot;
  const hole = `M0 0H${w}V${h}H0Z M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
  const text = step === 1
    ? { title: "Your pickup", body: "Here is where our driver will pick you up. You can change this address to another preferred location." }
    : { title: "Pick from map", body: "If you prefer choosing a destination from the map, use the pick from map tool." };
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        <Path d={hole} fill="rgba(30,47,56,0.9)" fillRule="evenodd" />
      </Svg>
      <View style={[styles.tipText, { top: Math.max(y + r + 60, h * 0.42) }]}>
        <Text style={styles.tipTitle} keepColor>{t(text.title)}</Text>
        <Text style={styles.tipBody} keepColor>{t(text.body)}</Text>
      </View>
      <TouchableOpacity onPress={onNext} style={styles.gotIt} accessibilityRole="button" testID="trip-tip-ok">
        <Text style={styles.gotItText} keepColor>{t("GOT IT")}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F2F2F2" },
  header: { backgroundColor: Colors.white, paddingHorizontal: 20, paddingBottom: 6, elevation: 3, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  back: { width: 44, height: 48, justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", minHeight: 52 },
  label: { width: 62, marginLeft: 14, fontSize: 15, color: GREY },
  valueWrap: { flex: 1, paddingVertical: 12 },
  value: { fontSize: 15, fontWeight: "600", color: Colors.textPrimary },
  placeholder: { color: GREY, fontWeight: "400" },
  placeholderTo: { color: "#6B767C", fontWeight: "600" },
  input: { flex: 1, fontSize: 15, color: Colors.textPrimary, paddingVertical: 10 },
  tool: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  sep: { height: 1, backgroundColor: "#E4E7E9", marginLeft: 36 },
  body: { flex: 1 },
  bodyIn: { paddingVertical: 8 },
  spin: { marginVertical: 14 },
  group: { fontSize: 12, fontWeight: "800", color: GREY, textTransform: "uppercase", paddingHorizontal: 20, paddingTop: 10, paddingBottom: 4 },
  result: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 20, paddingVertical: 13, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#ECEEEF" },
  resultTexts: { flex: 1, minWidth: 0 },
  resultMain: { fontSize: 15, fontWeight: "600", color: Colors.textPrimary },
  resultSub: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  empty: { color: Colors.textSecondary, textAlign: "center", padding: 20 },
  footer: { padding: 14, paddingBottom: 14 },
  next: { height: 46, borderRadius: 4, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  nextSoft: { opacity: 0.55 },
  nextText: { color: Colors.white, fontSize: 15, fontWeight: "800", letterSpacing: 0.5 },
  tipText: { position: "absolute", left: 30, right: 30 },
  tipTitle: { color: Colors.accent, fontSize: 25, fontWeight: "800", marginBottom: 6 },
  tipBody: { color: Colors.white, fontSize: 16, lineHeight: 26 },
  gotIt: { position: "absolute", right: 16, bottom: 22, height: 46, paddingHorizontal: 24, backgroundColor: Colors.accent, alignItems: "center", justifyContent: "center", elevation: 4 },
  gotItText: { color: Colors.primaryDark, fontSize: 16, fontWeight: "800" },
});
