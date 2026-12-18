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

const generateNearbyCoords = (centerLat, centerLng, count) => {
  const coords = [];
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count;
    const distanceKm = 0.5 + Math.random() * 2.5;
    const latOffset = (distanceKm / 111) * Math.cos(angle);
    const lngOffset = (distanceKm / (111 * Math.cos(centerLat * Math.PI / 180))) * Math.sin(angle);
    coords.push({
      latitude: centerLat + latOffset,
      longitude: centerLng + lngOffset,
    });
  }
  return coords;
};

export function MapPanel({ pickup, dropoff, driver, nearbyDrivers, height = 260, style }) {
  if (Platform.OS === "web" || !MapView) {
    return (
      <View style={[styles.fallback, { height }, style]}>
        <Text style={styles.fallbackTitle}>Live Map (mobile)</Text>
        <Text style={styles.fallbackText}>Pickup: {pickup?.address || "Set pickup"}</Text>
        <Text style={styles.fallbackText}>Dropoff: {dropoff?.address || "Set destination"}</Text>
        {driver?.address ? <Text style={styles.fallbackText}>Driver: {driver.address}</Text> : null}
        {nearbyDrivers && nearbyDrivers.length > 0 && (
          <Text style={styles.fallbackText}>{nearbyDrivers.length} nearby driver(s) within 3km</Text>
        )}
        <Text style={styles.fallbackHint}>Open in Expo Go on your phone to see live Google tracking.</Text>
        <TouchableOpacity onPress={() => Linking.openURL("https://www.arrivalstayandmove.com")}>
          <Text style={styles.link}>www.arrivalstayandmove.com</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const pickupCoord = pickup?.latitude ? { latitude: pickup.latitude, longitude: pickup.longitude } : null;
  const dropoffCoord = dropoff?.latitude ? { latitude: dropoff.latitude, longitude: dropoff.longitude } : null;
  const driverCoord = driver?.latitude ? { latitude: driver.latitude, longitude: driver.longitude } : null;
  const center = pickupCoord || driverCoord || dropoffCoord || KIGALI;
  const region = { latitude: center.latitude, longitude: center.longitude, latitudeDelta: 0.12, longitudeDelta: 0.12 };

  const nearbyDriverCoords = pickupCoord && nearbyDrivers && nearbyDrivers.length > 0
    ? generateNearbyCoords(pickupCoord.latitude, pickupCoord.longitude, nearbyDrivers.length)
    : [];

  return (
    <View style={[styles.wrap, { height }, style]}>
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
        {nearbyDriverCoords.map((coord, index) => {
          const driverData = nearbyDrivers[index];
          return (
            <Marker key={`nearby-${driverData.id}`} coordinate={coord} title={driverData.name} description={`${driverData.vehicle} · ${driverData.plate} · ${driverData.distance} away`}>
              <View style={styles.carMarker}>
                <Text style={styles.carIcon}>🚗</Text>
              </View>
            </Marker>
          );
        })}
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