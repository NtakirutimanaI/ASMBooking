import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Animated, TextInput, ScrollView, Image, Alert, Dimensions, Keyboard, SafeAreaView, PanResponder, ActivityIndicator } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../components/LanguageContext";
import { LanguageSelector } from "../../components/LanguageSelector";
import { MapPanel } from "../../components/MapPanel";
import { getMyRides, getNearbyDrivers } from "../../services/api";
import { reverseGeocode } from "../../services/maps";
import * as Location from "expo-location";

const { height: SCREEN_HEIGHT, width: SCREEN_WIDTH } = Dimensions.get("window");
const BOTTOM_SHEET_MAX_HEIGHT = SCREEN_HEIGHT * 0.92;
const BOTTOM_SHEET_MIN_HEIGHT = 160;
const BOTTOM_SHEET_PEEK_HEIGHT = 160;

const VEHICLES = [
  { key: "4seats", name: "Ride 4Seats", desc: "Standard sedan · 4 seats", icon: "car", seats: 4, multiplier: 1.0, eta: "2 min" },
  { key: "luxury", name: "Luxury/SUV", desc: "Premium comfort · 4 seats", icon: "car-sports", seats: 4, multiplier: 1.8, eta: "4 min" },
  { key: "electric", name: "Electric", desc: "Eco-friendly · 4 seats", icon: "leaf", seats: 4, multiplier: 1.2, eta: "3 min" },
  { key: "7seats", name: "7 Seats", desc: "Family/group · 7 seats", icon: "bus", seats: 7, multiplier: 1.5, eta: "5 min" },
  { key: "12seats", name: "12 Seats", desc: "Large group · 12 seats", icon: "bus-double-decker", seats: 12, multiplier: 2.0, eta: "7 min" },
  { key: "moto", name: "Moto Taxi", desc: "Fast & cheap · 1 seat", icon: "motorbike", seats: 1, multiplier: 0.6, eta: "1 min" },
  { key: "women", name: "Women Plus", desc: "Women drivers · 4 seats", icon: "account-women", seats: 4, multiplier: 1.1, eta: "3 min" },
  { key: "tourist", name: "The Tourist", desc: "Tourist service · 4 seats", icon: "camera", seats: 4, multiplier: 1.4, eta: "4 min" },
];

const SAVED_PLACES = [
  { key: "home", label: "Home", address: "KG 11 Ave, Kigali", icon: "home-outline" },
  { key: "work", label: "Work", address: "KN 3 Rd, Kigali", icon: "briefcase-outline" },
  { key: "airport", label: "Airport", address: "Kigali International Airport", icon: "airport" },
];

const RECENT_DESTINATIONS = [
  { address: "Kigali Heights, Kigali", time: "Today 08:30" },
  { address: "Kimironko Market, Kigali", time: "Yesterday 14:20" },
  { address: "Convention Centre, Kigali", time: "Dec 15 10:00" },
];

const PROMOS = [
  { title: "20% off first ride", code: "WELCOME20", expires: "Valid until Dec 31" },
  { title: "Airport special", code: "FLY10", expires: "Valid until Jan 15" },
];

const PAYMENT_METHODS = [
  { key: "cash", label: "Cash", icon: "cash" },
  { key: "mtn", label: "MTN MoMo", icon: "cellphone" },
  { key: "airtel", label: "Airtel Money", icon: "cellphone" },
  { key: "wallet", label: "In-App Wallet", icon: "wallet" },
  { key: "voucher", label: "Discount Voucher", icon: "ticket-percent" },
];

const FILTERS = [
  { key: "recommended", label: "recommended", icon: "star" },
  { key: "faster", label: "faster", icon: "lightning-bolt" },
  { key: "cheaper", label: "cheaper", icon: "cash" },
];

function PanResponderGesture({ ...panResponder }) {
  const handlers = PanResponder.create(panResponder).panHandlers;
  return <View style={styles.dragHandle} {...handlers} />;
}

export function ClientHomeScreen() {
  const navigation = useNavigation();
  const { user } = useAuth();
  const { t } = useLanguage();
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pickup, setPickup] = useState({ address: "Detecting current location...", detectedAddress: "", latitude: -1.9441, longitude: 30.0619, province: "", district: "", village: "" });
  const [pickupEditing, setPickupEditing] = useState(false);
  const [destination, setDestination] = useState({ address: "", latitude: null, longitude: null });
  const [selectedVehicle, setSelectedVehicle] = useState("4seats");
  const [filter, setFilter] = useState("recommended");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [allVehicles, setAllVehicles] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [passengers, setPassengers] = useState(1);
  const [destFocused, setDestFocused] = useState(false);
  const [showSavedPlaces, setShowSavedPlaces] = useState(false);
  const [showRecentDestinations, setShowRecentDestinations] = useState(false);
  const [showNearbyDrivers, setShowNearbyDrivers] = useState(true);
  const [showPromos, setShowPromos] = useState(false);
  const [showCategories, setShowCategories] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [isBooking, setIsBooking] = useState(false);
  const [activeRide, setActiveRide] = useState(null);
  const [walletBalance, setWalletBalance] = useState(0);
  const [nearbyDrivers, setNearbyDrivers] = useState([]);
  const [nearbyDriversLoading, setNearbyDriversLoading] = useState(false);
  const [nearbyDriversError, setNearbyDriversError] = useState("");
  const panRef = useRef(new Animated.Value(0)).current;
  const headerSlideRef = useRef(new Animated.Value(0)).current;
  const sheetRef = useRef(null);
  const scrollRef = useRef(null);

  useEffect(() => {
    detectLocation();
  }, []);

  const openDrawer = () => {
    if (typeof navigation.openDrawer === "function") {
      navigation.openDrawer();
    } else {
      navigation.dispatch?.({ type: "OPEN_DRAWER" });
    }
  };

  const navigateToTab = (tabName) => {
    navigation.navigate(tabName);
  };

  const navigateToStackScreen = (screenName, params) => {
    const drawerNav = navigation.getParent();
    const stackNav = drawerNav?.getParent();
    stackNav?.navigate(screenName, params);
  };

  const load = useCallback(async () => {
    try {
      const res = await getMyRides();
      setRides((res.data || []).slice(0, 3));
    } catch {
      setRides([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const vehicle = useMemo(() => VEHICLES.find((v) => v.key === selectedVehicle) || VEHICLES[0], [selectedVehicle]);
  const baseFare = 2300;
  const distanceKm = 8.5;
  const durationMin = 18;
  const estimatedFare = Math.round(baseFare * distanceKm * vehicle.multiplier);
  const estimatedTime = Math.round(durationMin * vehicle.multiplier);

  const snapSheet = (to, slideHeader = false) => {
    Animated.timing(panRef, { toValue: to, duration: 300, useNativeDriver: false }).start();
    if (slideHeader) {
      Animated.timing(headerSlideRef, { toValue: 1, duration: 250, useNativeDriver: false }).start();
    } else if (to === BOTTOM_SHEET_MIN_HEIGHT || to === BOTTOM_SHEET_PEEK_HEIGHT) {
      Animated.timing(headerSlideRef, { toValue: 0, duration: 250, useNativeDriver: false }).start();
    }
  };

  const dragPanResponder = {
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { panRef.setOffset(panRef.__getValue()); panRef.setValue(0); },
    onPanResponderMove: Animated.event([null, { dy: panRef }], { useNativeDriver: false }),
    onPanResponderRelease: (e) => {
      const velocity = e.nativeEvent.velocityY;
      const currentHeight = panRef.__getValue() + panRef._offset;
      panRef.flattenOffset();
      const target = velocity < -0.5 ? BOTTOM_SHEET_MAX_HEIGHT : velocity > 0.5 ? BOTTOM_SHEET_MIN_HEIGHT : currentHeight > (BOTTOM_SHEET_MAX_HEIGHT + BOTTOM_SHEET_MIN_HEIGHT) / 2 ? BOTTOM_SHEET_MAX_HEIGHT : BOTTOM_SHEET_MIN_HEIGHT;
      snapSheet(target);
    },
  };

  const openBottomSheet = () => { snapSheet(BOTTOM_SHEET_MAX_HEIGHT); };
  const closeBottomSheet = () => { snapSheet(BOTTOM_SHEET_MIN_HEIGHT); };
  const peekBottomSheet = () => { snapSheet(BOTTOM_SHEET_PEEK_HEIGHT); };

  const detectLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") { Alert.alert("Location", "Please allow location access to center the map."); return; }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const latitude = pos.coords.latitude;
      const longitude = pos.coords.longitude;
      const geo = await reverseGeocode(latitude, longitude);
      const name = geo?.address || "Current location";
      setPickup((prev) => ({
        ...prev,
        address: name,
        detectedAddress: name,
        latitude,
        longitude,
        province: geo?.province || "",
        district: geo?.district || "",
        village: geo?.village || "",
      }));
      snapSheet(BOTTOM_SHEET_PEEK_HEIGHT);
      await fetchNearbyDrivers(latitude, longitude);
    } catch (e) {
      Alert.alert("Location", "Could not get current location. Enable GPS on your device.");
    }
  };

  const fetchNearbyDrivers = async (lat, lng) => {
    setNearbyDriversLoading(true);
    setNearbyDriversError("");
    try {
      const res = await getNearbyDrivers(lat, lng, 3);
      const data = res.data || [];
      setNearbyDrivers(data.map((d) => ({
        id: d._id,
        name: d.name,
        vehicle: d.vehicleType || "Car",
        plate: d.plateNumber || "N/A",
        distance: `${d.distance} km`,
        eta: `${Math.max(1, Math.round(d.distance * 3))} min`,
        type: d.vehicleType || "4seats",
        rating: d.rating || 0,
        phone: d.phone,
        isOnline: d.isOnline,
      })));
    } catch (e) {
      setNearbyDriversError(e.message || "Failed to load nearby drivers");
      setNearbyDrivers([]);
    } finally {
      setNearbyDriversLoading(false);
    }
  };

  const handlePickupAddressChange = async (text) => {
    setPickup((prev) => ({ ...prev, address: text }));
    if (text.length > 2) {
      try {
        const geo = await reverseGeocode(pickup.latitude, pickup.longitude);
        if (geo?.address && geo.address !== text) {
          setPickup((prev) => ({
            ...prev,
            detectedAddress: geo.address,
            province: geo?.province || "",
            district: geo?.district || "",
            village: geo?.village || "",
          }));
        }
      } catch (e) {
        // Ignore reverse geocode errors for manual input
      }
    }
  };

  const handlePickupEditEnd = () => {
    setPickupEditing(false);
    snapSheet(BOTTOM_SHEET_PEEK_HEIGHT);
  };

  const scrollToDrivers = () => {
    snapSheet(BOTTOM_SHEET_MAX_HEIGHT, true);
    setTimeout(() => {
      scrollRef.current?.scrollToOffset({ offset: 0, animated: true });
      setShowNearbyDrivers(true);
      setShowCategories(false);
      setShowPayment(false);
      setShowSavedPlaces(false);
      setShowRecentDestinations(false);
      setShowPromos(false);
    }, 350);
  };

  const handleBook = () => {
    if (!destination.address) { Alert.alert("Set destination", "Please enter a destination to continue."); return; }
    setIsBooking(true);
    setTimeout(() => {
      const driver = nearbyDrivers.find((d) => d.type === selectedVehicle) || nearbyDrivers[0];
      setActiveRide({
        id: Date.now().toString(),
        pickup: pickup.address,
        destination: destination.address,
        category: selectedVehicle,
        fare: estimatedFare,
        distance: distanceKm,
        duration: estimatedTime,
        driver,
        status: "assigned",
        startTime: new Date().toISOString(),
      });
      setIsBooking(false);
      Alert.alert("Ride Booked", `Driver ${driver.name} assigned. Tracking started.`);
    }, 1500);
  };

  const handleSavedPlacePress = (place) => { setDestination({ address: place.address, latitude: 0, longitude: 0 }); setDestFocused(false); Keyboard.dismiss(); openBottomSheet(); };
  const handleRecentDestinationPress = (dest) => { setDestination({ address: dest.address, latitude: 0, longitude: 0 }); setDestFocused(false); Keyboard.dismiss(); openBottomSheet(); };

  const toggleSection = useCallback((section, expand) => {
    switch (section) {
      case 'saved': setShowSavedPlaces(expand); break;
      case 'recent': setShowRecentDestinations(expand); break;
      case 'drivers': setShowNearbyDrivers(expand); break;
      case 'promos': setShowPromos(expand); break;
      case 'categories': setShowCategories(expand); break;
      case 'payment': setShowPayment(expand); break;
    }
    if (expand) openBottomSheet();
  }, [openBottomSheet]);

  const cancelRide = () => { Alert.alert("Cancel Ride", "Are you sure?", [{ text: "No", style: "cancel" }, { text: "Yes", onPress: () => setActiveRide(null) }]); };
  const callDriver = () => { Alert.alert("Call Driver", "Calling " + (activeRide?.driver?.name || "driver") + "..."); };
  const messageDriver = () => { navigateToStackScreen("ClientChat", { rideId: activeRide?.id }); };
  const shareTrip = () => { Alert.alert("Share Trip", "Sharing trip details..."); };
  const reportEmergency = () => { Alert.alert("Emergency", "Emergency services contacted. Help is on the way."); };
  const rateDriver = () => { Alert.alert("Rate Driver", "Rate your driver 1-5 stars"); };
  const contactSupport = () => { navigateToStackScreen("ClientSafety"); };
  const applyPromo = () => { if (!promoCode.trim()) { Alert.alert("Promo code", "Please enter a promo code."); return; } Alert.alert("Promo code", "Connect your promo validation API to apply this code."); };

  const renderVehicleRow = (item) => {
    const active = selectedVehicle === item.key;
    const fare = Math.round(baseFare * distanceKm * item.multiplier);
    const eta = Math.round(durationMin * item.multiplier);
    return (
      <TouchableOpacity
        key={item.key}
        activeOpacity={0.85}
        onPress={() => { setSelectedVehicle(item.key); if (!allVehicles) setAllVehicles(false); }}
        style={[styles.vehicleRow, active && styles.vehicleRowSelected]}
      >
        <View style={styles.vehicleIconWrap}>
          <MaterialCommunityIcons name={item.icon} size={37} color={active ? Colors.white : Colors.primary} />
        </View>
        <View style={styles.vehicleDetails}>
          <View style={styles.vehicleTitleRow}>
            <Text style={[styles.vehicleName, active && styles.vehicleNameActive]}>{item.name}</Text>
            {active && <View style={styles.selectedTag}><Text style={styles.selectedTagText}>SELECTED</Text></View>}
          </View>
          <Text style={[styles.vehicleDescription, active && styles.vehicleDescriptionActive]}>{item.desc}</Text>
          <View style={styles.vehicleMeta}>
            <Text style={[styles.metaText, active && styles.metaTextActive]}>{eta}</Text>
            <Text style={[styles.metaDot, active && styles.metaDotActive]}>·</Text>
            <MaterialCommunityIcons name="account-multiple-outline" size={12} color={active ? Colors.white : Colors.textSecondary} />
            <Text style={[styles.metaText, active && styles.metaTextActive]}>{item.seats} Seats</Text>
          </View>
        </View>
        <View style={styles.priceWrap}>
          <Text style={[styles.price, active && styles.priceActive]}>{fare.toLocaleString()}</Text>
          <Text style={[styles.currency, active && styles.currencyActive]}>RWF</Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderDriverCard = (driver) => (
    <TouchableOpacity key={driver.id} style={styles.driverCard} onPress={() => { setSelectedVehicle(driver.type); scrollToDrivers(); }}>
      <View style={styles.driverAvatar}>
        <MaterialCommunityIcons name={driver.type === "moto" ? "motorbike" : driver.type === "12seats" ? "bus-double-decker" : "car"} size={22} color={Colors.white} />
      </View>
      <Text style={styles.driverName}>{driver.name}</Text>
      <Text style={styles.driverVehicle}>{driver.vehicle} · {driver.plate}</Text>
      <View style={styles.driverMeta}>
        <Text style={styles.driverDistance}>★ {driver.rating} · {driver.distance}</Text>
        <Text style={styles.driverEta}>{driver.eta}</Text>
      </View>
    </TouchableOpacity>
  );

  if (activeRide) {
    return (
      <SafeAreaView style={styles.activeContainer} edges={["top", "bottom"]}>
        <StatusBar style="light" backgroundColor="transparent" translucent />
        <View style={styles.activeMapContainer}>
          <MapPanel pickup={pickup.latitude ? { address: pickup.address, latitude: pickup.latitude, longitude: pickup.longitude } : null} dropoff={destination.latitude ? { address: destination.address, latitude: destination.latitude, longitude: destination.longitude } : null} nearbyDrivers={nearbyDrivers} style={StyleSheet.absoluteFill} />
        <View style={styles.activeTopBar}>
          <TouchableOpacity style={styles.activeMenuBtn} onPress={openDrawer}><MaterialCommunityIcons name="menu" size={26} color={Colors.white} /></TouchableOpacity>
          <View style={styles.activeRideInfo}>
            <Text style={styles.activeRideStatus}>{activeRide.status}</Text>
            <Text style={styles.activeRideRoute}>{activeRide.pickup} → {activeRide.destination}</Text>
          </View>
          <TouchableOpacity style={styles.activeCancelBtn} onPress={cancelRide}><Text style={styles.activeCancelText}>Cancel</Text></TouchableOpacity>
        </View>
        <View style={styles.driverTrackingCard}>
          <View style={styles.driverHeader}>
            <View style={styles.driverPhoto}><MaterialCommunityIcons name="account" size={30} color={Colors.white} /></View>
              <View style={styles.driverInfo}>
                <Text style={styles.driverInfoName}>{activeRide.driver.name}</Text>
                <Text style={styles.driverInfoVehicle}>{activeRide.driver.vehicle} · {activeRide.driver.plate}</Text>
              </View>
              <View style={styles.driverActions}>
                <TouchableOpacity style={styles.actionIconBtn} onPress={callDriver}><MaterialCommunityIcons name="phone" size={22} color={Colors.primary} /></TouchableOpacity>
                <TouchableOpacity style={styles.actionIconBtn} onPress={messageDriver}><MaterialCommunityIcons name="message" size={22} color={Colors.primary} /></TouchableOpacity>
                <TouchableOpacity style={styles.actionIconBtn} onPress={shareTrip}><MaterialCommunityIcons name="share-variant" size={22} color={Colors.primary} /></TouchableOpacity>
              </View>
            </View>
            <View style={styles.trackingInfo}>
              <View style={styles.trackingRow}><MaterialCommunityIcons name="map-marker-distance" size={18} color={Colors.primary} /><Text style={styles.trackingText}>Driver is {activeRide.driver.distance} away</Text></View>
              <View style={styles.trackingRow}><MaterialCommunityIcons name="clock-outline" size={18} color={Colors.accentDark} /><Text style={styles.trackingText}>Arrives in {activeRide.driver.eta}</Text></View>
              <View style={styles.trackingRow}><MaterialCommunityIcons name="map-marker-path" size={18} color={Colors.textSecondary} /><Text style={styles.trackingText}>Route: {distanceKm} km · {estimatedTime} min</Text></View>
            </View>
            <View style={styles.journeyActions}>
              <TouchableOpacity style={styles.journeyBtn} onPress={reportEmergency}><MaterialCommunityIcons name="alert-circle-outline" size={20} color={Colors.danger} /><Text>Emergency</Text></TouchableOpacity>
              <TouchableOpacity style={styles.journeyBtn} onPress={contactSupport}><MaterialCommunityIcons name="headset" size={20} color={Colors.primary} /><Text>Support</Text></TouchableOpacity>
              <TouchableOpacity style={styles.journeyBtn} onPress={shareTrip}><MaterialCommunityIcons name="share-variant" size={20} color={Colors.textSecondary} /><Text>Share</Text></TouchableOpacity>
              <TouchableOpacity style={styles.journeyBtn} onPress={rateDriver}><MaterialCommunityIcons name="star" size={20} color={Colors.accentDark} /><Text>Rate</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <StatusBar style="light" backgroundColor="transparent" translucent />

      <Animated.View style={[
        styles.bottomSheetWrapper,
        { transform: [{ translateY: panRef.interpolate({ inputRange: [BOTTOM_SHEET_MIN_HEIGHT, BOTTOM_SHEET_PEEK_HEIGHT, BOTTOM_SHEET_MAX_HEIGHT], outputRange: [SCREEN_HEIGHT - BOTTOM_SHEET_MIN_HEIGHT, SCREEN_HEIGHT - BOTTOM_SHEET_PEEK_HEIGHT, SCREEN_HEIGHT - BOTTOM_SHEET_MAX_HEIGHT] }) }] },
      ]}>
          <View style={styles.bottomSheet}>
            <PanResponderGesture {...dragPanResponder} />
            <View style={styles.sheetHandle} />

            {/* Fixed header - always visible pickup/destination */}
            <View style={styles.fixedHeader}>
              <View style={styles.headingRow}>
                <Text style={styles.sheetTitle}>{t("bookRide")}</Text>
              <TouchableOpacity style={styles.allRides} onPress={() => { if (allVehicles) { setAllVehicles(false); snapSheet(BOTTOM_SHEET_PEEK_HEIGHT); } else { setAllVehicles(true); snapSheet(BOTTOM_SHEET_MAX_HEIGHT); } }}>
                <Text style={styles.allRidesText}>{allVehicles ? t("close") : t("allRides")}</Text>
                <MaterialCommunityIcons name={allVehicles ? "chevron-up" : "chevron-right"} size={16} color={Colors.primary} />
              </TouchableOpacity>
              </View>

              <View style={styles.destInputWrap}>
                {pickupEditing ? (
                  <View style={styles.pickupEditContainer}>
                    <MaterialCommunityIcons name="map-marker-radius" size={18} color={Colors.primary} />
                    <TextInput
                      style={styles.pickupEditInput}
                      placeholder={t("exactPickup")}
                      value={pickup.address}
                      onChangeText={handlePickupAddressChange}
                      onBlur={handlePickupEditEnd}
                      autoCapitalize="words"
                      autoCompleteType="off"
                    />
                    <TouchableOpacity style={styles.miniBtn} onPress={handlePickupEditEnd} accessibilityLabel={t("save")}><MaterialCommunityIcons name="check" size={16} color={Colors.primary} /></TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.pickupDisplay}>
                    <MaterialCommunityIcons name="map-marker-radius" size={18} color={Colors.primary} />
                    <Text style={styles.pickupDisplayText} numberOfLines={1}>{pickup.address}</Text>
                    <TouchableOpacity style={styles.miniBtn} onPress={() => setPickupEditing(true)} accessibilityLabel={t("edit")}><MaterialCommunityIcons name="pencil" size={16} color={Colors.textSecondary} /></TouchableOpacity>
                  </View>
                )}
                <View style={styles.destInputContainer}><MaterialCommunityIcons name="map-marker" size={18} color={Colors.primaryDark} /><TextInput style={styles.destInput} placeholder={t("whereTo")} value={destination.address} onChangeText={(text) => setDestination((prev) => ({ ...prev, address: text }))} onFocus={() => { setDestFocused(true); openBottomSheet(); }} onBlur={() => setDestFocused(false)} autoCompleteType="off" autoCapitalize="words" /></View>
              </View>

              <View style={styles.filterRow}>
                {FILTERS.map((item) => {
                  const active = filter === item.key;
                  return (
                    <TouchableOpacity
                      key={item.key}
                      onPress={() => setFilter(item.key)}
                      style={[styles.filterChip, active && styles.filterChipActive]}
                    >
                      <MaterialCommunityIcons name={item.icon} size={13} color={active ? Colors.white : Colors.textSecondary} />
                      <Text style={[styles.filterLabel, active && styles.filterLabelActive]}>{t(item.label)}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <ScrollView ref={scrollRef} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {showSavedPlaces && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{t("savedPlaces")}</Text>
                  <TouchableOpacity onPress={() => setShowSavedPlaces(false)} style={styles.collapseBtn}>
                    <MaterialCommunityIcons name="chevron-up" size={16} color={Colors.textSecondary} />
                  </TouchableOpacity>
                </View>
                <View style={styles.savedPlacesGrid}>
                  {SAVED_PLACES.map((place) => (
                    <TouchableOpacity key={place.key} style={styles.savedPlaceCard} onPress={() => handleSavedPlacePress(place)}>
                      <MaterialCommunityIcons name={place.icon} size={20} color={Colors.primary} style={styles.savedPlaceIcon} />
                      <View style={styles.savedPlaceInfo}>
                        <Text style={styles.savedPlaceLabel}>{place.label}</Text>
                        <Text style={styles.savedPlaceAddress} numberOfLines={1}>{place.address}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
            {!showSavedPlaces && (
              <TouchableOpacity style={styles.collapsedSection} onPress={() => setShowSavedPlaces(true)}>
                <MaterialCommunityIcons name="chevron-down" size={16} color={Colors.textSecondary} />
                <Text style={styles.collapsedSectionText}>{t("savedPlaces")}</Text>
              </TouchableOpacity>
            )}

            {showRecentDestinations && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{t("recentDestinations")}</Text>
                  <TouchableOpacity onPress={() => setShowRecentDestinations(false)} style={styles.collapseBtn}>
                    <MaterialCommunityIcons name="chevron-up" size={16} color={Colors.textSecondary} />
                  </TouchableOpacity>
                </View>
                {RECENT_DESTINATIONS.map((dest, i) => (
                  <TouchableOpacity key={i} style={styles.recentDestCard} onPress={() => handleRecentDestinationPress(dest)}>
                    <MaterialCommunityIcons name="history" size={16} color={Colors.textSecondary} style={styles.recentIcon} />
                    <View style={styles.recentInfo}>
                      <Text style={styles.recentAddress} numberOfLines={1}>{dest.address}</Text>
                      <Text style={styles.recentTime}>{dest.time}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            {!showRecentDestinations && (
              <TouchableOpacity style={styles.collapsedSection} onPress={() => setShowRecentDestinations(true)}>
                <MaterialCommunityIcons name="chevron-down" size={16} color={Colors.textSecondary} />
                <Text style={styles.collapsedSectionText}>{t("recentDestinations")}</Text>
              </TouchableOpacity>
            )}

            {showNearbyDrivers && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{t("nearbyDrivers")} within 3 km</Text>
                  {nearbyDriversLoading ? (
                    <View style={styles.loadingInline}><ActivityIndicator size="small" color={Colors.primary} style={{ marginRight: 6 }} /><Text style={styles.sectionCount}>Loading...</Text></View>
                  ) : nearbyDriversError ? (
                    <Text style={styles.sectionCount}>{nearbyDriversError}</Text>
                  ) : (
                    <Text style={styles.sectionCount}>{nearbyDrivers.length} available</Text>
                  )}
                  <TouchableOpacity onPress={() => { setShowNearbyDrivers(false); snapSheet(BOTTOM_SHEET_MIN_HEIGHT); }} style={styles.collapseBtn}>
                      <MaterialCommunityIcons name="chevron-up" size={16} color={Colors.textSecondary} />
                    </TouchableOpacity>
                </View>
                {nearbyDriversLoading ? (
                  <View style={styles.driversLoadingContainer}>
                    <ActivityIndicator size="large" color={Colors.primary} />
                  </View>
                ) : nearbyDriversError || nearbyDrivers.length === 0 ? (
                  <View style={styles.driversEmptyContainer}>
                    <MaterialCommunityIcons name="car-off-outline" size={32} color={Colors.textLight} />
                    <Text style={styles.driversEmptyText}>No nearby drivers available</Text>
                    {nearbyDriversError ? (
                        <Text style={styles.driversEmptySub}>Tap to retry</Text>
                      ) : null}
                  </View>
                ) : (
                  <ScrollView horizontal={true} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.driversScrollContent}>
                    {nearbyDrivers.map(renderDriverCard)}
                  </ScrollView>
                )}
              </View>
            )}
            {!showNearbyDrivers && (
              <TouchableOpacity style={styles.collapsedSection} onPress={() => { setShowNearbyDrivers(true); snapSheet(BOTTOM_SHEET_MAX_HEIGHT, false); }}>
                <MaterialCommunityIcons name="chevron-down" size={16} color={Colors.textSecondary} />
                <Text style={styles.collapsedSectionText}>{t("nearbyDrivers")}</Text>
              </TouchableOpacity>
            )}

            {showCategories && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{t("vehicleCategories")}</Text>
                  <TouchableOpacity onPress={() => setShowCategories(false)} style={styles.collapseBtn}>
                    <MaterialCommunityIcons name="chevron-up" size={16} color={Colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              <View style={styles.categoriesContainer}>
                {(allVehicles ? VEHICLES : [vehicle]).map(renderVehicleRow)}
              </View>
              </View>
            )}
            {!showCategories && (
              <TouchableOpacity style={styles.collapsedSection} onPress={() => { setShowCategories(true); openBottomSheet(); }}>
                <MaterialCommunityIcons name="chevron-down" size={16} color={Colors.textSecondary} />
                <Text style={styles.collapsedSectionText}>{t("vehicleCategories")}</Text>
              </TouchableOpacity>
            )}

            {showPromos && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{t("promotionalOffers")}</Text>
                  <TouchableOpacity onPress={() => { setShowPromos(false); navigation.navigate("Promotions"); }} style={styles.collapseBtn}>
                    <MaterialCommunityIcons name="chevron-up" size={16} color={Colors.textSecondary} />
                  </TouchableOpacity>
                </View>
                <ScrollView horizontal={true} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.promosScrollContent}>
                  {PROMOS.map((promo) => (
                    <View key={promo.code} style={styles.promoCard}>
                      <Text style={styles.promoTitle}>{promo.title}</Text>
                      <Text style={styles.promoCode}>Code: {promo.code}</Text>
                      <Text style={styles.promoExpires}>{promo.expires}</Text>
                    </View>
                  ))}
                </ScrollView>
              </View>
            )}
            {!showPromos && (
              <TouchableOpacity style={styles.collapsedSection} onPress={() => setShowPromos(true)}>
                <MaterialCommunityIcons name="chevron-down" size={16} color={Colors.textSecondary} />
                <Text style={styles.collapsedSectionText}>{t("promotionalOffers")}</Text>
              </TouchableOpacity>
            )}

            {showPayment && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{t("paymentWallet")}</Text>
                  <TouchableOpacity onPress={() => setShowPayment(false)} style={styles.collapseBtn}>
                    <MaterialCommunityIcons name="chevron-up" size={16} color={Colors.textSecondary} />
                  </TouchableOpacity>
                </View>
                <View style={styles.paymentCard}>
                  <View style={styles.paymentHeader}>
                    <TouchableOpacity style={styles.paymentMethod} onPress={() => setPaymentOpen((v) => !v)}>
                      <MaterialCommunityIcons name="credit-card-outline" size={16} color={Colors.textPrimary} />
                      <Text style={styles.paymentMethodText}>{PAYMENT_METHODS.find((item) => item.key === paymentMethod)?.label}</Text>
                      <MaterialCommunityIcons name="chevron-down" size={15} color={Colors.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.promoLink} onPress={() => Alert.alert(t("addPromo"), t("enterPromoCode"))}>
                      <MaterialCommunityIcons name="ticket-percent-outline" size={16} color={Colors.textPrimary} />
                      <Text style={styles.promoLinkText}>{t("addPromo")}</Text>
                    </TouchableOpacity>
                  </View>

                  {paymentOpen && (
                    <View style={styles.paymentOptions}>
                      {PAYMENT_METHODS.map((item) => (
                        <TouchableOpacity
                          key={item.key}
                          onPress={() => { setPaymentMethod(item.key); setPaymentOpen(false); }}
                          style={[styles.paymentOption, paymentMethod === item.key && styles.paymentOptionActive]}
                        >
                          <MaterialCommunityIcons name={item.icon} size={16} color={paymentMethod === item.key ? Colors.white : Colors.primary} />
                          <Text style={[styles.paymentOptionText, paymentMethod === item.key && styles.paymentOptionTextActive]}>{item.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}

                  <View style={styles.separator} />

                  <View style={styles.fareRow}>
                    <View style={styles.passengerControl}>
                      <TouchableOpacity style={styles.counterButton} onPress={() => setPassengers((v) => Math.max(1, v - 1))}>
                        <MaterialCommunityIcons name="minus" size={17} color={Colors.textPrimary} />
                      </TouchableOpacity>
                      <Text style={styles.passengerNumber}>{passengers}</Text>
                      <TouchableOpacity style={styles.counterButton} onPress={() => setPassengers((v) => Math.min(vehicle.seats, v + 1))}>
                        <MaterialCommunityIcons name="plus" size={17} color={Colors.textPrimary} />
                      </TouchableOpacity>
                    </View>
                    <View style={styles.fareSummary}>
                      <Text style={styles.fareAmount}>{estimatedFare.toLocaleString()} RWF</Text>
                      <Text style={styles.fareCaption}>{t("estimatedFare")} · {distanceKm} km</Text>
                    </View>
                  </View>

                  <View style={styles.promoInputRow}>
                    <MaterialCommunityIcons name="ticket-percent-outline" size={16} color={Colors.textSecondary} />
                    <TextInput
                      value={promoCode}
                      onChangeText={setPromoCode}
                      placeholder={t("promoCode")}
                      placeholderTextColor={Colors.textSecondary}
                      autoCapitalize="characters"
                      style={styles.promoInput}
                      returnKeyType="done"
                      onSubmitEditing={applyPromo}
                    />
                    <TouchableOpacity onPress={applyPromo} style={styles.applyButton}>
                      <Text style={styles.applyButtonText}>{t("apply")}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            )}
            {!showPayment && (
              <TouchableOpacity style={styles.collapsedSection} onPress={() => { setShowPayment(true); openBottomSheet(); }}>
                <MaterialCommunityIcons name="chevron-down" size={16} color={Colors.textSecondary} />
                <Text style={styles.collapsedSectionText}>{t("paymentWallet")}</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.bookBtn, isBooking && styles.bookBtnDisabled]}
              disabled={isBooking}
              activeOpacity={0.88}
              onPress={() => { Keyboard.dismiss(); handleBook(); }}
            >
              <Text style={styles.bookBtnText}>{isBooking ? t("findingRider") : t("findRider")}</Text>
              <MaterialCommunityIcons name="arrow-right" size={18} color={Colors.white} />
            </TouchableOpacity>

            <View style={styles.bottomLinks}>
              <TouchableOpacity style={styles.bottomLink} onPress={() => navigateToTab("MyRides")}>
                <MaterialCommunityIcons name="history" size={16} color={Colors.primary} />
                <Text style={styles.bottomLinkText}>{t("myRides")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.bottomLink} onPress={() => navigateToStackScreen("ClientSafety")}>
                <MaterialCommunityIcons name="headset" size={16} color={Colors.primary} />
                <Text style={styles.bottomLinkText}>{t("support")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.bottomLink} onPress={() => navigateToStackScreen("ClientChat")}>
                <MaterialCommunityIcons name="message-text-outline" size={16} color={Colors.primary} />
                <Text style={styles.bottomLinkText}>{t("messages")}</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.footerText}>
              {rides.length ? `${rides.length} recent ride(s) available` : t("safeRides")}
            </Text>
          </ScrollView>
        </View>
      </Animated.View>

      <View style={styles.mapContainer}>
        <MapPanel pickup={pickup.latitude ? { address: pickup.address, latitude: pickup.latitude, longitude: pickup.longitude } : null} dropoff={destination.latitude ? { address: destination.address, latitude: destination.latitude, longitude: destination.longitude } : null} nearbyDrivers={nearbyDrivers} style={StyleSheet.absoluteFill} />
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.menuBtn} onPress={openDrawer} accessibilityLabel="Open menu"><MaterialCommunityIcons name="menu" size={26} color={Colors.white} /></TouchableOpacity>
          <View style={styles.logoGroup}>
          <View style={styles.logoWrap}><Image source={require("../../../assets/direct_ride.png")} style={styles.logoImg} resizeMode="contain" /></View>
          <View style={styles.logoTexts}>
            <Text style={styles.logoText} numberOfLines={1} adjustsFontSizeToFit={true} minimumFontScale={0.6}>DIRECT RIDE</Text>
          </View>
        </View>
          <LanguageSelector iconOnly />
        </View>
        <View style={styles.destinationMarker}><MaterialCommunityIcons name="map-marker" size={14} color={Colors.white} /><Text style={styles.destinationText}>{destination.address || "Choose destination"}</Text></View>
        <View style={styles.pickupMarker}>
          <View style={styles.pickupDot}><MaterialCommunityIcons name="navigation-variant" size={16} color={Colors.white} /></View>
          <View style={styles.pickupBubble}>
            <Text style={styles.markerCaption}>PICK UP POINT</Text>
            <Text numberOfLines={1} style={styles.pickupText}>{pickup.address}</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.locationButton} onPress={detectLocation} accessibilityLabel="Center map on GPS location">
          <MaterialCommunityIcons name="crosshairs-gps" size={24} color={Colors.primary} />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  activeContainer: { flex: 1, backgroundColor: Colors.background },
  mapContainer: { flex: 1 },
  activeMapContainer: { flex: 1 },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md, paddingTop: spacing.lg, paddingBottom: spacing.md },
  activeTopBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md, paddingTop: spacing.lg, paddingBottom: spacing.md, backgroundColor: "rgba(0,0,0,0.7)" },
  menuBtn: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: Colors.primary },
  activeMenuBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center" },
  activeCancelBtn: { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: Colors.danger, borderRadius: 16 },
  activeCancelText: { color: Colors.white, fontWeight: "700", fontSize: 12 },
  logoWrap: { flexDirection: "row", alignItems: "center", gap: 6 },
  logoImg: { width: 44, height: 44, borderRadius: 12 },
  logoGroup: { alignItems: "center", gap: 1 },
  logoTexts: { alignItems: "center" },
  logoText: { fontSize: 12, fontWeight: "800", color: "#16a34a", textAlign: "center" },
  destinationMarker: { position: "absolute", top: "14%", right: "9%", width: 126, paddingHorizontal: 11, paddingVertical: 9, borderRadius: 11, backgroundColor: Colors.primaryDark, elevation: 4 },
  destinationText: { color: Colors.white, fontSize: 10, fontWeight: "700", lineHeight: 14 },
  pickupMarker: { position: "absolute", top: "40%", left: "34%", flexDirection: "row", alignItems: "center", gap: 7 },
  pickupDot: { width: 37, height: 37, borderRadius: 19, borderWidth: 3, borderColor: Colors.white, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center", elevation: 5 },
  pickupBubble: { maxWidth: 112, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 8, backgroundColor: Colors.white, elevation: 3 },
  markerCaption: { color: "rgba(255,255,255,0.72)", fontSize: 8, fontWeight: "700", marginBottom: 3 },
  pickupText: { color: Colors.textPrimary, fontSize: 9, fontWeight: "600" },
  locationButton: { position: "absolute", right: 17, bottom: "78%", width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.white, alignItems: "center", justifyContent: "center", elevation: 6, zIndex: 5 },
  locationButton: { position: "absolute", right: 17, bottom: "78%", width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.white, alignItems: "center", justifyContent: "center", elevation: 6, zIndex: 5 },
  bottomSheetWrapper: { position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 10 },
  bottomSheet: { backgroundColor: "rgba(255,255,255,0.95)", borderTopLeftRadius: 23, borderTopRightRadius: 23, elevation: 12, shadowColor: "#000", shadowOpacity: 0.16, shadowRadius: 20, shadowOffset: { width: 0, height: -5 }, paddingTop: 8, paddingHorizontal: 17, paddingBottom: 8, maxHeight: BOTTOM_SHEET_MAX_HEIGHT, minHeight: BOTTOM_SHEET_PEEK_HEIGHT },
  sheetHandle: { width: 34, height: 4, borderRadius: 3, backgroundColor: Colors.border, alignSelf: "center", marginBottom: 9 },
  dragHandle: { width: "100%", height: 28, backgroundColor: "transparent", marginBottom: -9 },
  fixedHeader: { marginTop: 5, marginBottom: 8 },
  animatedContent: { },
  headingRow: { minHeight: 27, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sheetTitle: { color: Colors.textPrimary, fontSize: 16, fontWeight: "700" },
  allRides: { flexDirection: "row", alignItems: "center", gap: 2, paddingVertical: 4 },
  allRidesText: { color: Colors.primary, fontSize: 10, fontWeight: "700" },
  destInputWrap: { marginBottom: 10 },
  pickupDisplay: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, backgroundColor: Colors.lightGrey, borderRadius: 10 },
  pickupDisplayText: { flex: 1, fontSize: 13, color: Colors.textPrimary },
  pickupEditContainer: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, backgroundColor: Colors.lightGrey, borderRadius: 10 },
  pickupEditInput: { flex: 1, fontSize: 13, color: Colors.textPrimary, paddingVertical: 2 },
  miniBtn: { padding: 4 },
  destInputContainer: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: Colors.white, borderWidth: 1.5, borderColor: Colors.primary, borderRadius: 10, paddingHorizontal: 10 },
  destInput: { flex: 1, fontSize: 14, color: Colors.textPrimary, paddingVertical: 10 },
  filterRow: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 9, marginBottom: 8 },
  filterChip: { flex: 1, minHeight: 30, paddingHorizontal: 5, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, borderRadius: 18, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  filterChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  filterLabel: { color: Colors.textPrimary, fontSize: 9, fontWeight: "600" },
  filterLabelActive: { color: Colors.white },
  scrollContent: { paddingBottom: spacing.xl, gap: 10 },
  section: { marginBottom: 12 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  sectionTitle: { fontSize: 14, fontWeight: "700", color: Colors.textPrimary },
  sectionCount: { fontSize: 11, fontWeight: "600", color: Colors.primary },
  collapseBtn: { padding: 2 },
  savedPlacesGrid: { flexDirection: "row", gap: 8 },
  savedPlaceCard: { width: 90, backgroundColor: Colors.white, borderRadius: 14, padding: 10, alignItems: "center", borderWidth: 1, borderColor: Colors.border, shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  savedPlaceIcon: { marginBottom: 6 },
  savedPlaceInfo: { alignItems: "center", width: "100%" },
  savedPlaceLabel: { fontSize: 11, fontWeight: "700", color: Colors.textPrimary },
  savedPlaceAddress: { fontSize: 9, color: Colors.textSecondary, marginTop: 1, textAlign: "center" },
  recentDestCard: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 2, borderBottomWidth: 1, borderBottomColor: Colors.border },
  recentIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center" },
  recentInfo: { flex: 1 },
  recentAddress: { fontSize: 12, fontWeight: "600", color: Colors.textPrimary },
  recentTime: { fontSize: 10, color: Colors.textSecondary, marginTop: 1 },
  driversScrollContent: { gap: 8, paddingHorizontal: 2, paddingVertical: 2 },
  loadingInline: { flexDirection: "row", alignItems: "center", gap: 4 },
  driversLoadingContainer: { alignItems: "center", paddingVertical: 40 },
  driversEmptyContainer: { alignItems: "center", paddingVertical: 40 },
  driversEmptyText: { fontSize: 14, fontWeight: "700", color: Colors.textPrimary, marginTop: 8 },
  driverCard: { width: 130, backgroundColor: Colors.white, borderRadius: 14, padding: 10, alignItems: "center", borderWidth: 1, borderColor: Colors.border, shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  driverAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  driverName: { fontSize: 12, fontWeight: "700", color: Colors.textPrimary, textAlign: "center" },
  driverVehicle: { fontSize: 10, color: Colors.textSecondary, textAlign: "center", marginTop: 1 },
  driverMeta: { flexDirection: "row", justifyContent: "center", gap: 10, marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: Colors.border, width: "100%" },
  driverDistance: { fontSize: 9, fontWeight: "600", color: Colors.primary },
  driverEta: { fontSize: 9, fontWeight: "600", color: Colors.accentDark },
  categoriesScrollContent: { gap: 8, paddingHorizontal: 2, paddingVertical: 2 },
  categoriesContainer: { gap: 8 },
  vehicleRow: { minHeight: 68, paddingVertical: 7, paddingHorizontal: 5, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: Colors.border, borderRadius: 10 },
  vehicleRowSelected: { backgroundColor: Colors.lightGrey },
  vehicleIconWrap: { width: 62, height: 48, alignItems: "center", justifyContent: "center" },
  vehicleDetails: { flex: 1, minWidth: 0, paddingLeft: 5 },
  vehicleTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  vehicleName: { color: Colors.textPrimary, fontSize: 13, fontWeight: "700" },
  vehicleNameActive: { color: Colors.white },
  selectedTag: { backgroundColor: Colors.lightGrey, borderRadius: 7, paddingHorizontal: 5, paddingVertical: 2 },
  selectedTagText: { color: Colors.primary, fontSize: 7, fontWeight: "800" },
  vehicleDescription: { color: Colors.textSecondary, fontSize: 9, marginTop: 2 },
  vehicleDescriptionActive: { color: "rgba(255,255,255,0.85)" },
  vehicleMeta: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  metaText: { color: Colors.textSecondary, fontSize: 8 },
  metaTextActive: { color: Colors.white },
  metaDot: { color: Colors.textSecondary, fontSize: 10 },
  metaDotActive: { color: Colors.white },
  priceWrap: { alignItems: "flex-end", justifyContent: "center", paddingLeft: 6 },
  price: { color: Colors.textPrimary, fontSize: 12, fontWeight: "800" },
  priceActive: { color: Colors.white },
  currency: { color: Colors.textSecondary, fontSize: 8, marginTop: 1 },
  currencyActive: { color: Colors.white },
  paymentCard: { marginTop: 9, paddingHorizontal: 10, paddingVertical: 9, borderWidth: 1.2, borderColor: "#7b9da8", borderRadius: 11, backgroundColor: Colors.white },
  paymentHeader: { minHeight: 23, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  paymentMethod: { flexDirection: "row", alignItems: "center", gap: 5 },
  paymentMethodText: { color: Colors.textPrimary, fontSize: 9, fontWeight: "600" },
  promoLink: { flexDirection: "row", alignItems: "center", gap: 5 },
  promoLinkText: { color: Colors.textPrimary, fontSize: 9, fontWeight: "600" },
  separator: { height: 1, backgroundColor: Colors.border, marginVertical: 8 },
  paymentOptions: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  paymentOption: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: Colors.border },
  paymentOptionActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  paymentOptionText: { color: Colors.textPrimary, fontSize: 8, fontWeight: "600" },
  paymentOptionTextActive: { color: Colors.white },
  fareRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  passengerControl: { flexDirection: "row", alignItems: "center", gap: 9 },
  counterButton: { width: 29, height: 29, borderRadius: 16, backgroundColor: Colors.lightGrey, borderWidth: 1, borderColor: Colors.border, alignItems: "center", justifyContent: "center" },
  passengerNumber: { minWidth: 15, color: Colors.textPrimary, textAlign: "center", fontSize: 12, fontWeight: "700" },
  fareSummary: { alignItems: "flex-end" },
  fareAmount: { color: Colors.textPrimary, fontSize: 13, fontWeight: "800" },
  fareCaption: { color: Colors.textSecondary, fontSize: 8, marginTop: 2 },
  promoInputRow: { minHeight: 31, marginTop: 8, paddingHorizontal: 7, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 8, backgroundColor: Colors.lightGrey },
  promoInput: { flex: 1, paddingVertical: 5, color: Colors.textPrimary, fontSize: 10 },
  applyButton: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8, backgroundColor: Colors.primary },
  applyButtonText: { color: Colors.white, fontSize: 9, fontWeight: "700" },
  bookBtn: { minHeight: 42, marginTop: 9, paddingHorizontal: 17, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 24, backgroundColor: Colors.primary },
  bookBtnDisabled: { opacity: 0.65 },
  bookBtnText: { color: Colors.white, fontSize: 12, fontWeight: "800" },
  bottomLinks: { flexDirection: "row", alignItems: "center", justifyContent: "space-around", paddingTop: 9 },
  bottomLink: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 4 },
  bottomLinkText: { color: Colors.primary, fontSize: 9, fontWeight: "600" },
  footerText: { color: Colors.textSecondary, fontSize: 8, textAlign: "center", paddingTop: 3 },
  collapsedSection: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 8, marginBottom: 6, backgroundColor: Colors.lightGrey, borderRadius: 10, borderWidth: 1, borderColor: Colors.border },
  collapsedSectionText: { fontSize: 12, fontWeight: "600", color: Colors.textSecondary },
  promosScrollContent: { gap: 8, paddingHorizontal: 2, paddingVertical: 2 },
  promoCard: { width: 160, backgroundColor: Colors.primary, borderRadius: 14, padding: 12 },
  promoTitle: { color: Colors.white, fontSize: 12, fontWeight: "700", marginBottom: 3 },
  promoCode: { color: "rgba(255,255,255,0.9)", fontSize: 11, fontWeight: "600", marginBottom: 1 },
  promoExpires: { color: "rgba(255,255,255,0.7)", fontSize: 9 },
  activeRideInfo: { flex: 1, alignItems: "center" },
  activeRideStatus: { color: Colors.accentDark, fontWeight: "700", fontSize: 11, marginBottom: 2 },
  activeRideRoute: { color: Colors.white, fontSize: 12, fontWeight: "600" },
  driverTrackingCard: { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: Colors.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: spacing.md, paddingBottom: spacing.lg, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 25, shadowOffset: { width: 0, height: -6 }, elevation: 10 },
  driverHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  driverPhoto: { width: 56, height: 56, borderRadius: 28, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  driverInfo: { flex: 1 },
  driverInfoName: { fontSize: 16, fontWeight: "700", color: Colors.textPrimary },
  driverInfoVehicle: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  driverActions: { flexDirection: "row", gap: 8 },
  actionIconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center" },
  trackingInfo: { marginBottom: 16 },
  trackingRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  trackingText: { fontSize: 13, color: Colors.textPrimary },
  journeyActions: { flexDirection: "row", gap: 8 },
  journeyBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10, borderRadius: 10, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  activeRideBanner: { position: "absolute", left: 14, right: 14, top: 58, minHeight: 61, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 9, borderRadius: 13, backgroundColor: Colors.white, elevation: 7 },
  activeRideIcon: { width: 37, height: 37, borderRadius: 20, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  activeRideDetails: { flex: 1 },
  activeRideTitle: { color: Colors.textPrimary, fontSize: 11, fontWeight: "800" },
  activeRideSubtitle: { color: Colors.textSecondary, fontSize: 9, marginTop: 2 },
  activeAction: { width: 32, height: 32, borderRadius: 17, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center" },
});