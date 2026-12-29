import React, { useEffect, useState, useCallback } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput, Alert,
  ActivityIndicator, Linking, Platform, SafeAreaView, StatusBar,
} from "../../ui/native";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { PageHeader } from "../../components/ui/Kit";
import { useLanguage } from "../../components/LanguageContext";
import { Colors, spacing, radius } from "../../theme/colors";
import { MapPanel } from "../../components/MapPanel";
import {
  getDriverRides,
  arriveRide,
  confirmPickup,
  startTrip,
  completeRide,
  endTrip,
  getRideChatMessages,
} from "../../services/api";
import { methodLabel } from "../../constants/payments";
import { TripChargesCard } from "../../components/TripChargesCard";
import { BrandLoader } from "../../components/BrandLoader";

const NAVY = "#003D50";
const GREEN = "#00566C";
const BACKGROUND = "#F5F6F7";
const MUTED = "#7A868C";
const BORDER = "#ECEEEF";
const WHITE = "#FFFFFF";
const RED = "#DC2626";
const ORANGE = "#C99A22";

const formatMoney = (value) =>
  value == null ? "--" : `${Number(value).toLocaleString()} RWF`;

export function DriverTripScreen({ route, navigation }) {
  const { t } = useLanguage();
  const rideId = route?.params?.rideId;
  const [ride, setRide] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actioning, setActioning] = useState(false);
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!rideId) return;
    try {
      setError("");
      const rides = await getDriverRides();
      const found = (rides.data || []).find((r) => String(r._id || r.id) === String(rideId));
      if (found) setRide(found);
      else setRide(null);
    } catch (e) {
      setError(e.message || "Failed to load trip");
    } finally {
      setLoading(false);
    }
  }, [rideId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // The trip code the passenger sent in this ride's chat ("Send to driver"): the latest 6-digit
  // number in a passenger message. Looked up while the trip is about to start, every 10 s.
  const [chatCode, setChatCode] = useState("");
  const codeTime = ["accepted", "arrived", "picked_up"].includes(ride?.status);
  useEffect(() => {
    if (!rideId || !codeTime) return undefined;
    let alive = true;
    const look = async () => {
      try {
        const res = await getRideChatMessages(rideId);
        const fromPassenger = (res.data || [])
          .filter((m) => !m.mine && m.sender?.role === "passenger" && /\b\d{6}\b/.test(m.text || ""))
          .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        const last = fromPassenger[fromPassenger.length - 1];
        const found = last ? (last.text.match(/\b\d{6}\b/g) || []).pop() : "";
        if (alive && found) {
          setChatCode(found);
          setOtp((cur) => (cur ? cur : found)); // fill an empty box; never overwrite what the driver typed
        }
      } catch (e) { /* no chat yet: the driver types the code */ }
    };
    look();
    const timer = setInterval(look, 10000);
    return () => { alive = false; clearInterval(timer); };
  }, [rideId, codeTime]);
  // Waiting charges grow while the trip runs: refresh them regularly.
  const live = ["accepted", "arrived", "picked_up", "in_progress"].includes(ride?.status) || (ride?.status === "completed" && !ride?.settledAt);
  useEffect(() => {
    if (!live) return undefined;
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, [live, load]);

  const call = async (fn, successMsg) => {
    setActioning(true);
    try {
      const res = await fn();
      const d = res.data || res;
      setRide(d);
      if (successMsg) Alert.alert("Done", successMsg);
      load();
    } catch (e) {
      Alert.alert("Error", e.message || "Could not complete action");
    } finally {
      setActioning(false);
    }
  };

  const openMaps = (lat, lng, label) => {
    if (lat == null || lng == null) {
      Alert.alert("No location", "Coordinates are not available.");
      return;
    }
    const ios = `maps://app?daddr=${lat},${lng}`;
    const android = `geo:${lat},${lng}?q=${lat},${lng}(${encodeURIComponent(label)})`;
    Linking.openURL(Platform.OS === "ios" ? ios : android).catch(() =>
      Alert.alert("Maps", "Could not open maps app.")
    );
  };

  const onArrive = () => call(() => arriveRide(rideId), "Arrival notified to the passenger.");
  const onConfirm = () => call(() => confirmPickup(rideId), "Passenger pickup confirmed.");
  const onStart = () => {
    if (!otp || otp.trim().length < 4) {
      Alert.alert(t("Trip code"), t("Ask the passenger for their trip code and enter it."));
      return;
    }
    call(() => startTrip(rideId, otp.trim()), "Trip started.");
  };
  const onComplete = () => call(() => completeRide(rideId), null);
  // End Trip: paid through the system -> share to the wallet; cash -> confirm the cash first.
  const onEnd = (cash) => {
    const go = () => call(() => endTrip(rideId, cash), null);
    if (!cash) return go();
    Alert.alert(t("Cash received?"), t("Confirm the passenger paid you {0} in cash.", { 0: formatMoney(ride?.amountPaid || ride?.fare) }), [
      { text: t("CANCEL"), style: "cancel" },
      { text: t("YES, END TRIP"), onPress: go },
    ]);
  };

  if (loading) {
    return (
      <BrandLoader full label="Loading trip..." />
    );
  }

  if (!ride) {
    return (
      <View style={styles.container}>
        <PageHeader title={t("Trip")} />
        <View style={styles.center}>
          <MaterialCommunityIcons name="alert-circle-outline" size={48} color={RED} />
          <Text style={styles.err}>Trip not found.</Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation?.goBack()}>
            <Text style={styles.primaryBtnText}>Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const status = ride.status;
  const stepIndex = ["requested", "accepted", "arrived", "picked_up", "in_progress", "completed"].indexOf(status);
  const pickup = ride.pickup || {};
  const dropoff = ride.dropoff || {};
  const passenger = ride.passenger || {};
  const isDone = status === "completed" || status === "cancelled";

  const fare = Number(ride.fare || 0);
  const distance = ride.distance ? `${ride.distance} km` : "-";
  const payment = `${methodLabel(ride.paymentMethod || "cash")} • ${ride.paymentStatus || "pending"}`;

  return (
    <View style={styles.container}>
      <PageHeader title={t("Trip")} right={ride.streetRide ? null : (
        <TouchableOpacity onPress={() => navigation?.navigate("DriverChat", { rideId })} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }} accessibilityLabel={t("Message the passenger")} testID="trip-chat">
          <MaterialCommunityIcons name="message-text-outline" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
      )} />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* STATUS CARD */}
        <View style={styles.statusCard}>
          <View style={styles.statusRow}>
            <View style={styles.statusDotContainer}>
              <View style={[styles.statusDot, { backgroundColor: statusDotColor(status) }]} />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.statusLabel}>Trip status</Text>
              <Text style={[styles.statusValue, { color: statusTextColor(status) }]}>
                {String(status || "requested").replace(/_/g, " ").toUpperCase()}
              </Text>
            </View>
          </View>
          <View style={styles.stepTrack}>
            {["Pickup", "Arrived", "Pickup confirmed", "Code", "In progress", "Completed"].map((s, i) => (
              <View key={s} style={styles.stepWrap}>
                <View style={[styles.stepDot, i <= stepIndex && styles.stepDotActive]} />
                <Text style={[styles.stepText, i <= stepIndex && styles.stepTextActive]}>{s}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* TRIP DETAILS */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <MaterialCommunityIcons name="clipboard-outline" size={20} color={NAVY} />
            <Text style={styles.cardTitle}>Trip details</Text>
          </View>

          <View style={styles.routeRow}>
            <MaterialCommunityIcons name="map-marker-radius" size={20} color={GREEN} />
            <View style={styles.routeInfo}>
              <Text style={styles.routeLabel}>PICKUP</Text>
              <Text style={styles.routeAddr}>{pickup.address || "-"}</Text>
              {pickup.province || pickup.district ? (
                <Text style={styles.routeMeta}>{[pickup.province, pickup.district, pickup.village].filter(Boolean).join(", ")}</Text>
              ) : null}
            </View>
          </View>

          <View style={styles.routeRow}>
            <MaterialCommunityIcons name="flag-checkered" size={20} color="#DC2626" />
            <View style={styles.routeInfo}>
              <Text style={styles.routeLabel}>DESTINATION</Text>
              <Text style={styles.routeAddr}>{dropoff.address || "-"}</Text>
              {dropoff.province || dropoff.district ? (
                <Text style={styles.routeMeta}>{[dropoff.province, dropoff.district, dropoff.village].filter(Boolean).join(", ")}</Text>
              ) : null}
            </View>
          </View>

          <View style={styles.metaGrid}>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>Distance</Text>
              <Text style={styles.metaVal}>{distance}</Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>{status === "completed" ? "Fare" : "Estimated fare"}</Text>
              <Text style={styles.metaVal}>{formatMoney(fare)}</Text>
            </View>
            {ride.categorySnapshot?.name ? (
              <View style={styles.metaItem}>
                <Text style={styles.metaLabel}>Category</Text>
                <Text style={styles.metaVal}>{ride.categorySnapshot.name}{ride.passengers ? ` · ${ride.passengers} pax` : ""}</Text>
              </View>
            ) : null}
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>Payment</Text>
              <Text style={styles.metaVal}>{payment}</Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>Passenger</Text>
              <Text style={styles.metaVal}>{passenger.name || "-"}</Text>
            </View>
          </View>

          {ride.driverNote ? (
            <View style={styles.instructionsWrap}>
              <Text style={styles.instructionsLabel}>Instructions:</Text>
              <Text style={styles.instructionsText}>{ride.driverNote}</Text>
            </View>
          ) : null}
        </View>

        {/* WAITING & PARKING */}
        <TripChargesCard ride={ride} canEdit onRide={(d) => { setRide(d); }} />

        {/* MAP */}
        <View style={styles.mapSection}>
          <View style={styles.mapHeader}>
            <Text style={styles.mapTitle}>Route</Text>
          </View>
          <View style={styles.mapContainer}>
            <MapPanel
              pickup={pickup.coordinates ? { address: pickup.address, latitude: pickup.coordinates[1], longitude: pickup.coordinates[0] } : null}
              dropoff={dropoff.coordinates ? { address: dropoff.address, latitude: dropoff.coordinates[1], longitude: dropoff.coordinates[0] } : null}
              height={220}
            />
          </View>
        </View>

        {/* NAVIGATION */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <MaterialCommunityIcons name="directions" size={20} color={NAVY} />
            <Text style={styles.cardTitle}>Navigation</Text>
          </View>
          <View style={styles.navBtns}>
            <TouchableOpacity style={styles.navBtn} onPress={() => openMaps(pickup.coordinates?.[1], pickup.coordinates?.[0], pickup.address)}>
              <MaterialCommunityIcons name="directions" size={20} color="#1D4ED8" />
              <Text style={styles.navBtnText}>Navigate to pickup</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.navBtn} onPress={() => openMaps(dropoff.coordinates?.[1], dropoff.coordinates?.[0], dropoff.address)}>
              <MaterialCommunityIcons name="directions" size={20} color={ORANGE} />
              <Text style={styles.navBtnText}>Navigate to destination</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ACTIONS */}
        <View style={styles.actionsCard}>
          <View style={styles.actionsHeader}>
            <Text style={styles.actionsTitle}>Trip actions</Text>
          </View>

          {status === "accepted" && (
            <TouchableOpacity style={[styles.primaryBtn, actioning && { opacity: 0.7 }]} disabled={actioning} onPress={onArrive}>
              {actioning ? <ActivityIndicator color="#fff" size="small" /> : (
                <>
                  <MaterialCommunityIcons name="directions" size={20} color="#fff" style={{ marginRight: 8 }} />
                  <Text style={styles.primaryBtnText}>I arrived at pickup</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          {status === "arrived" && (
            <TouchableOpacity style={[styles.primaryBtn, actioning && { opacity: 0.7 }]} disabled={actioning} onPress={onConfirm}>
              {actioning ? <ActivityIndicator color="#fff" size="small" /> : (
                <>
                  <MaterialCommunityIcons name="check-circle-outline" size={20} color="#fff" style={{ marginRight: 8 }} />
                  <Text style={styles.primaryBtnText}>Confirm passenger pickup</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          {status === "picked_up" && (
            <View style={styles.otpBox}>
              <Text style={styles.otpLabel}>{t("Enter the passenger's trip code")}</Text>
              <TextInput style={styles.otpInput} value={otp} onChangeText={(v) => setOtp(String(v).replace(/\D/g, ""))} placeholder={t("Trip code")} keyboardType="number-pad" maxLength={6} contextMenuHidden={false} />
              {chatCode ? (
                otp === chatCode ? (
                  <View style={styles.chatCodeRow}>
                    <MaterialCommunityIcons name="message-check-outline" size={16} color={GREEN} />
                    <Text style={styles.chatCodeText}>{t("Filled in from the passenger's chat message.")}</Text>
                  </View>
                ) : (
                  <TouchableOpacity style={styles.chatCodeBtn} onPress={() => setOtp(chatCode)} accessibilityRole="button" testID="trip-use-chat-code">
                    <MaterialCommunityIcons name="message-text-outline" size={16} color={GREEN} />
                    <Text style={styles.chatCodeBtnText}>{`${t("Use the code from chat")}: ${chatCode}`}</Text>
                  </TouchableOpacity>
                )
              ) : null}
              <TouchableOpacity style={[styles.primaryBtn, actioning && { opacity: 0.7 }]} disabled={actioning} onPress={onStart}>
                {actioning ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryBtnText}>Start trip</Text>}
              </TouchableOpacity>
            </View>
          )}

          {status === "in_progress" && (
            <TouchableOpacity style={[styles.primaryBtn, actioning && { opacity: 0.7 }]} disabled={actioning} onPress={onComplete}>
              {actioning ? <ActivityIndicator color="#fff" size="small" /> : (
                <>
                  <MaterialCommunityIcons name="flag-checkered" size={20} color="#fff" style={{ marginRight: 8 }} />
                  <Text style={styles.primaryBtnText}>{t("Arrived at destination")}</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          {status === "completed" && <EndTripCard ride={ride} busy={actioning} onEnd={onEnd} t={t} />}

          {status === "cancelled" && (
            <View style={styles.doneCard}>
              <MaterialCommunityIcons name="close-circle" size={36} color={RED} />
              <Text style={styles.doneText}>
                {t("Trip cancelled.")}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

// After "Arrived at destination": wait for the payment, then End Trip (shares the fare).
const SYSTEM_PAID = ["wallet", "mtn_momo", "airtel_money"];
function EndTripCard({ ride, busy, onEnd, t }) {
  const paid = ride.paymentStatus === "paid";
  const method = ride.paymentMethod || "cash";
  const amount = ride.amountPaid || ride.fare;
  const s = ride.settlement;
  if (ride.settledAt) {
    return (
      <View style={endStyles.box}>
        <MaterialCommunityIcons name="check-decagram" size={34} color={GREEN} />
        <Text style={endStyles.head}>{t("Trip ended")}</Text>
        {s?.cash ? (
          <Text style={endStyles.line}>{t("Cash received")}: {formatMoney(s.charged)}{s.cashDebt ? ` · ${t("Debt")}: ${formatMoney(s.cashDebt)}` : ""}</Text>
        ) : null}
        {s?.walletCredit ? <Text style={[endStyles.line, { color: GREEN, fontWeight: "800" }]}>+{formatMoney(s.walletCredit)} {t("to your wallet")}</Text> : null}
      </View>
    );
  }
  const systemPaid = paid && SYSTEM_PAID.includes(method);
  const cash = !systemPaid && (method === "cash" || paid);
  return (
    <View style={endStyles.box}>
      <View style={[endStyles.state, { backgroundColor: systemPaid ? "#DCFCE7" : cash ? "#FEF3C7" : "#EEF1F2" }]}>
        <MaterialCommunityIcons name={systemPaid ? "cash-check" : cash ? "cash" : "timer-sand"} size={20} color={systemPaid ? "#15803D" : cash ? "#B45309" : MUTED} />
        <Text style={endStyles.stateText}>
          {systemPaid ? `${t("Paid")} ${formatMoney(amount)} · ${methodLabel(method)}`
            : cash ? `${t("Collect in cash")}: ${formatMoney(amount)}`
              : `${t("Waiting for the passenger to pay")} ${formatMoney(amount)} · ${methodLabel(method)}`}
        </Text>
      </View>
      <TouchableOpacity
        style={[styles.primaryBtn, { alignSelf: "stretch", marginTop: 12 }, (!systemPaid && !cash) && { backgroundColor: "#AAB4B8" }, busy && { opacity: 0.7 }]}
        disabled={busy || (!systemPaid && !cash)}
        onPress={() => onEnd(!systemPaid)}
        testID="end-trip"
      >
        {busy ? <ActivityIndicator color="#fff" size="small" /> : (
          <>
            <MaterialCommunityIcons name="flag-checkered" size={20} color="#fff" style={{ marginRight: 8 }} />
            <Text style={styles.primaryBtnText}>{cash ? t("CASH RECEIVED · END TRIP") : t("END TRIP")}</Text>
          </>
        )}
      </TouchableOpacity>
      {!systemPaid && !cash ? (
        <TouchableOpacity onPress={() => onEnd(true)} style={{ marginTop: 10 }} testID="end-trip-cash">
          <Text style={endStyles.link}>{t("The passenger paid in cash instead")}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const endStyles = StyleSheet.create({
  box: { alignItems: "center", paddingVertical: 6 },
  head: { fontSize: 17, fontWeight: "900", color: NAVY, marginTop: 6 },
  line: { fontSize: 14, color: "#3D484E", marginTop: 4, textAlign: "center" },
  state: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "stretch", borderRadius: 10, padding: 12 },
  stateText: { flex: 1, fontSize: 14, fontWeight: "700", color: "#2F3A40" },
  link: { fontSize: 13.5, fontWeight: "800", color: GREEN, textDecorationLine: "underline" },
});

const statusDotColor = (status) => {
  switch (status) {
    case "accepted": return GREEN;
    case "arrived": return "#1D4ED8";
    case "picked_up": return ORANGE;
    case "in_progress": return ORANGE;
    case "completed": return GREEN;
    default: return MUTED;
  }
};

const statusTextColor = (status) => {
  switch (status) {
    case "completed": return GREEN;
    case "cancelled": return RED;
    default: return NAVY;
  }
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },

  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: spacing.lg,
  },

  scrollContent: {
    padding: spacing.md,
    paddingBottom: 40,
    gap: 14,
  },

  err: {
    color: RED,
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },

  statusCard: {
    backgroundColor: WHITE,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: BORDER,
  },

  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },

  statusDotContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },

  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },

  statusLabel: {
    fontSize: 11,
    color: MUTED,
    fontWeight: "700",
  },

  statusValue: {
    fontSize: 16,
    fontWeight: "900",
    marginTop: 2,
  },

  stepTrack: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 14,
  },

  stepWrap: {
    alignItems: "center",
    flex: 1,
  },

  stepDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: BORDER,
    marginBottom: 4,
  },

  stepDotActive: {
    backgroundColor: GREEN,
  },

  stepText: {
    fontSize: 9,
    color: MUTED,
    textAlign: "center",
  },

  stepTextActive: {
    color: GREEN,
    fontWeight: "700",
  },

  card: {
    backgroundColor: WHITE,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: 8,
    borderWidth: 1,
    borderColor: BORDER,
  },

  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  cardTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: NAVY,
  },

  routeRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
  },

  routeInfo: {
    flex: 1,
  },

  routeLabel: {
    fontSize: 10,
    color: MUTED,
    fontWeight: "900",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },

  routeAddr: {
    fontSize: 15,
    fontWeight: "800",
    color: NAVY,
    marginTop: 2,
  },

  routeMeta: {
    fontSize: 12,
    color: MUTED,
    marginTop: 2,
  },

  metaGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 8,
  },

  metaItem: {
    flex: 1,
    minWidth: "45%",
  },

  metaLabel: {
    fontSize: 10,
    color: MUTED,
    fontWeight: "700",
  },

  metaVal: {
    fontSize: 14,
    fontWeight: "800",
    color: NAVY,
    marginTop: 2,
  },

  instructionsWrap: {
    marginTop: 8,
    backgroundColor: "#FFF7ED",
    borderRadius: radius.md,
    padding: 10,
    borderWidth: 1,
    borderColor: "#FED7AA",
  },

  instructionsLabel: {
    fontSize: 11,
    fontWeight: "900",
    color: "#92400E",
    marginBottom: 4,
  },

  instructionsText: {
    fontSize: 12,
    color: "#92400E",
    lineHeight: 18,
  },

  mapSection: {
    marginBottom: 14,
  },

  mapHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },

  mapTitle: {
    fontSize: 14,
    fontWeight: "900",
    color: NAVY,
  },

  mapContainer: {
    borderRadius: radius.lg,
    overflow: "hidden",
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
  },

  navBtns: {
    flexDirection: "row",
    gap: 10,
  },

  navBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#F1F5F9",
    borderRadius: radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: BORDER,
  },

  navBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: NAVY,
  },

  actionsCard: {
    backgroundColor: WHITE,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: BORDER,
  },

  actionsHeader: {
    marginBottom: 12,
  },

  actionsTitle: {
    fontSize: 14,
    fontWeight: "900",
    color: NAVY,
  },

  primaryBtn: {
    backgroundColor: GREEN,
    padding: 15,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },

  primaryBtnText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 15,
  },

  otpBox: {
    backgroundColor: "#F1F5F9",
    borderRadius: radius.md,
    padding: 14,
    gap: 10,
  },

  chatCodeRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  chatCodeText: { fontSize: 12, color: GREEN, flex: 1 },
  chatCodeBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 9, borderRadius: radius.md, borderWidth: 1, borderColor: GREEN, backgroundColor: WHITE },
  chatCodeBtnText: { fontSize: 13, fontWeight: "800", color: GREEN },

  otpLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: NAVY,
  },

  otpInput: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: radius.md,
    padding: 12,
    fontSize: 20,
    letterSpacing: 6,
    textAlign: "center",
    color: NAVY,
    backgroundColor: WHITE,
  },

  doneCard: {
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F1F5F9",
    borderRadius: radius.lg,
    padding: spacing.lg,
  },

  doneText: {
    fontSize: 14,
    color: MUTED,
    textAlign: "center",
  },

  primaryBtn: {
    backgroundColor: GREEN,
    padding: 15,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },

  primaryBtnText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 15,
  },
});
