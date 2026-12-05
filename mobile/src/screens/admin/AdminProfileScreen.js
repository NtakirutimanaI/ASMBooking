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

export function AdminProfileScreen({ navigation }) {
  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}>
        <TouchableOpacity style={styles.back} onPress={() => navigation.goBack()}>
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Admin Profile</Text>
      </View>
      <View style={styles.card}>
        <View style={styles.avatarRow}>
          <View style={styles.avatar}>AS</Text>
          <View style={styles.avatarInfo}>
            <Text style={styles.avatarName}>Admin Superuser</Text>
            <Text style={styles.avatarEmail}>admin@asmbooking.com</Text>
          </View>
        </View>
        <View style={styles.divider} />
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuTitle}>Platform Settings</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuTitle}>Driver Verification</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuTitle}>Payment Settings</Text>
          <Text style={styles.menuArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem}>
          <Text style={styles.menuTitle}>Notifications</Text>
          <Text style={styles.menuArrow}>›</Text>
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
  menuItem: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 14 },
  menuTitle: { fontSize: 15, color: Colors.textPrimary },
  menuArrow: { color: Colors.textLight },
  logoutItem: { paddingVertical: 14 },
  logoutText: { fontSize: 15, color: Colors.danger, fontWeight: "600" },
});
