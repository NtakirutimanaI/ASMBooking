import React, { useEffect, useState, useCallback } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput, Alert,
  ActivityIndicator, Linking, Platform, SafeAreaView, StatusBar,
} from "../../ui/native";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors, spacing, radius } from "../../theme/colors";
import { MapPanel } from "../../components/MapPanel";
import {
  getDriverRides,
  arriveRide,
  confirmPickup,
  startTrip,
  completeRide,
} from "../../services/api";
import { methodLabel } from "../../constants/payments";

const NAVY = "#101C32";
const GREEN = "#16A34A";
const LIGHT_GREEN = "#DCFCE7";
const BACKGROUND = "#F5F7FA";
const MUTED = "#64748B";
const BORDER = "#E2E8F0";
const WHITE = "#FFFFFF";
const RED = "#DC2626";
const ORANGE = "#D97706";
const LIGHT_ORANGE = "#FEF3C7";
const DARK_ORANGE = "#92400E";

const formatMoney = (value) =>
  value == null ? "--" : `${Number(value).toLocaleString()} RWF`;

export function DriverTripScreen({ route, navigation }) {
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
      Alert.alert("OTP", "Enter the OTP provided to you by the passenger.");
      return;
    }
    call(() => startTrip(rideId, otp.trim()), "Trip started.");
  };
  const onComplete = () => call(() => completeRide(rideId), "Trip completed.");

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <StatusBar barStyle="dark-content" backgroundColor={WHITE} />
        <ActivityIndicator size="large" color={GREEN} />
      </SafeAreaView>
    );
  }

  if (!ride) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor={WHITE} />
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation?.goBack()} style={styles.backButton} accessibilityLabel="Go back">
            <MaterialCommunityIcons name="chevron-left" size={24} color={NAVY} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Trip Management</Text>
          <View style={{ width: 44 }} />
        </View>
        <View style={styles.center}>
          <MaterialCommunityIcons name="alert-circle-outline" size={48} color={RED} />
          <Text style={styles.err}>Trip not found.</Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation?.goBack()}>
            <Text style={styles.primaryBtnText}>Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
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
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={WHITE} />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation?.goBack()} style={styles.backButton} accessibilityLabel="Go back">
          <MaterialCommunityIcons name="chevron-left" size={24} color={NAVY} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Trip Management</Text>
        <View style={{ width: 44 }} />
      </View>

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
            {["Pickup", "Arrived", "Pickup confirmed", "OTP", "In progress", "Completed"].map((s, i) => (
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
              <Text style={styles.metaLabel}>Estimated fare</Text>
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
              <Text style={styles.otpLabel}>Enter OTP to start trip</Text>
              <TextInput style={styles.otpInput} value={otp} onChangeText={setOtp} placeholder="OTP" keyboardType="number-pad" maxLength={6} />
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
                  <Text style={styles.primaryBtnText}>Complete trip</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          {isDone && (
            <View style={styles.doneCard}>
              <MaterialCommunityIcons name={status === "completed" ? "check-circle" : "close-circle"} size={36} color={status === "completed" ? GREEN : RED} />
              <Text style={styles.doneText}>
                {status === "completed" ? "Trip completed. Confirm payment status with the passenger." : "Trip cancelled."}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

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

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.md,
    backgroundColor: WHITE,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },

  backButton: {
    padding: 6,
  },

  headerTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: NAVY,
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
