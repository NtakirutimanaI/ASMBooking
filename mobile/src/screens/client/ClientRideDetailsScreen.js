import React, { useCallback, useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, ScrollView, Image, RefreshControl } from "../../ui/native";
import { StatusBar } from "../../ui/statusBar";
import { useRoute, useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getRideById, cancelRide, rebookRide, rescheduleRide, sendRideChatMessage } from "../../services/api";
import { PayRideSheet } from "../../components/payments/PaymentUI";
import { PAYMENT_STATUS_LABEL, methodLabel, rwf } from "../../constants/payments";
import { MapPanel } from "../../components/MapPanel";
import { TripChargesCard } from "../../components/TripChargesCard";
import { useLanguage } from "../../components/LanguageContext";
import { pickRideTime } from "../../utils/rideTime";
import { BrandLoader } from "../../components/BrandLoader";
import { PulseRings, TripStepper, CheckDraw, SlideUpIn } from "../../components/Motion";
import { dial } from "../../components/CallButton";
import { RateTripCard } from "../../components/RateTrip";
import { useChat } from "../../context/ChatContext";

export function ClientRideDetailsScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { t } = useLanguage();
  const rideId = route.params?.rideId;
  const [ride, setRide] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await getRideById(rideId);
      setRide(res.data || res);
    } catch (e) {
      Alert.alert("Error", e.message || "Failed to load ride details");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [rideId]);

  useEffect(() => { load(); }, [load]);
  // Waiting and parking charges change while the trip runs: refresh them regularly.
  const live = ["accepted", "arrived", "picked_up", "in_progress"].includes(ride?.status);
  useEffect(() => {
    if (!live) return undefined;
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [live, load]);

  const onCancel = () => {
    Alert.alert("Cancel ride", "Are you sure you want to cancel this ride?", [
      { text: "No", style: "cancel" },
      { text: "Yes", style: "destructive", onPress: async () => {
        try { await cancelRide(rideId); setRefreshing(true); load(); } catch (e) { Alert.alert("Cancel failed", e.message || "Could not cancel ride"); }
      } }
    ]);
  };

  // Change the pickup time: the phone's calendar and clock on Android, a text box on iPhone.
  const onReschedule = () => {
    pickRideTime(t, (val) => {
      setRefreshing(true);
      rescheduleRide(rideId, val).then(() => { setRefreshing(false); load(); }).catch((e) => { setRefreshing(false); Alert.alert(t("Could not change the time"), e.message || ""); });
    }, ride?.requestedTime || "");
  };

  const onRebook = async () => {
    try {
      setRefreshing(true);
      await rebookRide(rideId);
      setRefreshing(false);
      Alert.alert("Re-booked", "Your journey has been re-booked.", [{ text: "OK", onPress: () => navigation.goBack() }]);
    } catch (e) {
      setRefreshing(false);
      Alert.alert("Re-book failed", e.message || "Could not re-book ride");
    }
  };

  const [payOpen, setPayOpen] = useState(false);
  const [showMore, setShowMore] = useState(false); // extra details stay folded away
  const onPay = () => setPayOpen(true);

  const onCallDriver = () => {
    const phone = ride?.driver?.phone;
    if (!phone) { Alert.alert("No phone", "Driver phone number is not available."); return; }
    dial(phone); // straight to the phone's dialer with the driver's number
  };

  const onChat = () => {
    navigation.navigate("ClientChat", { rideId });
  };

  // Send the trip code to the assigned driver as a message in this ride's chat.
  const [sendingCode, setSendingCode] = useState(false);
  const [codeSentTo, setCodeSentTo] = useState(""); // shows the animated check under the code
  const onSendCode = () => {
    const code = ride?.otp;
    const name = String(ride?.driver?.name || "").trim().split(/\s+/)[0] || t("your driver");
    if (!code || !ride?.driver || !ride?.assignedByAdmin) return;
    Alert.alert(t("Send trip code"), t("Send your trip code {0} to {1} in the chat?", { 0: code, 1: name }), [
      { text: t("Cancel"), style: "cancel" },
      { text: t("Send"), onPress: async () => {
        setSendingCode(true);
        try {
          await sendRideChatMessage(rideId, t("Hello, my DIRECT RIDE trip code is {0}.", { 0: code }));
          setCodeSentTo(name);
          Alert.alert(t("Code sent"), t("{0} can now start the trip with your code.", { 0: name }), [
            { text: t("OK"), style: "cancel" },
            { text: t("Open chat"), onPress: onChat },
          ]);
        } catch (e) {
          Alert.alert(t("Could not send the code"), e.message || t("Please try again."));
        } finally {
          setSendingCode(false);
        }
      } },
    ]);
  };

  const statusColor = (status) => {
    switch (status) {
      case "completed": return Colors.success;
      case "cancelled": return Colors.danger;
      case "assigned": return Colors.primary;
      case "accepted": return Colors.primary;
      case "arrived": return Colors.accentDark;
      case "picked_up": return Colors.accentDark;
      case "in_progress": return Colors.accentDark;
      case "time_proposed": return "#c2410c";
      default: return Colors.textSecondary;
    }
  };

  const km = ride?.distance ? Number(ride.distance) : 0;
  const fare = Number(ride?.fare || 0);
  const driver = ride?.driver;
  // Rate your trip: offered as soon as the trip is completed; stays to say thank you once sent.
  const [justRated, setJustRated] = useState(false);
  // Rated from the window that opens when the driver ends the trip: show it here too.
  const chatHub = useChat();
  useEffect(() => chatHub.on?.("rated", (p) => { if (String(p?.rideId) === String(rideId)) load(); }), [chatHub.on, rideId, load]);
  const askRating = ride?.status === "completed" && driver?._id && (!ride.ratedByPassenger || justRated);
  const canCancel = ["requested", "accepted", "time_proposed", "assigned"].includes(ride?.status || "");
  const canPay = ride?.status !== "cancelled" && ride?.paymentStatus !== "paid" && fare > 0;
  const canReschedule = ["requested", "accepted", "assigned", "time_proposed"].includes(ride?.status || "");

  if (loading) {
    return (
      <BrandLoader full label="Loading trip..." />
    );
  }

  if (!ride) {
    return (
      <View style={styles.container}>
        <StatusBar style="auto" backgroundColor={Colors.white} />
        <View style={styles.emptyCenter}>
          <MaterialCommunityIcons name="alert-circle-outline" size={48} color={Colors.textLight} />
          <Text style={styles.emptyTitle}>Ride not found</Text>
          <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
            <Text style={styles.backBtnText}>Go Back</Text>
          </TouchableOpacity>
          </View>
          {canCancel && (
            <TouchableOpacity style={styles.cancelStandaloneBtn} onPress={onCancel}>
              <MaterialCommunityIcons name="cancel" size={20} color="#fff" />
              <Text style={styles.cancelStandaloneText}>Cancel Booking</Text>
            </TouchableOpacity>
          )}
        </View>
    );
  }

  // Plain words for each step of the trip (status chip, heading and timeline).
  const STEP = {
    requested: ["Finding your driver", "magnify"],
    assigned: ["Driver assigned", "account-check-outline"],
    time_proposed: ["New time proposed", "clock-alert-outline"],
    accepted: ["Driver on the way", "car-arrow-right"],
    arrived: ["Driver has arrived", "map-marker-check-outline"],
    picked_up: ["Picked up", "account-arrow-right-outline"],
    in_progress: ["On the trip", "car"],
    completed: ["Trip completed", "flag-checkered"],
    cancelled: ["Trip cancelled", "close-circle-outline"],
  };
  const stepOf = (st) => STEP[st] || [String(st || "").replace(/_/g, " "), "information-outline"];
  const [heading, headIcon] = stepOf(ride.status);
  const tone = statusColor(ride.status);
  const shortRef = String(ride._id || "").slice(-6).toUpperCase();
  const when = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? "" : d.toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
  const extras = Number(ride.extraCharges?.total || 0);
  const toPay = ride.prepaid ? Math.max(0, fare - Number(ride.prepaid.amount || 0) - Number(ride.prepaid.discount || 0)) : fare;
  const history = ride.statusHistory || [];
  const firstName = String(driver?.name || "").trim().split(/\s+/)[0] || t("driver");

  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} refreshControl={
        // Must be a RefreshControl: on Android the list is placed inside it (a spinner here crashed the page).
        <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[Colors.primary]} tintColor={Colors.primary} />
      }>
        {/* Status: what is happening now */}
        <View style={styles.hero}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel={t("Back")} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <MaterialCommunityIcons name="chevron-left" size={26} color={Colors.primary} />
          </TouchableOpacity>
          {ride.status === "requested" ? (
            <PulseRings size={44} color={tone}>
              <View style={[styles.heroIcon, { backgroundColor: Colors.white, borderWidth: 1.5, borderColor: `${tone}55` }]}>
                <MaterialCommunityIcons name={headIcon} size={24} color={tone} keepColor />
              </View>
            </PulseRings>
          ) : (
            <View style={[styles.heroIcon, { backgroundColor: `${tone}1A` }]}>
              <MaterialCommunityIcons name={headIcon} size={24} color={tone} keepColor />
            </View>
          )}
          <View style={styles.flex}>
            <Text style={styles.heroTitle} numberOfLines={1}>{t(heading)}</Text>
            <Text style={styles.heroSub} numberOfLines={1}>
              {[ride.categorySnapshot?.name, ride.requestedTime || when(ride.createdAt), shortRef ? `#${shortRef}` : ""].filter(Boolean).join(" · ")}
            </Text>
          </View>
        </View>

        {/* Trip progress: fills in as the driver is assigned, comes, arrives, drives and finishes. */}
        {ride.status !== "cancelled" ? (
          <View style={styles.stepperCard}><TripStepper status={ride.status} t={t} /></View>
        ) : null}

        {askRating ? (
          <SlideUpIn style={styles.rateWrap}><RateTripCard ride={ride} onRated={() => setJustRated(true)} /></SlideUpIn>
        ) : ride.status === "completed" && ride.ratedByPassenger ? (
          <Text style={styles.ratedLine}>★ {t("You rated this trip")}</Text>
        ) : null}

        {ride.otp ? (
          <View style={styles.otpCard}>
            <View style={styles.otpRow}>
              <MaterialCommunityIcons name="shield-key-outline" size={22} color={Colors.primary} />
              <View style={styles.otpInfo}>
                <Text style={styles.otpLabel}>Trip code</Text>
                <Text style={styles.otpHint}>Give this code to your driver when you get in the car.</Text>
              </View>
              <Text style={styles.otpCode}>{ride.otp}</Text>
            </View>
            {/* Shown only when an administrator assigned the driver; otherwise the passenger just sees the code. */}
            {driver && ride.assignedByAdmin ? (
              <TouchableOpacity style={[styles.otpSend, sendingCode && styles.otpSendBusy]} onPress={onSendCode} disabled={sendingCode} accessibilityRole="button" testID="ride-send-code">
                {sendingCode
                  ? <ActivityIndicator size="small" color={Colors.white} />
                  : <MaterialCommunityIcons name="send" size={16} color={Colors.white} keepColor />}
                <Text style={styles.otpSendText} keepColor numberOfLines={1}>{`${t("Send to")} ${firstName}`}</Text>
              </TouchableOpacity>
            ) : null}
            {codeSentTo ? (
              <SlideUpIn style={styles.codeSent} distance={10}>
                <CheckDraw size={22} />
                <Text style={styles.codeSentText}>{t("Code sent to {0} in the chat.", { 0: codeSentTo })}</Text>
              </SlideUpIn>
            ) : null}
          </View>
        ) : null}

        <View style={styles.mapSection}>
          <MapPanel
            pickup={ride.pickup?.coordinates?.length === 2 ? { address: ride.pickup.address, latitude: ride.pickup.coordinates[1], longitude: ride.pickup.coordinates[0] } : null}
            dropoff={ride.dropoff?.coordinates?.length === 2 ? { address: ride.dropoff.address, latitude: ride.dropoff.coordinates[1], longitude: ride.dropoff.coordinates[0] } : null}
            driver={driver?.lastLocation?.coordinates?.length === 2 ? { address: driver.name || "Driver", latitude: driver.lastLocation.coordinates[1], longitude: driver.lastLocation.coordinates[0] } : null}
            height={180}
          />
        </View>

        {/* Journey: pickup → destination */}
        <View style={styles.card}>
          <View style={styles.stop}>
            <View style={styles.rail}>
              <View style={[styles.dot, { backgroundColor: "#16A34A" }]} />
              <View style={styles.dash} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.stopLabel}>Pickup</Text>
              <Text style={styles.stopAddress} numberOfLines={2}>{ride.pickup?.address || "-"}</Text>
            </View>
          </View>
          <View style={styles.stop}>
            <View style={styles.rail}>
              <MaterialCommunityIcons name="map-marker" size={18} color={Colors.danger} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.stopLabel}>Destination</Text>
              <Text style={styles.stopAddress} numberOfLines={2}>{ride.dropoff?.address || "-"}</Text>
            </View>
          </View>
        </View>

        {/* Driver and car: call and chat live here only */}
        <View style={styles.card}>
          <View style={styles.driverRow}>
            {!driver && ride.status === "requested" ? (
              <PulseRings size={52} color={Colors.primary} rings={1}>
                <View style={styles.driverAvatar}><MaterialCommunityIcons name="account-search-outline" size={30} color={Colors.primary} /></View>
              </PulseRings>
            ) : (
            <View style={styles.driverAvatar}>
              {driver?.profileImage
                ? <Image source={{ uri: driver.profileImage }} style={styles.driverAvatarImage} />
                : <MaterialCommunityIcons name={driver ? "account" : "account-search-outline"} size={30} color={Colors.textLight} />}
            </View>
            )}
            <View style={styles.flex}>
              <Text style={styles.driverName} numberOfLines={1}>{driver?.name || t("Looking for a driver…")}</Text>
              {driver ? (
                <Text style={styles.driverMeta} numberOfLines={1}>
                  {[driver.rating ? `★ ${Number(driver.rating).toFixed(1)}` : t("New driver"), ride.assignedPlateNumber || driver.plateNumber].filter(Boolean).join(" · ")}
                </Text>
              ) : <Text style={styles.driverMeta}>{t("We will tell you as soon as a driver is assigned.")}</Text>}
            </View>
          </View>
          {/* Call or chat with the assigned driver */}
          {driver ? (
            <View style={styles.contactRow}>
              <TouchableOpacity style={[styles.contactBtn, styles.callBtn]} onPress={onCallDriver} accessibilityRole="button" testID="ride-call-driver">
                <MaterialCommunityIcons name="phone" size={18} color="#FFFFFF" keepColor />
                <Text style={styles.callText} keepColor numberOfLines={1}>{`${t("Call")} ${firstName}`}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.contactBtn} onPress={onChat} accessibilityRole="button" testID="ride-chat-driver">
                <MaterialCommunityIcons name="chat-processing-outline" size={18} color={Colors.primary} />
                <Text style={styles.chatText} keepColor numberOfLines={1}>{`${t("Chat with")} ${firstName}`}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        <TripChargesCard ride={ride} onRide={setRide} />

        {/* Fare and payment */}
        <View style={styles.card}>
          <View style={styles.totalRow}>
            <Text style={styles.cardTitle}>Fare & Payment</Text>
            <Text style={styles.total}>{fare > 0 ? rwf(fare) : t("Price on confirmation")}</Text>
          </View>
          {ride.paymentStatus !== "paid" ? (
            <Text style={styles.fareSummary}>{`${t(methodLabel(ride.paymentMethod || "cash"))} · ${t(PAYMENT_STATUS_LABEL[ride.paymentStatus || "pending"] || ride.paymentStatus)}`}</Text>
          ) : null}
          {ride.paymentError && ride.paymentStatus !== "paid" ? <Text style={styles.payErrorText}>Last payment: {ride.paymentError}</Text> : null}
          {canPay ? (
            <TouchableOpacity style={styles.payBtn} onPress={onPay} accessibilityRole="button">
              <MaterialCommunityIcons name="credit-card-outline" size={18} color="#FFFFFF" keepColor />
              <Text style={styles.payText} keepColor>{ride.paymentStatus === "processing" ? PAYMENT_STATUS_LABEL.processing : `Pay ${toPay.toLocaleString()} RWF`}</Text>
            </TouchableOpacity>
          ) : null}
          {ride.paymentStatus === "paid" ? (
            <View style={styles.paidBadge}>
              <CheckDraw size={20} />
              <Text style={styles.paidText} keepColor>Payment Confirmed</Text>
            </View>
          ) : null}
        </View>

        {/* Everything else, folded away until asked for */}
        <TouchableOpacity style={styles.moreToggle} onPress={() => setShowMore((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showMore }} testID="ride-more-details">
          <Text style={styles.moreText}>{showMore ? t("Hide details") : t("More details")}</Text>
          <MaterialCommunityIcons name={showMore ? "chevron-up" : "chevron-down"} size={20} color={Colors.primary} />
        </TouchableOpacity>

        {showMore ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Trip details</Text>
            <Line label="Pickup time" value={ride.requestedTime || when(ride.createdAt) || "-"} />
            {km > 0 ? <Line label="Distance" value={`${km} km`} /> : null}
            {ride.duration ? <Line label="Duration" value={`${Math.round(Number(ride.duration))} min`} /> : null}
            <Line label="Vehicle category" value={ride.categorySnapshot?.name ? `${ride.categorySnapshot.name}${ride.passengers ? ` · ${ride.passengers} pax` : ""}` : driver?.vehicleType || "-"} />
            {ride.rentalUntil ? <Line label="Rental" value={`${ride.requestedTime} → ${ride.rentalUntil}${ride.rentalDays ? ` (${ride.rentalDays === 1 ? t("1 day") : t("{0} days", { 0: ride.rentalDays })})` : ""}`} /> : null}
            {ride.returnTrip ? <Line label="Return Trip" value={t("There and back: the fare is added twice.")} /> : null}
            {ride.flightDetails ? <Line label="Flight Details" value={ride.flightDetails} /> : null}
            {extras ? (
              <>
                <Line label="Trip fare" value={rwf(ride.baseFare != null ? Number(ride.baseFare) : fare - extras)} />
                <Line label="Waiting & parking" value={rwf(extras)} />
              </>
            ) : null}
            <Line label="Payment Method" value={methodLabel(ride.paymentMethod || "cash")} />
            <Line label="Payment Status" value={PAYMENT_STATUS_LABEL[ride.paymentStatus || "pending"] || ride.paymentStatus} color={ride.paymentStatus === "paid" ? Colors.success : undefined} />
            {ride.voucherCode ? <Line label="Voucher" value={`${ride.voucherCode}${ride.discount ? ` (−${rwf(ride.discount)})` : ""}`} /> : null}
            {ride.paymentStatus === "paid" ? <Line label="Amount paid" value={rwf(ride.amountPaid ?? fare)} /> : null}
          </View>
        ) : null}

        {/* What happened, in order */}
        {showMore && history.length ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Trip Timeline</Text>
            {history.map((h, idx) => {
              const last = idx === history.length - 1;
              return (
                <View key={String(h.status) + idx} style={styles.tlRow}>
                  <View style={styles.tlRail}>
                    <View style={[styles.tlDot, { backgroundColor: last ? tone : Colors.success }]} />
                    {!last ? <View style={styles.tlLine} /> : null}
                  </View>
                  <View style={[styles.flex, !last && { paddingBottom: 12 }]}>
                    <Text style={[styles.tlStatus, last && { color: tone }]}>{t(stepOf(h.status)[0])}</Text>
                    <Text style={styles.tlMeta}>{when(h.at || h.createdAt)}</Text>
                    {h.note ? <Text style={styles.tlNote}>{h.note}</Text> : null}
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        {/* Actions for this trip */}
        {(driver && canReschedule) || canCancel || ride.status === "completed" ? (
          <View style={styles.actions}>
            {driver && canReschedule ? (
              <TouchableOpacity style={styles.actionBtn} onPress={onReschedule} accessibilityRole="button">
                <MaterialCommunityIcons name="clock-edit-outline" size={18} color={Colors.primary} />
                <Text style={styles.actionLabel}>Reschedule</Text>
              </TouchableOpacity>
            ) : null}
            {ride.status === "completed" ? (
              <TouchableOpacity style={styles.actionBtn} onPress={onRebook} accessibilityRole="button">
                <MaterialCommunityIcons name="refresh" size={18} color={Colors.primary} />
                <Text style={styles.actionLabel}>Book Again</Text>
              </TouchableOpacity>
            ) : null}
            {canCancel ? (
              <TouchableOpacity style={[styles.actionBtn, styles.cancelBtn]} onPress={onCancel} accessibilityRole="button">
                <MaterialCommunityIcons name="close-circle-outline" size={18} color={Colors.danger} />
                <Text style={[styles.actionLabel, { color: Colors.danger }]} keepColor>Cancel Ride</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        <View style={{ height: spacing.xl }} />
      </ScrollView>
      <PayRideSheet ride={ride} visible={payOpen} onClose={() => { setPayOpen(false); load(); }} onPaid={load} />
    </View>
  );
}

// One label / value line of the fare card.
function Line({ label, value, color }) {
  return (
    <View style={styles.line}>
      <Text style={styles.lineLabel}>{label}</Text>
      <Text style={[styles.lineValue, color && { color }]} numberOfLines={2}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 12 },
  flex: { flex: 1, minWidth: 0 },
  center: { padding: 32, alignItems: "center" },
  emptyCenter: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, marginTop: spacing.md },
  backBtn: { padding: spacing.sm },
  backBtnText: { fontSize: 14, fontWeight: "700", color: Colors.primary },

  moreToggle: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, marginTop: 12, paddingVertical: 10 },
  moreText: { fontSize: 14, fontWeight: "800", color: Colors.primary },
  fareSummary: { fontSize: 13, color: Colors.textSecondary, marginTop: 4 },
  hero: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 12, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  back: { padding: 2 },
  heroIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  heroTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary },
  heroSub: { fontSize: 12.5, color: Colors.textSecondary, marginTop: 2 },

  otpCard: { marginHorizontal: 16, marginTop: 12, padding: 14, borderRadius: 12, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.primary },
  otpInfo: { flex: 1, marginHorizontal: 10 },
  otpLabel: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary },
  otpHint: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  otpCode: { fontSize: 24, fontWeight: "800", letterSpacing: 4, color: Colors.primary },
  otpRow: { flexDirection: "row", alignItems: "center" },
  rateWrap: { marginHorizontal: 16, marginTop: 12 },
  ratedLine: { marginHorizontal: 16, marginTop: 10, fontSize: 13, fontWeight: "700", color: "#B7791F" },
  stepperCard: { marginHorizontal: 16, marginTop: 12, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  codeSent: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  codeSentText: { flex: 1, fontSize: 13, fontWeight: "700", color: Colors.success },
  otpSend: { flexDirection: "row", alignItems: "center", justifyContent: "center", alignSelf: "stretch", marginTop: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: Colors.primary },
  otpSendBusy: { opacity: 0.7 },
  otpSendText: { color: Colors.white, fontSize: 14, fontWeight: "800", marginLeft: 8 },

  mapSection: { marginHorizontal: 16, marginTop: 12, borderRadius: 14, overflow: "hidden" },
  card: { backgroundColor: Colors.white, borderRadius: 14, padding: 14, marginHorizontal: 16, marginTop: 12, borderWidth: 1, borderColor: Colors.border },
  cardTitle: { fontSize: 15, fontWeight: "800", color: Colors.textPrimary, marginBottom: 8 },

  stop: { flexDirection: "row", gap: 12 },
  rail: { width: 18, alignItems: "center", paddingTop: 4 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: "#DCFCE7" },
  dash: { width: 2, height: 30, marginTop: 4, backgroundColor: Colors.border },
  stopLabel: { fontSize: 10.5, color: Colors.textSecondary, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase" },
  stopAddress: { fontSize: 14.5, fontWeight: "700", color: Colors.textPrimary, marginTop: 1, marginBottom: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: Colors.border },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: Colors.background, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 },
  chipText: { fontSize: 12, fontWeight: "700", color: Colors.textPrimary },

  driverRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  driverAvatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 2, borderColor: Colors.accent },
  driverAvatarImage: { width: "100%", height: "100%" },
  driverName: { fontSize: 16, fontWeight: "800", color: Colors.textPrimary },
  driverMeta: { fontSize: 12.5, color: Colors.textSecondary, marginTop: 2 },
  roundBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: Colors.background, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: Colors.border },
  contactRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  contactBtn: { flex: 1, flexDirection: "row", gap: 7, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: Colors.primary, backgroundColor: Colors.white, paddingHorizontal: 8 },
  callBtn: { backgroundColor: "#15803D", borderColor: "#15803D" },
  callText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  chatText: { color: Colors.primary, fontSize: 14, fontWeight: "800" },
  carRow: { flexDirection: "row", gap: 10, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: Colors.border },
  carItem: { flex: 1, minWidth: 0 },
  carLabel: { fontSize: 11, color: Colors.textSecondary, fontWeight: "700" },
  carValue: { fontSize: 13.5, fontWeight: "800", color: Colors.textPrimary, marginTop: 3 },
  plate: { alignSelf: "flex-start", marginTop: 3, fontSize: 13, fontWeight: "900", letterSpacing: 1, color: Colors.primaryDark, backgroundColor: "#FFF4D6", borderWidth: 1, borderColor: Colors.accent, borderRadius: 5, paddingHorizontal: 8, paddingVertical: 2, overflow: "hidden" },

  totalRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 },
  total: { fontSize: 20, fontWeight: "900", color: Colors.primary },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 6 },
  lineLabel: { fontSize: 13, color: Colors.textSecondary },
  lineValue: { flexShrink: 1, textAlign: "right", fontSize: 13, fontWeight: "700", color: Colors.textPrimary },
  payBtn: { flexDirection: "row", gap: 8, backgroundColor: Colors.primary, height: 46, borderRadius: 10, alignItems: "center", justifyContent: "center", marginTop: 10 },
  payText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  payErrorText: { color: Colors.danger, fontSize: 12, marginTop: 6 },
  paidBadge: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#DCFCE7", paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, marginTop: 10 },
  paidText: { color: "#166534", fontWeight: "800", fontSize: 13 },

  tlRow: { flexDirection: "row", gap: 12 },
  tlRail: { width: 12, alignItems: "center" },
  tlDot: { width: 12, height: 12, borderRadius: 6, marginTop: 3 },
  tlLine: { flex: 1, width: 2, backgroundColor: Colors.border, marginTop: 3 },
  tlStatus: { fontSize: 13.5, fontWeight: "800", color: Colors.textPrimary },
  tlMeta: { fontSize: 11.5, color: Colors.textSecondary, marginTop: 1 },
  tlNote: { fontSize: 11.5, color: Colors.primary, marginTop: 2 },

  actions: { flexDirection: "row", gap: 8, marginHorizontal: 16, marginTop: 12 },
  actionBtn: { flex: 1, flexDirection: "row", gap: 6, height: 46, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  cancelBtn: { borderColor: "#FECACA", backgroundColor: "#FEF2F2" },
  actionLabel: { fontSize: 13, fontWeight: "800", color: Colors.textPrimary },
});
