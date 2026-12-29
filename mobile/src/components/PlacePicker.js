// Choosing a place: type to search, use where you are now, or pick it on the map.
// Used by the From / To page and by Settings > Favorite places.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { MAP_COMPAT_PROPS, MapFallback, useMapWatchdog } from "../utils/mapCompat";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator, Modal, Platform, Alert } from "../ui/native";
import { SafeAreaView } from "../ui/safeArea";
import * as Location from "expo-location";
import MaterialCommunityIcons from "../ui/icons";
import { Colors } from "../theme/colors";
import { useLanguage } from "./LanguageContext";
import { requestLocationOnce } from "./FirstRunPrompts";
import { placeDetails, refinePlace, reverseGeocode, searchPlaces } from "../services/maps";

let MapView = null;
if (Platform.OS !== "web") {
  try { MapView = require("react-native-maps").default; } catch { MapView = null; }
}

export const KIGALI = { latitude: -1.9441, longitude: 30.0619 };
const GREY = "#9AA5AB";
export const hasCoords = (p) => !!p && Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude));
const placeFromGeo = (c, geo) => ({ address: geo?.address || `${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)}`, latitude: c.latitude, longitude: c.longitude, province: geo?.province || "", district: geo?.district || "", village: geo?.village || "" });

// A search result -> a place with coordinates (or null).
export async function resolvePlace(raw) {
  const item = raw?.approx ? await refinePlace(raw) : raw;
  if (hasCoords(item)) return { address: item.description || item.address || item.main || item.label, latitude: Number(item.latitude), longitude: Number(item.longitude), province: item.province || "", district: item.district || "", village: item.village || "" };
  if (!item?.id) return null;
  const d = await placeDetails(item.id).catch(() => null);
  return hasCoords(d) ? { ...d, address: d.address || item.description } : null;
}

// Move the map under the pin, then confirm. The address under the pin is looked up.
export function MapPicker({ visible, start, title, onClose, onPick }) {
  const { t } = useLanguage();
  const [center, setCenter] = useState(start || KIGALI);
  const watch = useMapWatchdog(Boolean(MapView) && visible);
  const [place, setPlace] = useState(null);
  const [looking, setLooking] = useState(false);
  const seq = useRef(0);

  const lookUp = useCallback(async (c) => {
    const n = ++seq.current;
    setLooking(true);
    const geo = await reverseGeocode(c.latitude, c.longitude).catch(() => null);
    if (n !== seq.current) return;
    setPlace(placeFromGeo(c, geo));
    setLooking(false);
  }, []);

  useEffect(() => {
    if (!visible) return;
    const s = hasCoords(start) ? start : KIGALI;
    const c = { latitude: Number(s.latitude), longitude: Number(s.longitude) };
    setCenter(c); setPlace(null); lookUp(c);
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.pickPage}>
        {MapView ? (
          <MapView
            {...MAP_COMPAT_PROPS}
            key={watch.key}
            onMapReady={watch.onReady}
            style={StyleSheet.absoluteFill}
            initialRegion={{ ...center, latitudeDelta: 0.012, longitudeDelta: 0.012 }}
            onRegionChangeComplete={(r) => { const c = { latitude: r.latitude, longitude: r.longitude }; setCenter(c); lookUp(c); }}
            toolbarEnabled={false}
          />
        ) : null}
        {MapView && watch.failed ? <MapFallback onRetry={watch.retry} /> : null}
        {MapView ? null : (
          <View style={[StyleSheet.absoluteFill, styles.noMap]}><Text style={styles.empty}>{t("Picking on the map works in the phone app.")}</Text></View>
        )}
        <View pointerEvents="none" style={styles.pinWrap}>
          <MaterialCommunityIcons name="map-marker" size={46} color={Colors.primary} />
        </View>
        <SafeAreaView edges={["top"]} style={styles.pickTop}>
          <TouchableOpacity onPress={onClose} style={styles.back} accessibilityLabel={t("Close")}>
            <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.pickTitle}>{title}</Text>
        </SafeAreaView>
        <View style={styles.pickCard}>
          <Text style={styles.pickAddress} numberOfLines={2}>{looking || !place ? t("Finding address...") : place.address}</Text>
          <TouchableOpacity disabled={!place || looking} onPress={() => onPick(place)} style={[styles.btn, (!place || looking) && styles.btnSoft]} accessibilityRole="button" testID="pick-map-confirm">
            <Text style={styles.btnText} keepColor>{t("CONFIRM")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// Full-page chooser (Settings > Add home / work / school address): "Enter Address" with search
// results below, two small tools (use my location, pick from map), and ADD PLACE to save.
export function PlacePicker({ visible, title, start, onClose, onPick, confirmLabel = "ADD PLACE" }) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [chosen, setChosen] = useState(null); // the place ADD PLACE saves
  const input = useRef(null);

  useEffect(() => {
    if (!visible) return;
    setResults([]);
    setChosen(hasCoords(start) ? start : null);
    setQuery(hasCoords(start) ? start.address || "" : "");
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || (chosen && q === chosen.address)) { setResults([]); setSearching(false); return undefined; }
    let live = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try { const list = await searchPlaces(q, { near: start || KIGALI }); if (live) setResults(list || []); }
      catch { if (live) setResults([]); } finally { if (live) setSearching(false); }
    }, 350);
    return () => { live = false; clearTimeout(timer); };
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  const take = (place) => { setChosen(place); setQuery(place.address || ""); setResults([]); };

  const choose = async (item) => {
    const place = await resolvePlace(item);
    if (!place) { Alert.alert(t("Location not found"), t("Could not get map coordinates for this place. Try another.")); return; }
    take(place);
  };

  const here = async () => {
    setLocating(true);
    try {
      const { status } = await requestLocationOnce();
      if (status !== "granted") { Alert.alert(t("Location"), t("Please allow location access to center the map.")); return; }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const c = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      take(placeFromGeo(c, await reverseGeocode(c.latitude, c.longitude).catch(() => null)));
    } catch {
      Alert.alert(t("Location"), t("Could not get current location. Enable GPS on your device."));
    } finally { setLocating(false); }
  };

  const add = () => {
    if (chosen && query.trim() === (chosen.address || "").trim()) onPick(chosen);
    else { Alert.alert(title || t("Add place"), t("Type the address and choose it from the list, or pick it on the map.")); input.current?.focus(); }
  };
  const ready = !!chosen && query.trim() === (chosen.address || "").trim();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.page}>
        <SafeAreaView edges={["top"]} style={styles.head}>
          <TouchableOpacity onPress={onClose} style={styles.back} accessibilityRole="button" accessibilityLabel={t("Back")} testID="place-back">
            <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
          </TouchableOpacity>
          <View style={styles.searchRow}>
            <MaterialCommunityIcons name="map-marker" size={22} color={GREY} />
            <TextInput
              ref={input}
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder={t("Enter Address")}
              placeholderTextColor="#6B767C"
              style={styles.input}
              returnKeyType="search"
              accessibilityLabel={title || t("Enter Address")}
              testID="place-search"
            />
            <TouchableOpacity onPress={here} style={styles.tool} accessibilityRole="button" accessibilityLabel={t("Use my location")} testID="place-here">
              {locating ? <ActivityIndicator size="small" color={Colors.primary} /> : <MaterialCommunityIcons name="crosshairs-gps" size={21} color={GREY} />}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setMapOpen(true)} style={styles.tool} accessibilityRole="button" accessibilityLabel={t("Pick from map")} testID="place-map">
              <MaterialCommunityIcons name="map-search-outline" size={22} color={GREY} />
            </TouchableOpacity>
          </View>
        </SafeAreaView>

        <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
          {searching ? <ActivityIndicator color={Colors.primary} style={styles.spin} /> : null}
          {results.map((item, i) => (
            <TouchableOpacity key={`${item.id || i}-${i}`} style={styles.row} onPress={() => choose(item)} accessibilityRole="button">
              <MaterialCommunityIcons name="map-marker-outline" size={22} color={GREY} />
              <View style={styles.texts}>
                <Text style={styles.rowMain} numberOfLines={1}>{item.main || item.description}</Text>
                {item.secondary ? <Text style={styles.rowSub} numberOfLines={1}>{item.secondary}</Text> : null}
              </View>
            </TouchableOpacity>
          ))}
          {!searching && !ready && query.trim().length >= 2 && !results.length ? <Text style={styles.empty}>{t("No places found. Try another name or pick from map.")}</Text> : null}
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity onPress={add} style={[styles.btn, !ready && styles.btnSoft]} activeOpacity={0.88} accessibilityRole="button" accessibilityState={{ disabled: !ready }} testID="place-add">
            <Text style={styles.btnText} keepColor>{t(confirmLabel)}</Text>
          </TouchableOpacity>
        </View>
        <MapPicker visible={mapOpen} start={chosen || start} title={title} onClose={() => setMapOpen(false)} onPick={(p) => { setMapOpen(false); take(p); }} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#FAFAFA" },
  head: { backgroundColor: Colors.white, paddingHorizontal: 20, paddingBottom: 6, elevation: 3, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, zIndex: 2 },
  back: { width: 44, height: 50, justifyContent: "center" },
  searchRow: { flexDirection: "row", alignItems: "center", minHeight: 46 },
  input: { flex: 1, fontSize: 16, fontWeight: "600", color: Colors.textPrimary, paddingVertical: 10, marginLeft: 16 },
  tool: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
  body: { flex: 1 },
  footer: { backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: "#EEF0F1", paddingHorizontal: 20, paddingTop: 16, paddingBottom: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 20, paddingVertical: 15, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#ECEEEF" },
  texts: { flex: 1, minWidth: 0 },
  rowMain: { fontSize: 15, fontWeight: "600", color: Colors.textPrimary, flexShrink: 1 },
  rowSub: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  spin: { marginVertical: 14 },
  empty: { color: Colors.textSecondary, textAlign: "center", padding: 20 },
  pickPage: { flex: 1, backgroundColor: "#EEF1F3" },
  noMap: { alignItems: "center", justifyContent: "center" },
  pinWrap: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", paddingBottom: 46 },
  pickTop: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", backgroundColor: Colors.white, paddingHorizontal: 16, paddingBottom: 4, elevation: 3 },
  pickTitle: { fontSize: 17, fontWeight: "800", color: Colors.textPrimary },
  pickCard: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: Colors.white, padding: 14, paddingBottom: 16, gap: 10, borderTopLeftRadius: 14, borderTopRightRadius: 14, elevation: 8 },
  pickAddress: { fontSize: 15, fontWeight: "600", color: Colors.textPrimary, minHeight: 40 },
  btn: { height: 46, borderRadius: 4, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  btnSoft: { opacity: 0.6 },
  btnText: { color: Colors.white, fontSize: 16, fontWeight: "800", letterSpacing: 0.5 },
});
