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

export function DriverAvailabilityScreen({ navigation }) {
  const [isOnline, setIsOnline] = useState(true);

  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}>
        <TouchableOpacity style={styles.back} onPress={() => navigation.goBack()}>
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Availability</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.titleText}>Set your availability</Text>
        <Text style={styles.subtitle}>Toggle online to start receiving ride requests.</Text>
        <View style={styles.toggleRow}>
          <Text style={styles.toggleLabel}>Online</Text>
          <Switch value={isOnline} onValueChange={setIsOnline} trackColor={{ false: Colors.border, true: Colors.success }} />
        </View>
        <Text style={styles.statusText}>
          {isOnline ? "You are online and available for rides" : "You are offline. Ride requests are paused."}
        </Text>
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
  titleText: { fontSize: 20, fontWeight: "700", color: Colors.textPrimary, marginBottom: 8 },
  subtitle: { fontSize: 14, color: Colors.textSecondary, marginBottom: 24 },
  toggleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  toggleLabel: { fontSize: 18, fontWeight: "600", color: Colors.textPrimary },
  statusText: { fontSize: 13, color: isOnline ? Colors.success : Colors.danger, marginTop: 12 },
});
