// Promotions (sidebar): the discount vouchers the passenger can use. "Use" starts a trip with the
// voucher; the trip map checks it against the fare and applies it to the payment.
import React, { useCallback, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator, RefreshControl } from "../../ui/native";
import { useFocusEffect } from "@react-navigation/native";
import { getVouchers } from "../../services/api";
import { voucherText } from "../../constants/payments";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { useLanguage } from "../../components/LanguageContext";
import { BrandLoader } from "../../components/BrandLoader";

const GREY = "#7A868C";

export function ClientPromotionsScreen({ navigation }) {
  const { t } = useLanguage();
  const [vouchers, setVouchers] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(() => getVouchers().then((r) => setVouchers(r.data || [])).catch(() => setVouchers([])).finally(() => setRefreshing(false)), []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const use = (v) => navigation.navigate("PlanTrip", { from: Date.now(), voucherCode: v.code });

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[Colors.primary]} />}>
      <Text style={styles.title}>{t("Promotions")}</Text>
      <Text style={styles.subtitle}>{t("Discount vouchers for your rides")}</Text>

      {vouchers === null ? <BrandLoader /> : null}
      {(vouchers || []).map((v) => (
        <TouchableOpacity key={v.code} style={styles.ticket} onPress={() => use(v)} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={`${voucherText(v)} ${v.code}`} testID={`promo-${v.code}`}>
          <View style={styles.left}>
            <MaterialCommunityIcons name="ticket-percent" size={26} color={Colors.accent} />
            <Text style={styles.off} keepColor numberOfLines={2}>{voucherText(v)}</Text>
          </View>
          <View style={styles.notchTop} />
          <View style={styles.notchBottom} />
          <View style={styles.body}>
            <Text style={styles.code}>{v.code}</Text>
            {v.title ? <Text style={styles.name} numberOfLines={1}>{v.title}</Text> : null}
            <Text style={styles.meta}>{v.expiresAt ? t("Valid until {0}", { 0: new Date(v.expiresAt).toLocaleDateString() }) : t("No expiry date")} · {t("one use")}</Text>
          </View>
          <View style={styles.useBtn}><Text style={styles.useText} keepColor>{t("USE")}</Text></View>
        </TouchableOpacity>
      ))}

      {vouchers && !vouchers.length ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}><MaterialCommunityIcons name="gift-outline" size={38} color={Colors.primary} /></View>
          <Text style={styles.emptyTitle}>{t("No vouchers right now")}</Text>
          <Text style={styles.emptySub}>{t("New offers from DIRECT RIDE appear here. You can also enter a code on the payment page when you book.")}</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F4F6F7" },
  content: { padding: 16, paddingBottom: 36 },
  title: { fontSize: 21, fontWeight: "800", color: Colors.textPrimary },
  subtitle: { fontSize: 13, color: GREY, marginTop: 2, marginBottom: 14 },
  ticket: { flexDirection: "row", alignItems: "stretch", backgroundColor: Colors.white, borderRadius: 12, marginBottom: 12, overflow: "hidden", borderWidth: 1, borderColor: "#E9EDEF" },
  left: { width: 96, backgroundColor: Colors.primaryDark, alignItems: "center", justifyContent: "center", paddingVertical: 16, paddingHorizontal: 6, gap: 4 },
  off: { color: Colors.white, fontSize: 14, fontWeight: "900", textAlign: "center" },
  notchTop: { position: "absolute", left: 88, top: -8, width: 16, height: 16, borderRadius: 8, backgroundColor: "#F4F6F7" },
  notchBottom: { position: "absolute", left: 88, bottom: -8, width: 16, height: 16, borderRadius: 8, backgroundColor: "#F4F6F7" },
  body: { flex: 1, paddingHorizontal: 14, paddingVertical: 14, justifyContent: "center" },
  code: { fontSize: 17, fontWeight: "900", color: Colors.textPrimary, letterSpacing: 1 },
  name: { fontSize: 13.5, color: "#3D484E", marginTop: 2 },
  meta: { fontSize: 12, color: GREY, marginTop: 4 },
  useBtn: { alignSelf: "center", marginRight: 14, paddingHorizontal: 14, height: 34, borderRadius: 4, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  useText: { color: Colors.white, fontSize: 13, fontWeight: "900", letterSpacing: 0.5 },
  empty: { alignItems: "center", paddingTop: 40, paddingHorizontal: 24 },
  emptyIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: "#E0F0F4", alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, marginTop: 18 },
  emptySub: { fontSize: 14, color: GREY, marginTop: 6, textAlign: "center", lineHeight: 20 },
});
