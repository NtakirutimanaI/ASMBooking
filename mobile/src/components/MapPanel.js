import React from "react";
import { View, Text, StyleSheet, Platform, Linking, TouchableOpacity, Image } from "react-native";
import { Colors, radius, spacing } from "../theme/colors";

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

const KIGALI = { latitude: -1.9441, longitude: 30.0619, latitudeDelta: 0.12, longitudeDelta: 0.12 };

const generateNearbyCoords = (nearbyDrivers) => {
  return (nearbyDrivers || []).map((d) => ({
    latitude: d.latitude,
    longitude: d.longitude,
    name: d.name,
    vehicle: d.vehicleNumber || d.vehicle || "",
    plate: d.plateNumber || d.plate || "",
    distance: d.distance || "",
  }));
};

export function MapPanel({ pickup, dropoff, driver, nearbyDrivers, height, style }) {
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

  const pickupCoord = pickup?.latitude ? { latitude: pickup.latitude, longitude: pickup.longitude } : null;
  const dropoffCoord = dropoff?.latitude ? { latitude: dropoff.latitude, longitude: dropoff.longitude } : null;
  const driverCoord = driver?.latitude ? { latitude: driver.latitude, longitude: driver.longitude } : null;
  const allCoords = [pickupCoord, dropoffCoord, driverCoord, ...(nearbyDrivers || []).map((d) => ({ latitude: d.latitude, longitude: d.longitude }))].filter(Boolean);
  const center = allCoords[0] || KIGALI;
  const region = { latitude: center.latitude, longitude: center.longitude, latitudeDelta: 0.15, longitudeDelta: 0.15 };

  const nearbyDriverList = generateNearbyCoords(nearbyDrivers);

  return (
    <View style={[styles.wrap, style, height ? { height } : null]}>
      <MapView
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        region={region}
        provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
        showsUserLocation
        showsMyLocationButton
      >
        {pickupCoord ? <Marker coordinate={pickupCoord} title="Pickup" description={pickup?.address || "Pickup"} pinColor={Colors.primary} /> : null}
        {dropoffCoord ? <Marker coordinate={dropoffCoord} title="Dropoff" description={dropoff?.address || "Dropoff"} pinColor={Colors.accentDark} /> : null}
        {driverCoord ? <Marker coordinate={driverCoord} title="Driver" description={driver?.address || "Driver location"} pinColor="#16a34a" /> : null}
        {nearbyDriverList.map((d, index) => (
          <Marker key={`nearby-${d.name || index}`} coordinate={{ latitude: d.latitude, longitude: d.longitude }} title={d.name} description={`${d.vehicle} · ${d.plate}`} pinColor="#16a34a">
            <View style={styles.carMarker}>
              <Text style={styles.carIcon}>🚗</Text>
            </View>
          </Marker>
        ))}
      </MapView>
      <View style={styles.badge}><Text style={styles.badgeText}>DIRECT RIDE Live Map</Text></View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.lg, overflow: "hidden" },
  badge: { position: "absolute", top: 10, left: 10, backgroundColor: "rgba(255,255,255,0.95)", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: "700", color: Colors.primary },
  fallback: { borderRadius: radius.lg, backgroundColor: "#e2e8f0", alignItems: "center", justifyContent: "center", padding: spacing.lg, borderWidth: 1, borderColor: "#cbd5e1" },
  fallbackTitle: { fontSize: 16, fontWeight: "700", color: Colors.textPrimary, marginBottom: 8 },
  fallbackText: { fontSize: 12, color: Colors.textSecondary, marginTop: 2, textAlign: "center" },
  fallbackHint: { fontSize: 12, color: Colors.textLight, marginTop: 10, textAlign: "center" },
  link: { marginTop: 10, color: Colors.primary, fontWeight: "700", fontSize: 12 },
  carMarker: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  carIcon: { fontSize: 24 },
});

export default MapPanel;
