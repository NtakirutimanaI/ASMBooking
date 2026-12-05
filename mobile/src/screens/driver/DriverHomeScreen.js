import React, { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Switch,
  StyleSheet,
  Platform,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { Colors, spacing, radius } from "../../theme/colors";
import { MOCK_DRIVER } from "../../data/mockData";

export function DriverHomeScreen({ navigation }) {
  const [isOnline, setIsOnline] = useState(MOCK_DRIVER.isOnline);

  const toggleOnline = () => {
    setIsOnline(!isOnline);
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor={Colors.primary} />
      <View style={styles.header}>
        <View style={styles.greeting}>
          <Text style={styles.welcome}>Welcome back,</Text>
          <Text style={styles.name}>{MOCK_DRIVER.name}</Text>
        </View>
        <View style={styles.avatar}>PN</View>
      </View>
      <View style={styles.card}>
        <Text style={styles.statusTitle}>Driver Status</Text>
        <View style={styles.toggleRow}>
          <Text style={styles.toggleLabel}>Available for rides</Text>
          <Switch value={isOnline} onValueChange={toggleOnline} trackColor={{ false: Colors.border, true: Colors.success }} />
        </View>
        <Text style={styles.statusText}>{isOnline ? "You are online and accepting rides" : "You are offline"}</Text>
      </View>
      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Rating</Text>
          <Text style={styles.statValue}>{MOCK_DRIVER.rating}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Total Rides</Text>
          <Text style={styles.statValue}>{MOCK_DRIVER.totalRides}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Earnings</Text>
          <Text style={styles.statValue}>{MOCK_DRIVER.earnings.toLocaleString()} RWF</Text>
        </View>
      </View>
      <View style={styles.actions}>
        <TouchableOpacity style={styles.actionButton} onPress={() => navigation.navigate("DriverAvailability")}>
          <Text style={styles.actionText}>Set Availability</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionButton} onPress={() => navigation.navigate("DriverMyRides")}>
          <Text style={styles.actionText}>My Rides</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionButton} onPress={() => navigation.navigate("DriverProfile")}>
          <Text style={styles.actionText}>Profile</Text>
        </TouchableOpacity>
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
  card: {
    backgroundColor: Colors.white,
    borderRadius: radius.lg,
    padding: spacing.lg,
    margin: spacing.md,
    elevation: 2,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  statusTitle: { fontSize: 14, fontWeight: "600", color: Colors.textSecondary, marginBottom: 16 },
  toggleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  toggleLabel: { fontSize: 16, fontWeight: "600", color: Colors.textPrimary },
  statusText: { fontSize: 13, color: isOnline ? Colors.success : Colors.danger, marginTop: 8 },
  statsRow: { flexDirection: "row", gap: 10, paddingHorizontal: spacing.md },
  statCard: { flex: 1, backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, alignItems: "center", elevation: 1, shadowColor: Colors.shadow, shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2 },
  statLabel: { fontSize: 12, color: Colors.textSecondary },
  statValue: { fontSize: 18, fontWeight: "700", color: Colors.textPrimary, marginTop: 4 },
  actions: { padding: spacing.md, gap: 10 },
  actionButton: {
    backgroundColor: Colors.white,
    borderRadius: radius.md,
    padding: 16,
    alignItems: "center",
    elevation: 1,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  actionText: { fontSize: 14, fontWeight: "600", color: Colors.textPrimary },
});
