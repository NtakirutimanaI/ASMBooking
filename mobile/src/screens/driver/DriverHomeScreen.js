import React, { useEffect, useState, useCallback } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, Image, ScrollView, Alert, Switch,
  ActivityIndicator, RefreshControl, StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Location from "expo-location";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";

import { Colors, spacing, radius } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { MapPanel } from "../../components/MapPanel";

import {
  updateLocation,
  toggleAvailability,
  getDriverAvailability,
  getDriverRides,
  getMyEarnings,
  getVerificationStatus,
} from "../../services/api";

import { reverseGeocode } from "../../services/maps";

const SERVICE_CATEGORIES = [
  { key: "car", label: "Car", icon: "car" },
  { key: "van", label: "Van", icon: "van-passenger" },
  { key: "bike", label: "Bike", icon: "motorbike" },
  { key: "auto", label: "Auto", icon: "car-hatchback" },
];

const NAVY = "#101C32";
const GREEN = "#16A34A";
const LIGHT_GREEN = "#DCFCE7";
const BACKGROUND = "#F5F7FA";
const MUTED = "#64748B";
const BORDER = "#E2E8F0";
const WHITE = "#FFFFFF";

const formatMoney = (value) =>
  value == null ? "--" : `${Number(value).toLocaleString()} RWF`;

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

  const shareLocation = useCallback(async () => {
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

      const geo = await reverseGeocode(latitude, longitude);

      setLoc({
        address: geo?.address || "Current location",
        latitude,
        longitude,
      });

      await updateLocation({ latitude, longitude });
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

  // Refresh location and dashboard data periodically.
  useEffect(() => {
    const interval = setInterval(() => {
      shareLocation();
      loadData();
    }, 30000);

    return () => clearInterval(interval);
  }, [shareLocation, loadData]);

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

  const toggleCategory = async (key) => {
    const updatedCategories = categories.includes(key)
      ? categories.filter((category) => category !== key)
      : [...categories, key];

    if (updatedCategories.length === 0) {
      Alert.alert(
        "Select a service",
        "You must select at least one service category."
      );
      return;
    }

    setCategories(updatedCategories);

    if (isOnline) {
      try {
        const response = await toggleAvailability({
          isOnline: true,
          categories: updatedCategories,
        });

        if (response?.data?.isOnline !== undefined) {
          setIsOnline(!!response.data.isOnline);
        }
      } catch (error) {
        Alert.alert(
          "Update failed",
          "Could not update your service categories."
        );
        loadData();
      }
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

  const pendingRequests = rides.filter(
    (ride) => ride.status === "requested"
  );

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

  const completed = rides.filter(
    (ride) => ride.status === "completed"
  );

  const cancelled = rides.filter(
    (ride) => ride.status === "cancelled"
  );

  const rating =
    user?.rating != null && Number(user.rating) > 0
      ? Number(user.rating).toFixed(1)
      : null;

  // ----------------------------------------------------
  // REUSABLE STATISTIC CARD
  // ----------------------------------------------------

  const StatCard = ({
    title,
    value,
    subtitle,
    icon,
    iconColor = GREEN,
    iconBackground = LIGHT_GREEN,
  }) => (
    <View style={styles.statCard}>
      <View style={styles.statTop}>
        <View
          style={[
            styles.statIcon,
            { backgroundColor: iconBackground },
          ]}
        >
          <MaterialCommunityIcons
            name={icon}
            size={21}
            color={iconColor}
          />
        </View>
      </View>

      <Text style={styles.statTitle}>{title}</Text>
      <Text style={styles.statValue}>{value}</Text>

      {subtitle ? (
        <Text style={styles.statSubtitle}>{subtitle}</Text>
      ) : null}
    </View>
  );

  // ----------------------------------------------------
  // QUICK TOOL
  // ----------------------------------------------------

  const ToolItem = ({ title, description, icon, onPress }) => (
    <TouchableOpacity
      style={styles.toolItem}
      onPress={onPress}
      activeOpacity={0.75}
    >
      <View style={styles.toolIcon}>
        <MaterialCommunityIcons
          name={icon}
          size={23}
          color={GREEN}
        />
      </View>

      <View style={styles.toolContent}>
        <Text style={styles.toolTitle}>{title}</Text>
        <Text style={styles.toolDescription}>{description}</Text>
      </View>

      <MaterialCommunityIcons
        name="chevron-right"
        size={23}
        color={MUTED}
      />
    </TouchableOpacity>
  );

  // ----------------------------------------------------
  // LOADING
  // ----------------------------------------------------

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <StatusBar barStyle="dark-content" backgroundColor={WHITE} />

        <Image
          source={require("../../../assets/direct_ride.png")}
          style={styles.loadingLogo}
          resizeMode="contain"
        />

        <ActivityIndicator size="large" color={GREEN} />

        <Text style={styles.loadingText}>
          Loading your driver dashboard...
        </Text>
      </SafeAreaView>
    );
  }

  // ----------------------------------------------------
  // HOME SCREEN
  // ----------------------------------------------------

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={WHITE} />

      {/* HEADER */}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[GREEN]}
            tintColor={GREEN}
          />
        }
      >
        {/* WELCOME SECTION */}

        <View style={styles.welcomeSection}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>Welcome back,</Text>
            <Text style={styles.driverName}>{firstName}!</Text>

            <View style={styles.locationRow}>
              <MaterialCommunityIcons
                name="map-marker"
                size={16}
                color={GREEN}
              />

              <Text style={styles.locationText} numberOfLines={2}>
                {loc.address}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.statusBadge,
              {
                backgroundColor: isOnline ? LIGHT_GREEN : "#F1F5F9",
              },
            ]}
          >
            <View
              style={[
                styles.statusDot,
                { backgroundColor: isOnline ? GREEN : MUTED },
              ]}
            />

            <Text
              style={[
                styles.statusText,
                { color: isOnline ? GREEN : MUTED },
              ]}
            >
              {isOnline ? "ONLINE" : "OFFLINE"}
            </Text>
          </View>
        </View>

        {/* VERIFICATION BANNER */}

        {verification &&
          verification.verificationStatus !== "approved" && (
            <TouchableOpacity
              style={styles.verificationBanner}
              onPress={() => {
                const parentNav = navigation.getParent();
                parentNav?.navigate("DriverRegistration");
              }}
              activeOpacity={0.8}
            >
              <View style={styles.verificationIcon}>
                <MaterialCommunityIcons
                  name={
                    verification.verificationStatus === "rejected"
                      ? "alert-circle-outline"
                      : "shield-alert-outline"
                  }
                  size={24}
                  color="#C2410C"
                />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.verificationTitle}>
                  {verification.verificationStatus === "rejected"
                    ? "Application rejected"
                    : "Verification pending"}
                </Text>

                <Text style={styles.verificationDescription}>
                  {verification.verificationStatus === "rejected"
                    ? verification.rejectionReason ||
                      "Please review and resubmit your documents."
                    : "Complete your registration to start receiving rides."}
                </Text>
              </View>

              <MaterialCommunityIcons
                name="chevron-right"
                size={23}
                color="#C2410C"
              />
            </TouchableOpacity>
          )}

        {/* AVAILABILITY CARD */}

        <View style={styles.availabilityCard}>
          <View style={styles.availabilityHeader}>
            <View>
              <Text style={styles.sectionEyebrow}>DRIVER STATUS</Text>
              <Text style={styles.availabilityTitle}>
                {isOnline ? "You're online" : "You're offline"}
              </Text>

              <Text style={styles.availabilityDescription}>
                {isOnline
                  ? "You're available to receive ride requests."
                  : "Go online when you're ready to drive."}
              </Text>
            </View>

            <View style={styles.availabilitySwitch}>
              {updatingAvailability ? (
                <ActivityIndicator color={GREEN} />
              ) : (
                <Switch
                  value={isOnline}
                  onValueChange={setOnline}
                  trackColor={{
                    false: "#CBD5E1",
                    true: "#86EFAC",
                  }}
                  thumbColor={isOnline ? GREEN : "#F8FAFC"}
                  disabled={updatingAvailability}
                />
              )}
            </View>
          </View>

          <View style={styles.availabilityDivider} />

          <Text style={styles.categoryHeading}>
            Preferred service categories
          </Text>

          <View style={styles.categoryList}>
            {SERVICE_CATEGORIES.map((category) => {
              const active = categories.includes(category.key);

              return (
                <TouchableOpacity
                  key={category.key}
                  style={[
                    styles.categoryChip,
                    active && styles.categoryChipActive,
                  ]}
                  onPress={() => toggleCategory(category.key)}
                  disabled={updatingAvailability}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons
                    name={category.icon}
                    size={16}
                    color={active ? WHITE : NAVY}
                  />

                  <Text
                    style={[
                      styles.categoryText,
                      active && styles.categoryTextActive,
                    ]}
                  >
                    {category.label}
                  </Text>

                  {active && (
                    <MaterialCommunityIcons
                      name="check-circle"
                      size={14}
                      color={WHITE}
                    />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* MAP */}

        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Your working area</Text>
            <Text style={styles.sectionSubtitle}>
              Your current location
            </Text>
          </View>

          <TouchableOpacity
            style={styles.mapAction}
            onPress={shareLocation}
          >
            <MaterialCommunityIcons
              name="crosshairs-gps"
              size={17}
              color={GREEN}
            />
            <Text style={styles.mapActionText}>Locate me</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.mapContainer}>
          <MapPanel
            pickup={
              loc.latitude != null && loc.longitude != null
                ? {
                    address: loc.address,
                    latitude: loc.latitude,
                    longitude: loc.longitude,
                  }
                : {
                    address: "Kigali, Rwanda",
                    latitude: -1.9441,
                    longitude: 30.0619,
                  }
            }
            height={210}
          />
        </View>

        {/* EARNINGS */}

        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Earnings overview</Text>
            <Text style={styles.sectionSubtitle}>
              Track your driving income
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => navigateTo("DriverEarnings")}
          >
            <Text style={styles.viewAll}>View all</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.statsGrid}>
          <StatCard
            title="Today"
            value={formatMoney(earnings?.today?.earnings)}
            subtitle={`${earnings?.today?.trips || 0} trips`}
            icon="wallet-outline"
          />

          <StatCard
            title="This week"
            value={formatMoney(earnings?.week?.earnings)}
            subtitle={`${earnings?.week?.trips || 0} trips`}
            icon="calendar-week"
            iconColor="#2563EB"
            iconBackground="#DBEAFE"
          />

          <StatCard
            title="This month"
            value={formatMoney(earnings?.month?.earnings)}
            subtitle={`${earnings?.month?.trips || 0} trips`}
            icon="chart-line"
            iconColor="#7C3AED"
            iconBackground="#EDE9FE"
          />

          <StatCard
            title="Net earnings"
            value={formatMoney(earnings?.driverNetEarnings)}
            subtitle={`Commission: ${earnings?.commission ?? "--"}`}
            icon="cash-check"
            iconColor="#D97706"
            iconBackground="#FEF3C7"
          />
        </View>

        {/* PERFORMANCE */}

        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Your performance</Text>
            <Text style={styles.sectionSubtitle}>
              Your driving activity
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => navigateTo("DriverPerformance")}
          >
            <Text style={styles.viewAll}>Details</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.performanceCard}>
          <View style={styles.performanceItem}>
            <View style={styles.performanceIcon}>
              <MaterialCommunityIcons
                name="check-circle-outline"
                size={22}
                color={GREEN}
              />
            </View>

            <Text style={styles.performanceValue}>
              {completed.length}
            </Text>

            <Text style={styles.performanceLabel}>Completed</Text>
          </View>

          <View style={styles.performanceDivider} />

          <View style={styles.performanceItem}>
            <View
              style={[
                styles.performanceIcon,
                { backgroundColor: "#FEE2E2" },
              ]}
            >
              <MaterialCommunityIcons
                name="close-circle-outline"
                size={22}
                color="#DC2626"
              />
            </View>

            <Text style={styles.performanceValue}>
              {cancelled.length}
            </Text>

            <Text style={styles.performanceLabel}>Cancelled</Text>
          </View>

          <View style={styles.performanceDivider} />

          <View style={styles.performanceItem}>
            <View
              style={[
                styles.performanceIcon,
                { backgroundColor: "#FEF3C7" },
              ]}
            >
              <MaterialCommunityIcons
                name="star"
                size={22}
                color="#D97706"
              />
            </View>

            <Text style={styles.performanceValue}>
              {rating || "--"}
            </Text>

            <Text style={styles.performanceLabel}>
              {rating ? "Driver rating" : "Not yet rated"}
            </Text>
          </View>
        </View>

        {/* NEW RIDE REQUEST */}

        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Ride requests</Text>
            <Text style={styles.sectionSubtitle}>
              New opportunities for you
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => navigateTo("DriverRideRequests")}
          >
            <Text style={styles.viewAll}>View requests</Text>
          </TouchableOpacity>
        </View>

        {pendingRequest ? (
          <TouchableOpacity
            style={styles.requestCard}
            onPress={() => navigateTo("DriverRideRequests")}
            activeOpacity={0.85}
          >
            <View style={styles.requestHeader}>
              <View style={styles.requestIcon}>
                <MaterialCommunityIcons
                  name="bell-ring-outline"
                  size={23}
                  color="#D97706"
                />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.requestTitle}>
                  New ride request
                </Text>
                <Text style={styles.requestSubtitle}>
                  A passenger needs a ride
                </Text>
              </View>

              <View style={styles.newBadge}>
                <Text style={styles.newBadgeText}>NEW</Text>
              </View>
            </View>

            <View style={styles.routeLine}>
              <View style={styles.pickupDot} />
              <View style={styles.routeTextContainer}>
                <Text style={styles.routeLabel}>PICKUP</Text>
                <Text style={styles.routeAddress}>
                  {pendingRequest.pickup?.address || "Pickup location"}
                </Text>
              </View>
            </View>

            <View style={styles.routeLine}>
              <View style={styles.dropoffDot} />
              <View style={styles.routeTextContainer}>
                <Text style={styles.routeLabel}>DESTINATION</Text>
                <Text style={styles.routeAddress}>
                  {pendingRequest.dropoff?.address || "Destination"}
                </Text>
              </View>
            </View>

            <View style={styles.requestFooter}>
              <View>
                <Text style={styles.routeLabel}>ESTIMATED FARE</Text>
                <Text style={styles.requestFare}>
                  {formatMoney(pendingRequest.fare)}
                </Text>
              </View>

              <View style={styles.requestButton}>
                <Text style={styles.requestButtonText}>
                  View request
                </Text>
                <MaterialCommunityIcons
                  name="arrow-right"
                  size={17}
                  color={WHITE}
                />
              </View>
            </View>
          </TouchableOpacity>
        ) : (
          <View style={styles.emptyRequest}>
            <View style={styles.emptyIcon}>
              <MaterialCommunityIcons
                name="car-search"
                size={30}
                color={MUTED}
              />
            </View>

            <Text style={styles.emptyTitle}>No new ride requests</Text>

            <Text style={styles.emptyDescription}>
              {isOnline
                ? "Stay online. New ride requests will appear here."
                : "Go online to become available for ride requests."}
            </Text>
          </View>
        )}

        {/* ACTIVE TRIPS */}

        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Upcoming & active trips</Text>
            <Text style={styles.sectionSubtitle}>
              Manage your current bookings
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => navigateTo("DriverMyRides")}
          >
            <Text style={styles.viewAll}>See all</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.activeTripsCard}>
          {upcoming.length === 0 ? (
            <View style={styles.emptyTrips}>
              <MaterialCommunityIcons
                name="map-marker-path"
                size={34}
                color="#94A3B8"
              />

              <Text style={styles.emptyTitle}>No active trips</Text>

              <Text style={styles.emptyDescription}>
                Your accepted and upcoming rides will appear here.
              </Text>
            </View>
          ) : (
            upcoming.slice(0, 3).map((ride) => (
              <TouchableOpacity
                key={String(getRideId(ride))}
                style={styles.tripItem}
                onPress={() =>
                  navigateTo("DriverTrip", {
                    rideId: getRideId(ride),
                  })
                }
                activeOpacity={0.75}
              >
                <View style={styles.tripIcon}>
                  <MaterialCommunityIcons
                    name="car-side"
                    size={23}
                    color={GREEN}
                  />
                </View>

                <View style={styles.tripInformation}>
                  <Text style={styles.tripRoute} numberOfLines={2}>
                    {ride.pickup?.address || "Pickup"} →{" "}
                    {ride.dropoff?.address || "Destination"}
                  </Text>

                  <Text style={styles.tripStatus}>
                    {String(ride.status || "").replace(/_/g, " ")}
                  </Text>
                </View>

                <View style={styles.tripRight}>
                  <Text style={styles.tripFare}>
                    {formatMoney(ride.fare)}
                  </Text>

                  <MaterialCommunityIcons
                    name="chevron-right"
                    size={20}
                    color={MUTED}
                  />
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* DRIVER TOOLS */}

        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Driver tools</Text>
            <Text style={styles.sectionSubtitle}>
              Everything you need in one place
            </Text>
          </View>
        </View>

        <View style={styles.toolsCard}>
          <ToolItem
            title="Ride requests"
            description="View and respond to new bookings"
            icon="bell-outline"
            onPress={() => navigateTo("DriverRideRequests")}
          />

          <ToolItem
            title="Trip management"
            description="Manage pickup and active trips"
            icon="map-marker-path"
            onPress={() => navigateTo("DriverTrip")}
          />

          <ToolItem
            title="Availability"
            description="Manage your driving schedule"
            icon="calendar-clock"
            onPress={() => navigateTo("DriverAvailability")}
          />

          <ToolItem
            title="My rides"
            description="View your ride history"
            icon="history"
            onPress={() => navigateTo("DriverMyRides")}
          />

          <ToolItem
            title="Earnings & withdrawals"
            description="Manage your income and payments"
            icon="cash-outline"
            onPress={() => navigateTo("DriverEarnings")}
          />

          <ToolItem
            title="Performance"
            description="Review your driving statistics"
            icon="chart-box-outline"
            onPress={() => navigateTo("DriverPerformance")}
          />

          <ToolItem
            title="Profile & documents"
            description="Manage your driver information"
            icon="account-circle-outline"
            onPress={() => navigateTo("DriverProfile")}
          />
        </View>

        {/* FOOTER */}

        <View style={styles.footer}>
          <Image
            source={require("../../../assets/direct_ride.png")}
            style={styles.footerLogo}
            resizeMode="contain"
          />

          <Text style={styles.footerBrand}>DIRECT RIDE</Text>
          <Text style={styles.footerText}>
            Your journey. Your earnings. Your freedom.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ======================================================
// STYLES
// ======================================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },

  loadingContainer: {
    flex: 1,
    backgroundColor: WHITE,
    alignItems: "center",
    justifyContent: "center",
  },

  loadingLogo: {
    width: 90,
    height: 90,
    marginBottom: 24,
  },

  loadingText: {
    marginTop: 14,
    fontSize: 13,
    color: MUTED,
  },

  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 35,
  },

  welcomeSection: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 18,
  },

  greeting: {
    fontSize: 14,
    color: MUTED,
    fontWeight: "500",
  },

  driverName: {
    fontSize: 26,
    fontWeight: "900",
    color: NAVY,
    marginTop: 2,
  },

  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 7,
    gap: 4,
  },

  locationText: {
    flex: 1,
    fontSize: 11,
    color: MUTED,
    fontWeight: "600",
  },

  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 20,
    gap: 6,
  },

  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 5,
  },

  statusText: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.5,
  },

  verificationBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFF7ED",
    borderWidth: 1,
    borderColor: "#FED7AA",
    padding: 13,
    borderRadius: 16,
    marginBottom: 16,
    gap: 10,
  },

  verificationIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#FFEDD5",
    alignItems: "center",
    justifyContent: "center",
  },

  verificationTitle: {
    color: "#9A3412",
    fontSize: 13,
    fontWeight: "900",
  },

  verificationDescription: {
    color: "#9A3412",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },

  availabilityCard: {
    backgroundColor: NAVY,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
    elevation: 4,
    shadowColor: NAVY,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },

  availabilityHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  sectionEyebrow: {
    fontSize: 9,
    fontWeight: "900",
    color: "#86EFAC",
    letterSpacing: 1.5,
  },

  availabilityTitle: {
    color: WHITE,
    fontSize: 22,
    fontWeight: "900",
    marginTop: 5,
  },

  availabilityDescription: {
    color: "#CBD5E1",
    fontSize: 11,
    marginTop: 5,
    maxWidth: 235,
    lineHeight: 16,
  },

  availabilitySwitch: {
    width: 48,
    alignItems: "center",
  },

  availabilityDivider: {
    height: 1,
    backgroundColor: "#334155",
    marginVertical: 17,
  },

  categoryHeading: {
    color: WHITE,
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 10,
  },

  categoryList: {
    flexDirection: "row",
    gap: 6,
  },

  categoryChip: {
    flex: 1,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 7,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },

  categoryChipActive: {
    backgroundColor: GREEN,
    borderColor: GREEN,
  },

  categoryText: {
    fontSize: 10,
    color: NAVY,
    fontWeight: "800",
  },

  categoryTextActive: {
    color: WHITE,
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 3,
    marginBottom: 8,
  },

  sectionTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: NAVY,
  },

  sectionSubtitle: {
    color: MUTED,
    fontSize: 10,
    marginTop: 2,
  },

  mapAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    padding: 8,
  },

  mapActionText: {
    color: GREEN,
    fontSize: 11,
    fontWeight: "800",
  },

  mapContainer: {
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: WHITE,
    marginBottom: 22,
    borderWidth: 1,
    borderColor: BORDER,
  },

  viewAll: {
    color: GREEN,
    fontSize: 11,
    fontWeight: "900",
  },

  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 14,
  },

  statCard: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: WHITE,
    borderRadius: 6,
    padding: 7,
    borderWidth: 1,
    borderColor: BORDER,
    minHeight: 78,
    alignItems: "center",
    justifyContent: "center",
  },

  statTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
    gap: 6,
  },

  statIcon: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },

  statTitle: {
    fontSize: 8,
    color: MUTED,
    fontWeight: "700",
    textAlign: "center",
  },

  statValue: {
    fontSize: 13,
    color: NAVY,
    fontWeight: "900",
    marginTop: 2,
    textAlign: "center",
  },

  statSubtitle: {
    fontSize: 7,
    color: MUTED,
    marginTop: 1,
    textAlign: "center",
  },

  performanceCard: {
    flexDirection: "row",
    backgroundColor: WHITE,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BORDER,
    paddingVertical: 10,
    marginBottom: 12,
  },

  performanceItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  performanceIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: LIGHT_GREEN,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 5,
  },

  performanceValue: {
    fontSize: 18,
    fontWeight: "900",
    color: NAVY,
  },

  performanceLabel: {
    fontSize: 9,
    color: MUTED,
    marginTop: 3,
    textAlign: "center",
  },

  performanceDivider: {
    width: 1,
    backgroundColor: BORDER,
    marginVertical: 4,
  },

  requestCard: {
    backgroundColor: WHITE,
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: "#FDE68A",
    marginBottom: 12,
  },

  requestHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
    gap: 8,
  },

  requestIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#FEF3C7",
    alignItems: "center",
    justifyContent: "center",
  },

  requestTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: NAVY,
  },

  requestSubtitle: {
    fontSize: 10,
    color: MUTED,
    marginTop: 2,
  },

  newBadge: {
    backgroundColor: "#FEF3C7",
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },

  newBadgeText: {
    fontSize: 8,
    fontWeight: "900",
    color: "#B45309",
  },

  routeLine: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 10,
    gap: 10,
  },

  pickupDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: GREEN,
    marginTop: 4,
  },

  dropoffDot: {
    width: 10,
    height: 10,
    borderRadius: 2,
    backgroundColor: "#EF4444",
    marginTop: 4,
  },

  routeTextContainer: {
    flex: 1,
  },

  routeLabel: {
    color: MUTED,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.8,
  },

  routeAddress: {
    fontSize: 11,
    color: NAVY,
    fontWeight: "700",
    marginTop: 3,
  },

  requestFooter: {
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  requestFare: {
    fontSize: 15,
    color: GREEN,
    fontWeight: "900",
    marginTop: 3,
  },

  requestButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: GREEN,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 6,
  },

  requestButtonText: {
    fontSize: 10,
    fontWeight: "900",
    color: WHITE,
  },

  emptyRequest: {
    backgroundColor: WHITE,
    alignItems: "center",
    padding: 15,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 12,
  },

  emptyIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },

  emptyTitle: {
    fontSize: 12,
    fontWeight: "900",
    color: NAVY,
    textAlign: "center",
  },

  emptyDescription: {
    fontSize: 10,
    color: MUTED,
    textAlign: "center",
    lineHeight: 16,
    marginTop: 4,
  },

  activeTripsCard: {
    backgroundColor: WHITE,
    borderRadius: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 12,
  },

  emptyTrips: {
    alignItems: "center",
    paddingVertical: 16,
  },

  tripItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    gap: 8,
  },

  tripIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: LIGHT_GREEN,
    alignItems: "center",
    justifyContent: "center",
  },

  tripInformation: {
    flex: 1,
  },

  tripRoute: {
    fontSize: 11,
    fontWeight: "800",
    color: NAVY,
    lineHeight: 16,
  },

  tripStatus: {
    fontSize: 9,
    color: GREEN,
    fontWeight: "800",
    marginTop: 4,
    textTransform: "capitalize",
  },

  tripRight: {
    alignItems: "flex-end",
    gap: 4,
  },

  tripFare: {
    fontSize: 10,
    fontWeight: "900",
    color: NAVY,
  },

  toolsCard: {
    backgroundColor: WHITE,
    borderRadius: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: BORDER,
  },

  toolItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    gap: 10,
  },

  toolIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: LIGHT_GREEN,
    alignItems: "center",
    justifyContent: "center",
  },

  toolContent: {
    flex: 1,
  },

  toolTitle: {
    color: NAVY,
    fontSize: 11,
    fontWeight: "900",
  },

  toolDescription: {
    color: MUTED,
    fontSize: 9,
    marginTop: 3,
  },

  footer: {
    alignItems: "center",
    paddingVertical: 28,
  },

  footerLogo: {
    width: 42,
    height: 42,
    marginBottom: 7,
  },

  footerBrand: {
    fontSize: 13,
    color: NAVY,
    fontWeight: "900",
    letterSpacing: 1.2,
  },

  footerText: {
    fontSize: 10,
    color: MUTED,
    marginTop: 5,
  },
});
