import React, { useEffect, useMemo, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Alert, ActivityIndicator, DateTimePicker } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import { requestRide } from "../../services/api";
import { Colors, spacing, radius } from "../../theme/colors";
import { MapPanel } from "../../components/MapPanel";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../components/LanguageContext";
import { getDrivingRoute, placeDetails, reverseGeocode, searchVillages, haversineKm } from "../../services/maps";
import { DISTRICT_CENTERS, RW_PROVINCES } from "../../data/rwandaLocations";
import { LanguageSelector } from "../../components/LanguageSelector";

const PAYMENT_METHODS = ["Cash", "MoMo", "Airtel Money", "Card"];
const PRICE_PER_KM = 2100;
const SERVICES = [
  { key: "moto", label: "Moto", multiplier: 1 },
  { key: "cab", label: "Cab", multiplier: 1 },
  { key: "van", label: "Van", multiplier: 1.35 },
];

export function ClientBookRideScreen({ navigation }) {
  const { user } = useAuth();
  const { t } = useLanguage();

  const navigateToTab = (tabName) => {
    navigation.navigate(tabName);
  };
  const [pickup, setPickup] = useState({ address: "Detecting current location...", detectedAddress: "", latitude: null, longitude: null, province: "", district: "", village: "" });
  const [destProvince, setDestProvince] = useState("");
  const [destDistrict, setDestDistrict] = useState("");
  const [destVillage, setDestVillage] = useState("");
  const [villageQuery, setVillageQuery] = useState("");
  const [destination, setDestination] = useState(null);
  const [villages, setVillages] = useState([]);
  const [villagesLoading, setVillagesLoading] = useState(false);
  const [requestedTime, setRequestedTime] = useState("08:30");
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduledDate, setScheduledDate] = useState(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [service, setService] = useState("cab");
  const [payment, setPayment] = useState("Cash");
  const [route, setRoute] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [locLoading, setLocLoading] = useState(true);
  const [loading, setLoading] = useState(false);

  const destDistricts = useMemo(() => RW_PROVINCES.find((p) => p.label === destProvince)?.districts || [], [destProvince]);

  const detectLocation = async () => {
    setLocLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setPickup((p) => ({ ...p, address: "Location permission denied. Enable GPS.", detectedAddress: "", latitude: null, longitude: null }));
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const latitude = pos.coords.latitude;
      const longitude = pos.coords.longitude;
      const geo = await reverseGeocode(latitude, longitude);
      const name = geo?.address || "Current location";
      setPickup((prev) => {
        const keepManual = prev?.address && prev?.detectedAddress && prev.address !== prev.detectedAddress && !["Detecting current location...", "Could not detect location. Tap refresh.", "Location permission denied. Enable GPS."].includes(prev.address);
        return {
          address: keepManual ? prev.address : name,
          detectedAddress: name,
          latitude,
          longitude,
          province: geo?.province || "",
          district: geo?.district || "",
          village: geo?.village || "",
        };
      });
    } catch {
      setPickup((p) => ({ ...p, address: p?.address || "Could not detect location. Tap refresh.", latitude: null, longitude: null }));
    } finally {
      setLocLoading(false);
    }
  };

  useEffect(() => { detectLocation(); }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!destProvince || !destDistrict) { setVillages([]); return; }
      setVillagesLoading(true);
      try {
        const near = DISTRICT_CENTERS[destDistrict];
        const results = await searchVillages({ province: destProvince, district: destDistrict, query: villageQuery.trim(), near });
        if (!cancelled) setVillages((results || []).slice(0, 20));
      } catch {
        if (!cancelled) setVillages([]);
      } finally {
        if (!cancelled) setVillagesLoading(false);
      }
    };
    const t = setTimeout(load, villageQuery.trim() ? 300 : 0);
    return () => { cancelled = true; clearTimeout(t); };
  }, [destProvince, destDistrict, villageQuery]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (!pickup?.latitude || !destination?.latitude) { setRoute(null); return; }
      setRouteLoading(true);
      try {
        const r = await getDrivingRoute(
          { latitude: pickup.latitude, longitude: pickup.longitude },
          { latitude: destination.latitude, longitude: destination.longitude }
        );
        if (!cancelled) setRoute(r);
      } catch {
        // fallback estimate
        const km = haversineKm(pickup, destination);
        const distanceKm = Math.max(1, Math.round(km * 1.25 * 10) / 10);
        if (!cancelled) setRoute({ distanceKm, durationMin: Math.max(10, Math.round((distanceKm / 40) * 60)), source: "estimate" });
      } finally {
        if (!cancelled) setRouteLoading(false);
      }
    };
    run();
    return () => { cancelled = true; };
  }, [pickup?.latitude, pickup?.longitude, destination?.latitude, destination?.longitude]);

  const fare = useMemo(() => {
    const km = Number(route?.distanceKm || 0);
    const mult = SERVICES.find((s) => s.key === service)?.multiplier || 1;
    return { km, total: Math.round(km * PRICE_PER_KM * mult) };
  }, [route?.distanceKm, service]);

  const onSelectProvince = (label) => {
    setDestProvince(label);
    setDestDistrict("");
    setDestVillage("");
    setVillageQuery("");
    setDestination(null);
    setVillages([]);
    setRoute(null);
  };

  const onSelectDistrict = (d) => {
    setDestDistrict(d);
    setDestVillage("");
    setVillageQuery("");
    const c = DISTRICT_CENTERS[d];
    if (c) {
      setDestination({ address: `${d} District, ${destProvince}, Rwanda`, latitude: c.latitude, longitude: c.longitude, province: destProvince, district: d, village: "" });
    } else {
      setDestination(null);
    }
  };

  const onSelectVillage = async (item) => {
    try {
      let resolved = null;
      if (item.latitude && item.longitude) {
        resolved = { address: item.description || `${item.main}, ${destDistrict}, ${destProvince}, Rwanda`, latitude: item.latitude, longitude: item.longitude, district: item.district || destDistrict, province: item.province || destProvince, village: item.village || item.main || "" };
      } else if (item.id && !String(item.id).startsWith("v-")) {
        const details = await placeDetails(item.id);
        resolved = details ? { ...details, village: details.village || item.main || "", district: details.district || destDistrict, province: details.province || destProvince } : null;
      }
      if (!resolved?.latitude) {
        const c = DISTRICT_CENTERS[destDistrict];
        if (c) resolved = { address: item.description || `${item.main}, ${destDistrict}, ${destProvince}, Rwanda`, latitude: c.latitude, longitude: c.longitude, district: destDistrict, province: destProvince, village: item.main || item.village || "" };
      }
      if (!resolved?.latitude) {
        Alert.alert("Location not found", "Could not get map coordinates for this village. Try another.");
        return;
      }
      setDestination(resolved);
      setDestVillage(resolved.village || item.main || "");
    } catch {
      Alert.alert("Location error", "Could not load selected village.");
    }
  };

  const handleBook = async () => {
    if (!pickup.latitude || !pickup.longitude) {
      Alert.alert("Pickup needed", "Current location is required. Tap Refresh.");
      return;
    }
    if (!destProvince) { Alert.alert("Destination needed", "Select province."); return; }
    if (!destDistrict) { Alert.alert("Destination needed", "Select district."); return; }
    if (!destination?.latitude || !destination?.longitude) {
      // fallback to district center
      const c = DISTRICT_CENTERS[destDistrict];
      if (!c) { Alert.alert("Destination needed", "Select a village/district destination."); return; }
      setDestination({ address: `${destDistrict} District, ${destProvince}, Rwanda`, latitude: c.latitude, longitude: c.longitude, province: destProvince, district: destDistrict, village: "" });
      Alert.alert("Destination set", "District location selected. Press Confirm Price & Request Ride again.");
      return;
    }

    let finalRoute = route;
    if (!finalRoute?.distanceKm) {
      setRouteLoading(true);
      try {
        finalRoute = await getDrivingRoute({ latitude: pickup.latitude, longitude: pickup.longitude }, { latitude: destination.latitude, longitude: destination.longitude });
        setRoute(finalRoute);
      } catch {
        const km = haversineKm(pickup, destination);
        finalRoute = { distanceKm: Math.max(1, Math.round(km * 1.25 * 10) / 10), durationMin: 30, source: "estimate" };
        setRoute(finalRoute);
      } finally {
        setRouteLoading(false);
      }
    }

const km = Number(finalRoute?.distanceKm || 0);
    if (!km) { Alert.alert(t("distanceUnavailable"), t("distanceUnavailable")); return; }
    const total = Math.round(km * PRICE_PER_KM * (SERVICES.find((s) => s.key === service)?.multiplier || 1));

    setLoading(true);
    try {
      const destAddress = destination.address || `${destVillage ? destVillage + ", " : ""}${destDistrict}, ${destProvince}, Rwanda`;
      const scheduledTimeStr = isScheduled
        ? `${scheduledDate.toISOString().split("T")[0]} ${requestedTime.trim()}`
        : requestedTime.trim();
      await requestRide({
        pickup: { address: pickup.address, coordinates: [pickup.longitude, pickup.latitude], province: pickup.province || "", district: pickup.district || "", village: pickup.village || "" },
        dropoff: { address: destAddress, coordinates: [destination.longitude, destination.latitude], province: destProvince, district: destDistrict, village: destVillage || destination.village || "" },
        fare: total,
        priceOnConfirmation: false,
        distance: km,
        duration: finalRoute?.durationMin || 0,
        requestedTime: requestedTime.trim(),
        scheduledTime: scheduledTimeStr,
        paymentMethod: payment.toLowerCase().replace(" ", "_"),
      });
      Alert.alert(
        t("rideRequested"),
        `${t("from")}: ${pickup.address}\n${t("to")}: ${destAddress}\n${t("distanceLabel")}: ${km} km\n${t("priceLabel")}: ${total.toLocaleString()} RWF (${PRICE_PER_KM.toLocaleString()} RWF/km)\n\n${t("adminAssignment")}`
      );
      navigateToTab("MyRides");
    } catch (e) {
      Alert.alert(t("bookingFailed"), e.message || t("bookingFailed"));
    } finally {
      setLoading(false);
    }
  };

  const summary = pickup.latitude && destination?.latitude
    ? `From ${pickup.address} to ${destination.address} is ${fare.km || 0} km.`
    : "Select province, district, then village to calculate distance and price.";

  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
<View style={styles.header}>
          <LanguageSelector iconOnly />
          <Text style={styles.title}>Book a Ride</Text>
          <Text style={styles.subtitle}>DIRECT RIDE</Text>
        </View>

        <MapPanel
          pickup={pickup.latitude ? { address: pickup.address, latitude: pickup.latitude, longitude: pickup.longitude } : null}
          dropoff={destination?.latitude ? { address: destination.address, latitude: destination.latitude, longitude: destination.longitude } : null}
          height={220}
        />

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Pickup (GPS)</Text>
          <View style={styles.currentLocBox}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.currentLocLabel}>Current location (GPS)</Text>
              <Text style={styles.currentLocValue}>{locLoading ? "Detecting your location..." : (pickup.detectedAddress || pickup.address)}</Text>
            </View>
            <TouchableOpacity style={styles.refreshBtn} onPress={detectLocation} disabled={locLoading}>
              <Text style={styles.refreshBtnText}>{locLoading ? "..." : "Refresh"}</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.fieldLabel}>Exact pickup location (near GPS)</Text>
          <TextInput
            style={styles.input}
            value={pickup.address}
            onChangeText={(v) => setPickup((p) => ({ ...p, address: v }))}
            placeholder="Type exact nearby pickup location"
          />
          <Text style={styles.mapHint}>GPS is used for distance/route. Edit this text to match your exact nearby pickup spot.</Text>

          <Text style={[styles.sectionTitle, { marginTop: 18 }]}>Where are you going?</Text>

          <Text style={styles.fieldLabel}>Province</Text>
          <View style={styles.row}>
            {RW_PROVINCES.map((p) => (
              <TouchableOpacity key={p.key} style={[styles.option, destProvince === p.label && styles.optionActive]} onPress={() => onSelectProvince(p.label)}>
                <Text style={[styles.optionText, destProvince === p.label && styles.optionTextActive]}>{p.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {destProvince ? (
            <>
              <Text style={styles.fieldLabel}>District ({destProvince})</Text>
              <View style={styles.row}>
                {destDistricts.map((d) => (
                  <TouchableOpacity key={d} style={[styles.option, destDistrict === d && styles.optionActive]} onPress={() => onSelectDistrict(d)}>
                    <Text style={[styles.optionText, destDistrict === d && styles.optionTextActive]}>{d}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}

          {destDistrict ? (
            <>
              <Text style={styles.fieldLabel}>Village / place in {destDistrict}</Text>
              <TextInput style={styles.input} value={villageQuery} onChangeText={setVillageQuery} placeholder={`Search village in ${destDistrict}`} />
              {villagesLoading ? <Text style={styles.mapHint}>Loading villages...</Text> : null}
              <View style={styles.villageList}>
                {villages.map((v) => {
                  const selected = (destVillage && destVillage === (v.village || v.main)) || destination?.address === v.description;
                  return (
                    <TouchableOpacity key={v.id || v.description} style={[styles.villageItem, selected && styles.villageItemActive]} onPress={() => onSelectVillage(v)}>
                      <Text style={[styles.villageMain, selected && styles.villageMainActive]}>{v.main || v.village}</Text>
                      <Text style={styles.villageSub} numberOfLines={1}>{v.secondary || `${destDistrict}, ${destProvince}`}</Text>
                    </TouchableOpacity>
                  );
                })}
                {!villagesLoading && villages.length === 0 ? <Text style={styles.mapHint}>No villages found. Type to search.</Text> : null}
              </View>
            </>
          ) : null}

          {destination ? (
            <View style={styles.selectedBox}>
              <Text style={styles.selectedLabel}>Selected destination</Text>
              <Text style={styles.selectedValue}>{destination.address}</Text>
            </View>
          ) : null}

<Text style={styles.fieldLabel}>Requested pickup time (you)</Text>
          <TextInput style={styles.input} value={requestedTime} onChangeText={setRequestedTime} placeholder="e.g. 08:30 or 2026-12-15 08:30 (admin can confirm later)" />

          <View style={styles.fieldLabel}>
            <TouchableOpacity style={styles.scheduleToggle} onPress={() => setIsScheduled(!isScheduled)}>
              <View style={[styles.toggleTrack, isScheduled && styles.toggleTrackActive]}>
                <View style={[styles.toggleThumb, isScheduled && styles.toggleThumbActive]} />
              </View>
              <Text style={[styles.toggleLabel, isScheduled && styles.toggleLabelActive]}>{isScheduled ? t("scheduleRide") : t("immediateRide")}</Text>
            </TouchableOpacity>
          </View>

          {isScheduled && (
            <View style={styles.datePickerRow}>
              <TouchableOpacity style={styles.dateBtn} onPress={() => setShowDatePicker(true)}>
                <MaterialCommunityIcons name="calendar" size={20} color={Colors.primary} />
                <Text style={styles.dateBtnText}>{scheduledDate.toLocaleDateString()}</Text>
                <MaterialCommunityIcons name="chevron-down" size={16} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>
          )}

          <Text style={styles.fieldLabel}>Service</Text>
          <View style={styles.row}>
            {SERVICES.map((s) => (
              <TouchableOpacity key={s.key} style={[styles.option, service === s.key && styles.optionActive]} onPress={() => setService(s.key)}>
                <Text style={[styles.optionText, service === s.key && styles.optionTextActive]}>{s.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.fieldLabel}>Payment</Text>
          <View style={styles.row}>
            {PAYMENT_METHODS.map((method) => (
              <TouchableOpacity key={method} style={[styles.option, payment === method && styles.optionActive]} onPress={() => setPayment(method)}>
                <Text style={[styles.optionText, payment === method && styles.optionTextActive]}>{method}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.estimate}>
            <Text style={styles.estimateLabel}>Trip price</Text>
            <Text style={styles.summaryText}>{summary}</Text>
            <Text style={styles.estimateMeta}>Rate: {PRICE_PER_KM.toLocaleString()} RWF per km</Text>
            <View style={styles.priceRow}>
              <Text style={styles.estimateMeta}>{routeLoading ? "Calculating..." : `${fare.km || 0} km × ${PRICE_PER_KM.toLocaleString()} RWF`}</Text>
              {routeLoading ? <ActivityIndicator color={Colors.primary} /> : <Text style={styles.estimateValue}>{fare.total.toLocaleString()} RWF</Text>}
            </View>
          </View>

<TouchableOpacity style={[styles.bookButton, (loading || routeLoading) && { opacity: 0.7 }]} onPress={handleBook} disabled={loading || routeLoading}>
            <Text style={styles.buttonText}>{loading ? "Requesting..." : t("confirmPriceRequest")}</Text>
          </TouchableOpacity>
          <Text style={styles.note}>Select province ? district ? village. Price = distance × {PRICE_PER_KM.toLocaleString()} RWF/km.</Text>
        </View>
      </ScrollView>

      {showDatePicker && (
        <View style={styles.datePickerOverlay}>
          <View style={styles.datePickerContainer}>
            <View style={styles.datePickerHeader}>
              <Text style={styles.datePickerTitle}>{t("scheduleRide")}</Text>
              <TouchableOpacity onPress={() => setShowDatePicker(false)}>
                <MaterialCommunityIcons name="close" size={24} color={Colors.textPrimary} />
              </TouchableOpacity>
            </View>
            <DateTimePicker
              testID="dateTimePicker"
              value={scheduledDate}
              mode="date"
              display="default"
              onChange={(event, selectedDate) => {
                if (selectedDate) {
                  const today = new Date();
                  today.setHours(0, 0, 0, 0);
                  const maxDate = new Date(today);
                  maxDate.setDate(maxDate.getDate() + 1);
                  if (selectedDate < today) {
                    Alert.alert(t("selectDestination"), "Cannot schedule for past dates.");
                    return;
                  }
                  if (selectedDate > maxDate) {
                    Alert.alert(t("selectDestination"), "Cannot schedule more than 1 day in advance.");
                    return;
                  }
                  setScheduledDate(selectedDate);
                }
                setShowDatePicker(false);
              }}
              minimumDate={new Date()}
              maximumDate={(() => { const d = new Date(); d.setDate(d.getDate() + 1); return d; })()}
            />
            <TouchableOpacity style={styles.datePickerConfirm} onPress={() => setShowDatePicker(false)}>
              <Text style={styles.datePickerConfirmText}>{t("confirm")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md, paddingBottom: 30 },
  header: { marginBottom: spacing.md },
  title: { fontSize: 22, fontWeight: "700", color: Colors.textPrimary },
  subtitle: { fontSize: 12, color: Colors.textSecondary, marginTop: 4 },
  card: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.lg, marginTop: spacing.md },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: Colors.textPrimary },
  fieldLabel: { fontSize: 13, fontWeight: "600", color: Colors.textSecondary, marginBottom: 6, marginTop: 10 },
  input: { borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, padding: 12, fontSize: 15, color: Colors.textPrimary, backgroundColor: "#fff" },
  row: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  option: { borderWidth: 1, borderColor: Colors.border, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#fff" },
  optionActive: { borderColor: Colors.primary, backgroundColor: "#eff6ff" },
  optionText: { fontSize: 12, color: Colors.textSecondary, fontWeight: "600" },
  optionTextActive: { color: Colors.primary },
  villageList: { marginTop: 8, borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, overflow: "hidden", backgroundColor: "#fff" },
  villageItem: { padding: 12, borderBottomWidth: 1, borderBottomColor: "#f1f5f9" },
  villageItemActive: { backgroundColor: "#eff6ff" },
  villageMain: { fontSize: 14, color: Colors.textPrimary, fontWeight: "600" },
  villageMainActive: { color: Colors.primary },
  villageSub: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  mapHint: { marginTop: 8, fontSize: 11, color: Colors.textSecondary },
  currentLocBox: { marginTop: 10, padding: 12, borderRadius: radius.md, backgroundColor: "#f0fdf4", borderWidth: 1, borderColor: "#bbf7d0", flexDirection: "row", alignItems: "center" },
  currentLocLabel: { fontSize: 11, color: "#166534", fontWeight: "700", marginBottom: 4, textTransform: "uppercase" },
  currentLocValue: { fontSize: 14, color: Colors.textPrimary, fontWeight: "600" },
  refreshBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: Colors.white, borderWidth: 1, borderColor: "#86efac" },
  refreshBtnText: { color: "#166534", fontWeight: "700", fontSize: 12 },
  selectedBox: { marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: "#eff6ff", borderWidth: 1, borderColor: "#bfdbfe" },
  selectedLabel: { fontSize: 11, color: Colors.primary, fontWeight: "700", textTransform: "uppercase" },
  selectedValue: { marginTop: 4, fontSize: 13, color: Colors.textPrimary, fontWeight: "600" },
  estimate: { marginTop: 18, padding: 14, backgroundColor: "#f8fafc", borderRadius: radius.md },
  estimateLabel: { fontSize: 13, color: Colors.textSecondary, fontWeight: "700" },
  summaryText: { fontSize: 14, color: Colors.textPrimary, marginTop: 8, lineHeight: 20, fontWeight: "600" },
  estimateMeta: { fontSize: 12, color: Colors.textSecondary, marginTop: 6 },
  priceRow: { marginTop: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  estimateValue: { fontSize: 22, fontWeight: "800", color: Colors.primary, textAlign: "right" },
  bookButton: { backgroundColor: Colors.primary, borderRadius: radius.md, padding: 14, alignItems: "center", marginTop: 16 },
buttonText: { color: Colors.white, fontSize: 16, fontWeight: "700" },
  note: { fontSize: 11, color: Colors.textLight, marginTop: 12, lineHeight: 16 },
  scheduleToggle: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  toggleTrack: { width: 48, height: 28, borderRadius: 14, backgroundColor: Colors.border },
  toggleTrackActive: { backgroundColor: Colors.primary },
  toggleThumb: { width: 24, height: 24, borderRadius: 12, backgroundColor: Colors.white, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  toggleThumbActive: { transform: [{ translateX: 20 }] },
  toggleLabel: { fontSize: 13, color: Colors.textSecondary, fontWeight: "600" },
  toggleLabelActive: { color: Colors.primary },
  datePickerRow: { marginTop: 8 },
  dateBtn: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md },
  dateBtnText: { fontSize: 14, color: Colors.textPrimary, fontWeight: "600" },
  datePickerOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end", zIndex: 100 },
  datePickerContainer: { backgroundColor: Colors.white, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: spacing.lg, maxHeight: "60%" },
  datePickerHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md },
  datePickerTitle: { fontSize: 18, fontWeight: "700", color: Colors.textPrimary },
  datePickerConfirm: { marginTop: spacing.lg, backgroundColor: Colors.primary, borderRadius: radius.md, paddingVertical: 14, alignItems: "center" },
  datePickerConfirmText: { color: Colors.white, fontSize: 16, fontWeight: "700" },
});

