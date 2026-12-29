import React, { useEffect, useRef, useState } from "react";
import { MAP_COMPAT_PROPS, MapFallback, useMapWatchdog } from "../utils/mapCompat";
import { View, Text, StyleSheet, Platform } from "../ui/native";
import { Colors, radius, spacing } from "../theme/colors";
import { useGlide } from "./Motion";

// A marker that glides to each new position instead of jumping (GPS updates every few seconds).
function GlidingMarker({ coordinate, ...rest }) {
  const pos = useGlide(coordinate);
  if (!pos || !Marker) return null;
  return <Marker coordinate={pos} {...rest} />;
}

let MapView;
let Marker;
let PROVIDER_GOOGLE;
if (Platform.OS !== "web") {
  try {
    const maps = require("react-native-maps");
    MapView = maps.default;
    Marker = maps.Marker;
    PROVIDER_GOOGLE = maps.PROVIDER_GOOGLE;
  } catch (e) {
    MapView = null;
  }
}

// A dark car seen from above, nose up; each marker is turned to the way its car is heading.
// 1x / 2x / 3x files so it stays sharp on every screen.
const CAR_ICON = require("../../assets/map-car.png");

const KIGALI = { latitude: -1.9441, longitude: 30.0619, latitudeDelta: 0.12, longitudeDelta: 0.12 };

// A map marker with a missing or non-numeric position crashes Google Maps on
// Android (the whole app closes), so every coordinate is checked first.
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const toCoord = (p) => {
  if (!p) return null;
  let lat = p.latitude;
  let lng = p.longitude;
  const geo = p.lastLocation?.coordinates || p.location?.coordinates || p.coordinates;
  if ((!isNum(lat) || !isNum(lng)) && Array.isArray(geo) && geo.length >= 2) {
    lng = geo[0]; // GeoJSON order is [longitude, latitude]
    lat = geo[1];
  }
  lat = Number(lat);
  lng = Number(lng);
  if (!isNum(lat) || !isNum(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { latitude: lat, longitude: lng };
};

const generateNearbyCoords = (nearbyDrivers) => {
  return (nearbyDrivers || []).map((d) => ({ d, c: toCoord(d) })).filter((x) => x.c).map(({ d, c }) => ({
    latitude: c.latitude,
    longitude: c.longitude,
    name: d.name,
    vehicle: d.vehicleNumber || d.vehicle || "",
    plate: d.plateNumber || d.plate || "",
    distance: d.distance || "",
    id: d.id || d._id || "",
    heading: Number(d.heading ?? d.lastLocation?.heading) || 0,
  }));
};

// bare: the passenger home map. No badge or pickup pin (the blue "you are here" dot shows
// instead), the passenger can move the map freely, and changing centerKey re-centres it.
// fit: the admin live map. Moves freely and zooms to show every marker (or, with a pickup or
// dropoff, that trip) when it first has markers and whenever centerKey changes.
export function MapPanel({ pickup, dropoff, driver, nearbyDrivers, height, style, bare = false, fit = false, centerKey, zoomControls = false }) {
  const mapRef = useRef(null);
  const fittedFor = useRef(null);
  // Only show the "my location" dot once location permission is granted;
  // asking Google Maps for it without permission closes the app on Android.
  const [canShowMe, setCanShowMe] = useState(false);
  useEffect(() => {
    if (Platform.OS === "web" || !MapView) return undefined;
    let active = true;
    (async () => {
      try {
        const Location = require("expo-location");
        const { status } = await Location.getForegroundPermissionsAsync();
        if (active) setCanShowMe(status === "granted");
      } catch {
        if (active) setCanShowMe(false);
      }
    })();
    return () => { active = false; };
  }, [pickup?.latitude, pickup?.longitude]);

  useEffect(() => {
    if (!bare || !mapRef.current) return;
    const c = toCoord(pickup);
    if (c) mapRef.current.animateToRegion({ ...c, latitudeDelta: 0.025, longitudeDelta: 0.025 }, 500);
  }, [bare, centerKey, pickup?.latitude, pickup?.longitude]);

  // fit: frame the chosen trip, or every car, once per centerKey (later refreshes keep the view).
  const fitCoords = fit
    ? ((toCoord(pickup) || toCoord(dropoff)) ? [toCoord(pickup), toCoord(dropoff), toCoord(driver)] : generateNearbyCoords(nearbyDrivers)).filter(Boolean)
    : [];
  useEffect(() => {
    if (!fit || !mapRef.current || !fitCoords.length || fittedFor.current === String(centerKey)) return;
    fittedFor.current = String(centerKey);
    if (fitCoords.length === 1) mapRef.current.animateToRegion({ ...fitCoords[0], latitudeDelta: 0.03, longitudeDelta: 0.03 }, 500);
    else mapRef.current.fitToCoordinates(fitCoords, { edgePadding: { top: 80, right: 60, bottom: 120, left: 60 }, animated: true });
  }, [fit, centerKey, fitCoords.length]);

  const watch = useMapWatchdog(Boolean(MapView) && Platform.OS !== "web");

  if (Platform.OS === "web") {
    return (
      <View style={[styles.fallback, style, height ? { height } : null]}>
        <Text style={styles.fallbackTitle}>Live Map</Text>
        <Text style={styles.fallbackText}>Pickup: {pickup?.address || "Set pickup"}</Text>
        <Text style={styles.fallbackText}>Dropoff: {dropoff?.address || "Set destination"}</Text>
        {driver?.address ? <Text style={styles.fallbackText}>Driver: {driver.address}</Text> : null}
        <Text style={styles.fallbackHint}>Live GPS tracking via web map</Text>
      </View>
    );
  }
  if (!MapView) {
    return (
      <View style={[styles.fallback, style, height ? { height } : null]}>
        <Text style={styles.fallbackTitle}>Tracking Unavailable</Text>
        <Text style={styles.fallbackText}>Google Maps is not available on this device.</Text>
        <Text style={styles.fallbackText}>Pickup: {pickup?.address || "Set pickup"}</Text>
        <Text style={styles.fallbackText}>Dropoff: {dropoff?.address || "Set destination"}</Text>
        {driver?.address ? <Text style={styles.fallbackText}>Driver: {driver.address}</Text> : null}
      </View>
    );
  }

  const pickupCoord = toCoord(pickup);
  const dropoffCoord = toCoord(dropoff);
  const driverCoord = toCoord(driver);
  const nearbyDriverList = generateNearbyCoords(nearbyDrivers);
  const allCoords = [pickupCoord, dropoffCoord, driverCoord, ...nearbyDriverList].filter(Boolean);
  const center = allCoords[0] || KIGALI;
  const zoom = bare ? 0.025 : 0.15;
  const region = { latitude: center.latitude, longitude: center.longitude, latitudeDelta: zoom, longitudeDelta: zoom };

  return (
    <View style={[styles.wrap, style, height ? { height } : null, bare ? styles.bareWrap : null]}>
      <MapView
        {...MAP_COMPAT_PROPS}
        key={watch.key}
        onMapReady={watch.onReady}
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        region={bare || fit ? undefined : region}
        provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
        showsUserLocation={canShowMe}
        showsMyLocationButton={canShowMe && !bare}
        toolbarEnabled={!bare}
        zoomControlEnabled={zoomControls} // Google's + / - buttons (Android)
      >
        {pickupCoord && !bare ? <Marker coordinate={pickupCoord} title="Pickup" description={pickup?.address || "Pickup"} pinColor={Colors.primary} /> : null}
        {dropoffCoord ? <Marker coordinate={dropoffCoord} title="Dropoff" description={dropoff?.address || "Dropoff"} pinColor={Colors.accentDark} /> : null}
        {driverCoord ? <GlidingMarker coordinate={driverCoord} title="Driver" description={driver?.address || "Driver location"} pinColor="#16a34a" /> : null}
        {nearbyDriverList.map((d, index) => (
          <GlidingMarker
            key={`nearby-${d.id || d.name || ""}-${index}`}
            coordinate={{ latitude: d.latitude, longitude: d.longitude }}
            title={d.name || "Driver"}
            description={`${d.vehicle} · ${d.plate}`}
            image={CAR_ICON}
            anchor={{ x: 0.5, y: 0.5 }}
            flat
            rotation={d.heading}
            tracksViewChanges={false}
          />
        ))}
      </MapView>
      {watch.failed ? <MapFallback onRetry={watch.retry} /> : null}
      {bare || fit ? null : <View style={styles.badge}><Text style={styles.badgeText}>DIRECT RIDE Live Map</Text></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.lg, overflow: "hidden" },
  bareWrap: { borderRadius: 0 },
  badge: { position: "absolute", top: 10, left: 10, backgroundColor: "rgba(255,255,255,0.95)", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: "700", color: Colors.primary },
  fallback: { borderRadius: radius.lg, backgroundColor: "#e2e8f0", alignItems: "center", justifyContent: "center", padding: spacing.lg, borderWidth: 1, borderColor: "#cbd5e1" },
  fallbackTitle: { fontSize: 16, fontWeight: "700", color: Colors.textPrimary, marginBottom: 8 },
  fallbackText: { fontSize: 12, color: Colors.textSecondary, marginTop: 2, textAlign: "center" },
  fallbackHint: { fontSize: 12, color: Colors.textLight, marginTop: 10, textAlign: "center" },
  link: { marginTop: 10, color: Colors.primary, fontWeight: "700", fontSize: 12 },
});

export default MapPanel;
