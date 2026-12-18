import React from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from "react-native";
import { StatusBar } from "expo-status-bar";
import { Colors, spacing, radius } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";

const ROLES = [
  { key: "client", label: "Passenger", desc: "Book rides and travel", color: Colors.primary, email: "passenger@asmbooking.com", password: "Passenger@123" },
  { key: "driver", label: "Driver", desc: "Accept rides and earn", color: Colors.accent, email: "driver@asmbooking.com", password: "Driver@123" },
  { key: "admin", label: "Admin", desc: "Manage platform", color: Colors.success, email: "info@directride.com", password: "DIRECTRIDE123@" },
];

export function RoleSelectorScreen({ navigation }) {
  const { login } = useAuth();

  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor={Colors.primary} />
      <View style={styles.header}>
        <Text style={styles.title}>Quick test login</Text>
        <Text style={styles.subtitle}>Use seeded accounts for testing</Text>
      </View>
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        {ROLES.map((role) => (
          <TouchableOpacity
            key={role.key}
            style={[styles.card, { borderLeftWidth: 4, borderLeftColor: role.color }]}
            onPress={() => login(role.email, role.password).catch(() => navigation.navigate("Login"))}
          >
            <View style={styles.info}>
              <Text style={styles.roleName}>{role.label}</Text>
              <Text style={styles.roleDesc}>{role.email}</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { padding: spacing.lg, marginBottom: 12 },
  title: { fontSize: 24, fontWeight: "800", color: Colors.textPrimary },
  subtitle: { fontSize: 14, color: Colors.textSecondary, marginTop: 4 },
  list: { gap: 12, paddingHorizontal: spacing.md, paddingBottom: 32 },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    elevation: 2,
  },
  info: { flex: 1 },
  roleName: { fontSize: 16, fontWeight: "700", color: Colors.textPrimary },
  roleDesc: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  arrow: { fontSize: 20, color: Colors.textLight, fontWeight: "600" },
});
