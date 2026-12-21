import React, { useCallback, useState } from "react";
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator,
  RefreshControl, Alert, SafeAreaView, StatusBar,
} from "../../ui/native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors, spacing, radius } from "../../theme/colors";
import {
  getDriverRides,
  getNotifications,
  acceptRide,
  arriveRide,
  confirmPickup,
  startTrip,
  completeRide,
} from "../../services/api";

const NAVY = "#101C32";
const GREEN = "#16A34A";
const LIGHT_GREEN = "#DCFCE7";
const BACKGROUND = "#F5F7FA";
const MUTED = "#64748B";
const BORDER = "#E2E8F0";
const WHITE = "#FFFFFF";
const RED = "#DC2626";
const ORANGE = "#D97706";
const BLUE = "#2563EB";

const formatMoney = (value) =>
  value == null ? "--" : `${Number(value).toLocaleString()} RWF`;

export function DriverMyRidesScreen() {
  const navigation = useNavigation();
  const parentNav = navigation.getParent();
  const [rides, setRides] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const [ridesRes, notifRes] = await Promise.all([
        getDriverRides(),
        getNotifications().catch(() => ({ data: [] })),
      ]);
      setRides((ridesRes.data || []).filter((r) => r.status !== "cancelled"));
      setNotifications((notifRes.data || []).slice(0, 6));
    } catch (e) {
      setError(e.message || "Failed to load rides");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      const t = setInterval(load, 30000);
      return () => clearInterval(t);
    }, [load])
  );

  const act = async (fn, id, msg) => {
    try {
      await fn(id);
      load();
    } catch (e) {
      Alert.alert(msg, e.message || "Action failed");
    }
  };

  const getRideId = (ride) => ride?._id || ride?.id;

  const canAccept = (ride) => ["assigned", "requested", "time_proposed"].includes(ride.status);

  const renderItem = ({ item }) => {
    const key = getRideId(item);
    const status = String(item.status || "").replace(/_/g, " ");
    const passengerName = item.passenger?.name || "Passenger";
    const pickupAddr = item.pickup?.address || "-";
    const dropoffAddr = item.dropoff?.address || "-";
    const scheduledTime = item.scheduledTime || item.requestedTime || "Not specified";

    return (
      <TouchableOpacity key={key} style={styles.rideCard} activeOpacity={0.85} onPress={() => navigation?.navigate("DriverTrip", { rideId: key })}>
        <View style={styles.rideInfo}>
          <View style={styles.statusPill}>
            <Text style={styles.statusText}>{status.toUpperCase()}</Text>
          </View>
          <Text style={styles.ridePassenger}>{passengerName}</Text>
          <Text style={styles.rideRoute}>{pickupAddr} ? {dropoffAddr}</Text>
          <Text style={styles.rideMeta}>Pickup time: {scheduledTime}</Text>
          <Text style={styles.rideMeta}>Distance: {item.distance || 0} km • Fare: {formatMoney(item.fare)}</Text>
          {item.categorySnapshot?.name ? <Text style={styles.rideMeta}>Category: {item.categorySnapshot.name}{item.passengers ? ` • ${item.passengers} passenger${item.passengers === 1 ? "" : "s"}` : ""}</Text> : null}
          {item.assignedPlateNumber ? <Text style={styles.plate}>Plate: {item.assignedPlateNumber}</Text> : null}
          <Text style={styles.rideMeta}>Passenger phone: {item.passenger?.phone || "-"}</Text>
          {item.statusHistory && item.statusHistory.length > 0 ? (
            <Text style={styles.hist}>Last: {String(item.statusHistory[item.statusHistory.length - 1]?.status || "").replace(/_/g, " ")}</Text>
          ) : null}
        </View>
        <View style={styles.rideRight}>
          <Text style={[styles.ridePrice, { color: item.status === "completed" ? GREEN : NAVY }]}>{formatMoney(item.fare)}</Text>
          <Text style={[styles.rideStatus, { color: statusColor(item.status) }]}>{status}</Text>
          <TouchableOpacity style={styles.chatBtn} onPress={() => parentNav?.navigate("DriverChat", { rideId: key })}>
            <MaterialCommunityIcons name="chat-outline" size={14} color={BLUE} />
            <Text style={styles.chatText}>Chat</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.actionButtons}>
          {canAccept(item) && (
            <TouchableOpacity style={styles.acceptButton} onPress={() => act(acceptRide, key, "Accept failed")}>
              <Text style={styles.acceptText}>Accept</Text>
            </TouchableOpacity>
          )}
          {item.status === "accepted" && (
            <TouchableOpacity style={styles.stepBtn} onPress={() => act(arriveRide, key, "Failed")}>
              <Text style={styles.acceptText}>Arrived</Text>
            </TouchableOpacity>
          )}
          {item.status === "arrived" && (
            <TouchableOpacity style={styles.stepBtn} onPress={() => act(confirmPickup, key, "Failed")}>
              <Text style={styles.acceptText}>Confirm pickup</Text>
            </TouchableOpacity>
          )}
          {item.status === "picked_up" && (
            <TouchableOpacity style={styles.stepBtn} onPress={() => act(startTrip, key, "Failed")}>
              <Text style={styles.acceptText}>Start trip</Text>
            </TouchableOpacity>
          )}
          {item.status === "in_progress" && (
            <TouchableOpacity style={[styles.acceptButton, { backgroundColor: GREEN }]} onPress={() => act(completeRide, key, "Complete failed")}>
              <Text style={styles.acceptText}>Complete</Text>
            </TouchableOpacity>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const statusColor = (status) => {
    switch (status) {
      case "completed": return GREEN;
      case "cancelled": return RED;
      default: return ORANGE;
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={WHITE} />
      <View style={styles.header}>
        <Text style={styles.title}>My Trips</Text>
        <Text style={styles.subtitle}>Manage your current and past bookings</Text>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={GREEN} />
        </View>
      ) : (
        <FlatList
          contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: 20 }}
          data={rides}
          keyExtractor={(item) => String(getRideId(item))}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[GREEN]} />
          }
          ListHeaderComponent={notifications.length ? (
            <View style={styles.noticeBox}>
              <View style={styles.noticeHeaderRow}>
                <MaterialCommunityIcons name="bell-outline" size={18} color="#155e75" />
                <Text style={styles.noticeTitle}>Admin notifications</Text>
              </View>
              {notifications.map((n) => (
                <Text key={n._id || n.title + n.createdAt} style={styles.noticeMsg}>• {n.title}: {n.message}</Text>
              ))}
            </View>
          ) : null}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}>
                <MaterialCommunityIcons name="map-marker-path" size={48} color="#94A3B8" />
              </View>
              <Text style={styles.emptyTitle}>No trips yet</Text>
              <Text style={styles.emptyDescription}>Your accepted and completed rides will appear here.</Text>
            </View>
          }
          renderItem={renderItem}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },

  header: {
    padding: spacing.lg,
    backgroundColor: WHITE,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },

  title: {
    fontSize: 20,
    fontWeight: "900",
    color: NAVY,
  },

  subtitle: {
    fontSize: 12,
    color: MUTED,
    marginTop: 4,
  },

  error: {
    color: RED,
    padding: spacing.md,
    backgroundColor: "#FEE2E2",
    borderRadius: radius.md,
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
  },

  center: {
    padding: 32,
    alignItems: "center",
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

  noticeBox: {
    marginTop: spacing.md,
    backgroundColor: "#ECFEFF",
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#A5F3FC",
    marginBottom: 8,
  },

  noticeHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 6,
  },

  noticeTitle: {
    fontWeight: "900",
    color: "#155e75",
    fontSize: 13,
  },

  noticeMsg: {
    fontSize: 12,
    color: "#0F766E",
    marginTop: 4,
  },

  rideCard: {
    backgroundColor: WHITE,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: BORDER,
    flexDirection: "row",
    justifyContent: "space-between",
  },

  rideInfo: {
    flex: 1,
    paddingRight: 10,
  },

  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    backgroundColor: "#F1F5F9",
    alignSelf: "flex-start",
  },

  statusText: {
    fontSize: 10,
    fontWeight: "900",
    color: MUTED,
    textTransform: "uppercase",
  },

  ridePassenger: {
    fontSize: 14,
    fontWeight: "800",
    color: NAVY,
    marginTop: 6,
  },

  rideRoute: {
    fontSize: 13,
    color: MUTED,
    marginTop: 4,
  },

  rideMeta: {
    fontSize: 11,
    color: MUTED,
    marginTop: 4,
  },

  plate: {
    fontSize: 12,
    color: NAVY,
    marginTop: 4,
    fontWeight: "800",
  },

  hist: {
    fontSize: 11,
    color: MUTED,
    marginTop: 6,
    fontStyle: "italic",
  },

  rideRight: {
    alignItems: "flex-end",
    width: 120,
  },

  ridePrice: {
    fontSize: 15,
    fontWeight: "900",
    marginTop: 6,
  },

  rideStatus: {
    fontSize: 10,
    fontWeight: "800",
    marginTop: 4,
    textTransform: "uppercase",
  },

  chatBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#E0F2FE",
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 6,
  },

  chatText: {
    color: "#0369A1",
    fontSize: 11,
    fontWeight: "800",
  },

  actionButtons: {
    marginTop: 10,
    gap: 8,
  },

  acceptButton: {
    backgroundColor: NAVY,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 6,
    minWidth: 100,
    alignItems: "center",
  },

  stepBtn: {
    backgroundColor: ORANGE,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 6,
    minWidth: 100,
    alignItems: "center",
  },

  acceptText: {
    color: WHITE,
    fontSize: 12,
    fontWeight: "800",
  },
});
