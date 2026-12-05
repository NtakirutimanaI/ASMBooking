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
import { MOCK_USER } from "../../data/mockData";

export function ClientProfileScreen({ navigation }) {
  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}>
        <TouchableOpacity style={styles.back} onPress={() => navigation.goBack()}>
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Profile</Text>
      </View>
      <View style={styles.card}>
        <View style={styles.avatarRow}>
          <View style={styles.avatar}>JU</View>
          <View style={styles.avatarInfo}>
            <Text style={styles.avatarName}>{MOCK_USER.name}</Text>
            <Text style={styles.avatarEmail}>{MOCK_USER.email}</Text>
          </View>
        </View>
        <View style={styles.divider} />
        <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate("EditProfile")}>
          <Text style={styles.menuTitle}>Edit Profile</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuTitle}>Payment Methods</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuTitle}>Ride History</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuTitle}>Help & Support</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <View style={styles.divider} />
        <TouchableOpacity style={styles.logoutItem} onPress={() => navigation.navigate("Login")}>
          <Text style={styles.logoutText}>Log Out</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.statsRow}>
        <View style={styles.statItem}>
          <Text style={styles.statLabel}>Rating</Text>
          <Text style={styles.statValue}>{MOCK_USER.rating}</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statLabel}>Total Rides</Text>
          <Text style={styles.statValue}>{MOCK_USER.totalRides}</Text>
        </View>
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
  menuItem: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 14 },
  menuTitle: { fontSize: 15, color: Colors.textPrimary },
  menuArrow: { color: Colors.textLight },
  logoutItem: { paddingVertical: 14 },
  logoutText: { fontSize: 15, color: Colors.danger, fontWeight: "600" },
  statsRow: { flexDirection: "row", paddingHorizontal: spacing.md, gap: 12 },
  statItem: { flex: 1, alignItems: "center", paddingVertical: 16, backgroundColor: Colors.white, borderRadius: radius.md },
  statLabel: { fontSize: 12, color: Colors.textSecondary },
  statValue: { fontSize: 18, fontWeight: "700", color: Colors.textPrimary, marginTop: 4 },
});
