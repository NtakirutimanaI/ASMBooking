// Bills & receipts (sidebar). Passengers: a receipt for every paid ride (a PDF made when
// opened) and the bills DIRECT RIDE issued to them. Drivers: the bills and statements issued
// to them. Tapping one saves or shares the PDF.
import React, { useCallback, useMemo, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl, Alert } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { StatusBar } from "../../ui/statusBar";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { getMyBills, getMyRides } from "../../services/api";
import { methodLabel } from "../../constants/payments";
import { shareDocumentFile } from "../../utils/documents";
import { Pager, usePaged } from "../../components/Pager";
import { useLanguage } from "../../components/LanguageContext";
import { NotificationBell } from "../../components/NotificationBell";
import { BrandLoader } from "../../components/BrandLoader";
import { PassengerBrandBar, usePassengerBrand } from "../../components/PassengerBrandBar";

const GREY = "#7A868C";
const BILL_STATUS = {
  issued: { label: "Issued", color: "#15803D", soft: "#DCFCE7" },
  void: { label: "Void", color: "#B91C1C", soft: "#FEE2E2" },
  superseded: { label: "Replaced", color: "#64748B", soft: "#EEF1F2" },
};
const num = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const day = (v) => (v ? new Date(v).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "");
const idOf = (r) => String(r?._id || r?.id || "");
const refOf = (r) => idOf(r).slice(-6).toUpperCase();

export function MyBillsScreen({ navigation }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const brand = usePassengerBrand();
  const passenger = user?.role === "passenger";
  const [bills, setBills] = useState(null);
  const [paid, setPaid] = useState(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState("");
  const [tab, setTab] = useState(passenger ? "receipts" : "bills");

  const load = useCallback(async () => {
    setError("");
    const [b, r] = await Promise.allSettled([getMyBills(), passenger ? getMyRides() : Promise.resolve({ data: [] })]);
    if (b.status === "fulfilled") setBills(b.value.data || []); else { setBills((x) => x || []); setError(b.reason?.message || t("Could not load your bills.")); }
    if (r.status === "fulfilled") {
      setPaid((r.value.data || []).filter((x) => x.paymentStatus === "paid").sort((x, y) => new Date(y.paidAt || y.updatedAt || y.createdAt || 0) - new Date(x.paidAt || x.updatedAt || x.createdAt || 0)));
    } else setPaid((x) => x || []);
    setRefreshing(false);
  }, [passenger, t]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const list = tab === "receipts" ? paid : bills;
  const paged = usePaged(list || [], { resetKey: tab });
  const totals = useMemo(() => ({
    spent: (paid || []).reduce((s, r) => s + Number(r.amountPaid ?? r.fare ?? 0), 0),
    saved: (paid || []).reduce((s, r) => s + Number(r.discount || 0), 0),
  }), [paid]);

  const share = async (key, opts) => {
    setBusy(key);
    try {
      const r = await shareDocumentFile(opts);
      if (r?.saved) Alert.alert(t("Downloaded"), t("{0} was saved by your browser.", { 0: opts.number }));
    } catch (e) {
      Alert.alert(t("Could not open the document"), e.message || t("Please try again."));
    } finally { setBusy(""); }
  };
  const openReceipt = (r) => share(`r-${idOf(r)}`, { path: `/documents/mine/receipts/${idOf(r)}/file`, number: `RCT-${refOf(r)}`, format: "pdf", title: t("Payment Receipt") });
  const openBill = (b) => share(`b-${b._id}`, { path: `/documents/mine/${b._id}/file`, number: b.number, format: b.format || "pdf", title: b.title });

  const renderReceipt = ({ item: r }) => {
    const key = `r-${idOf(r)}`;
    return (
      <TouchableOpacity onPress={() => openReceipt(r)} disabled={!!busy} style={styles.row} accessibilityRole="button" testID={`receipt-${idOf(r)}`}>
        <View style={[styles.icon, { backgroundColor: "#DCFCE7" }]}><MaterialCommunityIcons name="receipt" size={20} color="#15803D" /></View>
        <View style={styles.flex}>
          <Text style={styles.rowTitle} numberOfLines={1}>{r.dropoff?.address || t("Destination")}</Text>
          <Text style={styles.rowSub} numberOfLines={1}>{day(r.paidAt || r.updatedAt || r.createdAt)} · {methodLabel(r.paymentMethod)} · #{refOf(r)}</Text>
        </View>
        <View style={styles.right}>
          <Text style={styles.amount}>{num(r.amountPaid ?? r.fare)} RWF</Text>
          {busy === key ? <ActivityIndicator color={Colors.primary} size="small" /> : <Text style={styles.action} keepColor>PDF</Text>}
        </View>
      </TouchableOpacity>
    );
  };

  const renderBill = ({ item: b }) => {
    const st = BILL_STATUS[b.status] || BILL_STATUS.issued;
    const key = `b-${b._id}`;
    return (
      <TouchableOpacity onPress={() => openBill(b)} disabled={!!busy} style={styles.row} accessibilityRole="button" testID="my-bill">
        <View style={[styles.icon, { backgroundColor: "#E0F0F4" }]}><MaterialCommunityIcons name="file-document-outline" size={20} color={Colors.primary} /></View>
        <View style={styles.flex}>
          <Text style={styles.rowTitle} numberOfLines={1}>{b.title}</Text>
          <Text style={styles.rowSub} numberOfLines={1}>{b.number} · {day(b.createdAt)}</Text>
          <View style={[styles.pill, { backgroundColor: st.soft }]}><Text style={[styles.pillText, { color: st.color }]} keepColor>{t(st.label)}</Text></View>
        </View>
        <View style={styles.right}>
          {b.status === "issued" ? <Text style={styles.amount}>{num(b.total)} RWF</Text> : null}
          {busy === key ? <ActivityIndicator color={Colors.primary} size="small" /> : <Text style={styles.action} keepColor>PDF</Text>}
        </View>
      </TouchableOpacity>
    );
  };

  const header = (
    <SafeAreaView edges={brand ? [] : ["top"]} style={styles.header}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel={t("Back")} testID="bills-back">
        <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
      </TouchableOpacity>
      <Text style={styles.title}>{passenger ? t("Bills & receipts") : t("Bills & statements")}</Text>
      {brand ? null : <NotificationBell />}
    </SafeAreaView>
  );

  return (
    <View style={styles.page}>
      <StatusBar style="dark" backgroundColor={Colors.white} />
      <PassengerBrandBar />
      {header}
      {passenger ? (
        <>
          <View style={styles.summary}>
            <View style={styles.stat}><Text style={styles.statValue}>{num(totals.spent)}</Text><Text style={styles.statLabel}>{t("RWF paid")}</Text></View>
            <View style={styles.stat}><Text style={styles.statValue}>{(paid || []).length}</Text><Text style={styles.statLabel}>{t("Receipts")}</Text></View>
            <View style={styles.stat}><Text style={styles.statValue}>{(bills || []).length}</Text><Text style={styles.statLabel}>{t("Bills")}</Text></View>
            {totals.saved ? <View style={styles.stat}><Text style={styles.statValue}>{num(totals.saved)}</Text><Text style={styles.statLabel}>{t("RWF saved")}</Text></View> : null}
          </View>
          <View style={styles.tabs}>
            {[["receipts", t("Receipts")], ["bills", t("Bills")]].map(([key, label]) => {
              const on = tab === key;
              return (
                <TouchableOpacity key={key} onPress={() => setTab(key)} style={[styles.tab, on && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }} testID={`bills-tab-${key}`}>
                  <Text style={[styles.tabText, on && styles.tabTextOn]} keepColor>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      ) : (
        <View style={styles.summary}>
          <View style={styles.stat}><Text style={styles.statValue}>{(bills || []).length}</Text><Text style={styles.statLabel}>{t("Bills")}</Text></View>
          <View style={styles.stat}><Text style={styles.statValue}>{num((bills || []).filter((b) => b.status === "issued").reduce((s, b) => s + Number(b.total || 0), 0))}</Text><Text style={styles.statLabel}>{t("RWF issued")}</Text></View>
        </View>
      )}

      {list === null ? <BrandLoader /> : (
        <FlatList
          data={paged.rows}
          keyExtractor={(x) => (tab === "receipts" ? `r-${idOf(x)}` : `b-${x._id}`)}
          renderItem={tab === "receipts" ? renderReceipt : renderBill}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[Colors.primary]} />}
          ListHeaderComponent={error && tab === "bills" ? <TouchableOpacity onPress={load} style={styles.errorBox}><Text style={styles.errorText}>{error} · {t("tapToRetry")}</Text></TouchableOpacity> : null}
          ListEmptyComponent={(
            <View style={styles.empty}>
              <View style={styles.emptyIcon}><MaterialCommunityIcons name={tab === "receipts" ? "receipt" : "file-document-outline"} size={38} color={Colors.primary} /></View>
              <Text style={styles.emptyTitle}>{tab === "receipts" ? t("No receipts yet") : t("No bills yet")}</Text>
              <Text style={styles.emptySub}>{tab === "receipts" ? t("A receipt appears here for every ride you pay.") : t("Bills DIRECT RIDE issues for your trips appear here.")}</Text>
            </View>
          )}
          ListFooterComponent={<Pager paged={paged} style={{ marginHorizontal: 16, marginTop: 6 }} />}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.white },
  flex: { flex: 1, minWidth: 0 },
  header: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.white, paddingHorizontal: 16, elevation: 3, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, zIndex: 2 },
  back: { width: 48, height: 50, justifyContent: "center" },
  title: { flex: 1, fontSize: 18, fontWeight: "600", color: Colors.textPrimary },
  summary: { flexDirection: "row", backgroundColor: Colors.primaryDark, paddingVertical: 10, paddingHorizontal: 8 },
  stat: { flex: 1, alignItems: "center" },
  statValue: { fontSize: 18, fontWeight: "900", color: Colors.accent },
  statLabel: { fontSize: 12, color: "#C9DCE2", marginTop: 2 },
  tabs: { flexDirection: "row", gap: 4, padding: 4, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#E6E8E9" },
  tab: { flex: 1, height: 44, borderRadius: 4, borderWidth: 1, borderColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  tabOn: { backgroundColor: Colors.primary },
  tabText: { fontSize: 15, color: Colors.primary },
  tabTextOn: { color: Colors.white, fontWeight: "700" },
  list: { paddingBottom: 30 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56, paddingHorizontal: 20, paddingVertical: 8, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#ECEEEF" },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: 15.5, color: Colors.textPrimary, fontWeight: "600" },
  rowSub: { fontSize: 12.5, color: GREY, marginTop: 2 },
  pill: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 9, marginTop: 5 },
  pillText: { fontSize: 11.5, fontWeight: "800" },
  right: { alignItems: "flex-end", gap: 4 },
  amount: { fontSize: 15, fontWeight: "800", color: Colors.textPrimary },
  action: { fontSize: 12, fontWeight: "900", color: Colors.primary, letterSpacing: 0.5 },
  errorBox: { margin: 14, padding: 14, borderRadius: 10, backgroundColor: "#FEF2F2" },
  errorText: { color: Colors.danger, fontSize: 14, textAlign: "center" },
  empty: { alignItems: "center", paddingTop: 50, paddingHorizontal: 30 },
  emptyIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: "#E0F0F4", alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, marginTop: 18 },
  emptySub: { fontSize: 14, color: GREY, marginTop: 6, textAlign: "center", lineHeight: 20 },
});
