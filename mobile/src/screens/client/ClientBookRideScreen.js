import React, { useEffect, useMemo, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Alert, ActivityIndicator, Image } from "../../ui/native";
import MaterialCommunityIcons from "../../ui/icons";
import { StatusBar } from "../../ui/statusBar";
import * as Location from "expo-location";
import { estimateVehicleCategories, requestRide, getChargePolicy } from "../../services/api";
import { Colors, spacing, radius } from "../../theme/colors";
import { MapPanel } from "../../components/MapPanel";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../components/LanguageContext";
import { getDrivingRoute, placeDetails, reverseGeocode, searchVillages, haversineKm } from "../../services/maps";
import { DISTRICT_CENTERS, RW_PROVINCES } from "../../data/rwandaLocations";
import { MethodPicker, VoucherField, usePaymentConfig } from "../../components/payments/PaymentUI";
import { PAYMENT_METHODS, discountFor, methodKey, methodLabel, rwf } from "../../constants/payments";

// Vehicle categories and their prices come from the server; the server also calculates the
// final fare when the ride is requested, so the price shown here is the price charged.
const rateText = (c) => c ? `${Number(c.baseFare || 0).toLocaleString()} + ${Number(c.pricePerKm || 0).toLocaleString()}/km${c.pricePerMinute ? ` + ${Number(c.pricePerMinute).toLocaleString()}/min` : ""}${c.minimumFare ? ` · min ${Number(c.minimumFare).toLocaleString()}` : ""} ${c.currency || "RWF"}` : "";

export function ClientBookRideScreen({ navigation, route: navRoute }) {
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
  const [categoryKey, setCategoryKey] = useState("");
  const [passengers, setPassengers] = useState(1);
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState("");
  const [payment, setPayment] = useState(PAYMENT_METHODS.some((m) => m.key === user?.paymentPrefs?.method) ? user.paymentPrefs.method : "cash");
  const [voucher, setVoucher] = useState(null);
  const [voucherSeed, setVoucherSeed] = useState({ code: "", n: 0 });
  const { available } = usePaymentConfig();

  // Home can hand over the method and voucher the passenger picked there.
  useEffect(() => {
    const p = navRoute?.params || {};
    const key = methodKey(p.paymentMethod);
    if (p.paymentMethod && PAYMENT_METHODS.some((m) => m.key === key)) setPayment(key);
    if (p.voucherCode) { setVoucher(null); setVoucherSeed((v) => ({ code: String(p.voucherCode), n: v.n + 1 })); }
    if (p.vehicleCategory) setCategoryKey(String(p.vehicleCategory));
    if (Number(p.passengers) >= 1) setPassengers(Number(p.passengers));
    if (p.schedule) setIsScheduled(true); // "BOOK FOR LATER" on the trip map
    const pk = p.pickup;
    if (pk && Number.isFinite(Number(pk.latitude)) && Number.isFinite(Number(pk.longitude))) {
      const address = pk.address || "Pickup";
      setPickup({ address, detectedAddress: address, latitude: Number(pk.latitude), longitude: Number(pk.longitude), province: pk.province || "", district: pk.district || "", village: pk.village || "" });
    }
    // A saved place picked on Home, or the From / To page, gives the destination.
    const d = p.destination;
    if (d && Number.isFinite(Number(d.latitude)) && Number.isFinite(Number(d.longitude))) {
      setDestination({ address: d.address || d.label || "", latitude: Number(d.latitude), longitude: Number(d.longitude), province: d.province || "", district: d.district || "", village: d.village || "" });
      setDestProvince(d.province || "");
      setDestDistrict(d.district || "");
      setDestVillage(d.village || "");
    }
  }, [navRoute?.params]);

  // A method switched off on the server cannot stay selected.
  useEffect(() => { if (available[payment] === false) setPayment("cash"); }, [available, payment]);
  const [route, setRoute] = useState(null);
  // Server price for this trip: quoteId, route used for the price, and any pricing problem.
  const [quote, setQuote] = useState(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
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

  // A pickup chosen on the From / To page is kept; otherwise the phone's position is used.
  useEffect(() => { if (navRoute?.params?.pickup?.latitude) setLocLoading(false); else detectLocation(); }, []);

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

  // Fares (for this route) and arrival times (from the pickup point) for every published category.
  const [estimateSeq, setEstimateSeq] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setCategoriesError("");
      try {
        const hasTrip = pickup?.latitude && destination?.latitude;
        const res = await estimateVehicleCategories({
          pickup: pickup?.latitude ? { latitude: pickup.latitude, longitude: pickup.longitude, address: pickup.address } : undefined,
          dropoff: hasTrip ? { latitude: destination.latitude, longitude: destination.longitude, address: destination.address } : undefined,
          distanceKm: hasTrip ? undefined : route?.distanceKm || undefined, durationMin: hasTrip ? undefined : route?.durationMin || undefined, passengers,
        });
        if (!cancelled) {
          setCategories(res.data || []);
          const m = res.meta || {};
          setQuote(hasTrip ? { id: m.quoteId || null, route: m.route || null, error: m.pricingError || "", code: m.pricingErrorCode || null, expiresAt: m.quoteExpiresAt || null } : null);
        }
      } catch (e) {
        if (!cancelled) setCategoriesError(e.message || "Could not load vehicle categories.");
      } finally {
        if (!cancelled) setCategoriesLoading(false);
      }
    };
    run();
    return () => { cancelled = true; };
  }, [pickup?.latitude, pickup?.longitude, destination?.latitude, destination?.longitude, route?.distanceKm, route?.durationMin, passengers, estimateSeq]);

  const category = useMemo(() => categories.find((c) => c.key === categoryKey) || categories.find((c) => c.bookable) || null, [categories, categoryKey]);
  useEffect(() => { if (category && passengers > category.capacity) setPassengers(category.capacity); }, [category, passengers]);

  const fare = useMemo(() => {
    // The server's route (used for the price) wins over the map's route.
    const km = Number(quote?.route?.distanceKm || route?.distanceKm || 0);
    return { km, minutes: quote?.route?.durationMin || route?.durationMin || 0, approximate: !!quote?.route?.approximate, total: km && category?.estimatedFare ? Number(category.estimatedFare) : 0, breakdown: category?.fareBreakdown || [] };
  }, [route?.distanceKm, route?.durationMin, quote, category]);
  const discount = discountFor(voucher, fare.total);
  // Waiting and parking rules for the chosen category, shown before booking.
  const [chargePolicy, setChargePolicy] = useState(null);
  useEffect(() => {
    let off = false;
    getChargePolicy(category?.key).then((r) => { if (!off) setChargePolicy(r.data || null); }).catch(() => {});
    return () => { off = true; };
  }, [category?.key]);
  const chargeNote = useMemo(() => {
    const p = chargePolicy;
    if (!p) return "";
    const parts = [];
    if (p.pickupWaiting?.enabled && p.pickupWaiting.feePerMinute > 0) parts.push(`waiting at pickup: ${p.pickupWaiting.freeMinutes} min free, then ${rwf(p.pickupWaiting.feePerMinute)}/min`);
    if (p.stopWaiting?.enabled && p.stopWaiting.feePerMinute > 0) parts.push(`stops on the way: ${p.stopWaiting.freeMinutes} min free per stop, then ${rwf(p.stopWaiting.feePerMinute)}/min`);
    if (p.parking?.enabled) parts.push("parking paid by the driver is added at cost");
    return parts.length ? `Extra charges: ${parts.join("; ")}.` : "";
  }, [chargePolicy]);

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
    if (!destProvince && !destination?.latitude) { Alert.alert("Destination needed", "Select province."); return; }
    if (!destDistrict && !destination?.latitude) { Alert.alert("Destination needed", "Select district."); return; }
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
    if (!category) { Alert.alert(t("chooseVehicleCategory"), categoriesError || t("noCategoriesAvailable")); return; }
    if (!category.bookable) { Alert.alert(category.name, category.isAvailable === false ? t("temporarilyUnavailable") : t("tooManyPassengers")); return; }
    if (quote?.error) { Alert.alert(t("bookingFailed"), quote.error); setEstimateSeq((n) => n + 1); return; }

    setLoading(true);
    try {
      const destAddress = destination.address || `${destVillage ? destVillage + ", " : ""}${destDistrict}, ${destProvince}, Rwanda`;
      const scheduledTimeStr = isScheduled
        ? `${scheduledDate.toISOString().split("T")[0]} ${requestedTime.trim()}`
        : requestedTime.trim();
      const created = await requestRide({
        pickup: { address: pickup.address, coordinates: [pickup.longitude, pickup.latitude], province: pickup.province || "", district: pickup.district || "", village: pickup.village || "" },
        dropoff: { address: destAddress, coordinates: [destination.longitude, destination.latitude], province: destProvince, district: destDistrict, village: destVillage || destination.village || "" },
        priceOnConfirmation: false,
        vehicleCategory: category.key,
        passengers,
        ...(quote?.id ? { quoteId: quote.id } : {}),
        requestedTime: requestedTime.trim(),
        scheduledTime: scheduledTimeStr,
        paymentMethod: payment,
        ...(voucher?.code ? { voucherCode: voucher.code } : {}),
      });
      const charged = Number(created?.data?.fare || 0);
      Alert.alert(
        t("rideRequested"),
        `${t("from")}: ${pickup.address}\n${t("to")}: ${destAddress}\n${t("vehicleCategory")}: ${category.name} · ${passengers} ${t("passengers")}\n${t("distanceLabel")}: ${created?.data?.distance || km} km\n${t("priceLabel")}: ${charged.toLocaleString()} ${category.currency || "RWF"} (${rateText(category)})\n${voucher?.code ? `Voucher: ${voucher.code} (applied when you pay)\n` : ""}Payment: ${methodLabel(payment)}\n\n${t("adminAssignment")}`
      );
      navigateToTab("MyRides");
    } catch (e) {
      // The price shown expired or the trip changed: get a new price before booking.
      if (e.status === 409 || e.code === "QUOTE_EXPIRED" || e.code === "QUOTE_NOT_FOUND") setEstimateSeq((n) => n + 1);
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

          <Text style={styles.fieldLabel}>{t("vehicleCategory")}</Text>
          {categoriesLoading && !categories.length ? <ActivityIndicator color={Colors.primary} style={{ marginVertical: 8 }} /> : null}
          {categoriesError ? (
            <TouchableOpacity onPress={() => { setCategoriesLoading(true); setEstimateSeq((n) => n + 1); }}><Text style={styles.payHint}>{categoriesError} · {t("tapToRetry")}</Text></TouchableOpacity>
          ) : null}
          {!categoriesLoading && !categoriesError && !categories.length ? <Text style={styles.payHint}>{t("noCategoriesAvailable")}</Text> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRow}>
            {categories.map((c) => {
              const active = category?.key === c.key;
              const off = !c.bookable;
              return (
                <TouchableOpacity key={c.key} testID={`book-category-${c.key}`} disabled={off} onPress={() => setCategoryKey(c.key)}
                  style={[styles.categoryCard, active && styles.categoryCardActive, off && styles.categoryCardOff]}
                  accessibilityRole="button" accessibilityState={{ selected: active, disabled: off }}>
                  {c.image ? <Image source={{ uri: c.image }} style={styles.categoryImage} resizeMode="cover" /> : <MaterialCommunityIcons name={c.icon || "car"} size={30} color={active ? Colors.white : Colors.primary} />}
                  <Text style={[styles.categoryName, active && styles.categoryTextActive]} numberOfLines={1}>{c.name}</Text>
                  <Text style={[styles.categoryMeta, active && styles.categoryTextActive]} numberOfLines={1}>{c.capacity} {t("seats")} · {off ? t(c.isAvailable === false ? "temporarilyUnavailable" : "tooManyPassengers") : c.etaMinutes != null ? `${c.etaMinutes} min` : t("noDriversNearby")}</Text>
                  <Text style={[styles.categoryPrice, active && styles.categoryTextActive]} numberOfLines={1}>
                    {c.estimatedFare ? `${Number(c.estimatedFare).toLocaleString()} ${c.currency || "RWF"}` : `${t("from")} ${Number(c.fromFare || 0).toLocaleString()} ${c.currency || "RWF"}`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          {category ? (
            <View style={styles.passengerRow}>
              <Text style={styles.payHint}>{t("passengers")} ({t("upTo")} {category.capacity})</Text>
              <View style={styles.passengerControl}>
                <TouchableOpacity style={styles.counterButton} onPress={() => setPassengers((v) => Math.max(1, v - 1))} accessibilityLabel="-1"><MaterialCommunityIcons name="minus" size={17} color={Colors.textPrimary} /></TouchableOpacity>
                <Text style={styles.passengerNumber}>{passengers}</Text>
                <TouchableOpacity style={styles.counterButton} onPress={() => setPassengers((v) => Math.min(category.capacity, v + 1))} accessibilityLabel="+1"><MaterialCommunityIcons name="plus" size={17} color={Colors.textPrimary} /></TouchableOpacity>
              </View>
            </View>
          ) : null}

          <Text style={styles.fieldLabel}>Payment</Text>
          <MethodPicker value={payment} onChange={setPayment} available={available} compact />
          {payment === "wallet" ? <Text style={styles.payHint}>The fare is taken from your wallet when you pay. Top up in Wallet if needed.</Text> : null}
          {payment === "mtn_momo" || payment === "airtel_money" ? <Text style={styles.payHint}>When you pay, you'll approve the amount on your phone with your PIN.</Text> : null}

          <Text style={styles.fieldLabel}>Discount voucher</Text>
          <VoucherField key={`v${voucherSeed.n}`} initialCode={voucherSeed.code} fare={fare.total || undefined} applied={voucher} onApply={setVoucher} onRemove={() => setVoucher(null)} />

          <View style={styles.estimate}>
            <Text style={styles.estimateLabel}>Trip price</Text>
            <Text style={styles.summaryText}>{summary}</Text>
            {category ? <Text style={styles.estimateMeta}>{category.name}: {rateText(category)}</Text> : null}
            <View style={styles.priceRow}>
              <Text style={styles.estimateMeta}>{routeLoading ? "Calculating..." : `${fare.km || 0} km${fare.minutes ? ` · ${fare.minutes} min` : ""}`}</Text>
              {routeLoading ? <ActivityIndicator color={Colors.primary} /> : <Text style={[styles.estimateValue, discount > 0 && styles.struck]}>{fare.total.toLocaleString()} {category?.currency || "RWF"}</Text>}
            </View>
            {fare.approximate && !routeLoading ? <Text style={styles.approxNote} testID="fare-approximate">Approximate distance: the route service is not available, so the distance is estimated.</Text> : null}
            {quote?.error && !routeLoading ? <Text style={styles.fareError} testID="fare-error">{quote.error}</Text> : null}
            {fare.breakdown.length > 0 && !routeLoading ? (
              <TouchableOpacity onPress={() => setShowBreakdown((v) => !v)} style={styles.breakdownToggle} testID="fare-breakdown-toggle" accessibilityRole="button">
                <Text style={styles.breakdownToggleText}>{showBreakdown ? "Hide price details" : "Show price details"}</Text>
              </TouchableOpacity>
            ) : null}
            {showBreakdown && fare.breakdown.length > 0 && !routeLoading ? (
              <View style={styles.breakdown} testID="fare-breakdown">
                {fare.breakdown.map((l, i) => (
                  <View key={i} style={styles.breakdownRow}>
                    <Text style={styles.breakdownLabel}>{l.label}{l.detail ? ` · ${l.detail}` : ""}</Text>
                    <Text style={styles.breakdownAmount}>{Number(l.amount).toLocaleString()} RWF</Text>
                  </View>
                ))}
                <Text style={styles.breakdownNote}>This price is kept for your booking.{chargeNote ? "" : " Waiting at pickup may be charged if the category's prices include it."}</Text>
              </View>
            ) : null}
            {discount > 0 && !routeLoading ? (
              <View style={styles.priceRow}>
                <Text style={styles.estimateMeta}>With voucher {voucher.code}</Text>
                <Text style={styles.estimateValue}>{rwf(fare.total - discount)}</Text>
              </View>
            ) : null}
            {chargeNote ? <Text style={styles.breakdownNote} testID="charge-policy-note">{chargeNote}</Text> : null}
          </View>

<TouchableOpacity style={[styles.bookButton, (loading || routeLoading) && { opacity: 0.7 }]} onPress={handleBook} disabled={loading || routeLoading}>
            <Text style={styles.buttonText}>{loading ? "Requesting..." : t("confirmPriceRequest")}</Text>
          </TouchableOpacity>
          <Text style={styles.note}>Select province → district → village. The price is calculated by DIRECT RIDE from the route, the area, the time of travel and the vehicle category you choose.</Text>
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
            {/* Rides can be scheduled for today or tomorrow only. */}
            {[0, 1].map((offset) => {
              const day = new Date();
              day.setHours(12, 0, 0, 0); // midday, so toISOString() keeps the local date
              day.setDate(day.getDate() + offset);
              const selected = scheduledDate.toDateString() === day.toDateString();
              return (
                <TouchableOpacity
                  key={offset}
                  style={[styles.dayOption, selected && styles.dayOptionActive]}
                  onPress={() => { setScheduledDate(day); setShowDatePicker(false); }}
                >
                  <MaterialCommunityIcons name={selected ? "radiobox-marked" : "radiobox-blank"} size={20} color={Colors.primary} />
                  <Text style={styles.dayOptionText}>{offset === 0 ? "Today" : "Tomorrow"} · {day.toLocaleDateString()}</Text>
                </TouchableOpacity>
              );
            })}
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
  categoryRow: { gap: 8, paddingVertical: 2, paddingRight: 4 },
  categoryCard: { width: 128, borderWidth: 1, borderColor: Colors.border, borderRadius: radius.sm, padding: 8, backgroundColor: Colors.white, alignItems: "flex-start", gap: 2 },
  categoryCardActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  categoryCardOff: { opacity: 0.45 },
  categoryImage: { width: 110, height: 50, borderRadius: 6, marginBottom: 2 },
  categoryName: { color: Colors.textPrimary, fontWeight: "800", fontSize: 12, marginTop: 2 },
  categoryMeta: { color: Colors.textSecondary, fontSize: 10 },
  categoryPrice: { color: Colors.textPrimary, fontWeight: "800", fontSize: 12, marginTop: 2 },
  categoryTextActive: { color: Colors.white },
  passengerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 },
  passengerControl: { flexDirection: "row", alignItems: "center", gap: 10 },
  counterButton: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: Colors.border, alignItems: "center", justifyContent: "center", backgroundColor: Colors.white },
  passengerNumber: { minWidth: 18, textAlign: "center", fontWeight: "800", color: Colors.textPrimary },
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
  approxNote: { marginTop: 6, fontSize: 11.5, color: "#b45309" },
  fareError: { marginTop: 6, fontSize: 12, color: "#b91c1c", fontWeight: "600" },
  breakdownToggle: { marginTop: 8, alignSelf: "flex-start", paddingVertical: 4 },
  breakdownToggleText: { color: Colors.primary, fontWeight: "700", fontSize: 13 },
  breakdown: { marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: "#e2e8f0" },
  breakdownRow: { flexDirection: "row", justifyContent: "space-between", gap: 8, paddingVertical: 3 },
  breakdownLabel: { flex: 1, fontSize: 12, color: Colors.textSecondary },
  breakdownAmount: { fontSize: 12, fontWeight: "700", color: Colors.text || "#0f172a" },
  breakdownNote: { marginTop: 6, fontSize: 11, color: Colors.textSecondary },
  estimate: { marginTop: 18, padding: 14, backgroundColor: "#f8fafc", borderRadius: radius.md },
  estimateLabel: { fontSize: 13, color: Colors.textSecondary, fontWeight: "700" },
  summaryText: { fontSize: 14, color: Colors.textPrimary, marginTop: 8, lineHeight: 20, fontWeight: "600" },
  estimateMeta: { fontSize: 12, color: Colors.textSecondary, marginTop: 6 },
  priceRow: { marginTop: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  estimateValue: { fontSize: 22, fontWeight: "800", color: Colors.primary, textAlign: "right" },
  struck: { fontSize: 15, color: Colors.textSecondary, textDecorationLine: "line-through" },
  payHint: { fontSize: 11.5, color: Colors.textSecondary, marginTop: 6 },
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
  dayOption: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 10 },
  dayOptionActive: { borderColor: Colors.primary, backgroundColor: "#ECFDF5" },
  dayOptionText: { fontSize: 15, fontWeight: "600", color: Colors.textPrimary },
  datePickerConfirm: { marginTop: spacing.lg, backgroundColor: Colors.primary, borderRadius: radius.md, paddingVertical: 14, alignItems: "center" },
  datePickerConfirmText: { color: Colors.white, fontSize: 16, fontWeight: "700" },
});

