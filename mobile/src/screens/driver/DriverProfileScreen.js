import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { Colors, spacing, radius } from "../../theme/colors";
import { MOCK_DRIVER } from "../../data/mockData";

export function DriverProfileScreen({ navigation }) {
  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}>
        <TouchableOpacity style={styles.back} onPress={() => navigation.goBack()}>
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Driver Profile</Text>
      </View>
      <View style={styles.card}>
        <View style={styles.avatarRow}>
          <View style={styles.avatar}>PN</View>
          <View style={styles.avatarInfo}>
            <Text style={styles.avatarName}>{MOCK_DRIVER.name}</Text>
            <Text style={styles.avatarEmail}>{MOCK_DRIVER.email}</Text>
          </View>
        </View>
        <View style={styles.divider} />
        <View style={styles.sectionTitle}>Vehicle Details</View>
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuLabel}>Vehicle Type</Text>
          <Text style={styles.menuValue}>{MOCK_DRIVER.vehicleType}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuLabel}>Model</Text>
          <Text style={styles.menuValue}>{MOCK_DRIVER.vehicleModel}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuLabel}>Plate Number</Text>
          <Text style={styles.menuValue}>{MOCK_DRIVER.vehicleNumber}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuLabel}>Color</Text>
          <Text style={styles.menuValue}>{MOCK_DRIVER.vehicleColor}</Text>
        </TouchableOpacity>
        <View style={styles.divider} />
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuLabel}>Phone</Text>
          <Text style={styles.menuValue}>{MOCK_DRIVER.phone}</Text>
        </TouchableOpacity>
        <View style={styles.divider} />
        <TouchableOpacity style={styles.logoutItem} onPress={() => navigation.navigate("Login")}>
          <Text style={styles.logoutText}>Log Out</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.lg,
    backgroundColor: Colors.white,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  back: { padding: 8 },
  backText: { fontSize: 24, color: Colors.textPrimary },
  title: { fontSize: 20, fontWeight: "700", color: Colors.textPrimary, flex: 1 },
  card: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.lg, margin: spacing.md },
  avatarRow: { flexDirection: "row", alignItems: "center", marginBottom: spacing.lg },
  avatar: { width: 60, height: 60, borderRadius: radius.full, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  avatarInfo: { marginLeft: spacing.md },
  avatarName: { fontSize: 18, fontWeight: "700", color: Colors.textPrimary },
  avatarEmail: { fontSize: 14, color: Colors.textSecondary },
  divider: { height: 1, backgroundColor: Colors.divider, marginVertical: spacing.md },
  sectionTitle: { fontSize: 14, fontWeight: "600", color: Colors.textSecondary, marginBottom: 8 },
  menuItem: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 14 },
  menuLabel: { fontSize: 15, color: Colors.textSecondary },
  menuValue: { fontSize: 15, color: Colors.textPrimary, fontWeight: "600" },
  logoutItem: { paddingVertical: 14 },
  logoutText: { fontSize: 15, color: Colors.danger, fontWeight: "600" },
});
