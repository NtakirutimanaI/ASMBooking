// Payments (sidebar): wallet balance and top-up, the payment methods with the default one
// ticked (tap to make another the default, or add a mobile money number), wallet activity and
// paid rides. Vouchers are entered when booking a ride, not here.
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "../../ui/native";
import MaterialCommunityIcons from "../../ui/icons";
import { useFocusEffect } from "@react-navigation/native";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { getMyRides, getWallet, topUpWallet, updateProfile } from "../../services/api";
import { PAYMENT_METHODS, methodInfo, methodLabel, networkProblem, rwf } from "../../constants/payments";
import { ApprovalWaiting, MethodPicker, usePaymentConfig, useTransactionWatch } from "../../components/payments/PaymentUI";
import { PaymentMethodsPage } from "../../components/payments/PaymentMethodsPage";
import { Button, Field, Notice } from "../../components/auth/AuthUI";
import { Pager, usePaged } from "../../components/Pager";
import { MapLines } from "../../components/BrandBackdrop";
import { useLanguage } from "../../components/LanguageContext";
import { BrandLoader } from "../../components/BrandLoader";

const GREY = "#7A868C";
const PRESETS = [1000, 2000, 5000, 10000];
// "+250788123456" -> "078 812 3456"
const showNumber = (p) => {
  const d = String(p || "").replace(/\D/g, "");
  if (!d) return "";
  const local = d.startsWith("250") ? `0${d.slice(3)}` : d;
  return local.replace(/^(\d{3})(\d{3})(\d+)$/, "$1 $2 $3");
};

export function ClientWalletScreen() {
  const { user, setUser } = useAuth();
  const { t } = useLanguage();
  const { available, topUp, reload: reloadConfig } = usePaymentConfig();
  const [wallet, setWallet] = useState(null);
  const [rides, setRides] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showTopUp, setShowTopUp] = useState(false);
  const [adding, setAdding] = useState(""); // network whose number is being added
  const [saving, setSaving] = useState("");

  const load = useCallback(async () => {
    const [w, r] = await Promise.allSettled([getWallet(), getMyRides()]);
    if (w.status === "fulfilled") setWallet(w.value.data);
    if (r.status === "fulfilled") setRides(r.value.data || []);
  }, []);

  // Each visit starts clean: fresh data, top-up closed.
  useFocusEffect(useCallback(() => { load(); reloadConfig(); return () => setShowTopUp(false); }, [load, reloadConfig]));
  const onRefresh = async () => { setRefreshing(true); await Promise.all([load(), reloadConfig()]); setRefreshing(false); };

  const prefs = user?.paymentPrefs || {};
  const current = prefs.method || "cash";
  const paidRides = rides.filter((r) => r.paymentStatus === "paid");
  const pagedTx = usePaged(wallet?.transactions || [], { size: 5 });
  const pagedPaid = usePaged(paidRides, { size: 5 });
  const totalPaid = paidRides.reduce((sum, r) => sum + Number(r.amountPaid ?? r.fare ?? 0), 0);
  const canTopUp = available.mtn_momo || available.airtel_money;

  // Make a method the default for new rides. Mobile money needs its number first.
  const choose = async (m) => {
    if (m.key === current) return;
    if (m.mobile && !(prefs.method === m.key && prefs.phone)) { setAdding(m.key); return; }
    setSaving(m.key);
    try {
      const res = await updateProfile({ paymentPrefs: { method: m.key, ...(m.mobile ? { phone: prefs.phone } : {}) } });
      setUser(res.data);
    } catch (e) {
      Alert.alert(t("Payment methods"), e.message || t("Could not save. Try again."));
    } finally { setSaving(""); }
  };

  return (
    <View style={s.page}>
      <ScrollView contentContainerStyle={s.scroll} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[Colors.primary]} />} keyboardShouldPersistTaps="handled">
        <View style={s.balance}>
          <MapLines opacity={0.08} />
          <Text style={s.balanceLabel}>{t("DIRECT RIDE Wallet")}</Text>
          {wallet ? <Text style={s.balanceValue}>{rwf(wallet.balance)}</Text> : <ActivityIndicator color={Colors.white} style={s.balanceLoader} />}
          <Text style={s.balanceMeta}>{t("Paid for rides")}: {rwf(totalPaid)} · {paidRides.length}</Text>
          <Pressable onPress={() => setShowTopUp((v) => !v)} style={s.topUpBtn} accessibilityRole="button" testID="wallet-topup">
            <MaterialCommunityIcons name={showTopUp ? "close" : "plus"} size={18} color={Colors.primaryDark} />
            <Text style={s.topUpText} keepColor>{showTopUp ? t("CLOSE") : t("TOP UP")}</Text>
          </Pressable>
        </View>

        {showTopUp ? (
          <View style={s.panel}>
            {canTopUp
              ? <TopUp user={user} available={available} limits={topUp} onDone={load} />
              : <Notice tone="info">{t("Top-ups use MTN MoMo or Airtel Money, which are not switched on yet. You can still pay rides with Cash.")}</Notice>}
          </View>
        ) : null}

        <Group title={t("Payment methods")} />
        {PAYMENT_METHODS.map((m) => {
          const off = available[m.key] === false;
          const on = m.key === current;
          const number = m.mobile && prefs.method === m.key && prefs.phone ? showNumber(prefs.phone) : "";
          const sub = number || (m.key === "wallet" ? t("Pay rides from your balance") : m.key === "cash" ? t("Pay the driver at the end of the trip") : t("Add your number"));
          return (
            <Pressable key={m.key} onPress={() => choose(m)} disabled={off || !!saving} style={({ pressed }) => [s.row, pressed && s.pressed, off && s.off]} accessibilityRole="radio" accessibilityState={{ selected: on, disabled: off }} testID={`wallet-method-${m.key}`}>
              <View style={[s.badge, { backgroundColor: m.color }]}><Text style={[s.badgeText, { color: m.ink }]} keepColor>{m.short}</Text></View>
              <View style={s.flex}>
                <Text style={s.rowLabel}>{m.label}</Text>
                <Text style={s.rowSub} numberOfLines={1}>{off ? t("Not switched on yet") : sub}</Text>
              </View>
              {saving === m.key ? <ActivityIndicator color={Colors.primary} /> : on ? (
                <View style={s.defaultTag}><MaterialCommunityIcons name="check-circle" size={18} color={Colors.primary} /><Text style={s.defaultText} keepColor>{t("Default")}</Text></View>
              ) : <MaterialCommunityIcons name="chevron-right" size={20} color={GREY} />}
            </Pressable>
          );
        })}

        <Group title={t("Wallet activity")} />
        {!wallet ? <BrandLoader /> : wallet.transactions.length ? pagedTx.rows.map((tx) => {
          const credit = tx.type === "topup";
          return (
            <View key={tx._id} style={s.row}>
              <View style={[s.txIcon, { backgroundColor: credit ? "#DCFCE7" : "#E0F0F4" }]}>
                <MaterialCommunityIcons name={credit ? "arrow-down" : "car"} size={18} color={credit ? "#15803D" : Colors.primary} />
              </View>
              <View style={s.flex}>
                <Text style={s.rowLabel} numberOfLines={1}>{credit ? t("Wallet top-up") : t("Ride payment")}</Text>
                <Text style={s.rowSub} numberOfLines={1}>{methodLabel(tx.method)} · {new Date(tx.createdAt).toLocaleDateString()}{tx.status === "failed" && tx.failureReason ? ` · ${tx.failureReason}` : ""}</Text>
              </View>
              <View style={s.right}>
                <Text style={[s.amount, credit && tx.status === "completed" && s.amountIn]}>{credit ? "+" : "−"}{rwf(tx.amount)}</Text>
                <Text style={[s.state, tx.status === "completed" ? s.stateOn : tx.status === "failed" ? s.stateFail : s.statePending]}>
                  {tx.status === "completed" ? t("Completed") : tx.status === "failed" ? t("Failed") : t("Waiting")}
                </Text>
              </View>
            </View>
          );
        }) : <Text style={s.empty}>{t("No wallet activity yet.")}</Text>}
        <Pager paged={pagedTx} style={s.pagerPad} />

        <Group title={t("Paid rides")} />
        {paidRides.length ? pagedPaid.rows.map((r) => (
          <View key={String(r._id || r.id)} style={s.row}>
            <View style={[s.txIcon, { backgroundColor: "#E0F0F4" }]}><MaterialCommunityIcons name="check" size={18} color={Colors.primary} /></View>
            <View style={s.flex}>
              <Text style={s.rowLabel} numberOfLines={1}>{r.dropoff?.address || t("Destination")}</Text>
              <Text style={s.rowSub} numberOfLines={1}>{methodLabel(r.paymentMethod)} · {new Date(r.paidAt || r.updatedAt || r.createdAt).toLocaleDateString()}{r.discount ? ` · −${rwf(r.discount)}` : ""}</Text>
            </View>
            <Text style={s.amount}>{rwf(r.amountPaid ?? r.fare)}</Text>
          </View>
        )) : <Text style={s.empty}>{t("No paid rides yet.")}</Text>}
        <Pager paged={pagedPaid} style={s.pagerPad} />
      </ScrollView>

      <PaymentMethodsPage
        visible={!!adding}
        startForm={adding}
        hideVoucher
        onClose={() => setAdding("")}
        method={current}
        onMethod={() => {}}
        available={available}
      />
    </View>
  );
}

function Group({ title }) {
  return <View style={s.group}><Text style={s.groupText}>{title}</Text></View>;
}

function TopUp({ user, available, limits, onDone }) {
  const firstMethod = available.mtn_momo ? "mtn_momo" : "airtel_money";
  const [method, setMethod] = useState(firstMethod);
  const [amount, setAmount] = useState("5000");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const { tx, watch, checkNow, reset } = useTransactionWatch((t) => {
    if (t.status === "completed") { setDone(`${rwf(t.amount)} was added to your wallet. New balance: ${rwf(t.walletBalance)}.`); onDone(); }
    else { setError(t.failureReason || "The top-up was not completed."); onDone(); }
  });

  useEffect(() => {
    setPhone(!networkProblem(method, user?.phone) ? String(user?.phone || "") : "");
  }, [method, user?.phone]);

  const start = async () => {
    setError(""); setDone("");
    const value = Math.round(Number(String(amount).replace(/\D/g, "")));
    if (!value || value < limits.min || value > limits.max) { setError(`Enter an amount between ${rwf(limits.min)} and ${rwf(limits.max)}.`); return; }
    const p = networkProblem(method, phone);
    if (p) { setError(p); return; }
    setBusy(true);
    try {
      const res = await topUpWallet(value, method, phone);
      watch(res.data);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (tx?.status === "pending") return <View style={[s.card, s.pad]}><ApprovalWaiting tx={tx} onCheck={checkNow} onClose={reset} /></View>;

  return (
    <View style={[s.card, s.pad]}>
      <Text style={s.panelTitle}>Top up your wallet</Text>
      <Notice tone="success">{done}</Notice>
      <Notice tone="error">{error}</Notice>
      <MethodPicker value={method} onChange={(k) => { setMethod(k); setError(""); }} available={available} only={["mtn_momo", "airtel_money"]} />
      <Text style={[s.fieldLabel, s.mt]}>Amount</Text>
      <View style={s.presets}>
        {PRESETS.map((p) => (
          <Pressable key={p} onPress={() => { setAmount(String(p)); setError(""); }} style={[s.preset, Number(amount) === p && s.presetOn]} accessibilityRole="button">
            <Text style={[s.presetText, Number(amount) === p && s.presetTextOn]}>{p.toLocaleString("en-US")}</Text>
          </Pressable>
        ))}
      </View>
      <Field icon="cash-plus" placeholder="Other amount (RWF)" value={amount} onChangeText={(v) => { setAmount(v.replace(/[^\d]/g, "")); setError(""); }} keyboardType="number-pad" />
      <Field label={`${methodInfo(method)?.label} number`} icon="phone-outline" placeholder={method === "mtn_momo" ? "078 123 4567" : "073 123 4567"} value={phone} onChangeText={(v) => { setPhone(v); setError(""); }} keyboardType="phone-pad" />
      <Button title={`Top up ${rwf(Number(amount) || 0)}`} icon="cellphone-check" onPress={start} loading={busy} />
      <Text style={s.help}>You'll get a prompt on your phone. The money is added after you approve it with your PIN.</Text>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  mt: { marginTop: 10 },
  page: { flex: 1, backgroundColor: Colors.white },
  scroll: { paddingBottom: 36 },
  balance: { backgroundColor: Colors.primaryDark, alignItems: "center", paddingTop: 16, paddingBottom: 14, overflow: "hidden" },
  balanceLabel: { color: "#C9DCE2", fontSize: 13, fontWeight: "700", letterSpacing: 0.4 },
  balanceValue: { color: Colors.white, fontSize: 34, fontWeight: "900", marginTop: 6 },
  balanceLoader: { marginTop: 14, marginBottom: 6 },
  balanceMeta: { color: "#C9DCE2", fontSize: 12.5, marginTop: 4 },
  topUpBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: Colors.accent, paddingHorizontal: 22, height: 42, borderRadius: 4, marginTop: 16 },
  topUpText: { color: Colors.primaryDark, fontWeight: "900", fontSize: 14, letterSpacing: 0.4 },
  panel: { paddingHorizontal: 16, paddingVertical: 14, backgroundColor: "#FAFAFA", borderBottomWidth: 1, borderBottomColor: "#ECEEEF" },
  group: { backgroundColor: "#E4E4E4", paddingHorizontal: 20, paddingVertical: 10 },
  groupText: { fontSize: 15, color: GREY },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 52, paddingHorizontal: 20, paddingVertical: 8, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#ECEEEF" },
  pressed: { backgroundColor: "#F6F8F9" },
  off: { opacity: 0.45 },
  badge: { width: 40, height: 28, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  badgeText: { fontSize: 10, fontWeight: "900" },
  rowLabel: { fontSize: 16, color: Colors.textPrimary },
  rowSub: { fontSize: 12.5, color: GREY, marginTop: 2 },
  defaultTag: { flexDirection: "row", alignItems: "center", gap: 4 },
  defaultText: { color: Colors.primary, fontSize: 12.5, fontWeight: "800" },
  txIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  right: { alignItems: "flex-end" },
  amount: { fontSize: 15, fontWeight: "800", color: Colors.textPrimary },
  amountIn: { color: "#15803D" },
  state: { fontSize: 11.5, fontWeight: "700", marginTop: 2 },
  stateOn: { color: "#15803D" },
  stateFail: { color: Colors.danger },
  statePending: { color: "#B45309" },
  loader: { marginVertical: 18 },
  empty: { fontSize: 14, color: GREY, paddingHorizontal: 20, paddingVertical: 18 },
  pagerPad: { marginHorizontal: 16, marginTop: 6 },
  // top-up form
  panelTitle: { fontSize: 15, fontWeight: "800", color: Colors.textPrimary, marginBottom: 8 },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: Colors.textPrimary, marginBottom: 6 },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  preset: { paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: 1, borderColor: "#DDE3E6", alignItems: "center", justifyContent: "center", backgroundColor: Colors.white },
  presetOn: { borderColor: Colors.primary, backgroundColor: "#E0F0F4" },
  presetText: { fontSize: 13.5, fontWeight: "700", color: "#3D484E" },
  presetTextOn: { color: Colors.primary },
  help: { fontSize: 12.5, color: GREY, marginTop: 8, lineHeight: 18 },
  card: {},
  pad: {},
});
