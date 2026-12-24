import React, { useCallback, useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, ScrollView, Image } from "../../ui/native";
import { StatusBar } from "../../ui/statusBar";
import { useRoute, useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getRideById, cancelRide, rebookRide, rescheduleRide } from "../../services/api";
import { PayRideSheet } from "../../components/payments/PaymentUI";
import { PAYMENT_STATUS_LABEL, methodLabel, rwf } from "../../constants/payments";
import { MapPanel } from "../../components/MapPanel";
import { TripChargesCard } from "../../components/TripChargesCard";
import { useLanguage } from "../../components/LanguageContext";
import { pickRideTime } from "../../utils/rideTime";

export function ClientRideDetailsScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { t } = useLanguage();
  const rideId = route.params?.rideId;
  const [ride, setRide] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await getRideById(rideId);
      setRide(res.data || res);
    } catch (e) {
      Alert.alert("Error", e.message || "Failed to load ride details");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [rideId]);

  useEffect(() => { load(); }, [load]);
  // Waiting and parking charges change while the trip runs: refresh them regularly.
  const live = ["accepted", "arrived", "picked_up", "in_progress"].includes(ride?.status);
  useEffect(() => {
    if (!live) return undefined;
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [live, load]);

  const onCancel = () => {
    Alert.alert("Cancel ride", "Are you sure you want to cancel this ride?", [
      { text: "No", style: "cancel" },
      { text: "Yes", style: "destructive", onPress: async () => {
        try { await cancelRide(rideId); setRefreshing(true); load(); } catch (e) { Alert.alert("Cancel failed", e.message || "Could not cancel ride"); }
      } }
    ]);
  };

  // Change the pickup time: the phone's calendar and clock on Android, a text box on iPhone.
  const onReschedule = () => {
    pickRideTime(t, (val) => {
      setRefreshing(true);
      rescheduleRide(rideId, val).then(() => { setRefreshing(false); load(); }).catch((e) => { setRefreshing(false); Alert.alert(t("Could not change the time"), e.message || ""); });
    }, ride?.requestedTime || "");
  };

  const onRebook = async () => {
    try {
      setRefreshing(true);
      await rebookRide(rideId);
      setRefreshing(false);
      Alert.alert("Re-booked", "Your journey has been re-booked.", [{ text: "OK", onPress: () => navigation.goBack() }]);
    } catch (e) {
      setRefreshing(false);
      Alert.alert("Re-book failed", e.message || "Could not re-book ride");
    }
  };

  const [payOpen, setPayOpen] = useState(false);
  const onPay = () => setPayOpen(true);

  const onCallDriver = () => {
    const phone = ride?.driver?.phone;
    if (!phone) { Alert.alert("No phone", "Driver phone number is not available."); return; }
    Alert.alert("Call driver", `Call ${ride.driver.name} at ${phone}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Call", onPress: () => { /* Linking.openURL(`tel:${phone}`) */ Alert.alert("Calling", `Dialing ${phone}...`); } }
    ]);
  };

  const onChat = () => {
    navigation.navigate("ClientChat", { rideId });
  };

  const statusColor = (status) => {
    switch (status) {
      case "completed": return Colors.success;
      case "cancelled": return Colors.danger;
      case "assigned": return Colors.primary;
      case "accepted": return Colors.primary;
      case "arrived": return Colors.accentDark;
      case "picked_up": return Colors.accentDark;
      case "in_progress": return Colors.accentDark;
      case "time_proposed": return "#c2410c";
      default: return Colors.textSecondary;
    }
  };

  const km = ride?.distance ? Number(ride.distance) : 0;
  const fare = Number(ride?.fare || 0);
  const driver = ride?.driver;
  const canCancel = ["requested", "accepted", "time_proposed", "assigned"].includes(ride?.status || "");
  const canPay = ride?.status !== "cancelled" && ride?.paymentStatus !== "paid" && fare > 0;
  const canReschedule = ["requested", "accepted", "assigned", "time_proposed"].includes(ride?.status || "");

  if (loading) {
    return (
      <View style={styles.container}>
        <StatusBar style="auto" backgroundColor={Colors.white} />
        <View style={styles.center}><ActivityIndicator color={Colors.primary} /></View>
      </View>
    );
  }

  if (!ride) {
    return (
      <View style={styles.container}>
        <StatusBar style="auto" backgroundColor={Colors.white} />
        <View style={styles.emptyCenter}>
          <MaterialCommunityIcons name="alert-circle-outline" size={48} color={Colors.textLight} />
          <Text style={styles.emptyTitle}>Ride not found</Text>
          <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
            <Text style={styles.backBtnText}>Go Back</Text>
          </TouchableOpacity>
          </View>
          {canCancel && (
            <TouchableOpacity style={styles.cancelStandaloneBtn} onPress={onCancel}>
              <MaterialCommunityIcons name="cancel" size={20} color="#fff" />
              <Text style={styles.cancelStandaloneText}>Cancel Booking</Text>
            </TouchableOpacity>
          )}
        </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} refreshControl={
        <ActivityIndicator style={{ marginTop: 20 }} animating={refreshing} size="small" />
      }>
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
            <MaterialCommunityIcons name="chevron-left" size={24} color={Colors.primary} />
          </TouchableOpacity>
          <View style={styles.headerInfo}>
            <Text style={styles.headerTitle}>Booking Details</Text>
            <Text style={styles.headerSub}>Reference: {ride._id}</Text>
          </View>
          <View style={styles.statusBadgeContainer}>
            <Text style={[styles.statusBadge, { backgroundColor: `${statusColor(ride.status)}20`, color: statusColor(ride.status) }]}>
              {String(ride.status || "").replace(/_/g, " ").toUpperCase()}
            </Text>
          </View>
        </View>

        {ride.otp ? (
          <View style={styles.otpCard}>
            <MaterialCommunityIcons name="shield-key-outline" size={22} color={Colors.primary} />
            <View style={styles.otpInfo}>
              <Text style={styles.otpLabel}>Trip code</Text>
              <Text style={styles.otpHint}>Give this code to your driver when you get in the car.</Text>
            </View>
            <Text style={styles.otpCode}>{ride.otp}</Text>
          </View>
        ) : null}

        <View style={styles.mapSection}>
          <MapPanel
            pickup={ride.pickup?.coordinates?.length === 2 ? { address: ride.pickup.address, latitude: ride.pickup.coordinates[1], longitude: ride.pickup.coordinates[0] } : null}
            dropoff={ride.dropoff?.coordinates?.length === 2 ? { address: ride.dropoff.address, latitude: ride.dropoff.coordinates[1], longitude: ride.dropoff.coordinates[0] } : null}
            driver={driver?.lastLocation?.coordinates?.length === 2 ? { address: driver.name || "Driver", latitude: driver.lastLocation.coordinates[1], longitude: driver.lastLocation.coordinates[0] } : null}
            height={200}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Journey</Text>
          <View style={styles.routeCard}>
            <View style={styles.routeStop}>
              <MaterialCommunityIcons name="navigation-variant" size={20} color={Colors.primary} />
              <View style={styles.stopInfo}>
                <Text style={styles.stopLabel}>Pickup</Text>
                <Text style={styles.stopAddress}>{ride.pickup?.address || "-"}</Text>
              </View>
            </View>
            <View style={styles.routeLine} />
            <View style={styles.routeStop}>
              <MaterialCommunityIcons name="map-marker" size={20} color={Colors.danger} />
              <View style={styles.stopInfo}>
                <Text style={styles.stopLabel}>Dropoff</Text>
                <Text style={styles.stopAddress}>{ride.dropoff?.address || "-"}</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Driver & Vehicle</Text>
          <View style={styles.driverCard}>
            <View style={styles.driverAvatar}>
              {driver?.profileImage ? (
              <Image source={{ uri: driver.profileImage }} style={styles.driverAvatarImage} />
            ) : (
                <MaterialCommunityIcons name="account" size={32} color={Colors.textLight} />
              )}
            </View>
            <View style={styles.driverInfo}>
              <Text style={styles.driverName}>{driver?.name || "Not assigned"}</Text>
              <Text style={styles.driverMeta}>{driver?.rating ? `Rating: ${Number(driver.rating).toFixed(1)}` : "Not yet rated"} <MaterialCommunityIcons name="star" size={12} color={Colors.accent} style={styles.starIcon} /></Text>
              <Text style={styles.driverMeta}>{driver?.isOnline ? "Online" : "Offline"}</Text>
            </View>
            <View style={styles.driverActions}>
              {driver && <TouchableOpacity style={styles.iconBtn} onPress={onCallDriver}>
                <MaterialCommunityIcons name="phone-outline" size={20} color={Colors.primary} />
              </TouchableOpacity>}
              <TouchableOpacity style={styles.iconBtn} onPress={onChat}>
                <MaterialCommunityIcons name="chat-outline" size={20} color={Colors.primary} />
              </TouchableOpacity>
            </View>
          </View>
          <View style={styles.driverCard}>
            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>{ride.categorySnapshot?.name ? "Vehicle category" : "Vehicle Type"}</Text>
              <Text style={styles.fieldValue}>{ride.categorySnapshot?.name ? `${ride.categorySnapshot.name}${ride.passengers ? ` · ${ride.passengers} pax` : ""}` : driver?.vehicleType || "-"}</Text>
            </View>
            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Registration</Text>
              <Text style={styles.fieldValue}>{ride.assignedPlateNumber || driver?.plateNumber || "-"}</Text>
            </View>
          </View>
        </View>

        <TripChargesCard ride={ride} onRide={setRide} />

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Fare & Payment</Text>
          <View style={styles.fareCard}>
            <View style={styles.fareRow}>
              <Text style={styles.fareLabel}>Distance</Text>
              <Text style={styles.fareValue}>{km > 0 ? `${km} km` : "Calculating..."}</Text>
            </View>
            <View style={styles.fareRow}>
              <Text style={styles.fareLabel}>{ride.extraCharges?.total ? "Trip fare" : "Base Fare"}</Text>
              <Text style={styles.fareValue}>{fare > 0 ? `${(ride.extraCharges?.total && ride.baseFare != null ? Number(ride.baseFare) : fare).toLocaleString()} RWF` : "Price on confirmation"}</Text>
            </View>
            {ride.extraCharges?.total ? (
              <>
                <View style={styles.fareRow}>
                  <Text style={styles.fareLabel}>Waiting & parking</Text>
                  <Text style={styles.fareValue}>{rwf(ride.extraCharges.total)}</Text>
                </View>
                <View style={styles.fareRow}>
                  <Text style={styles.fareLabel}>Total fare</Text>
                  <Text style={[styles.fareValue, { fontWeight: "800" }]}>{rwf(fare)}</Text>
                </View>
              </>
            ) : null}
            {km > 0 && fare > 0 && (
              <View style={styles.fareRow}>
                <Text style={styles.fareLabel}>Rate (2100 RWF/km)</Text>
                <Text style={styles.fareValue}>{km} km × 2100 RWF = {km * 2100} RWF</Text>
              </View>
            )}
            {ride.rentalUntil ? (
              <View style={styles.fareRow}>
                <Text style={styles.fareLabel}>Rental</Text>
                <Text style={[styles.fareValue, { flex: 1, textAlign: "right", marginLeft: 12 }]}>{ride.requestedTime} → {ride.rentalUntil}</Text>
              </View>
            ) : null}
            {ride.flightDetails ? (
              <View style={styles.fareRow}>
                <Text style={styles.fareLabel}>Flight Details</Text>
                <Text style={[styles.fareValue, { flex: 1, textAlign: "right", marginLeft: 12 }]}>{ride.flightDetails}</Text>
              </View>
            ) : null}
            <View style={styles.fareRow}>
              <Text style={styles.fareLabel}>Payment Method</Text>
              <Text style={styles.fareValue}>{methodLabel(ride.paymentMethod || "cash")}</Text>
            </View>
            <View style={styles.fareRow}>
              <Text style={styles.fareLabel}>Payment Status</Text>
              <Text style={[styles.fareValue, { color: ride.paymentStatus === "paid" ? Colors.success : Colors.textSecondary, fontWeight: "700" }]}>
                {PAYMENT_STATUS_LABEL[ride.paymentStatus || "pending"] || ride.paymentStatus}
              </Text>
            </View>
            {ride.voucherCode ? (
              <View style={styles.fareRow}>
                <Text style={styles.fareLabel}>Voucher</Text>
                <Text style={styles.fareValue}>{ride.voucherCode}{ride.discount ? ` (−${rwf(ride.discount)})` : ""}</Text>
              </View>
            ) : null}
            {ride.paymentStatus === "paid" ? (
              <View style={styles.fareRow}>
                <Text style={styles.fareLabel}>Amount paid</Text>
                <Text style={styles.fareValue}>{rwf(ride.amountPaid ?? fare)}</Text>
              </View>
            ) : null}
            {ride.paymentError && ride.paymentStatus !== "paid" ? <Text style={styles.payErrorText}>Last payment: {ride.paymentError}</Text> : null}
            {canPay && (
              <TouchableOpacity style={styles.payBtn} onPress={onPay}>
                <Text style={styles.payText}>{ride.paymentStatus === "processing" ? PAYMENT_STATUS_LABEL.processing : `Pay ${(ride.prepaid ? Math.max(0, fare - Number(ride.prepaid.amount || 0) - Number(ride.prepaid.discount || 0)) : fare).toLocaleString()} RWF`}</Text>
              </TouchableOpacity>
            )}
            {ride.paymentStatus === "paid" && (
              <View style={styles.paidBadge}>
                <MaterialCommunityIcons name="check-circle" size={16} color={Colors.success} />
                <Text style={styles.paidText}>Payment Confirmed</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Trip Timeline</Text>
          <View style={styles.timeline}>
            {(ride.statusHistory || []).map((h, idx) => {
              const isLast = idx === (ride.statusHistory || []).length - 1;
              return (
                <View key={String(h.status) + idx} style={styles.timelineRow}>
                  <View style={[styles.timelineDot, { backgroundColor: isLast ? Colors.primary : Colors.success }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.timelineStatus, isLast && { fontWeight: "800" }]}>{String(h.status || "").replace(/_/g, " ").toUpperCase()}</Text>
                    <Text style={styles.timelineMeta}>{new Date(h.at || h.createdAt).toLocaleString()}</Text>
                    {h.note && <Text style={styles.timelineNote}>{h.note}</Text>}
                  </View>
                  {!isLast && <View style={styles.timelineLine} />}
                </View>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Actions</Text>
          <View style={styles.actionsGrid}>
            {driver && canReschedule && (
              <TouchableOpacity style={styles.actionBtn} onPress={onReschedule}>
                <MaterialCommunityIcons name="clock-edit-outline" size={20} color={Colors.primary} />
                <Text style={styles.actionLabel}>Reschedule</Text>
              </TouchableOpacity>
            )}
            {canCancel && (
              <TouchableOpacity style={styles.actionBtn} onPress={onCancel}>
                <MaterialCommunityIcons name="cancel" size={20} color={Colors.danger} />
                <Text style={styles.actionLabel}>Cancel Ride</Text>
              </TouchableOpacity>
            )}
            {ride.status === "completed" && (
              <TouchableOpacity style={styles.actionBtn} onPress={onRebook}>
                <MaterialCommunityIcons name="refresh" size={20} color={Colors.primary} />
                <Text style={styles.actionLabel}>Book Again</Text>
              </TouchableOpacity>
            )}
            {driver && (
              <TouchableOpacity style={styles.actionBtn} onPress={onCallDriver}>
                <MaterialCommunityIcons name="phone-outline" size={20} color={Colors.primary} />
                <Text style={styles.actionLabel}>Call Driver</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <View style={{ paddingBottom: spacing.xl }} />
      </ScrollView>
      <PayRideSheet ride={ride} visible={payOpen} onClose={() => { setPayOpen(false); load(); }} onPaid={load} />
    </View>
  );
}

const styles = StyleSheet.create({
  otpCard: { flexDirection: "row", alignItems: "center", marginHorizontal: 16, marginTop: 12, padding: 14, borderRadius: 12, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.primary },
  otpInfo: { flex: 1, marginHorizontal: 10 },
  otpLabel: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary },
  otpHint: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  otpCode: { fontSize: 24, fontWeight: "800", letterSpacing: 4, color: Colors.primary },
  container: { flex: 1, backgroundColor: Colors.background },
  center: { padding: 32, alignItems: "center" },
  emptyCenter: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg },
  backBtn: { padding: spacing.sm },
  backBtnText: { fontSize: 14, fontWeight: "700", color: Colors.primary },
  headerRow: { flexDirection: "row", alignItems: "center", padding: spacing.md, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  headerInfo: { flex: 1 },
  headerTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary },
  headerSub: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  statusBadgeContainer: { alignItems: "flex-end" },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.full, fontSize: 10, fontWeight: "800", textTransform: "uppercase" },
  mapSection: { margin: spacing.md },
  section: { paddingHorizontal: spacing.md, marginBottom: spacing.md },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: Colors.textPrimary, marginBottom: spacing.sm },
  routeCard: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.md, elevation: 1, borderWidth: 1, borderColor: Colors.border },
  routeStop: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: spacing.md },
  routeStop: { flexDirection: "row", alignItems: "center", gap: 10 },
  routeLine: { width: 2, height: "100%", backgroundColor: Colors.border, marginHorizontal: 9 },
  stopLabel: { fontSize: 11, color: Colors.textSecondary, fontWeight: "700", textTransform: "uppercase" },
  stopAddress: { fontSize: 14, fontWeight: "700", color: Colors.textPrimary },
  driverCard: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.md, elevation: 1, borderWidth: 1, borderColor: Colors.border, marginBottom: spacing.sm },
  driverAvatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  driverAvatarImage: { width: "100%", height: "100%" },
  driverInfo: { flex: 1 },
  driverName: { fontSize: 16, fontWeight: "800", color: Colors.textPrimary },
  driverMeta: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  starIcon: { marginLeft: 4, marginTop: 1 },
  driverActions: { flexDirection: "row", gap: 8, marginTop: spacing.sm },
  iconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center" },
  fieldRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 },
  fieldLabel: { fontSize: 13, color: Colors.textSecondary },
  fieldValue: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary },
  fareCard: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.md, elevation: 1, borderWidth: 1, borderColor: Colors.border },
  fareRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 },
  fareLabel: { fontSize: 13, color: Colors.textSecondary },
  fareValue: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary },
  payBtn: { backgroundColor: Colors.primary, paddingVertical: 10, borderRadius: radius.md, alignItems: "center", marginTop: spacing.md },
  payText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  payErrorText: { color: Colors.danger, fontSize: 12, marginTop: 6 },
  paidBadge: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#dcfce7", paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.md, marginTop: spacing.sm },
  paidText: { color: "#166534", fontWeight: "800", fontSize: 13 },
  timeline: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.md, elevation: 1, borderWidth: 1, borderColor: Colors.border },
  timelineRow: { flexDirection: "row", marginBottom: spacing.sm },
  timelineDot: { width: 10, height: 10, borderRadius: 5, marginRight: 10, marginTop: 4 },
  timelineLine: { width: 2, height: "100%", backgroundColor: Colors.border, marginLeft: 4, marginTop: 14 },
  timelineStatus: { fontSize: 13, fontWeight: "800", color: Colors.textPrimary },
  timelineMeta: { fontSize: 11, color: Colors.textSecondary, marginTop: 2 },
  timelineNote: { fontSize: 11, color: Colors.primary, marginTop: 2 },
  actionsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actionBtn: { flex: 1, minWidth: 130, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, paddingVertical: 14, paddingHorizontal: 8, alignItems: "center", elevation: 1 },
  actionLabel: { fontSize: 12, fontWeight: "700", color: Colors.textPrimary, marginTop: 6 },
  cancelStandaloneBtn: { backgroundColor: Colors.danger, paddingVertical: 11, borderRadius: radius.md, alignItems: "center", marginTop: spacing.sm },
  cancelStandaloneText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, marginTop: spacing.md },
});
