// Initiate Ride (driver home, top button): a passenger who stopped the driver on the street,
// without the app. Current location -> destination ("Where to?"), the fare from the server
// (the driver's vehicle category and the published prices), optional name and phone, then
// "Start ride": the trip starts at once and opens on the Trip page. Payment is cash.
import React, { useEffect, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator, Alert } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import * as Location from "expo-location";
import MaterialCommunityIcons from "../../ui/icons";
import { PlacePicker, hasCoords } from "../../components/PlacePicker";
import { reverseGeocode } from "../../services/maps";
import { previewStreetRide, startStreetRide } from "../../services/api";
import { Colors } from "../../theme/colors";
import { useLanguage } from "../../components/LanguageContext";

const money = (n) => `${Number(n || 0).toLocaleString()} RWF`;
const toPlace = (p) => ({ address: p.address, latitude: Number(p.latitude), longitude: Number(p.longitude), province: p.province || "", district: p.district || "", village: p.village || "" });

export function DriverStreetRideScreen({ navigation, route }) {
  const { t } = useLanguage();
  const [from, setFrom] = useState(hasCoords(route?.params?.from) ? route.params.from : null);
  const [to, setTo] = useState(null);
  const [picking, setPicking] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [starting, setStarting] = useState(false);

  // Where the driver is now (and its address), when the home screen did not have it yet.
  useEffect(() => {
    (async () => {
      try {
        let p = from;
        if (!p) {
          const perm = await Location.getForegroundPermissionsAsync();
          if (perm.status !== "granted") return;
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          p = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
        }
        if (!p.address) {
          const geo = await reverseGeocode(p.latitude, p.longitude).catch(() => null);
          p = { ...p, address: geo?.address || "Current location" };
        }
        setFrom(p);
      } catch { /* the row says the location is not known */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The fare for this trip, each time the destination changes.
  useEffect(() => {
    if (!from || !to) { setQuote(null); return; }
    let live = true;
    setQuoting(true); setQuoteError(""); setQuote(null);
    previewStreetRide({ pickup: toPlace(from), dropoff: toPlace(to) })
      .then((r) => { if (live) setQuote(r?.data || null); })
      .catch((e) => { if (live) setQuoteError(e?.message || "Could not calculate the fare."); })
      .finally(() => { if (live) setQuoting(false); });
    return () => { live = false; };
  }, [from, to]);

  const ready = !!from && !!to && !!quote && !starting;
  const start = () => {
    if (!ready) return;
    Alert.alert(t("Start ride?"), t("The trip starts now. The passenger pays {0} in cash at the destination.", { 0: money(quote.fare) }), [
      { text: t("CANCEL"), style: "cancel" },
      {
        text: t("START"),
        onPress: async () => {
          setStarting(true);
          try {
            const r = await startStreetRide({ pickup: toPlace(from), dropoff: toPlace(to), passengerName: name.trim() || undefined, passengerPhone: phone.trim() || undefined });
            const id = r?.data?._id || r?.data?.id;
            navigation.replace("DriverTrip", { rideId: id });
          } catch (e) {
            Alert.alert(t("Could not start the ride"), e?.message || t("Please try again."));
          } finally { setStarting(false); }
        },
      },
    ]);
  };

  return (
    <SafeAreaView edges={["top", "bottom"]} style={s.page}>
      <View style={s.head}>
        <Text style={s.title}>Initiate Ride</Text>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.close} accessibilityRole="button" accessibilityLabel={t("Close")} testID="street-close">
          <MaterialCommunityIcons name="close" size={28} color="#111" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={s.search} onPress={() => setPicking(true)} activeOpacity={0.8} accessibilityRole="button" testID="street-where-to">
          <Text style={[s.searchText, to && s.searchFilled]} numberOfLines={1}>{to ? to.address : t("Where to?")}</Text>
        </TouchableOpacity>

        <View style={s.row}>
          <MaterialCommunityIcons name="map-marker" size={28} color="#1F2A30" />
          <View style={s.flex}>
            <Text style={s.rowTitle}>Current Location</Text>
            <Text style={s.rowSub} numberOfLines={2}>{from ? from.address : t("Finding your location...")}</Text>
          </View>
        </View>
        <TouchableOpacity style={s.row} onPress={() => setPicking(true)} accessibilityRole="button">
          <MaterialCommunityIcons name="map-marker" size={28} color="#1F2A30" />
          <View style={s.flex}>
            <Text style={s.rowTitle}>Destination</Text>
            <Text style={s.rowSub} numberOfLines={2}>{to ? to.address : t("Select Destination")}</Text>
          </View>
        </TouchableOpacity>

        {/* Optional: who the passenger is (kept on the trip and its records). */}
        <TextInput value={name} onChangeText={setName} placeholder="Passenger name (optional)" style={s.input} maxLength={80} testID="street-name" />
        <TextInput value={phone} onChangeText={setPhone} placeholder="Passenger phone (optional)" style={s.input} keyboardType="phone-pad" maxLength={20} testID="street-phone" />

        {to ? (
          <View style={s.fare}>
            {quoting ? <ActivityIndicator color={Colors.primary} /> : quoteError ? (
              <Text style={s.fareError}>{quoteError}</Text>
            ) : quote ? (
              <>
                <View style={s.fareTop}>
                  <Text style={s.fareLabel}>Fare</Text>
                  <Text style={s.fareValue}>{money(quote.fare)}</Text>
                </View>
                <Text style={s.fareMeta}>{quote.distanceKm} km · {quote.durationMin} min · {quote.category?.name} · {t("Cash")}</Text>
              </>
            ) : null}
          </View>
        ) : null}

        <TouchableOpacity style={[s.start, !ready && s.startOff]} onPress={start} disabled={!ready} accessibilityRole="button" testID="street-start">
          {starting ? <ActivityIndicator color="#111" /> : <Text style={s.startText} keepColor>Start ride</Text>}
        </TouchableOpacity>
      </ScrollView>

      <PlacePicker
        visible={picking}
        title={t("Destination")}
        start={from || undefined}
        confirmLabel={t("SET DESTINATION")}
        onClose={() => setPicking(false)}
        onPick={(p) => { setPicking(false); if (hasCoords(p)) setTo(p); }}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#FFFFFF" },
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 20, paddingRight: 10, height: 64 },
  title: { fontSize: 20, fontWeight: "800", color: "#111" },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  body: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 32 },
  search: { height: 62, borderRadius: 12, borderWidth: 1.5, borderColor: "#9CA3AF", justifyContent: "center", paddingHorizontal: 20, marginBottom: 26 },
  searchText: { fontSize: 18, color: "#374151" },
  searchFilled: { color: "#111", fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 22 },
  rowTitle: { fontSize: 15.5, fontWeight: "800", color: "#111" },
  rowSub: { fontSize: 14.5, color: "#111", marginTop: 2 },
  input: { height: 50, borderRadius: 10, borderWidth: 1, borderColor: "#E5E7EB", paddingHorizontal: 14, fontSize: 15, color: "#111", marginBottom: 12 },
  fare: { borderRadius: 12, backgroundColor: "#F7F8F9", padding: 14, marginTop: 4, minHeight: 56, justifyContent: "center" },
  fareTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  fareLabel: { fontSize: 15, fontWeight: "800", color: "#111" },
  fareValue: { fontSize: 19, fontWeight: "900", color: Colors.primaryDark },
  fareMeta: { fontSize: 13, color: "#6B7280", marginTop: 4 },
  fareError: { fontSize: 14, color: "#B91C1C" },
  start: { height: 50, borderRadius: 10, backgroundColor: Colors.accent, alignItems: "center", justifyContent: "center", marginTop: 30 },
  startOff: { opacity: 0.55 },
  startText: { fontSize: 16, fontWeight: "800", color: "#111" },
});
