// Booking for the three services of the trip map: REQUEST, OUTSIDE KIGALI and RENT.
// The pickup is the passenger's current location (changeable), then the destination. The cards
// come from the vehicle categories the administrator published for the service (names, photos or
// icons, descriptions and fixed prices are edited in Admin > Vehicle Categories); the prices are
// the server's (with a quote id, so the price shown is the price charged).
// REQUEST: RIDE / VIP. OUTSIDE KIGALI: RIDE / VIP with a Return Trip switch (charged twice).
// RENT: a card per category, then the pickup and return date and time; price per day x days.
// Then Book Now or Book Later.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Image, ActivityIndicator, Alert, Switch } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { StatusBar } from "../../ui/statusBar";
import * as Location from "expo-location";
import MaterialCommunityIcons from "../../ui/icons";
import { NotificationBell } from "../../components/NotificationBell";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../components/LanguageContext";
import { requestLocationOnce } from "../../components/FirstRunPrompts";
import { PlacePicker, hasCoords } from "../../components/PlacePicker";
import { usePaymentConfig } from "../../components/payments/PaymentUI";
import { PAYMENT_METHODS } from "../../constants/payments";
import { reverseGeocode } from "../../services/maps";
import { estimateVehicleCategories, requestRide } from "../../services/api";
import { fmtWhen, pickDateTime, stamp } from "../../utils/rideTime";

const SERVICE_INFO = {
  request: { title: "REQUEST", icon: "car-side", from: "Pickup (your location)", to: "Where are you going?" },
  outside_kigali: { title: "OUTSIDE KIGALI", icon: "highway", from: "Pickup location", to: "Where are you going?" },
  rent: { title: "RENT A CAR", icon: "car-key", from: "Tell us where to bring the car to you.", to: "Where are you going?" },
};
const TIER_CARDS = [
  { key: "ride", label: "RIDE", icon: "car-side" },
  { key: "vip", label: "VIP", icon: "car-sports" },
];
const MIN_AHEAD_MIN = 16; // the server wants bookings for later at least 15 minutes ahead
const MAX_DAYS_AHEAD = 30;
const RENT_MAX_DAYS = 60;
const DAY = 86400000;

const serviceOf = (c) => (["request", "outside_kigali", "rent"].includes(c?.service) ? c.service : "request");
const tierOf = (c) => (c?.tier === "vip" ? "vip" : "ride");
const priceOf = (c) => Number(c?.estimatedFare || c?.fixedFare || c?.fromFare || 0);
const rwf = (n) => `${Math.round(Number(n) || 0).toLocaleString("en-US")} RWF`;
const pad = (n) => String(n).padStart(2, "0");
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysBetween = (a, b) => Math.max(1, Math.ceil((b.getTime() - a.getTime()) / DAY));
const place = (p) => ({ address: p.address, coordinates: [Number(p.longitude), Number(p.latitude)], province: p.province || "", district: p.district || "", village: p.village || "" });
// The small text under a card: the description split into its parts ("SUV – 4 Seats · Sunroof").
const specsOf = (c) => String(c?.description || "").split(/\s*[·•|\n]\s*/).map((x) => x.trim()).filter(Boolean).slice(0, 4);

export function ClientServiceBookingScreen({ navigation, route }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const params = route?.params || {};
  const service = SERVICE_INFO[params.service] ? params.service : "request";
  const info = SERVICE_INFO[service];
  const renting = service === "rent";

  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [locating, setLocating] = useState(false);
  const [picking, setPicking] = useState(""); // "from" | "to"
  const [cats, setCats] = useState([]);
  const [quoteId, setQuoteId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [seq, setSeq] = useState(0);
  const [tier, setTier] = useState("");
  const [catKey, setCatKey] = useState("");
  const [returnTrip, setReturnTrip] = useState(false);
  const [rentFrom, setRentFrom] = useState(null);
  const [rentUntil, setRentUntil] = useState(null);
  const [busy, setBusy] = useState(false);
  const { available } = usePaymentConfig();
  const [payment, setPayment] = useState(PAYMENT_METHODS.some((m) => m.key === user?.paymentPrefs?.method) ? user.paymentPrefs.method : "cash");
  useEffect(() => { if (available[payment] === false) setPayment("cash"); }, [available, payment]);

  // The current location as the pickup (or the one the trip map passed on).
  const locate = useCallback(async () => {
    setLocating(true);
    try {
      const { status } = await requestLocationOnce();
      if (status !== "granted") return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = pos.coords;
      const geo = await reverseGeocode(latitude, longitude).catch(() => null);
      setFrom({ address: geo?.address || t("Current location"), latitude, longitude, province: geo?.province || "", district: geo?.district || "", village: geo?.village || "" });
    } catch { /* the passenger can choose the pickup */ } finally { setLocating(false); }
  }, [t]);

  // Each visit starts fresh.
  useEffect(() => {
    setTo(hasCoords(params.destination) ? params.destination : null);
    setTier(""); setCatKey(""); setReturnTrip(false); setRentFrom(null); setRentUntil(null); setCats([]); setError("");
    if (hasCoords(params.pickup) && params.pickup.address) setFrom(params.pickup); else { setFrom(null); locate(); }
  }, [params.from, params.service]); // eslint-disable-line react-hooks/exhaustive-deps

  // Prices for this trip, from the server, once both places are known.
  useEffect(() => {
    if (!hasCoords(from) || !hasCoords(to)) { setCats([]); return undefined; }
    let live = true;
    setLoading(true); setError("");
    estimateVehicleCategories({
      pickup: { latitude: Number(from.latitude), longitude: Number(from.longitude), address: from.address },
      dropoff: { latitude: Number(to.latitude), longitude: Number(to.longitude), address: to.address },
      passengers: 1,
    }).then((res) => {
      if (!live) return;
      if (res.meta?.pricingError) setError(res.meta.pricingError);
      setQuoteId(res.meta?.quoteId || null);
      setCats((res.data || []).filter((c) => serviceOf(c) === service));
    }).catch((e) => { if (live) setError(e.message || t("Could not load prices.")); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [from?.latitude, from?.longitude, to?.latitude, to?.longitude, seq, service]); // eslint-disable-line react-hooks/exhaustive-deps

  const category = useMemo(() => cats.find((c) => c.key === catKey) || null, [cats, catKey]);
  const tiers = useMemo(() => TIER_CARDS.map((x) => {
    const list = cats.filter((c) => tierOf(c) === x.key);
    const chosen = list.find((c) => c.key === catKey) || list.find((c) => c.bookable) || list[0] || null;
    return { ...x, list, chosen };
  }).filter((x) => x.list.length), [cats, catKey]);

  const chooseTier = (x) => { setTier(x.key); if (x.chosen) setCatKey(x.chosen.key); };
  const chooseCat = (c) => { setTier(tierOf(c)); setCatKey(c.key); };

  // Totals.
  const unit = priceOf(category);
  const rentStart = rentFrom || new Date(Date.now() + MIN_AHEAD_MIN * 60000);
  const days = renting && rentUntil ? daysBetween(rentStart, rentUntil) : 0;
  const total = renting ? unit * (days || 0) : unit * (returnTrip ? 2 : 1);

  const check = () => {
    if (!hasCoords(from)) { Alert.alert(t("Pickup needed"), t("Choose where the driver should pick you up.")); return false; }
    if (!hasCoords(to)) { Alert.alert(t("Destination needed"), t("Choose where you are going first.")); return false; }
    if (!category) { Alert.alert(t("chooseVehicleCategory"), error || t("Choose a vehicle first.")); return false; }
    if (!category.bookable) { Alert.alert(category.name, category.isAvailable === false ? t("temporarilyUnavailable") : t("tooManyPassengers")); return false; }
    return true;
  };

  const book = async (when = null, until = null) => {
    if (!check()) return;
    setBusy(true);
    try {
      const time = hhmm(when || new Date());
      const created = await requestRide({
        pickup: place(from),
        dropoff: place(to),
        priceOnConfirmation: false,
        vehicleCategory: category.key,
        passengers: 1,
        ...(quoteId ? { quoteId } : {}),
        requestedTime: time,
        scheduledTime: when ? `${ymd(when)} ${time}` : time,
        paymentMethod: payment,
        ...(returnTrip && service === "outside_kigali" ? { returnTrip: true } : {}),
        ...(until ? { rentalUntil: stamp(until) } : {}),
      });
      const ride = created?.data || {};
      const fare = Number(ride.fare || 0);
      const done = until
        ? t("Your {0} rental is booked from {1} to {2}.", { 0: category.name, 1: fmtWhen(when), 2: fmtWhen(until) })
        : when
          ? t("Your {0} ride is booked for {1}.", { 0: category.name, 1: fmtWhen(when) })
          : t("Your {0} ride request was sent. We are finding you a driver.", { 0: category.name });
      Alert.alert(t("Booking successful"), `${done}${fare ? `\n${t("Total")}: ${rwf(fare)}` : ""}`, [{ text: t("OK") }]);
      if (ride._id) navigation.navigate("ClientRideDetails", { rideId: String(ride._id) });
      else navigation.navigate("MyRides");
    } catch (e) {
      if (e.status === 409 || e.code === "QUOTE_EXPIRED" || e.code === "QUOTE_NOT_FOUND") setSeq((n) => n + 1);
      Alert.alert(t("bookingFailed"), e.message || t("bookingFailed"));
    } finally { setBusy(false); }
  };

  const later = (title, onPick, start) => {
    const min = new Date(Date.now() + MIN_AHEAD_MIN * 60000);
    const max = new Date(Date.now() + MAX_DAYS_AHEAD * DAY);
    if (!pickDateTime({ t, title, min, max, start: start || min, onPick })) Alert.alert(title, t("Choosing a date is not available on this device."));
  };
  const pickReturn = (fromDate, then) => {
    const min = new Date(fromDate.getTime() + 60 * 60000);
    const max = new Date(fromDate.getTime() + RENT_MAX_DAYS * DAY);
    pickDateTime({ t, title: t("Return date and time"), min, max, start: rentUntil && rentUntil > min ? rentUntil : new Date(fromDate.getTime() + DAY), onPick: (d) => { setRentUntil(d); if (then) then(d); } });
  };

  // Book Now: now (RENT: pickup in 15 minutes, with the return chosen). Book Later: a date and time.
  const bookNow = () => {
    if (!check()) return;
    if (!renting) { book(null); return; }
    const start = rentFrom && rentFrom.getTime() > Date.now() + 14 * 60000 ? rentFrom : new Date(Date.now() + MIN_AHEAD_MIN * 60000);
    if (!rentUntil || rentUntil <= start) { pickReturn(start, (until) => book(start, until)); return; }
    book(start, rentUntil);
  };
  const bookLater = () => {
    if (!check()) return;
    if (!renting) {
      later(t("Book Later"), (when) => Alert.alert(t("Confirm Ride"), t("Do you want to schedule ride at: {0}", { 0: fmtWhen(when) }), [
        { text: t("NO"), style: "cancel" },
        { text: t("YES"), onPress: () => book(when) },
      ]), null);
      return;
    }
    later(t("Pickup date and time"), (start) => {
      setRentFrom(start);
      if (rentUntil && rentUntil.getTime() > start.getTime() + 59 * 60000) book(start, rentUntil);
      else pickReturn(start, (until) => book(start, until));
    }, rentFrom);
  };

  const ready = hasCoords(from) && hasCoords(to);
  const pickedTitle = renting ? category?.name : tiers.find((x) => x.key === tier)?.label;

  return (
    <View style={s.page}>
      <StatusBar style="dark" backgroundColor={Colors.white} />
      <SafeAreaView edges={["top"]} style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.back} accessibilityRole="button" accessibilityLabel={t("Back")} testID="svc-back">
          <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
        </TouchableOpacity>
        <View style={s.headMid}>
          <MaterialCommunityIcons name={info.icon} size={20} color={Colors.primaryDark} />
          <Text style={s.headTitle}>{t(info.title)}</Text>
        </View>
        <NotificationBell />
      </SafeAreaView>

      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {/* Pickup and destination: small fields with small icons. */}
        <View style={s.places}>
          <TouchableOpacity style={s.placeRow} onPress={() => setPicking("from")} accessibilityRole="button" testID="svc-from">
            <View style={[s.dot, s.dotFrom]} />
            <View style={s.flex}>
              <Text style={s.placeLabel}>{t(info.from)}</Text>
              <Text style={[s.placeText, !from && s.placeEmpty]} numberOfLines={1}>{from ? from.address : locating ? t("Finding your location…") : t("Choose the pickup")}</Text>
            </View>
            {locating ? <ActivityIndicator size="small" color={Colors.primary} /> : (
              <TouchableOpacity onPress={locate} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel={t("Current location")} testID="svc-locate">
                <MaterialCommunityIcons name="crosshairs-gps" size={18} color="#7A868C" />
              </TouchableOpacity>
            )}
          </TouchableOpacity>
          <View style={s.placeLine} />
          <TouchableOpacity style={s.placeRow} onPress={() => setPicking("to")} accessibilityRole="button" testID="svc-to">
            <MaterialCommunityIcons name="map-marker" size={16} color="#C2410C" />
            <View style={s.flex}>
              <Text style={s.placeLabel}>{t(info.to)}</Text>
              <Text style={[s.placeText, !to && s.placeEmpty]} numberOfLines={1}>{to ? to.address : t("Enter your destination")}</Text>
            </View>
            <MaterialCommunityIcons name="magnify" size={18} color="#7A868C" />
          </TouchableOpacity>
        </View>

        {!ready ? (
          <Text style={s.hint}>{t("Enter your destination to see the prices.")}</Text>
        ) : loading ? (
          <View style={s.center}><ActivityIndicator color={Colors.primary} /><Text style={s.hint}>{t("Loading prices…")}</Text></View>
        ) : !cats.length ? (
          <View style={s.center}>
            <Text style={s.hint}>{error || t("No cars are available here yet. Please choose another option.")}</Text>
            <TouchableOpacity onPress={() => setSeq((n) => n + 1)} style={s.retry} accessibilityRole="button"><Text style={s.retryText}>{t("Try again")}</Text></TouchableOpacity>
          </View>
        ) : (
          <>
            <Text style={s.section}>{renting ? t("Choose your car") : t("Choose your ride")}</Text>
            {renting ? cats.map((c) => (
              <VehicleCard key={c.key} t={t} on={c.key === catKey} onPress={() => chooseCat(c)} icon={c.icon} image={c.image} vip={tierOf(c) === "vip"}
                title={c.name} price={priceOf(c)} unit={t("/ day")} specs={specsOf(c)} off={!c.bookable} testID={`svc-car-${c.key}`} />
            )) : tiers.map((x) => (
              <VehicleCard key={x.key} t={t} on={tier === x.key} onPress={() => chooseTier(x)} icon={x.chosen?.icon || x.icon} image={x.chosen?.image} vip={x.key === "vip"}
                title={x.label} price={priceOf(x.chosen)} off={!x.chosen?.bookable} testID={`svc-tier-${x.key}`}
                chips={x.list.length > 1 ? x.list : null} chip={catKey} onChip={chooseCat}
                specs={x.list.length > 1 ? [] : [x.chosen?.name, ...specsOf(x.chosen)].filter(Boolean).slice(0, 3)} />
            ))}

            {service === "outside_kigali" && category ? (
              <View style={s.returnRow}>
                <MaterialCommunityIcons name="swap-horizontal" size={20} color={Colors.primaryDark} />
                <View style={s.flex}>
                  <Text style={s.returnTitle}>{t("Return Trip")}</Text>
                  <Text style={s.returnSub}>{returnTrip ? t("There and back: the fare is added twice.") : t("One-way trip only.")}</Text>
                </View>
                <Switch value={returnTrip} onValueChange={setReturnTrip} trackColor={{ true: Colors.accent, false: "#D4D4D4" }} thumbColor={returnTrip ? "#111111" : "#FFFFFF"} testID="svc-return" />
              </View>
            ) : null}

            {renting && category ? (
              <View style={s.dates}>
                <Text style={s.section}>{t("Rental dates")}</Text>
                <TouchableOpacity style={s.dateRow} onPress={() => later(t("Pickup date and time"), (d) => { setRentFrom(d); if (rentUntil && rentUntil.getTime() <= d.getTime() + 59 * 60000) setRentUntil(null); }, rentFrom)} accessibilityRole="button" testID="svc-rent-from">
                  <MaterialCommunityIcons name="calendar-start" size={18} color={Colors.primaryDark} />
                  <Text style={s.dateLabel}>{t("Pickup")}</Text>
                  <Text style={s.dateValue}>{rentFrom ? fmtWhen(rentFrom) : t("Now (in 15 min)")}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.dateRow} onPress={() => pickReturn(rentStart)} accessibilityRole="button" testID="svc-rent-until">
                  <MaterialCommunityIcons name="calendar-end" size={18} color={Colors.primaryDark} />
                  <Text style={s.dateLabel}>{t("Return")}</Text>
                  <Text style={[s.dateValue, !rentUntil && s.placeEmpty]}>{rentUntil ? fmtWhen(rentUntil) : t("Choose")}</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {category ? (
              <View style={s.summary} testID="svc-summary">
                <Row label={renting ? t("Selected vehicle") : t("Selected ride")} value={pickedTitle === category.name || renting ? category.name : `${pickedTitle} · ${category.name}`} />
                {renting ? (
                  <>
                    <Row label={t("Daily rate")} value={rwf(unit)} />
                    <Row label={t("Rental duration")} value={days ? (days === 1 ? t("1 day") : t("{0} days", { 0: days })) : t("Choose the return date")} />
                  </>
                ) : (
                  <>
                    <Row label={t("Price")} value={rwf(unit)} />
                    {service === "outside_kigali" ? <Row label={t("Return Trip")} value={returnTrip ? `+ ${rwf(unit)}` : t("Off")} /> : null}
                  </>
                )}
                <View style={s.payRow}>
                  {PAYMENT_METHODS.filter((m) => available[m.key] !== false).map((m) => (
                    <TouchableOpacity key={m.key} onPress={() => setPayment(m.key)} style={[s.payChip, payment === m.key && s.payChipOn]} accessibilityRole="button" testID={`svc-pay-${m.key}`}>
                      <Text style={[s.payText, payment === m.key && s.payTextOn]} numberOfLines={1}>{t(m.label)}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={s.totalRow}>
                  <Text style={s.totalLabel}>{t("Total to pay")}</Text>
                  <Text style={s.totalValue} testID="svc-total">{renting && !days ? "—" : rwf(total)}</Text>
                </View>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {category ? (
        <SafeAreaView edges={["bottom"]} style={s.footer}>
          <TouchableOpacity onPress={bookNow} disabled={busy} style={[s.btn, s.btnNow, busy && s.btnBusy]} accessibilityRole="button" testID="svc-book-now">
            {busy ? <ActivityIndicator color="#111111" /> : <Text style={s.btnNowText} keepColor="always">{t("Book Now")}</Text>}
          </TouchableOpacity>
          <TouchableOpacity onPress={bookLater} disabled={busy} style={[s.btn, s.btnLater, busy && s.btnBusy]} accessibilityRole="button" testID="svc-book-later">
            <MaterialCommunityIcons name="calendar-clock" size={18} color={Colors.primaryDark} />
            <Text style={s.btnLaterText}>{t("Book Later")}</Text>
          </TouchableOpacity>
        </SafeAreaView>
      ) : null}

      <PlacePicker
        visible={!!picking}
        title={picking === "from" ? t(info.from) : t(info.to)}
        start={(picking === "from" ? from : to || from) || undefined}
        confirmLabel={picking === "from" ? t("SET PICKUP") : t("SET DESTINATION")}
        onClose={() => setPicking("")}
        onPick={(p) => { const which = picking; setPicking(""); if (!hasCoords(p)) return; if (which === "from") setFrom(p); else setTo(p); }}
      />
    </View>
  );
}

function Row({ label, value }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.rowValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

// A compact card: photo or icon, name (with a crown for VIP), the price, small specs or the
// category chips under it.
function VehicleCard({ t, on, onPress, icon, image, vip, title, price, unit, specs = [], chips, chip, onChip, off, testID }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={[s.card, on && s.cardOn, off && s.cardOff]} accessibilityRole="button" accessibilityState={{ selected: on }} testID={testID}>
      <View style={s.cardTop}>
        <View style={[s.carBox, vip && s.carBoxVip]}>
          {image ? <Image source={{ uri: image }} style={s.carImg} resizeMode="contain" /> : <MaterialCommunityIcons name={icon || "car-side"} size={34} color={vip ? "#111111" : Colors.primaryDark} keepColor />}
        </View>
        <View style={s.flex}>
          <View style={s.nameRow}>
            <Text style={s.cardTitle} numberOfLines={1}>{title}</Text>
            {vip ? <View style={s.vipBadge}><MaterialCommunityIcons name="crown" size={12} color="#111111" keepColor="always" /><Text style={s.vipText} keepColor="always">VIP</Text></View> : null}
          </View>
          {specs.length ? <Text style={s.specs} numberOfLines={2}>{specs.join("  ·  ")}</Text> : null}
        </View>
        <View style={s.priceBox}>
          <Text style={s.price}>{price ? Math.round(price).toLocaleString("en-US") : "—"}</Text>
          <Text style={s.priceUnit}>RWF{unit ? ` ${unit}` : ""}</Text>
        </View>
        {on ? <MaterialCommunityIcons name="check-circle" size={20} color="#15803D" keepColor style={s.check} /> : null}
      </View>
      {chips ? (
        <View style={s.chips}>
          {chips.map((c) => (
            <TouchableOpacity key={c.key} onPress={() => onChip(c)} style={[s.chip, c.key === chip && s.chipOn, !c.bookable && s.cardOff]} accessibilityRole="button" testID={`svc-cat-${c.key}`}>
              <Text style={[s.chipText, c.key === chip && s.chipTextOn]} numberOfLines={1}>{c.name}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
      {off ? <Text style={s.offText}>{t("Not available right now")}</Text> : null}
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F6F7F8" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: Colors.white, paddingHorizontal: 8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: "#ECEFF1" },
  back: { padding: 8 },
  headMid: { flexDirection: "row", alignItems: "center", gap: 6 },
  headTitle: { fontSize: 16, fontWeight: "900", color: Colors.primaryDark, letterSpacing: 0.5 },
  content: { padding: 14, paddingBottom: 30, gap: 10 },
  flex: { flex: 1, minWidth: 0 },
  places: { backgroundColor: Colors.white, borderRadius: 14, paddingHorizontal: 12, borderWidth: 1, borderColor: "#ECEFF1" },
  placeRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9 },
  placeLine: { height: 1, backgroundColor: "#F0F2F3", marginLeft: 26 },
  dot: { width: 10, height: 10, borderRadius: 5, marginHorizontal: 3 },
  dotFrom: { backgroundColor: "#15803D" },
  placeLabel: { fontSize: 11, color: "#7A868C", fontWeight: "600" },
  placeText: { fontSize: 14, color: "#1F2A30", fontWeight: "700", marginTop: 1 },
  placeEmpty: { color: "#9AA5AB", fontWeight: "500" },
  hint: { textAlign: "center", color: "#6B767C", fontSize: 13.5, marginTop: 8 },
  center: { alignItems: "center", paddingVertical: 14 },
  retry: { marginTop: 8, paddingHorizontal: 14, paddingVertical: 6 },
  retryText: { color: Colors.primary, fontWeight: "800" },
  section: { fontSize: 13, fontWeight: "900", color: "#1F2A30", marginTop: 4, letterSpacing: 0.3 },
  card: { backgroundColor: Colors.white, borderRadius: 14, padding: 10, borderWidth: 1.5, borderColor: "#ECEFF1" },
  cardOn: { borderColor: Colors.accent, backgroundColor: "#FFFBEF" },
  cardOff: { opacity: 0.55 },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  carBox: { width: 62, height: 46, borderRadius: 10, backgroundColor: "#EEF4F6", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  carBoxVip: { backgroundColor: "#FBF1D6" },
  carImg: { width: 60, height: 44 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  cardTitle: { fontSize: 15.5, fontWeight: "900", color: "#1F2A30", flexShrink: 1 },
  vipBadge: { flexDirection: "row", alignItems: "center", gap: 2, backgroundColor: Colors.accent, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  vipText: { fontSize: 10, fontWeight: "900", color: "#111111" },
  specs: { fontSize: 11.5, color: "#6B767C", marginTop: 2 },
  priceBox: { alignItems: "flex-end" },
  price: { fontSize: 17, fontWeight: "900", color: "#111111" },
  priceUnit: { fontSize: 10.5, color: "#6B767C", fontWeight: "700" },
  check: { position: "absolute", top: -6, right: -6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: "#DDE3E6", paddingHorizontal: 9, paddingVertical: 3, backgroundColor: Colors.white },
  chipOn: { borderColor: "#111111", backgroundColor: "#111111" },
  chipText: { fontSize: 11.5, color: "#4B5563", fontWeight: "700" },
  chipTextOn: { color: "#FFFFFF" },
  offText: { fontSize: 11, color: "#B91C1C", marginTop: 4 },
  returnRow: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: Colors.white, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: "#ECEFF1" },
  returnTitle: { fontSize: 14, fontWeight: "800", color: "#1F2A30" },
  returnSub: { fontSize: 11.5, color: "#6B767C" },
  dates: { gap: 6 },
  dateRow: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: Colors.white, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: "#ECEFF1" },
  dateLabel: { fontSize: 13, color: "#6B767C", fontWeight: "700", width: 58 },
  dateValue: { flex: 1, textAlign: "right", fontSize: 13.5, color: "#1F2A30", fontWeight: "800" },
  summary: { backgroundColor: Colors.white, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: "#ECEFF1", gap: 6 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  rowLabel: { fontSize: 13, color: "#6B767C" },
  rowValue: { fontSize: 13, color: "#1F2A30", fontWeight: "800", flexShrink: 1, textAlign: "right" },
  payRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
  payChip: { borderRadius: 8, borderWidth: 1, borderColor: "#DDE3E6", paddingHorizontal: 9, paddingVertical: 4 },
  payChipOn: { borderColor: Colors.primaryDark, backgroundColor: "#EAF3F6" },
  payText: { fontSize: 11.5, color: "#4B5563", fontWeight: "700" },
  payTextOn: { color: Colors.primaryDark },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: 1, borderTopColor: "#F0F2F3", paddingTop: 8, marginTop: 2 },
  totalLabel: { fontSize: 14, fontWeight: "800", color: "#1F2A30" },
  totalValue: { fontSize: 20, fontWeight: "900", color: "#111111" },
  footer: { flexDirection: "row", gap: 10, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: "#ECEFF1" },
  btn: { flex: 1, height: 50, borderRadius: 12, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 },
  btnNow: { backgroundColor: Colors.accent },
  btnNowText: { color: "#111111", fontSize: 16, fontWeight: "900" },
  btnLater: { borderWidth: 1.5, borderColor: Colors.primaryDark, backgroundColor: Colors.white },
  btnLaterText: { color: Colors.primaryDark, fontSize: 15, fontWeight: "800" },
  btnBusy: { opacity: 0.6 },
});
