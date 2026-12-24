// Driver home, in the passenger home look: a dark band with the menu, language and theme,
// the bell and the online switch; the live map with the driver's position; and a panel with
// today's figures, a new ride request and active trips. The rest is in the sidebar.
// Everything else is in the sidebar.
import React, { useEffect, useState, useCallback } from "react";
import { HeaderLogo } from "../../components/BrandLogo";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Alert, Switch, ActivityIndicator, RefreshControl, LayoutAnimation, Platform, UIManager } from "../../ui/native";

// Lets the panel slide open and closed on Android.
if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) UIManager.setLayoutAnimationEnabledExperimental(true);
import { SafeAreaView } from "../../ui/safeArea";
import { StatusBar } from "../../ui/statusBar";
import * as Location from "expo-location";
import { sendDriverLocation, setDriverOnline } from "../../services/driverLocation";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { MapPanel } from "../../components/MapPanel";
import { MapLines } from "../../components/BrandBackdrop";
import { NotificationBell } from "../../components/NotificationBell";
import { HomePreferences } from "../../components/HomePreferences";
import { useLanguage } from "../../components/LanguageContext";
import { SummaryBand, StatusPill, GREY, SOFT } from "../../components/ui/Kit";
import { toggleAvailability, getDriverAvailability, getDriverRides, getMyEarnings, getVerificationStatus } from "../../services/api";
import { reverseGeocode } from "../../services/maps";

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

  return (
    <View style={styles.page}>
      <StatusBar style="light" backgroundColor={Colors.primaryDark} />
      {/* Open panel: the page items on top are hidden and the panel fills the screen. */}
      {panelOpen ? <SafeAreaView edges={["top"]} style={styles.topSafe} /> : (
      <SafeAreaView edges={["top"]} style={styles.header}>
        <MapLines opacity={0.08} />
        <View style={styles.topRow}>
          <TouchableOpacity onPress={openDrawer} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t("Open menu")} testID="driver-home-menu">
            <MaterialCommunityIcons name="menu" size={30} color={Colors.white} />
          </TouchableOpacity>
          <HeaderLogo size={36} style={{ marginLeft: 8 }} />
          <View style={styles.hello}>
            <Text style={styles.helloSmall} keepColor numberOfLines={1}>{t("Welcome back,")}</Text>
            <Text style={styles.helloName} keepColor numberOfLines={1}>{firstName}</Text>
          </View>
          <HomePreferences tone="dark" style={{ marginRight: 2 }} />
          <NotificationBell color={Colors.white} size={27} />
        </View>
        {/* The online switch, in the place of the passenger's "Your destination" bar. */}
        <View style={styles.onlineBar} testID="driver-online-bar">
          <View style={[styles.onlineDot, { backgroundColor: isOnline ? "#16A34A" : "#AEB7BC" }]} />
          <View style={styles.flex}>
            <Text style={styles.onlineTitle}>{isOnline ? t("You're online") : t("You're offline")}</Text>
            <Text style={styles.onlineSub} numberOfLines={1}>{loc.address}</Text>
          </View>
          {updatingAvailability ? <ActivityIndicator color={Colors.primary} /> : (
            <Switch value={isOnline} onValueChange={setOnline} disabled={updatingAvailability} trackColor={{ false: "#CBD5E1", true: "#7FB6C4" }} thumbColor={isOnline ? Colors.primary : "#F8FAFC"} accessibilityLabel={t("Online")} testID="driver-online-switch" />
          )}
        </View>
      </SafeAreaView>
      )}

      {!panelOpen && status && status !== "approved" ? (
        <TouchableOpacity style={styles.verify} onPress={() => navigation.getParent()?.navigate("DriverRegistration")} activeOpacity={0.85} testID="driver-verify-banner">
          <MaterialCommunityIcons name={status === "rejected" ? "alert-circle-outline" : "shield-alert-outline"} size={22} color="#C2410C" />
          <View style={styles.flex}>
            <Text style={styles.verifyTitle}>{status === "rejected" ? t("Application rejected") : t("Verification pending")}</Text>
            <Text style={styles.verifySub} numberOfLines={2}>{status === "rejected" ? verification.rejectionReason || t("Please review and resubmit your documents.") : t("Complete your registration to start receiving rides.")}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color="#C2410C" />
        </TouchableOpacity>
      ) : null}

      <View style={[styles.mapWrap, panelOpen ? styles.mapHidden : null]}>
        <MapPanel bare pickup={where} style={StyleSheet.absoluteFill} />
        <TouchableOpacity onPress={() => shareLocation()} style={styles.locateBtn} accessibilityRole="button" accessibilityLabel={t("Center map on GPS location")} testID="driver-home-locate">
          <MaterialCommunityIcons name="crosshairs-gps" size={24} color="#5F6B71" />
        </TouchableOpacity>
      </View>

      <View style={[styles.panel, panelOpen ? styles.panelOpen : null]}>
        {/* The earnings band opens the panel up or closes it down, so the map can fill the screen. */}
        <TouchableOpacity onPress={togglePanel} activeOpacity={0.9} accessibilityRole="button" accessibilityState={{ expanded: panelOpen }} accessibilityLabel={panelOpen ? t("Close panel") : t("Open panel")} testID="driver-home-panel-toggle">
          <View style={styles.handle}>
            <View style={styles.handleBar} />
            <MaterialCommunityIcons name={panelOpen ? "chevron-double-down" : "chevron-double-up"} size={22} color={Colors.accent} />
          </View>
          {/* Closed: only the handle; the figures show once the panel is open. */}
          {panelOpen ? (
            <SummaryBand items={[
              { value: num(earnings?.today?.earnings), label: t("Today RWF") },
              { value: num(earnings?.week?.earnings), label: t("This week") },
              { value: num(earnings?.month?.earnings), label: t("This month") },
              { value: earnings?.today?.trips || 0, label: t("Trips today") },
            ]} />
          ) : <Text style={styles.handleText} keepColor>{t("Tap to open")}</Text>}
        </TouchableOpacity>
        {!panelOpen ? null : loading ? <ActivityIndicator color={Colors.primary} style={{ marginVertical: 24 }} /> : (
          <ScrollView showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[Colors.primary]} />}>
            {/* A new ride request, or a quiet note. */}
            {pendingRequest ? (
              <TouchableOpacity style={styles.request} onPress={() => navigateTo("DriverMyRides", { tab: "requests" })} activeOpacity={0.85} testID="driver-home-request">
                <View style={styles.requestTop}>
                  <View style={styles.requestIcon}><MaterialCommunityIcons name="bell-ring-outline" size={20} color="#B45309" /></View>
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
            ) : (
              <View style={styles.quiet}>
                <MaterialCommunityIcons name="car-search" size={22} color={GREY} />
                <Text style={styles.quietText}>{isOnline ? t("Stay online. New ride requests will appear here.") : t("Go online to become available for ride requests.")}</Text>
              </View>
            )}

            {/* Active trips: up to three. */}
            {upcoming.length ? (
              <>
                <View style={styles.groupRow}><Text style={styles.group}>{t("Active trips")}</Text></View>
                {upcoming.slice(0, 3).map((ride) => (
                  <TouchableOpacity key={String(getRideId(ride))} style={styles.trip} onPress={() => navigateTo("DriverTrip", { rideId: getRideId(ride) })} activeOpacity={0.8}>
                    <View style={styles.tripIcon}><MaterialCommunityIcons name="car-side" size={20} color={Colors.primary} /></View>
                    <View style={styles.flex}>
                      <Text style={styles.tripRoute} numberOfLines={1}>{ride.dropoff?.address || t("Destination")}</Text>
                      <StatusPill status={ride.status} style={{ marginTop: 3 }} />
                    </View>
                    <Text style={styles.tripFare}>{formatMoney(ride.fare)}</Text>
                    <MaterialCommunityIcons name="chevron-right" size={20} color={GREY} />
                  </TouchableOpacity>
                ))}
              </>
            ) : null}

          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.primaryDark },
  flex: { flex: 1, minWidth: 0 },
  header: { backgroundColor: Colors.primaryDark, paddingHorizontal: 16, paddingBottom: 16, overflow: "hidden" },
  topRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 10, paddingBottom: 14 },
  iconBtn: { padding: 4 },
  hello: { flex: 1, marginLeft: 6 },
  helloSmall: { color: "rgba(255,255,255,0.7)", fontSize: 12.5 },
  helloName: { color: Colors.accent, fontSize: 18, fontWeight: "800" },
  onlineBar: { minHeight: 54, borderRadius: 4, backgroundColor: Colors.white, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 6 },
  onlineDot: { width: 12, height: 12, borderRadius: 6 },
  onlineTitle: { fontSize: 15.5, fontWeight: "800", color: Colors.textPrimary },
  onlineSub: { fontSize: 12, color: GREY, marginTop: 1 },
  verify: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#FFF7ED", paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#FED7AA" },
  verifyTitle: { fontSize: 14, fontWeight: "800", color: "#9A3412" },
  verifySub: { fontSize: 12.5, color: "#9A3412", marginTop: 1 },
  mapWrap: { flex: 1, backgroundColor: "#EEF1F3", minHeight: 160 },
  topSafe: { backgroundColor: Colors.primaryDark },
  mapHidden: { flex: 0, minHeight: 0, height: 0 }, // open panel: the map gives its space to the panel
  panelOpen: { flex: 1, marginTop: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  locateBtn: { position: "absolute", top: 14, right: 14, width: 44, height: 44, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.92)", alignItems: "center", justifyContent: "center", elevation: 3 },
  handle: { backgroundColor: Colors.primaryDark, alignItems: "center", paddingTop: 6 },
  handleText: { backgroundColor: Colors.primaryDark, color: "rgba(255,255,255,0.7)", fontSize: 11.5, fontWeight: "700", textAlign: "center", paddingBottom: 8, letterSpacing: 0.3 },
  handleBar: { width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.35)" },
  panel: { backgroundColor: Colors.white, borderTopLeftRadius: 14, borderTopRightRadius: 14, overflow: "hidden", marginTop: -12, elevation: 8, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: -2 } },
  request: { margin: 12, marginBottom: 4, padding: 12, borderRadius: 12, borderWidth: 1.5, borderColor: Colors.accent, backgroundColor: "#FFFBEB" },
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
  requestBtn: { height: 42, borderRadius: 4, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center", marginTop: 12 },
  requestBtnText: { color: Colors.white, fontSize: 14.5, fontWeight: "800", letterSpacing: 0.4 },
  quiet: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#ECEEEF" },
  quietText: { flex: 1, fontSize: 13.5, color: GREY },
  groupRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#E4E4E4", paddingHorizontal: 20, paddingVertical: 8, marginTop: 8 },
  group: { fontSize: 12.5, fontWeight: "800", color: "#4B575D", textTransform: "uppercase", letterSpacing: 0.4 },
  trip: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 20, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#ECEEEF" },
  tripIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: SOFT, alignItems: "center", justifyContent: "center" },
  tripRoute: { fontSize: 14.5, fontWeight: "600", color: Colors.textPrimary },
  tripFare: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary },
});
