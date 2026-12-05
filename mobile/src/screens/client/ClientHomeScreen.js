import React from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Platform,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { Colors, spacing, radius } from "../../theme/colors";
import { MOCK_RIDES } from "../../data/mockData";

export function ClientHomeScreen({ navigation }) {
  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}>
        <View style={styles.greeting}>
          <Text style={styles.welcome}>Welcome back,</Text>
          <Text style={styles.name}>Jean Umunyana</Text>
        </View>
        <View style={styles.avatar}>JU</View>
      </View>
      <View style={styles.quickActions}>
        <TouchableOpacity style={[styles.actionCard, { backgroundColor: Colors.primary }]} onPress={() => navigation.navigate("BookRide")}>
          <Text style={styles.actionIcon}>🚗</Text>
          <Text style={styles.actionTitle}>Book a Ride</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate("MyRides")}>
          <Text style={styles.actionIcon}>📋</Text>
          <Text style={styles.actionTitle}>My Rides</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionCard}>
          <Text style={styles.actionIcon}>💳</Text>
          <Text style={styles.actionTitle}>Payment</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionCard}>
          <Text style={styles.actionIcon}>🆘</Text>
          <Text style={styles.actionTitle}>Support</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Recent Rides</Text>
        <FlatList
          data={MOCK_RIDES}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.rideCard} onPress={() => navigation.navigate("RideDetail", { ride: item })}>
              <View style={styles.rideInfo}>
                <Text style={styles.rideRoute}>{item.pickup} → {item.dropoff}</Text>
                <Text style={styles.rideMeta}>{item.date} • {item.distance} • {item.duration}</Text>
              </View>
              <View style={styles.rideRight}>
                <Text style={[styles.ridePrice, { color: item.status === "completed" ? Colors.success : Colors.primary }]}>{item.fare} RWF</Text>
                <Text style={styles.rideStatus}>{item.status}</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.lg,
    backgroundColor: Colors.white,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  greeting: { flex: 1 },
  welcome: { fontSize: 14, color: Colors.textSecondary },
  name: { fontSize: 20, fontWeight: "700", color: Colors.textPrimary },
  avatar: { width: 36, height: 36, borderRadius: radius.full, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  quickActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: 12,
  },
  actionCard: {
    width: "48%",
    backgroundColor: Colors.white,
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: "center",
    elevation: 1,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  actionIcon: { fontSize: 24, marginBottom: 6 },
  actionTitle: { fontSize: 12, fontWeight: "600", color: Colors.textPrimary },
  section: { paddingHorizontal: spacing.md },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: Colors.textPrimary, marginBottom: 12 },
  rideCard: {
    backgroundColor: Colors.white,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    elevation: 1,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  rideInfo: { flex: 1 },
  rideRoute: { fontSize: 14, fontWeight: "600", color: Colors.textPrimary },
  rideMeta: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  rideRight: { alignItems: "flex-end" },
  ridePrice: { fontSize: 16, fontWeight: "700" },
  rideStatus: { fontSize: 11, fontWeight: "600", color: Colors.textLight, textTransform: "uppercase" },
});
