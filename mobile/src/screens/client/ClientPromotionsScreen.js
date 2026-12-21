import React, { useCallback, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Linking, ScrollView, ActivityIndicator } from "../../ui/native";
import { useFocusEffect } from "@react-navigation/native";
import { getVouchers } from "../../services/api";
import { voucherText } from "../../constants/payments";
import { SafeAreaView } from "../../ui/safeArea";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors, spacing, radius } from "../../theme/colors";

export function ClientPromotionsScreen({ navigation }) {
  const [vouchers, setVouchers] = useState(null);
  useFocusEffect(useCallback(() => {
    getVouchers().then((r) => setVouchers(r.data || [])).catch(() => setVouchers([]));
  }, []));
  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>Promotions</Text>
        <Text style={styles.subtitle}>Discount vouchers you can use on your rides</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {vouchers === null ? <ActivityIndicator color={Colors.primary} /> : null}
        {(vouchers || []).map((v) => (
          <TouchableOpacity key={v.code} style={styles.voucher} onPress={() => navigation.navigate("BookRide", { voucherCode: v.code, from: Date.now() })} accessibilityRole="button" accessibilityLabel={`Book a ride with voucher ${v.code}`}>
            <View style={styles.voucherIcon}><MaterialCommunityIcons name="ticket-percent" size={22} color={Colors.white} /></View>
            <View style={styles.voucherBody}>
              <Text style={styles.voucherOff}>{voucherText(v)}</Text>
              <Text style={styles.voucherCode}>{v.code}{v.title ? ` · ${v.title}` : ""}</Text>
              <Text style={styles.voucherMeta}>{v.expiresAt ? `Valid until ${new Date(v.expiresAt).toLocaleDateString()}` : "No expiry date"} · one use per passenger</Text>
            </View>
            <Text style={styles.voucherUse}>Use</Text>
          </TouchableOpacity>
        ))}
        {vouchers && !vouchers.length ? (
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <MaterialCommunityIcons name="gift-outline" size={30} color={Colors.primary} />
          </View>
          <Text style={styles.cardTitle}>No vouchers right now</Text>
          <Text style={styles.cardText}>When DIRECT RIDE adds a discount voucher, it will appear here. You can also enter a code in Wallet, Book Ride or when you pay.</Text>
        </View>
        ) : null}

        <View style={styles.helpCard}>
          <MaterialCommunityIcons name="headset" size={24} color={Colors.white} />
          <Text style={styles.helpTitle}>Need an offer?</Text>
          <Text style={styles.helpText}>Contact your DIRECT RIDE admin or support for partner promotions.</Text>
          <TouchableOpacity style={styles.linkButton} onPress={() => Linking.openURL("https://www.directride.com")}>
            <Text style={styles.linkText}>Visit directride.com</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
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
  voucher: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: Colors.white, borderRadius: radius.lg, padding: 12, borderWidth: 1, borderColor: Colors.border, borderStyle: "dashed" },
  voucherIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: Colors.accent, alignItems: "center", justifyContent: "center" },
  voucherBody: { flex: 1 },
  voucherOff: { fontSize: 16, fontWeight: "800", color: Colors.textPrimary },
  voucherCode: { fontSize: 12.5, fontWeight: "700", color: Colors.primary, marginTop: 1, letterSpacing: 0.4 },
  voucherMeta: { fontSize: 11, color: Colors.textSecondary, marginTop: 2 },
  voucherUse: { color: Colors.primary, fontWeight: "800", fontSize: 13 },
});