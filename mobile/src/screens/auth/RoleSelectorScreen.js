import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { Colors, spacing, radius } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";

const ROLES = [
  { key: "client", label: "Passenger", desc: "Book rides and travel", color: Colors.primary, icon: "🚗" },
  { key: "driver", label: "Driver", desc: "Accept rides and earn", color: Colors.accent, icon: "🚕" },
  { key: "admin", label: "Admin", desc: "Manage platform", color: Colors.success, icon: "🛠️" },
];

export function RoleSelectorScreen() {
  const { setUser } = useAuth();

  const selectRole = (role) => {
    const userMap = {
      client: { id: "1", name: "Jean Umunyana", email: "jean@example.com", phone: "+250 788 123 456", role: "passenger" },
      driver: { id: "d1", name: "Paul Ndayisaba", email: "paul@example.com", phone: "+250 788 987 654", role: "driver" },
      admin: { id: "a1", name: "Admin Superuser", email: "admin@asmbooking.com", phone: "+250 788 000 000", role: "admin" },
    };
    setUser(userMap[role]);
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor={Colors.primary} />
      <View style={styles.header}>
        <Text style={styles.title}>Select your role</Text>
        <Text style={styles.subtitle}>Choose how you want to use ASMBooking</Text>
      </View>
      <View style={styles.list}>
        {ROLES.map((role) => (
          <TouchableOpacity
            key={role.key}
            style={[styles.card, { borderLeftWidth: 4, borderLeftColor: role.color }]}
            onPress={() => selectRole(role.key)}
          >
            <View style={styles.icon}>{role.icon}</View>
            <View style={styles.info}>
              <Text style={styles.roleName}>{role.label}</Text>
              <Text style={styles.roleDesc}>{role.desc}</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { padding: spacing.lg, marginBottom: 24 },
  title: { fontSize: 24, fontWeight: "800", color: Colors.textPrimary },
  subtitle: { fontSize: 14, color: Colors.textSecondary, marginTop: 4 },
  list: { gap: 12, paddingHorizontal: spacing.md },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    elevation: 2,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  icon: { fontSize: 28, marginRight: spacing.md },
  info: { flex: 1 },
  roleName: { fontSize: 16, fontWeight: "700", color: Colors.textPrimary },
  roleDesc: { fontSize: 12, color: Colors.textSecondary },
  arrow: { fontSize: 20, color: Colors.textLight, fontWeight: "600" },
});
