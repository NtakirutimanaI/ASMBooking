import React from "react";
import { View, Text, TouchableOpacity, StyleSheet, Linking } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";

export function ClientPromotionsScreen() {
  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>Promotions</Text>
        <Text style={styles.subtitle}>Offers, rides and partner deals</Text>
      </View>

      <View style={styles.content}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <MaterialCommunityIcons name="gift-outline" size={30} color={Colors.primary} />
          </View>
          <Text style={styles.cardTitle}>No active promotions</Text>
          <Text style={styles.cardText}>When DIRECT RIDE adds an offer, it will appear here with the code and details you need.</Text>
        </View>

        <View style={styles.helpCard}>
          <MaterialCommunityIcons name="headset" size={24} color={Colors.white} />
          <Text style={styles.helpTitle}>Need an offer?</Text>
          <Text style={styles.helpText}>Contact your DIRECT RIDE admin or support for partner promotions.</Text>
          <TouchableOpacity style={styles.linkButton} onPress={() => Linking.openURL("https://www.arrivalstayandmove.com")}>
            <Text style={styles.linkText}>Visit arrivalstayandmove.com</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  title: { fontSize: 24, fontWeight: "800", color: Colors.textPrimary },
  subtitle: { fontSize: 13, color: Colors.textSecondary, marginTop: 4 },
  content: { padding: spacing.lg, gap: 12 },
  card: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.lg, alignItems: "center", borderWidth: 1, borderColor: Colors.border },
  iconWrap: { width: 68, height: 68, borderRadius: 22, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  cardTitle: { fontSize: 17, fontWeight: "800", color: Colors.textPrimary, textAlign: "center" },
  cardText: { fontSize: 13, color: Colors.textSecondary, lineHeight: 20, textAlign: "center", marginTop: 8 },
  helpCard: { backgroundColor: Colors.primary, borderRadius: radius.lg, padding: spacing.lg, gap: 6 },
  helpTitle: { color: Colors.white, fontSize: 17, fontWeight: "800", marginTop: 4 },
  helpText: { color: "rgba(255,255,255,0.86)", fontSize: 13, lineHeight: 20 },
  linkButton: { alignSelf: "flex-start", marginTop: 8, paddingVertical: 6 },
  linkText: { color: "#fbbf24", fontWeight: "800", fontSize: 13 },
});