// Driver home: the whole screen is the live map (Google's + / - buttons), with a floating menu
// button (top left) and bell (top right), and a big GO ONLINE / GO OFFLINE bar at the bottom.
// A new ride request (with its countdown), the active trip and the verification notice float
// over the map only when there is one. Earnings and everything else are in the sidebar.
import React, { useEffect, useState, useCallback } from "react";
import { HeaderLogo } from "../../components/BrandLogo";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Alert, Switch, ActivityIndicator, RefreshControl, LayoutAnimation, Platform, UIManager } from "../../ui/native";

// Lets the panel slide open and closed on Android.
if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) UIManager.setLayoutAnimationEnabledExperimental(true);
import { SafeAreaView } from "../../ui/safeArea";
import { StatusBar } from "../../ui/statusBar";
import * as Location from "expo-location";
import { sendDriverLocation, setDriverOnline, setDriverOnTrip } from "../../services/driverLocation";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { MapPanel } from "../../components/MapPanel";
import { MapLines } from "../../components/BrandBackdrop";
import { NotificationBell } from "../../components/NotificationBell";
import { useLanguage } from "../../components/LanguageContext";
import { SummaryBand, StatusPill, GREY, SOFT } from "../../components/ui/Kit";
import { toggleAvailability, getDriverAvailability, getDriverRides, getMyEarnings, getVerificationStatus } from "../../services/api";
import { reverseGeocode } from "../../services/maps";
import { BrandLoader } from "../../components/BrandLoader";
import { SlideUpIn, CountdownRing, Skeleton } from "../../components/Motion";

// The time a driver had to accept (from the match to `acceptBy`), for the countdown ring.
const answerWindow = (ride) => {
  const at = (ride.statusHistory || []).filter((h) => h.status === "assigned").pop();
  const span = new Date(ride.acceptBy).getTime() - new Date(at?.at || 0).getTime();
  return span > 0 && span < 60 * 60000 ? span : 3 * 60000;
};

const KIGALI = { address: "Kigali, Rwanda", latitude: -1.9441, longitude: 30.0619 };
const num = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const formatMoney = (value) => (value == null ? "--" : `${num(value)} RWF`);
const getRideId = (ride) => ride?._id || ride?.id;

export function DriverHomeScreen({ navigation }) {
  const { user } = useAuth();

  const name = user?.name || "Driver";
  const firstName = name.trim().split(" ")[0];

  const [loc, setLoc] = useState({
    address: "Detecting your location...",
    latitude: null,
    longitude: null,
  });

  const [isOnline, setIsOnline] = useState(false);
  const [categories, setCategories] = useState(["car"]);
  const [rides, setRides] = useState([]);
  const [earnings, setEarnings] = useState(null);
  const [verification, setVerification] = useState(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingAvailability, setUpdatingAvailability] = useState(false);

  const isVerified = verification?.verificationStatus === "approved";

  // ----------------------------------------------------
  // LOCATION
  // ----------------------------------------------------

  // quick: the 10-second live update; it skips the street-address lookup.
  const shareLocation = useCallback(async (quick = false) => {
    try {
      const { status } =
        await Location.requestForegroundPermissionsAsync();

      if (status !== "granted") {
        setLoc((previous) => ({
          ...previous,
          address: "Location permission not granted",
        }));
        return;
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const latitude = position.coords.latitude;
      const longitude = position.coords.longitude;

      if (quick === true) {
        setLoc((previous) => ({ ...previous, latitude, longitude }));
      } else {
        const geo = await reverseGeocode(latitude, longitude);
        setLoc({
          address: geo?.address || "Current location",
          latitude,
          longitude,
        });
      }

      // Direction lets the passenger map turn the car; the phone gives -1 when it doesn't know.
      const heading = Number(position.coords.heading);
      await sendDriverLocation({ latitude, longitude, ...(Number.isFinite(heading) && heading >= 0 && heading <= 360 ? { heading } : {}) });
    } catch (error) {
      console.warn("Location update failed:", error?.message || error);

      setLoc((previous) => ({
        ...previous,
        address:
          previous.latitude != null
            ? previous.address
            : "Unable to detect location",
      }));
    }
  }, []);

  // ----------------------------------------------------
  // LOAD DRIVER DATA
  // ----------------------------------------------------

  const loadData = useCallback(async () => {
    try {
      const [availabilityRes, ridesRes, earningsRes, verificationRes] =
        await Promise.all([
          getDriverAvailability().catch((error) => {
            console.warn("Availability error:", error?.message || error);
            return null;
          }),

          getDriverRides().catch((error) => {
            console.warn("Rides error:", error?.message || error);
            return null;
          }),

          getMyEarnings().catch((error) => {
            console.warn("Earnings error:", error?.message || error);
            return null;
          }),

          getVerificationStatus().catch((error) => {
            console.warn("Verification error:", error?.message || error);
            return null;
          }),
        ]);

      if (availabilityRes?.data) {
        const available = !!availabilityRes.data.isOnline;

        setIsOnline(available);

        if (Array.isArray(availabilityRes.data.categories)) {
          setCategories(availabilityRes.data.categories);
        }
      }

      if (Array.isArray(ridesRes?.data)) {
        setRides(ridesRes.data);
      } else if (Array.isArray(ridesRes?.data?.rides)) {
        setRides(ridesRes.data.rides);
      }

      if (earningsRes?.data) {
        setEarnings(earningsRes.data);
      }

      if (verificationRes?.data) {
        setVerification(verificationRes.data);
      }
    } catch (error) {
      console.error("Driver dashboard loading error:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    shareLocation();
    loadData();
  }, [shareLocation, loadData]);

  // Refresh the dashboard every 30 s. While online, the position is sent every 10 s so
  // passengers see the car move on their map.
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isOnline) shareLocation();
      loadData();
    }, 30000);

    return () => clearInterval(interval);
  }, [shareLocation, loadData, isOnline]);

  useEffect(() => { setDriverOnline(isOnline); }, [isOnline]);

  useEffect(() => {
    if (!isOnline) return undefined;
    shareLocation();
    const live = setInterval(() => shareLocation(true), 10000);
    return () => clearInterval(live);
  }, [isOnline, shareLocation]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([loadData(), shareLocation()]);
  }, [loadData, shareLocation]);

  // ----------------------------------------------------
  // AVAILABILITY
  // ----------------------------------------------------

  const setOnline = async (value) => {
    if (value && !isVerified) {
      Alert.alert(
        "Verification required",
        "Your driver account must be approved before you can go online."
      );
      return;
    }

    if (value && categories.length === 0) {
      Alert.alert(
        "Select a service",
        "Please select at least one preferred service category."
      );
      return;
    }

    setUpdatingAvailability(true);

    try {
      const response = await toggleAvailability({
        isOnline: value,
        categories,
      });

      if (response?.data?.isOnline !== undefined) {
        setIsOnline(!!response.data.isOnline);
      } else {
        await loadData();
      }
    } catch (error) {
      Alert.alert(
        "Availability error",
        error?.response?.data?.message ||
          "Could not update your availability. Please try again."
      );
    } finally {
      setUpdatingAvailability(false);
    }
  };

  // ----------------------------------------------------
  // NAVIGATION
  // ----------------------------------------------------

  const navigateTo = (screen, params) => {
    if (navigation?.navigate) {
      navigation.navigate(screen, params);
    } else {
      Alert.alert("Navigation unavailable", "This screen is not accessible.");
    }
  };

  const openDrawer = () => {
    if (typeof navigation?.openDrawer === "function") {
      navigation.openDrawer();
    } else {
      navigation?.dispatch?.({ type: "OPEN_DRAWER" });
    }
  };

  // ----------------------------------------------------
  // RIDE STATISTICS
  // ----------------------------------------------------

  // The same rides as the Requests tab of My trips: waiting for this driver's answer.
  const pendingRequests = rides.filter((ride) => ["requested", "assigned", "time_proposed"].includes(ride.status));

  const pendingRequest = pendingRequests[0];

  const activeStatuses = [
    "accepted",
    "arrived",
    "picked_up",
    "in_progress",
  ];

  const upcoming = rides.filter((ride) =>
    activeStatuses.includes(ride.status)
  );

  const { t } = useLanguage();
  // The panel: closed at the bottom (only a handle) or open all the way up.
  const [panelOpen, setPanelOpen] = useState(false);
  const togglePanel = () => {
    if (Platform.OS !== "web") LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setPanelOpen((v) => !v);
  };
  const where = loc.latitude != null && loc.longitude != null ? { address: loc.address, latitude: loc.latitude, longitude: loc.longitude } : KIGALI;
  const status = verification?.verificationStatus;
  const trip = upcoming[0];
  // Background location also runs during an active trip (even when offline for new requests).
  const tripActive = !!trip;
  useEffect(() => { setDriverOnTrip(tripActive); }, [tripActive]);
  const initiateRide = () => {
    if (trip) return Alert.alert(t("Trip in progress"), t("Finish your current trip first."));
    const from = loc.latitude != null && loc.longitude != null ? { address: loc.address || "", latitude: loc.latitude, longitude: loc.longitude } : null;
    navigation.getParent()?.navigate("DriverStreetRide", { from });
  };

  return (
    <View style={styles.page}>
      <StatusBar style="dark" />
      {/* The whole screen is the map, with Google's + / - buttons. */}
      <View style={styles.mapWrap}>
        <MapPanel bare zoomControls pickup={where} style={StyleSheet.absoluteFill} />

        {/* Floating on the map: the menu (top left) and the bell (top right). */}
        <SafeAreaView edges={["top"]} style={styles.topRow} pointerEvents="box-none">
          <TouchableOpacity onPress={openDrawer} style={styles.floatBtn} accessibilityRole="button" accessibilityLabel={t("Open menu")} testID="driver-home-menu">
            <MaterialCommunityIcons name="menu" size={26} color="#1F2A30" keepColor />
          </TouchableOpacity>
          {/* Initiate Ride: a passenger met on the street (approved drivers, no trip running). */}
          <View style={styles.topRight}>
            {/* Initiate Ride (steering wheel, top right corner): enter a destination for a street passenger. */}
            {status === "approved" ? (
              <TouchableOpacity onPress={initiateRide} style={styles.floatBtn} accessibilityRole="button" accessibilityLabel={t("Initiate Ride")} testID="driver-initiate-ride">
                <MaterialCommunityIcons name="steering" size={30} color="#111111" keepColor="always" />
              </TouchableOpacity>
            ) : null}
            <View style={styles.floatBtn}><NotificationBell color="#1F2A30" size={24} summary /></View>
          </View>
        </SafeAreaView>

        {/* Not approved yet: how to finish the registration. */}
        {status && status !== "approved" ? (
          <TouchableOpacity style={styles.verify} onPress={() => navigation.getParent()?.navigate("DriverRegistration")} activeOpacity={0.85} testID="driver-verify-banner">
            <MaterialCommunityIcons name={status === "rejected" ? "alert-circle-outline" : "shield-alert-outline"} size={22} color="#C2410C" />
            <View style={styles.flex}>
              <Text style={styles.verifyTitle}>{status === "rejected" ? t("Application rejected") : t("Verification pending")}</Text>
              <Text style={styles.verifySub} numberOfLines={2}>{status === "rejected" ? verification.rejectionReason || t("Please review and resubmit your documents.") : t("Complete your registration to start receiving rides.")}</Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={22} color="#C2410C" />
          </TouchableOpacity>
        ) : null}

        {/* Above the bar, only when there is something to do: a new request, or the active trip. */}
        <View style={styles.cards} pointerEvents="box-none">
          {pendingRequest ? (
            <SlideUpIn key={String(pendingRequest._id)}>
              <TouchableOpacity style={styles.request} onPress={() => navigateTo("DriverMyRides", { tab: "requests" })} activeOpacity={0.85} testID="driver-home-request">
                <View style={styles.requestTop}>
                  {/* Matched automatically: the ring shows the time left to accept before it goes to another driver. */}
                  {pendingRequest.status === "assigned" && !pendingRequest.assignedByAdmin && pendingRequest.acceptBy
                    ? <CountdownRing deadline={pendingRequest.acceptBy} total={answerWindow(pendingRequest)} size={40} />
                    : <View style={styles.requestIcon}><MaterialCommunityIcons name="bell-ring-outline" size={20} color="#B45309" /></View>}
                  <Text style={styles.requestTitle}>{t("New ride request")}</Text>
                  {pendingRequests.length > 1 ? <Text style={styles.requestMore}>+{pendingRequests.length - 1}</Text> : null}
                  <Text style={styles.requestFare}>{formatMoney(pendingRequest.fare)}</Text>
                </View>
                <View style={styles.route}>
                  <View style={styles.rails}><View style={[styles.dot, { backgroundColor: Colors.primary }]} /><View style={styles.rail} /><View style={[styles.dot, styles.dotEnd]} /></View>
                  <View style={styles.flex}>
                    <Text style={styles.addr} numberOfLines={1}>{pendingRequest.pickup?.address || t("Pickup location")}</Text>
                    <Text style={[styles.addr, styles.addrEnd]} numberOfLines={1}>{pendingRequest.dropoff?.address || t("Destination")}</Text>
                  </View>
                </View>
                <View style={styles.requestBtn}><Text style={styles.requestBtnText} keepColor>{t("VIEW REQUEST")}</Text></View>
              </TouchableOpacity>
            </SlideUpIn>
          ) : null}
          {trip ? (
            <TouchableOpacity style={styles.trip} onPress={() => navigateTo("DriverTrip", { rideId: getRideId(trip) })} activeOpacity={0.85} testID="driver-home-trip">
              <View style={styles.tripIcon}><MaterialCommunityIcons name="car-side" size={20} color={Colors.primary} /></View>
              <View style={styles.flex}>
                <Text style={styles.tripLabel}>{upcoming.length > 1 ? t("Active trips") + ` (${upcoming.length})` : t("Active trip")}</Text>
                <Text style={styles.tripRoute} numberOfLines={1}>{trip.dropoff?.address || t("Destination")}</Text>
              </View>
              <StatusPill status={trip.status} />
              <MaterialCommunityIcons name="chevron-right" size={20} color={GREY} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* The big bar: GO ONLINE (green) / GO OFFLINE (red). */}
      <TouchableOpacity
        onPress={() => setOnline(!isOnline)}
        disabled={updatingAvailability || loading}
        activeOpacity={0.85}
        style={[styles.goBar, isOnline ? styles.goBarOff : null]}
        accessibilityRole="switch"
        accessibilityState={{ checked: isOnline, busy: updatingAvailability }}
        accessibilityLabel={isOnline ? t("GO OFFLINE") : t("GO ONLINE")}
        testID="driver-online-switch"
      >
        <MaterialCommunityIcons name="chevron-double-right" size={34} color={isOnline ? "#FFFFFF" : "#111111"} keepColor="always" style={styles.goIcon} />
        {updatingAvailability || loading
          ? <ActivityIndicator color={Colors.white} />
          : <Text style={[styles.goText, isOnline && styles.goTextOff]} keepColor="always">{isOnline ? t("GO OFFLINE") : t("GO ONLINE")}</Text>}
      </TouchableOpacity>
    </View>
  );
}

// GO ONLINE: the app yellow with black text; GO OFFLINE (while online): orange with white text.
const GO_YELLOW = Colors.accent;
const GO_ORANGE = "#EA580C";
const FLOAT = { backgroundColor: "#FFFFFF", borderRadius: 14, elevation: 4, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } };

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#EEF1F3" },
  flex: { flex: 1, minWidth: 0 },
  mapWrap: { flex: 1, backgroundColor: "#EEF1F3" },
  topRow: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 10 },
  floatBtn: { ...FLOAT, width: 58, height: 58, alignItems: "center", justifyContent: "center" },
  topRight: { flexDirection: "row", gap: 10 },
  verify: { ...FLOAT, position: "absolute", top: 96, left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#FFF7ED", paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: "#FED7AA" },
  verifyTitle: { fontSize: 14, fontWeight: "800", color: "#9A3412" },
  verifySub: { fontSize: 12.5, color: "#9A3412", marginTop: 1 },
  // Bottom of the map, left of Google's zoom buttons' column.
  cards: { position: "absolute", left: 12, right: 12, bottom: 12, gap: 8 },
  request: { ...FLOAT, padding: 12, borderWidth: 1.5, borderColor: Colors.accent, backgroundColor: "#FFFBEB" },
  requestTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  requestIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#FEF3C7", alignItems: "center", justifyContent: "center" },
  requestTitle: { flex: 1, fontSize: 15, fontWeight: "800", color: Colors.textPrimary },
  requestMore: { fontSize: 12, fontWeight: "800", color: "#B45309" },
  requestFare: { fontSize: 15.5, fontWeight: "900", color: Colors.textPrimary },
  route: { flexDirection: "row", gap: 12, marginTop: 10 },
  rails: { alignItems: "center", paddingTop: 5 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotEnd: { backgroundColor: Colors.accent, borderRadius: 2 },
  rail: { width: 2, height: 16, backgroundColor: "#DDE3E6", marginVertical: 3 },
  addr: { fontSize: 14.5, fontWeight: "600", color: Colors.textPrimary },
  addrEnd: { marginTop: 9 },
  requestBtn: { height: 42, borderRadius: 8, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center", marginTop: 12 },
  requestBtnText: { color: Colors.white, fontSize: 14.5, fontWeight: "800", letterSpacing: 0.4 },
  trip: { ...FLOAT, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  tripIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: SOFT, alignItems: "center", justifyContent: "center" },
  tripLabel: { fontSize: 11.5, fontWeight: "800", color: GREY, textTransform: "uppercase", letterSpacing: 0.3 },
  tripRoute: { fontSize: 14.5, fontWeight: "700", color: Colors.textPrimary, marginTop: 1 },
  goBar: { height: 84, backgroundColor: GO_YELLOW, alignItems: "center", justifyContent: "center", flexDirection: "row" },
  goBarOff: { backgroundColor: GO_ORANGE },
  goIcon: { position: "absolute", left: 24 },
  goText: { color: "#111111", fontSize: 21, fontWeight: "800", letterSpacing: 0.6 },
  goTextOff: { color: "#FFFFFF" },
});
