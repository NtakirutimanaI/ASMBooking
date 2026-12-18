import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { AdminMenuButton } from "../../components/AdminMenuButton";

export function AdminSectionScreen({ title, icon = "settings-outline", description = "This admin module is ready for additional tools and workflows." }) {
  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <AdminMenuButton />
          <View style={styles.headerText}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>DIRECT RIDE admin console</Text>
          </View>
        </View>
      </View>
      <View style={styles.content}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <MaterialCommunityIcons name={icon} size={32} color={Colors.primary} />
          </View>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.cardText}>{description}</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  headerText: { flex: 1 },
  title: { fontSize: 24, fontWeight: "800", color: Colors.textPrimary },
  subtitle: { fontSize: 13, color: Colors.textSecondary, marginTop: 4 },
  content: { padding: spacing.lg },
  card: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.lg, alignItems: "center", borderWidth: 1, borderColor: Colors.border },
  iconWrap: { width: 72, height: 72, borderRadius: 24, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  cardTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, textAlign: "center" },
  cardText: { fontSize: 13, color: Colors.textSecondary, lineHeight: 20, textAlign: "center", marginTop: 8 },
});