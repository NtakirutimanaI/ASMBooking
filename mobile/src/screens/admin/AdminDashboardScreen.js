import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Platform,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { Colors, spacing, radius } from "../../theme/colors";
import { MOCK_ADMIN_STATS } from "../../data/mockData";

export function AdminDashboardScreen({ navigation }) {
  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}>
        <Text style={styles.title}>Admin Dashboard</Text>
      </View>
      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Total Users</Text>
          <Text style={styles.statValue}>{MOCK_ADMIN_STATS.totalUsers}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Total Drivers</Text>
          <Text style={styles.statValue}>{MOCK_ADMIN_STATS.totalDrivers}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Total Passengers</Text>
          <Text style={styles.statValue}>{MOCK_ADMIN_STATS.totalPassengers}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Total Rides</Text>
          <Text style={styles.statValue}>{MOCK_ADMIN_STATS.totalRides}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Completed Rides</Text>
          <Text style={styles.statValue}>{MOCK_ADMIN_STATS.completedRides}</Text>
        </View>
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Quick Actions</Text>
        <View style={styles.actionsRow}>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate("AdminUsers")}>
            <Text style={styles.actionIcon}>👥</Text>
            <Text style={styles.actionText}>Manage Users</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard} onPress={() => navigation.navigate("AdminRides")}>
            <Text style={styles.actionIcon}>🚗</Text>
            <Text style={styles.actionText}>Manage Rides</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionCard}>
            <Text style={styles.actionIcon}>💰</Text>
            <Text style={styles.actionText}>Earnings</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    padding: spacing.lg,
    backgroundColor: Colors.white,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  title: { fontSize: 20, fontWeight: "700", color: Colors.textPrimary },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  statCard: {
    width: "48%",
    backgroundColor: Colors.white,
    borderRadius: radius.md,
    padding: spacing.md,
    elevation: 1,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  statLabel: { fontSize: 12, color: Colors.textSecondary },
  statValue: { fontSize: 22, fontWeight: "800", color: Colors.textPrimary, marginTop: 4 },
  section: { paddingHorizontal: spacing.md, marginTop: 16 },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: Colors.textPrimary, marginBottom: 12 },
  actionsRow: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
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
  actionText: { fontSize: 12, fontWeight: "600", color: Colors.textPrimary },
});
