import React from "react";
import { View, Text, SafeAreaView, StyleSheet } from "react-native";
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
            <Text style={styles.subtitle}>{description}</Text>
          </View>
          <MaterialCommunityIcons name={icon} size={28} color={Colors.primary} style={styles.icon} />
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

        <View style={styles.emptyHint}>
          <MaterialCommunityIcons name="information-outline" size={20} color={Colors.textLight} />
          <Text style={styles.emptyText}>No additional actions available in this module yet.</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  headerText: { flex: 1 },
  icon: { marginRight: 8 },
  title: { fontSize: 20, fontWeight: "700", color: Colors.textPrimary },
  subtitle: { fontSize: 12, color: Colors.textSecondary, marginTop: 4 },
  content: { padding: spacing.lg },
  card: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.lg, alignItems: "center", borderWidth: 1, borderColor: Colors.border },
  iconWrap: { width: 72, height: 72, borderRadius: 24, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  cardTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, textAlign: "center" },
  cardText: { fontSize: 13, color: Colors.textSecondary, lineHeight: 20, textAlign: "center", marginTop: 8 },
  emptyHint: { marginTop: 30, alignItems: "center", paddingHorizontal: spacing.lg },
  emptyText: { color: Colors.textLight, fontSize: 13, marginTop: 6, textAlign: "center" },
});
