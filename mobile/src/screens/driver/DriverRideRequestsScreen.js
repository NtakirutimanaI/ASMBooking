import React, { useEffect, useState, useCallback } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput, Alert,
  ActivityIndicator, RefreshControl, SafeAreaView, StatusBar,
} from "../../ui/native";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getDriverRides, acceptRide, rejectRide } from "../../services/api";
import { methodLabel } from "../../constants/payments";

const NAVY = "#101C32";
const GREEN = "#16A34A";
const LIGHT_GREEN = "#DCFCE7";
const BACKGROUND = "#F5F7FA";
const MUTED = "#64748B";
const BORDER = "#E2E8F0";
const WHITE = "#FFFFFF";
const ORANGE = "#D97706";
const LIGHT_ORANGE = "#FEF3C7";
const DARK_ORANGE = "#92400E";
const RED = "#DC2626";
const LIGHT_RED = "#FEE2E2";

const formatMoney = (value) =>
  value == null ? "--" : `${Number(value).toLocaleString()} RWF`;

export function DriverRideRequestsScreen({ navigation }) {
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rejectingId, setRejectingId] = useState(null);
  const [reason, setReason] = useState("");
  const [actioningIds, setActioningIds] = useState({});

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await getDriverRides();
      setRides(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      Alert.alert("Load failed", error.message || "Could not load ride requests.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const isActioning = (id) => actioningIds[String(id)] === true;

  const onAccept = (ride) => {
    Alert.alert("Accept ride", `Accept ride from ${ride.passenger?.name || "a passenger"} to ${ride.dropoff?.address || "destination"}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Accept", onPress: () => acceptRideFlow(ride) },
    ]);
  };

  const acceptRideFlow = async (ride) => {
    const id = String(ride._id || ride.id);
    setActioningIds((prev) => ({ ...prev, [id]: true }));
    try {
      await acceptRide(id);
      Alert.alert("Ride accepted", "Navigate to the pickup location.");
      load();
    } catch (error) {
      Alert.alert("Failed", error.message || "Could not accept ride.");
    } finally {
      setActioningIds((prev) => { const { [id]: _, ...rest } = prev; return rest; });
    }
  };

  const openRejectFlow = (ride) => {
    setRejectingId(String(ride._id || ride.id));
    setReason("");
  };

  const closeRejectFlow = () => {
    setRejectingId(null);
    setReason("");
  };

  const confirmReject = async (ride) => {
    if (!reason.trim()) {
      Alert.alert("Reason required", "Please provide a reason for rejection.");
      return;
    }
    const id = String(ride._id || ride.id);
    setActioningIds((prev) => ({ ...prev, [id]: true }));
    try {
      await rejectRide(id, reason.trim());
      Alert.alert("Ride rejected", "The passenger will be notified.");
      load();
    } catch (error) {
      Alert.alert("Failed", error.message || "Could not reject ride.");
    } finally {
      closeRejectFlow();
      setActioningIds((prev) => { const { [id]: _, ...rest } = prev; return rest; });
    }
  };

  const openTrip = (ride) => navigation?.navigate("DriverTrip", { rideId: getRideId(ride) });

  const getRideId = (ride) => ride?._id || ride?.id;

  const requestRides = rides.filter(
    (r) => ["requested", "accepted", "arrived"].includes(r.status)
  );

  const renderCard = (ride) => {
    const id = getRideId(ride);
    const rejecting = rejectingId === id;
    const actioning = isActioning(id);

    return (
      <View key={id} style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={[styles.statusPill, { backgroundColor: statusColor(ride.status) }]}>
            <Text style={styles.statusText}>
              {String(ride.status || "").replace(/_/g, " ").toUpperCase()}
            </Text>
          </View>
          <Text style={styles.fare}>{formatMoney(ride.fare)}</Text>
        </View>
        {ride.categorySnapshot?.name ? (
          <View style={styles.categoryLine}>
            <MaterialCommunityIcons name="car-info" size={15} color={GREEN} />
            <Text style={styles.categoryLineText}>{ride.categorySnapshot.name}{ride.passengers ? ` · ${ride.passengers} passenger${ride.passengers === 1 ? "" : "s"}` : ""}{ride.assignedPlateNumber ? ` · ${ride.assignedPlateNumber}` : ""}</Text>
          </View>
        ) : null}

        <View style={styles.routeRow}>
          <MaterialCommunityIcons name="map-marker-radius" size={18} color={GREEN} />
          <View style={styles.routeInfo}>
            <Text style={styles.routeLabel}>PICKUP</Text>
            <Text style={styles.routeAddr}>{ride.pickup?.address || "-"}</Text>
          </View>
        </View>

        <View style={styles.routeRow}>
          <MaterialCommunityIcons name="flag-checkered" size={18} color="#DC2626" />
          <View style={styles.routeInfo}>
            <Text style={styles.routeLabel}>DESTINATION</Text>
            <Text style={styles.routeAddr}>{ride.dropoff?.address || "-"}</Text>
          </View>
        </View>

        <View style={styles.metaGrid}>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Distance to pickup</Text>
            <Text style={styles.metaVal}>{ride.distance ? `${ride.distance} km` : "-"}</Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Passenger</Text>
            <Text style={styles.metaVal}>{ride.passenger?.name || "-"}</Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Payment</Text>
            <Text style={styles.metaVal}>{methodLabel(ride.paymentMethod || "cash")}</Text>
          </View>
        </View>

        {ride.driverNote ? (
          <View style={styles.instructionsWrap}>
            <Text style={styles.instructionsLabel}>Instructions:</Text>
            <Text style={styles.instructionsText}>{ride.driverNote}</Text>
          </View>
        ) : null}

        {rejecting ? (
          <View style={styles.rejectBox}>
            <Text style={styles.label}>Reason for rejection</Text>
            <TextInput
              style={styles.input}
              value={reason}
              onChangeText={setReason}
              placeholder="e.g. Too far away"
              multiline
              numberOfLines={2}
            />
            <View style={styles.rejectActions}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={closeRejectFlow} disabled={actioning}>
                <Text style={styles.secondaryText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.dangerBtn} onPress={() => confirmReject(ride)} disabled={actioning || !reason.trim()}>
                {actioning ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.dangerText}>Reject ride</Text>}
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.actions}>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => onAccept(ride)} disabled={actioning}>
              {actioning ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <MaterialCommunityIcons name="check" size={20} color="#fff" style={{ marginRight: 8 }} />
                  <Text style={styles.primaryBtnText}>Accept ride</Text>
                </>
              )}
            </TouchableOpacity>

            <View style={styles.row}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => openTrip(ride)}>
                <Text style={styles.secondaryText}>View directions</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.dangerOutline} onPress={() => openRejectFlow(ride)}>
                <MaterialCommunityIcons name="close" size={18} color={RED} />
                <Text style={styles.dangerText}>Reject</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    );
  };

  const statusColor = (status) => {
    switch (status) {
      case "requested": return LIGHT_ORANGE;
      case "accepted": return LIGHT_GREEN;
      case "arrived": return "#DBEAFE";
      default: return "#F1F5F9";
    }
  };

  const statusTextColor = (status) => {
    switch (status) {
      case "requested": return DARK_ORANGE;
      case "accepted": return GREEN;
      case "arrived": return "#1D4ED8";
      default: return MUTED;
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={WHITE} />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation?.goBack()} style={styles.backButton} accessibilityLabel="Go back">
          <MaterialCommunityIcons name="chevron-left" size={24} color={NAVY} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Ride Requests</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); load(); }}
            colors={[GREEN]}
          />
        }
      >
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={GREEN} />
          </View>
        ) : requestRides.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <MaterialCommunityIcons name="bell-off-outline" size={48} color="#94A3B8" />
            </View>
            <Text style={styles.emptyTitle}>No new ride requests</Text>
            <Text style={styles.emptyDescription}>
              Stay online. Incoming ride requests will appear here.
            </Text>
          </View>
        ) : (
          requestRides.map((ride) => renderCard(ride))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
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
    gap: 12,
  },

  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  card: {
    backgroundColor: WHITE,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: BORDER,
    elevation: 2,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },

  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },

  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    minWidth: 70,
    alignItems: "center",
  },

  statusText: {
    fontSize: 10,
    fontWeight: "900",
    textTransform: "uppercase",
  },

  categoryLine: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  categoryLineText: { fontSize: 12, fontWeight: "700", color: "#334155", flexShrink: 1 },
  fare: {
    fontSize: 16,
    fontWeight: "900",
    color: NAVY,
  },

  routeRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    marginBottom: 10,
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
    fontSize: 14,
    fontWeight: "800",
    color: NAVY,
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
    minWidth: "30%",
  },

  metaLabel: {
    fontSize: 10,
    color: MUTED,
    fontWeight: "700",
  },

  metaVal: {
    fontSize: 13,
    fontWeight: "800",
    color: NAVY,
    marginTop: 2,
  },

  instructionsWrap: {
    marginTop: 10,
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

  actions: {
    marginTop: 12,
    gap: 10,
  },

  row: {
    flexDirection: "row",
    gap: 10,
  },

  primaryBtn: {
    backgroundColor: GREEN,
    paddingVertical: 14,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    flex: 1,
  },

  primaryBtnText: {
    color: WHITE,
    fontWeight: "900",
    fontSize: 14,
  },

  secondaryBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },

  secondaryText: {
    color: NAVY,
    fontWeight: "800",
    fontSize: 13,
  },

  dangerBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: RED,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },

  dangerText: {
    color: WHITE,
    fontWeight: "900",
    fontSize: 13,
  },

  dangerOutline: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: LIGHT_RED,
    borderWidth: 1,
    borderColor: "#FECACA",
  },

  rejectBox: {
    backgroundColor: "#F1F5F9",
    borderRadius: radius.md,
    padding: 12,
    gap: 10,
    marginTop: 12,
  },

  label: {
    fontSize: 13,
    color: MUTED,
    fontWeight: "700",
    marginBottom: 6,
  },

  input: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: radius.md,
    padding: 12,
    color: NAVY,
    backgroundColor: WHITE,
    textAlignVertical: "top",
  },

  rejectActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },

  emptyState: {
    alignItems: "center",
    paddingVertical: 60,
  },

  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },

  emptyTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: NAVY,
  },

  emptyDescription: {
    fontSize: 13,
    color: MUTED,
    textAlign: "center",
    lineHeight: 20,
  },
});
