// After the From / To page: the trip on the Google map, the vehicle types with their price
// for this trip, the payment method, and RIDE NOW / BOOK FOR LATER. A moving bar under the
// back arrow shows while the route and prices load. The first time, three tips explain the
// price, the payment method and how to request.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { MAP_COMPAT_PROPS, MapFallback, useMapWatchdog } from "../../utils/mapCompat";
import { View, Text, TouchableOpacity, StyleSheet, Animated, Easing, Platform, ScrollView, Image, ActivityIndicator, Alert, useWindowDimensions } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { StatusBar } from "../../ui/statusBar";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import MaterialCommunityIcons from "../../ui/icons";
import { NotificationBell } from "../../components/NotificationBell";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../components/LanguageContext";
import { CoachMark, ChooseModelMark } from "../../components/CoachMark";
import { usePaymentConfig } from "../../components/payments/PaymentUI";
import { PAYMENT_METHODS, voucherText } from "../../constants/payments";
import { PaymentMethodsPage } from "../../components/payments/PaymentMethodsPage";
import { decodePolyline, getDrivingRoute } from "../../services/maps";
import { checkVoucher, estimateVehicleCategories, requestRide } from "../../services/api";
import { fmtWhen, pickDateTime, stamp } from "../../utils/rideTime";
import { cutoutImage } from "../../utils/cutout";

let MapView = null;
let Marker = null;
let Polyline = null;
let PROVIDER_GOOGLE;
if (Platform.OS !== "web") {
  try {
    const maps = require("react-native-maps");
    MapView = maps.default; Marker = maps.Marker; Polyline = maps.Polyline; PROVIDER_GOOGLE = maps.PROVIDER_GOOGLE;
  } catch { MapView = null; }
}

const GREY = "#7A868C";
const ok = (p) => !!p && Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude));
const pt = (p) => ({ latitude: Number(p.latitude), longitude: Number(p.longitude) });
const tipsKey = (uid) => `directride:tips:tripMap:${uid}`;
const TIPS = [
  { key: "price", title: "Estimate cost", body: "Based on your pickup and destination, here is an estimate price for your ride. You can also switch to different available models." },
  { key: "pay", title: "How will you pay?", body: "Here is where you choose how you will pay for your ride. You can always change your payment method while on your ride." },
  { key: "ride", title: "Request ride", body: "That's it. Tap here to request for a driver to come pick you up!" },
];
const MAX_DAYS_AHEAD = 30; // BOOK FOR LATER: today up to 30 days ahead
const MIN_MINUTES_AHEAD = 15; // and at least this far from now
let DateTimePickerAndroid = null;
try { DateTimePickerAndroid = require("@react-native-community/datetimepicker").DateTimePickerAndroid || null; } catch { DateTimePickerAndroid = null; }
// The bubbles on the map: first the service, then its level (Ride or VIP), then that level's
// vehicle categories (Admin > Vehicle Categories > Service and Level).
const SERVICES = [
  { key: "request", label: "REQUEST", icon: "car-side" },
  { key: "outside_kigali", label: "OUTSIDE KIGALI", icon: "highway" },
  { key: "rent", label: "RENT", icon: "car-key" },
];
// RIDE: affordable cars at lower prices. VIP: premium cars and service at higher prices.
// Prices are set and published by the admin per category.
const TIERS = [
  { key: "ride", label: "RIDE", note: "Lower prices", icon: "car-side" },
  { key: "vip", label: "VIP", note: "Premium", icon: "car-sports" },
];
const serviceKey = (c) => (SERVICES.some((s) => s.key === c?.service) ? c.service : "request");
const tierKey = (c) => (c?.tier === "vip" || (!c?.tier && /\bvip\b/i.test(`${c?.name || ""} ${c?.key || ""}`.replace(/[-_]/g, " "))) ? "vip" : "ride");
const RENT_MAX_DAYS = 60; // the longest rental the server accepts
// Icons seen from the side read better as a "car" in the chosen bubble.
const SIDE_ICON = { car: "car-side", "car-hatchback": "car-side", "car-estate": "car-estate", van: "van-passenger", bus: "bus-side", "bus-double-decker": "bus-side" };
const nowHHMM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

// The thin bar under the header: a light track with a segment sliding across it.
function LoadingBar({ active }) {
  const [w, setW] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) return undefined;
    x.setValue(0);
    const loop = Animated.loop(Animated.timing(x, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [active, x]);
  if (!active) return <View style={styles.barSpace} />;
  const seg = w * 0.45;
  return (
    <View style={styles.bar} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="progressbar" accessibilityLabel="Loading">
      {w ? <Animated.View style={[styles.barSeg, { width: seg, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-seg, w] }) }] }]} /> : null}
    </View>
  );
}

export function ClientTripMapScreen({ navigation, route }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { width } = useWindowDimensions();
  const uid = String(user?._id || user?.id || "me");
  const params = route?.params || {};
  const pickup = ok(params.pickup) ? params.pickup : null;
  const destination = ok(params.destination) ? params.destination : null;

  const [routeLoading, setRouteLoading] = useState(true);
  const [trip, setTrip] = useState(null); // { distanceKm, durationMin, line }
  const [categories, setCategories] = useState([]);
  const [quote, setQuote] = useState(null);
  const [pricesLoading, setPricesLoading] = useState(true);
  const [pricesError, setPricesError] = useState("");
  const [categoryKey, setCategoryKey] = useState("");
  const [payment, setPayment] = useState(PAYMENT_METHODS.some((m) => m.key === user?.paymentPrefs?.method) ? user.paymentPrefs.method : "cash");
  const [payOpen, setPayOpen] = useState(false);
  const [voucher, setVoucher] = useState(null); // validated on the payment page; applied when paying
  const [requesting, setRequesting] = useState(false);
  const [estimateSeq, setEstimateSeq] = useState(0);
  const { available } = usePaymentConfig();
  const [canShowMe, setCanShowMe] = useState(false);
  const mapRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);

  // Tips and the positions of what they point at.
  const [tip, setTip] = useState(-1);
  const [box, setBox] = useState({});
  const measure = (key) => (e) => { const l = e.nativeEvent.layout; setBox((b) => ({ ...b, [key]: l })); };
  const [bubbleX, setBubbleX] = useState({});

  useEffect(() => { if (available[payment] === false) setPayment("cash"); }, [available, payment]);
  useEffect(() => {
    Location.getForegroundPermissionsAsync().then(({ status }) => setCanShowMe(status === "granted")).catch(() => {});
  }, []);

  // The road, looked up each time this page is opened for a trip.
  useEffect(() => {
    let live = true;
    setRouteLoading(true); setTrip(null);
    (async () => {
      if (!pickup || !destination) { setRouteLoading(false); return; }
      const r = await getDrivingRoute(pt(pickup), pt(destination)).catch(() => null);
      if (!live) return;
      const line = r?.polyline ? decodePolyline(r.polyline) : [];
      setTrip({ distanceKm: r?.distanceKm || null, durationMin: r?.durationMin || null, line: line.length > 1 ? line : [pt(pickup), pt(destination)] });
      setRouteLoading(false);
    })();
    return () => { live = false; };
  }, [params.from]); // eslint-disable-line react-hooks/exhaustive-deps

  // Prices for this trip from the server (Admin > Vehicle Categories), with a quote id so the
  // price shown is the price charged.
  useEffect(() => {
    let live = true;
    setPricesLoading(true); setPricesError("");
    (async () => {
      if (!pickup || !destination) { setPricesLoading(false); return; }
      try {
        const res = await estimateVehicleCategories({
          pickup: { ...pt(pickup), address: pickup.address },
          dropoff: { ...pt(destination), address: destination.address },
          passengers: 1,
        });
        if (!live) return;
        const list = res.data || [];
        setCategories(list);
        const m = res.meta || {};
        setQuote({ id: m.quoteId || null, error: m.pricingError || "" });
        setCategoryKey((k) => (list.some((c) => c.key === k && c.bookable) ? k : (list.find((c) => c.bookable) || list[0])?.key || ""));
      } catch (e) {
        if (live) setPricesError(e.message || t("Could not load prices."));
      } finally {
        if (live) setPricesLoading(false);
      }
    })();
    return () => { live = false; };
  }, [params.from, estimateSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  const loading = routeLoading || pricesLoading;
  // "" = the service bubbles; then that service's levels (tier ""); then that level's categories.
  const [service, setService] = useState("");
  const [tier, setTier] = useState("");
  const [rentFrom, setRentFrom] = useState(null); // RENT: pickup date and time
  const [rentUntil, setRentUntil] = useState(null); // RENT: return date and time
  useEffect(() => { setService(""); setTier(""); setRentFrom(null); setRentUntil(null); }, [params.from]);
  const shown = useMemo(() => (service && tier ? categories.filter((c) => serviceKey(c) === service && tierKey(c) === tier) : []), [categories, service, tier]);
  const summary = (list) => {
    const prices = list.filter((c) => c.bookable).map((c) => Number(c.estimatedFare || c.fromFare || 0)).filter((n) => n > 0);
    return { count: list.length, bookable: list.some((c) => c.bookable), from: prices.length ? Math.min(...prices) : 0 };
  };
  const services = useMemo(() => SERVICES.map((s) => ({ ...s, ...summary(categories.filter((c) => serviceKey(c) === s.key)) })), [categories]); // eslint-disable-line react-hooks/exhaustive-deps
  const tiers = useMemo(() => (service ? TIERS.map((x) => ({ ...x, ...summary(categories.filter((c) => serviceKey(c) === service && tierKey(c) === x.key)) })) : []), [categories, service]); // eslint-disable-line react-hooks/exhaustive-deps
  // REQUEST, OUTSIDE KIGALI and RENT each open their booking page (Ride / VIP, return trip,
  // rental dates, Book Now / Book Later) with this trip's pickup and destination.
  const pickService = (s) => {
    navigation.navigate("ServiceBooking", { from: Date.now(), service: s.key, pickup, destination });
  };
  // eslint-disable-next-line no-unused-vars
  const pickServiceHere = (s) => {
    setService(s.key); setTier("");
    // RENT is booked with its own pickup and return times, not RIDE NOW / BOOK FOR LATER.
    if (s.key === "rent") { setChoosing(false); setLaterWhen(null); }
  };
  const pickTier = (x) => {
    setTier(x.key);
    const list = categories.filter((c) => serviceKey(c) === service && tierKey(c) === x.key);
    const first = list.find((c) => c.bookable) || list[0];
    if (first) setCategoryKey(first.key);
  };
  const backLevel = () => { if (tier) setTier(""); else setService(""); };
  const category = useMemo(() => categories.find((c) => c.key === categoryKey) || null, [categories, categoryKey]);
  // A voucher from Promotions: checked against this trip's fare once the price is known.
  const voucherFor = useRef("");
  useEffect(() => {
    const code = String(params.voucherCode || "");
    const fare = Number(category?.estimatedFare || 0);
    if (!code || !fare || voucherFor.current === `${params.from}`) return;
    voucherFor.current = `${params.from}`;
    checkVoucher(code, fare).then((r) => setVoucher(r.data)).catch((e) => Alert.alert(t("Voucher"), e.message || t("This voucher code is not valid.")));
  }, [params.from, params.voucherCode, category?.estimatedFare]); // eslint-disable-line react-hooks/exhaustive-deps
  const method = PAYMENT_METHODS.find((m) => m.key === payment) || PAYMENT_METHODS[2];

  // Fit the whole trip above the vehicle bubbles once the map and the road are ready.
  useEffect(() => {
    if (!mapReady || !trip || !mapRef.current) return;
    mapRef.current.fitToCoordinates(trip.line, { edgePadding: { top: 80, right: 50, bottom: 170, left: 50 }, animated: true });
  }, [mapReady, trip]);

  // Tips once per account and phone, when everything is on screen.
  useEffect(() => {
    if (loading || !categories.length) return;
    AsyncStorage.getItem(tipsKey(uid)).then((seen) => { if (!seen && !params.when) setTip(0); }).catch(() => {});
  }, [loading, categories.length, uid]);
  const nextTip = () => {
    if (tip >= TIPS.length - 1) { setTip(-1); AsyncStorage.setItem(tipsKey(uid), new Date().toISOString()).catch(() => {}); }
    else setTip(tip + 1);
  };

  const locate = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") return;
      setCanShowMe(true);
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      mapRef.current?.animateToRegion({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, latitudeDelta: 0.02, longitudeDelta: 0.02 }, 500);
    } catch { /* stay where the map is */ }
  };

  const check = (cat) => {
    if (!pickup || !destination) { Alert.alert(t("Destination needed"), t("Choose where you are going first.")); return false; }
    if (!cat) { Alert.alert(t("chooseVehicleCategory"), pricesError || t("noCategoriesAvailable")); return false; }
    if (!cat.bookable) { Alert.alert(cat.name, cat.isAvailable === false ? t("temporarilyUnavailable") : t("tooManyPassengers")); return false; }
    if (quote?.error) { Alert.alert(t("bookingFailed"), quote.error); setEstimateSeq((n) => n + 1); return false; }
    return true;
  };

  // Sends the request. when: null for now, or the Date chosen with BOOK FOR LATER.
  const book = async (cat, when = null, until = null) => {
    if (!check(cat)) return;
    setRequesting(true);
    try {
      const pad = (n) => String(n).padStart(2, "0");
      const time = when ? `${pad(when.getHours())}:${pad(when.getMinutes())}` : nowHHMM();
      const day = when ? `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}` : "";
      const created = await requestRide({
        pickup: { address: pickup.address, coordinates: [Number(pickup.longitude), Number(pickup.latitude)], province: pickup.province || "", district: pickup.district || "", village: pickup.village || "" },
        dropoff: { address: destination.address, coordinates: [Number(destination.longitude), Number(destination.latitude)], province: destination.province || "", district: destination.district || "", village: destination.village || "" },
        priceOnConfirmation: false,
        vehicleCategory: cat.key,
        passengers: 1,
        ...(quote?.id ? { quoteId: quote.id } : {}),
        requestedTime: time,
        scheduledTime: when ? `${day} ${time}` : time,
        paymentMethod: payment,
        ...(voucher?.code ? { voucherCode: voucher.code } : {}),
        ...(params.flightDetails ? { flightDetails: String(params.flightDetails).slice(0, 250) } : {}),
        ...(until ? { rentalUntil: stamp(until) } : {}),
      });
      const id = created?.data?._id;
      // Success message for every booking: now, for later, or a rental.
      const done = until
        ? t("Your {0} rental is booked from {1} to {2}.", { 0: cat.name, 1: fmtWhen(when), 2: fmtWhen(until) })
        : when
          ? t("Your {0} ride is booked for {1}.", { 0: cat.name, 1: fmtWhen(when) })
          : t("Your {0} ride request was sent. We are finding you a driver.", { 0: cat.name });
      Alert.alert(t("Booking successful"), done, [{ text: t("OK") }]);
      if (id) navigation.navigate("ClientRideDetails", { rideId: String(id) });
      else navigation.navigate("MyRides");
    } catch (e) {
      // The price expired or the trip changed: get a new price before trying again.
      if (e.status === 409 || e.code === "QUOTE_EXPIRED" || e.code === "QUOTE_NOT_FOUND") setEstimateSeq((n) => n + 1);
      Alert.alert(t("bookingFailed"), e.message || t("bookingFailed"));
    } finally { setRequesting(false); }
  };

  // RIDE NOW: highlight the vehicle models; tapping one books the ride with it.
  const [choosing, setChoosingState] = useState(false);
  // The dark "Choose a Car Model" hint. GOT IT hides only the hint: the next model tapped still books.
  const [hintOpen, setHintOpen] = useState(false);
  const setChoosing = (on) => { setChoosingState(on); setHintOpen(on); };
  const [laterWhen, setLaterWhen] = useState(null); // set by BOOK FOR LATER: the next model tapped books for this time
  // From Airport Shuttle: the pickup time is already chosen, so go straight to choosing the model.
  const shuttleFor = useRef("");
  useEffect(() => {
    if (!params.when || !categories.length || shuttleFor.current === String(params.from)) return;
    const when = new Date(params.when);
    if (Number.isNaN(when.getTime())) return;
    shuttleFor.current = String(params.from);
    setTip(-1);
    // A time within the next few minutes means "now".
    setLaterWhen(when.getTime() > Date.now() + MIN_MINUTES_AHEAD * 60000 ? when : null); setChoosing(true);
  }, [params.from, params.when, categories.length]);
  const rideNow = () => {
    setLaterWhen(null);
    if (!pickup || !destination) { check(null); return; }
    if (!categories.length) { Alert.alert(t("chooseVehicleCategory"), pricesError || t("noCategoriesAvailable")); return; }
    setChoosing(true);
  };
  const pickModel = (c) => {
    setCategoryKey(c.key);
    if (choosing) {
      const when = laterWhen;
      setChoosing(false); setLaterWhen(null);
      if (when && when.getTime() < Date.now() + (MIN_MINUTES_AHEAD - 1) * 60000) {
        Alert.alert(t("BOOK FOR LATER"), t("Choose a time at least {0} minutes from now.", { 0: MIN_MINUTES_AHEAD }));
        return;
      }
      book(c, when);
    }
  };

  // "December 24 - 11:58 AM"
  const whenText = (d) => {
    const h = d.getHours();
    return `${d.toLocaleDateString([], { month: "long", day: "numeric" })} - ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  };

  // BOOK FOR LATER: the phone's calendar, then its clock, then "Confirm Ride", then the
  // passenger taps the vehicle model to book.
  const bookLater = () => {
    if (!check(category)) return;
    if (Platform.OS !== "android" || !DateTimePickerAndroid) {
      navigation.navigate("BookRide", { from: Date.now(), pickup, destination, schedule: true, vehicleCategory: category?.key || "", paymentMethod: payment, voucherCode: voucher?.code || "" });
      return;
    }
    const today = new Date();
    const last = new Date(); last.setDate(last.getDate() + MAX_DAYS_AHEAD);
    DateTimePickerAndroid.open({
      value: today,
      mode: "date",
      minimumDate: today,
      maximumDate: last,
      onChange: (e, date) => {
        if (e.type !== "set" || !date) return;
        const soon = new Date(Date.now() + MIN_MINUTES_AHEAD * 60000);
        DateTimePickerAndroid.open({
          value: date.toDateString() === today.toDateString() ? soon : new Date(date.getFullYear(), date.getMonth(), date.getDate(), 8, 0),
          mode: "time",
          is24Hour: false,
          onChange: (e2, time) => {
            if (e2.type !== "set" || !time) return;
            const when = new Date(date.getFullYear(), date.getMonth(), date.getDate(), time.getHours(), time.getMinutes());
            if (when.getTime() < Date.now() + (MIN_MINUTES_AHEAD - 1) * 60000) {
              Alert.alert(t("BOOK FOR LATER"), t("Choose a time at least {0} minutes from now.", { 0: MIN_MINUTES_AHEAD }));
              return;
            }
            Alert.alert(
              t("Confirm Ride"),
              t("Do you want to schedule ride at: {0}", { 0: whenText(when) }),
              [
                { text: t("NO"), style: "cancel" },
                { text: t("YES"), onPress: () => { setLaterWhen(when); setChoosing(true); } },
              ],
            );
          },
        });
      },
    });
  };

  // RENT: the pickup date and time (15 minutes to 30 days ahead), then the return date and time
  // (after the pickup, up to 60 days), then BOOK RENTAL.
  const pickRentFrom = () => {
    const min = new Date(Date.now() + MIN_MINUTES_AHEAD * 60000);
    const max = new Date(); max.setDate(max.getDate() + MAX_DAYS_AHEAD);
    const ok2 = pickDateTime({ t, title: t("Pickup date and time"), min, max, start: rentFrom, onPick: (d) => {
      setRentFrom(d);
      if (rentUntil && rentUntil.getTime() <= d.getTime()) setRentUntil(null);
    } });
    if (!ok2) Alert.alert(t("RENT"), t("Choosing a date is not available on this device."));
  };
  const pickRentUntil = () => {
    if (!rentFrom) { pickRentFrom(); return; }
    const min = new Date(rentFrom.getTime() + 60 * 60000);
    const max = new Date(rentFrom.getTime() + RENT_MAX_DAYS * 86400000);
    pickDateTime({ t, title: t("Return date and time"), min, max, start: rentUntil || new Date(rentFrom.getTime() + 86400000), onPick: setRentUntil });
  };
  const bookRental = () => {
    if (tier && !shown.length) { Alert.alert(t("RENT"), t("No cars are available here yet. Please choose another option.")); return; }
    if (!tier || !category || serviceKey(category) !== "rent" || tierKey(category) !== tier) { Alert.alert(t("RENT"), t("Choose RIDE or VIP, then a car model.")); return; }
    if (!check(category)) return;
    if (!rentFrom) { pickRentFrom(); return; }
    if (!rentUntil) { pickRentUntil(); return; }
    if (rentFrom.getTime() < Date.now() + (MIN_MINUTES_AHEAD - 1) * 60000) { Alert.alert(t("RENT"), t("Choose a time at least {0} minutes from now.", { 0: MIN_MINUTES_AHEAD })); return; }
    book(category, rentFrom, rentUntil);
  };
  const renting = service === "rent";

  const mapWatch = useMapWatchdog(Boolean(MapView));
  const start = pickup ? pt(pickup) : { latitude: -1.9441, longitude: 30.0619 };
  const bubble = Math.min(100, Math.round(width * 0.21));
  const big = Math.round(bubble * 1.24); // the chosen model is larger, with a thick ring

  // Where each tip's circle goes, in page coordinates.
  const spot = useMemo(() => {
    const cur = TIPS[tip];
    if (!cur || !box.page || !box.map || !box.panel) return null;
    if (cur.key === "price" && box.bubbles) {
      const x = bubbleX[tier ? categoryKey : `svc-${SERVICES[0].key}`] ?? 0;
      const size = tier ? big : bubble;
      return { x: box.bubbles.x + x + size / 2 /* x already includes the row's padding */, y: box.map.y + box.bubbles.y + box.bubbles.height / 2, r: size * 0.95 };
    }
    if (cur.key === "pay" && box.payRow) return { x: box.page.width / 2, y: box.panel.y + box.payRow.y + box.payRow.height / 2, r: 92 };
    if (cur.key === "ride" && box.buttons && box.rideBtn) return { x: box.buttons.x + box.rideBtn.x + box.rideBtn.width / 2, y: box.panel.y + box.buttons.y + box.rideBtn.height / 2, r: 92 };
    return null;
  }, [tip, box, bubbleX, categoryKey, big, bubble, service, tier]);

  return (
    <View style={styles.page} onLayout={measure("page")}>
      <StatusBar style="dark" backgroundColor={Colors.white} />
      <SafeAreaView edges={["top"]} style={styles.header} onLayout={measure("header")}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel={t("Back")} testID="tripmap-back">
            <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
          </TouchableOpacity>
          <NotificationBell />
        </View>
      </SafeAreaView>
      <LoadingBar active={loading} />

      <View style={styles.mapWrap} onLayout={measure("map")}>
        {MapView ? (
          <MapView
            {...MAP_COMPAT_PROPS}
            key={mapWatch.key}
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
            initialRegion={{ ...start, latitudeDelta: 0.05, longitudeDelta: 0.05 }}
            onMapReady={() => { mapWatch.onReady(); setMapReady(true); }}
            showsUserLocation={canShowMe}
            showsMyLocationButton={false}
            toolbarEnabled
            // Keeps Google's logo and buttons above the vehicle bubbles.
            mapPadding={{ top: 0, right: 0, left: 0, bottom: categories.length ? big + 16 : 0 }}
          >
            {pickup ? <Marker coordinate={pt(pickup)} title={t("Pickup")} description={pickup.address || ""} pinColor={Colors.primary} /> : null}
            {destination ? <Marker coordinate={pt(destination)} title={t("Destination")} description={destination.address || ""} pinColor={Colors.accentDark} /> : null}
            {trip?.line ? <Polyline coordinates={trip.line} strokeColor={Colors.primary} strokeWidth={5} /> : null}
          </MapView>
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.noMap]}>
            <Text style={styles.noMapText}>{t("The trip map works in the phone app.")}</Text>
            <Text style={styles.noMapText}>{pickup?.address} → {destination?.address}</Text>
          </View>
        )}
        {MapView && mapWatch.failed ? <MapFallback onRetry={mapWatch.retry} /> : null}
        <TouchableOpacity onPress={locate} style={styles.locateBtn} accessibilityRole="button" accessibilityLabel={t("Center map on GPS location")} testID="tripmap-locate">
          <MaterialCommunityIcons name="crosshairs-gps" size={24} color="#5F6B71" />
        </TouchableOpacity>

        {/* Vehicle types with the estimated price for this trip. */}
        <View style={styles.bubbles} onLayout={measure("bubbles")} pointerEvents="box-none">
          {pricesError && !categories.length ? (
            <TouchableOpacity onPress={() => setEstimateSeq((n) => n + 1)} style={styles.priceError}><Text style={styles.priceErrorText}>{pricesError} · {t("tapToRetry")}</Text></TouchableOpacity>
          ) : (
            <>
              {/* After a service is tapped: its two levels as links, above the services. */}
              {service && !tier ? (
                <View style={styles.tierLinks} testID="tripmap-tiers">
                  {tiers.map((x) => (
                    <TouchableOpacity
                      key={x.key}
                      onLayout={(e) => { const lx = e.nativeEvent.layout.x; setBubbleX((b) => (b[`tier-${x.key}`] === lx ? b : { ...b, [`tier-${x.key}`]: lx })); }}
                      onPress={() => pickTier(x)}
                      style={[styles.tierLink, x.key === "vip" && styles.tierLinkVip, !x.bookable && styles.bubbleOff]}
                      accessibilityRole="link"
                      accessibilityLabel={`${t((SERVICES.find((s) => s.key === service) || SERVICES[0]).label)} ${t(x.label)}`}
                      testID={`tripmap-tier-${x.key}`}
                    >
                      <MaterialCommunityIcons name={x.icon} size={18} color={x.key === "vip" ? Colors.accentDark : Colors.primary} />
                      <View>
                        <Text style={[styles.tierLinkText, x.key === "vip" && styles.tierVip]} keepColor>{t(x.label)}</Text>
                        <Text style={styles.tierLinkNote} numberOfLines={1}>{x.from ? `${t("from")} ${x.from.toLocaleString()}` : x.count ? t(x.note) : t("Not available")}</Text>
                      </View>
                      <MaterialCommunityIcons name="chevron-right" size={18} color={GREY} />
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bubbleRow}>
              {!tier ? services.map((s) => {
                const on = s.key === service;
                return (
                <TouchableOpacity
                  key={s.key}
                  onLayout={(e) => { const x = e.nativeEvent.layout.x; setBubbleX((b) => (b[`svc-${s.key}`] === x ? b : { ...b, [`svc-${s.key}`]: x })); }}
                  onPress={() => (on ? setService("") : pickService(s))}
                  style={[styles.bubble, { width: bubble, height: bubble, borderRadius: bubble / 2 }, on && styles.serviceOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, expanded: on }}
                  accessibilityLabel={s.label}
                  testID={`tripmap-service-${s.key}`}
                >
                  <MaterialCommunityIcons name={s.icon} size={Math.round(bubble * 0.28)} color={Colors.primaryDark} keepColor />
                  <Text style={styles.serviceName} numberOfLines={2} keepColor>{t(s.label)}</Text>
                  {s.from ? <Text style={styles.bubblePrice} numberOfLines={1} keepColor>{`${t("from")} ${s.from.toLocaleString()}`}</Text> : null}
                </TouchableOpacity>
                );
              }) : (
                <TouchableOpacity onPress={backLevel} style={[styles.bubble, styles.backBubble, { width: Math.round(bubble * 0.62), height: Math.round(bubble * 0.62), borderRadius: bubble }]} accessibilityRole="button" accessibilityLabel={t("Back to RIDE and VIP")} testID="tripmap-services">
                  <MaterialCommunityIcons name="chevron-left" size={26} color={Colors.primaryDark} keepColor />
                </TouchableOpacity>
              )}
              {tier && !shown.length ? (
                <View style={styles.noCars} testID="tripmap-no-cars"><Text style={styles.noCarsText}>{t("No cars are available here yet. Please choose another option.")}</Text></View>
              ) : null}
              {shown.map((c) => {
                const on = c.key === categoryKey;
                const price = Number(c.estimatedFare || c.fromFare || 0);
                return (
                  <TouchableOpacity
                    key={c.key}
                    onLayout={(e) => { const x = e.nativeEvent.layout.x; setBubbleX((b) => (b[c.key] === x ? b : { ...b, [c.key]: x })); }}
                    disabled={!c.bookable}
                    onPress={() => pickModel(c)}
                    style={[styles.bubble, on ? { width: big, height: big, borderRadius: big / 2 } : { width: bubble, height: bubble, borderRadius: bubble / 2 }, on && styles.bubbleOn, !c.bookable && styles.bubbleOff]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on, disabled: !c.bookable }}
                    accessibilityLabel={`${c.name}, ${price.toLocaleString()} ${c.currency || "RWF"}`}
                    testID={`tripmap-category-${c.key}`}
                  >
                    {/* The chosen model shows its picture (from Admin > Vehicle Categories) or its icon. */}
                    {on ? (c.image
                      ? <Image source={{ uri: cutoutImage(c.image) }} style={[styles.bubbleImg, { width: big * 0.8, height: big * 0.4 }]} resizeMode="contain" />
                      : <MaterialCommunityIcons name={SIDE_ICON[c.icon] || c.icon || "car-side"} size={Math.round(big * 0.46)} color={Colors.primaryDark} keepColor />) : null}
                    <Text style={[styles.bubbleName, on && styles.bubbleNameOn]} numberOfLines={2} keepColor>{c.name}</Text>
                    <Text style={styles.bubblePrice} numberOfLines={1} keepColor>{price ? `≈ ${price.toLocaleString()} ${c.currency === "RWF" || !c.currency ? "Rwf" : c.currency}` : c.currency || "Rwf"}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            </>
          )}
        </View>
      </View>

      <View style={styles.panel} onLayout={measure("panel")}>
        {/* RENT: after RIDE or VIP is chosen, the pickup location, destination and the two dates. */}
        {renting && tier ? (
          <View style={styles.rentBox}>
            <TouchableOpacity style={styles.rentRow} onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t("Pick up location")} testID="tripmap-rent-pickup">
              <View style={[styles.rentDot, { backgroundColor: Colors.primary }]} />
              <View style={styles.flex}><Text style={styles.rentLabel}>{t("Pick up location")}</Text><Text style={styles.rentValue} numberOfLines={1}>{pickup?.address || "—"}</Text></View>
            </TouchableOpacity>
            <TouchableOpacity style={styles.rentRow} onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t("Drop off location")} testID="tripmap-rent-dropoff">
              <View style={[styles.rentDot, { backgroundColor: Colors.accentDark }]} />
              <View style={styles.flex}><Text style={styles.rentLabel}>{t("Drop off location")}</Text><Text style={styles.rentValue} numberOfLines={1}>{destination?.address || "—"}</Text></View>
            </TouchableOpacity>
            <View style={styles.rentTimes}>
              <TouchableOpacity style={styles.rentTime} onPress={pickRentFrom} accessibilityRole="button" accessibilityLabel={t("Pickup date and time")} testID="tripmap-rent-from">
                <MaterialCommunityIcons name="calendar-clock" size={20} color={Colors.primary} />
                <View style={styles.flex}><Text style={styles.rentLabel}>{t("Pick up")}</Text><Text style={[styles.rentValue, !rentFrom && styles.rentEmpty]} numberOfLines={1}>{rentFrom ? fmtWhen(rentFrom) : t("Choose")}</Text></View>
              </TouchableOpacity>
              <TouchableOpacity style={styles.rentTime} onPress={pickRentUntil} accessibilityRole="button" accessibilityLabel={t("Return date and time")} testID="tripmap-rent-until">
                <MaterialCommunityIcons name="calendar-check" size={20} color={Colors.primary} />
                <View style={styles.flex}><Text style={styles.rentLabel}>{t("Drop off")}</Text><Text style={[styles.rentValue, !rentUntil && styles.rentEmpty]} numberOfLines={1}>{rentUntil ? fmtWhen(rentUntil) : t("Choose")}</Text></View>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
        <TouchableOpacity style={styles.payRow} onPress={() => setPayOpen(true)} onLayout={measure("payRow")} accessibilityRole="button" accessibilityLabel={`${t("Payment method")}: ${method.label}`} testID="tripmap-payment">
          <MaterialCommunityIcons name={method.icon} size={24} color={GREY} />
          <View style={styles.flex}>
            <Text style={styles.panelLabel}>{t("Payment method")}</Text>
            <Text style={styles.payText} numberOfLines={1}>{method.label}</Text>
            {voucher ? <Text style={styles.voucherNote} numberOfLines={1}>{voucher.code} · {voucherText(voucher)}</Text> : null}
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={GREY} />
        </TouchableOpacity>
        {renting ? (
          <View style={styles.buttons}>
            <TouchableOpacity onPress={bookRental} disabled={requesting || loading} style={[styles.btn, (requesting || loading) && styles.btnSoft]} accessibilityRole="button" testID="tripmap-book-rental">
              {requesting ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.btnText} keepColor numberOfLines={1}>{t("BOOK RENTAL")}</Text>}
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.buttons} onLayout={measure("buttons")}>
            <TouchableOpacity onPress={rideNow} disabled={requesting || loading} onLayout={measure("rideBtn")} style={[styles.btn, (requesting || loading) && styles.btnSoft]} accessibilityRole="button" testID="tripmap-ride-now">
              {requesting ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.btnText} keepColor numberOfLines={1}>{t("RIDE NOW")}</Text>}
            </TouchableOpacity>
            <TouchableOpacity onPress={bookLater} disabled={requesting} style={[styles.btn, styles.btnWide, requesting && styles.btnSoft]} accessibilityRole="button" testID="tripmap-book-later">
              <Text style={styles.btnText} keepColor numberOfLines={1}>{t("BOOK FOR LATER")}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {choosing && hintOpen && box.page && box.map && box.bubbles ? (
        <ChooseModelMark
          page={box.page}
          rect={{ x: 8, y: box.map.y + box.bubbles.y - 14, width: box.page.width - 16, height: box.bubbles.height + 28 }}
          textTop={(box.header?.height || 60) + 50}
          onClose={() => setHintOpen(false)}
          title={tier ? t("Choose a Car Model") : service ? t("Choose RIDE or VIP") : t("Choose a service")}
        />
      ) : null}
      {spot ? <CoachMark spot={spot} page={box.page} title={TIPS[tip].title} body={TIPS[tip].body} onNext={nextTip} textTop={(box.header?.height || 60) + 50} /> : null}

      <PaymentMethodsPage
        visible={payOpen}
        onClose={() => setPayOpen(false)}
        method={payment}
        onMethod={setPayment}
        available={available}
        voucher={voucher}
        onVoucher={setVoucher}
        fare={category ? Number(category.estimatedFare || 0) : 0}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.white },
  flex: { flex: 1 },
  header: { backgroundColor: Colors.white, paddingHorizontal: 20 },
  back: { width: 44, height: 56, justifyContent: "center" },
  bar: { height: 4, backgroundColor: "#CFE9F0", overflow: "hidden" },
  barSeg: { position: "absolute", top: 0, bottom: 0, left: 0, backgroundColor: Colors.primary },
  barSpace: { height: 4, backgroundColor: Colors.white },
  mapWrap: { flex: 1, backgroundColor: "#EFEBE4" },
  noMap: { alignItems: "center", justifyContent: "center", padding: 24, gap: 8 },
  noMapText: { color: Colors.textSecondary, textAlign: "center" },
  locateBtn: { position: "absolute", top: 10, right: 14, width: 48, height: 48, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.95)", alignItems: "center", justifyContent: "center", elevation: 3 },
  bubbles: { position: "absolute", left: 0, right: 0, bottom: 8 },
  bubbleRow: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 12, gap: 14, alignItems: "center" },
  // Yellow circles with no visible border; only the tapped (chosen) one gets a thick green ring.
  bubble: { backgroundColor: Colors.accent, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, elevation: 4, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, borderWidth: 2, borderColor: "transparent" },
  bubbleOn: { borderColor: "#15803D", borderWidth: 5, elevation: 6 },
  serviceOn: { borderColor: "#15803D", borderWidth: 4, elevation: 6 }, // the chosen service: a green ring
  bubbleOff: { opacity: 0.45 },
  bubbleImg: { marginBottom: 2 },
  bubbleNameOn: { fontSize: 13.5 },
  serviceName: { color: Colors.primaryDark, fontSize: 12.5, fontWeight: "900", textAlign: "center", letterSpacing: 0.3, marginTop: 2 },
  tierVip: { color: Colors.accentDark },
  tierLinks: { flexDirection: "row", justifyContent: "center", gap: 10, marginBottom: 10, paddingHorizontal: 12 },
  tierLink: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: Colors.white, borderRadius: 24, paddingLeft: 12, paddingRight: 8, paddingVertical: 7, borderWidth: 1.5, borderColor: Colors.primary, elevation: 4, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  tierLinkVip: { borderColor: Colors.accent },
  noCars: { backgroundColor: Colors.white, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, maxWidth: 260, elevation: 3 },
  noCarsText: { color: Colors.textSecondary, fontSize: 12.5, fontWeight: "600" },
  tierLinkText: { fontSize: 14, fontWeight: "900", color: Colors.primary, letterSpacing: 0.4 },
  tierLinkNote: { fontSize: 10.5, color: GREY, fontWeight: "600" },
  rentBox: { marginBottom: 4, gap: 4 },
  rentRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 2 },
  rentDot: { width: 10, height: 10, borderRadius: 5 },
  rentTimes: { flexDirection: "row", gap: 8, marginTop: 2 },
  rentTime: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: "#E4E7E9", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  rentLabel: { fontSize: 11, fontWeight: "700", color: GREY, textTransform: "uppercase", letterSpacing: 0.3 },
  rentValue: { fontSize: 13.5, fontWeight: "600", color: Colors.textPrimary, marginTop: 1 },
  rentEmpty: { color: Colors.primary },
  backBubble: { alignSelf: "center", paddingHorizontal: 0 },
  bubbleName: { color: Colors.primaryDark, fontSize: 12, fontWeight: "700", textAlign: "center" },
  bubblePrice: { color: "#3B4A50", fontSize: 10, marginTop: 3 },
  priceError: { alignSelf: "center", backgroundColor: Colors.white, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10, elevation: 3 },
  priceErrorText: { color: Colors.danger, fontSize: 12 },
  panel: { backgroundColor: Colors.white, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  panelLabel: { fontSize: 11, fontWeight: "700", color: GREY, textTransform: "uppercase", letterSpacing: 0.3 },
  payRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 7, borderBottomWidth: 1, borderColor: "#E4E7E9" },
  payText: { fontSize: 14.5, fontWeight: "600", color: Colors.textPrimary },
  voucherNote: { fontSize: 11.5, fontWeight: "700", color: "#15803D", marginTop: 2 },
  buttons: { flexDirection: "row", gap: 8, marginTop: 10 },
  btn: { flex: 1, height: 46, borderRadius: 3, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  btnWide: { flex: 1.5 },
  btnSoft: { opacity: 0.6 },
  btnText: { color: Colors.white, fontSize: 15, fontWeight: "800", letterSpacing: 0.4 },
});
