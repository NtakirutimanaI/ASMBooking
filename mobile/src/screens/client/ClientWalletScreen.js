// Passenger wallet: balance, top-up with MTN MoMo / Airtel Money, the payment methods
// DIRECT RIDE accepts, discount vouchers, wallet activity and paid rides.
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import MaterialCommunityIcons from "../../ui/icons";
import { useFocusEffect } from "@react-navigation/native";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { getMyRides, getVouchers, getWallet, topUpWallet } from "../../services/api";
import { PAYMENT_METHODS, methodInfo, methodLabel, networkProblem, rwf, voucherText } from "../../constants/payments";
import { ApprovalWaiting, MethodPicker, VoucherField, usePaymentConfig, useTransactionWatch } from "../../components/payments/PaymentUI";
import { Button, Field, Notice } from "../../components/auth/AuthUI";

const PRESETS = [1000, 2000, 5000, 10000];

export function ClientWalletScreen() {
  const { user } = useAuth();
  const { available, topUp, reload: reloadConfig } = usePaymentConfig();
  const [wallet, setWallet] = useState(null);
  const [rides, setRides] = useState([]);
  const [vouchers, setVouchers] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showTopUp, setShowTopUp] = useState(false);
  const [visit, setVisit] = useState(0);

  const load = useCallback(async () => {
    const [w, r, v] = await Promise.allSettled([getWallet(), getMyRides(), getVouchers()]);
    if (w.status === "fulfilled") setWallet(w.value.data);
    if (r.status === "fulfilled") setRides(r.value.data || []);
    if (v.status === "fulfilled") setVouchers(v.value.data || []);
  }, []);

  // Each visit starts clean: fresh data, top-up closed, voucher checker empty.
  useFocusEffect(useCallback(() => { load(); reloadConfig(); setVisit((n) => n + 1); return () => setShowTopUp(false); }, [load, reloadConfig]));

  const onRefresh = async () => { setRefreshing(true); await Promise.all([load(), reloadConfig()]); setRefreshing(false); };

  const paidRides = rides.filter((r) => r.paymentStatus === "paid");
  const totalPaid = paidRides.reduce((sum, r) => sum + Number(r.amountPaid ?? r.fare ?? 0), 0);
  const canTopUp = available.mtn_momo || available.airtel_money;

  return (
    <SafeAreaView style={s.page} edges={["top"]}>
      <ScrollView contentContainerStyle={s.scroll} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />} keyboardShouldPersistTaps="handled">
        <View style={s.column}>
          <Text style={s.title}>Wallet</Text>
          <Text style={s.subtitle}>Balance, top-ups, vouchers and payments</Text>

          <View style={s.balanceCard}>
            <View style={s.balanceTop}>
              <View style={s.balanceIcon}><MaterialCommunityIcons name="wallet" size={22} color={Colors.white} /></View>
              <View style={s.flex}>
                <Text style={s.balanceLabel}>DIRECT RIDE Wallet</Text>
                {wallet ? <Text style={s.balanceValue}>{rwf(wallet.balance)}</Text> : <ActivityIndicator color={Colors.white} style={s.balanceLoader} />}
              </View>
            </View>
            <View style={s.balanceBottom}>
              <Text style={s.balanceMeta}>Paid for rides: {rwf(totalPaid)} · {paidRides.length} ride{paidRides.length === 1 ? "" : "s"}</Text>
              <Pressable onPress={() => setShowTopUp((v) => !v)} style={s.topUpBtn} accessibilityRole="button">
                <MaterialCommunityIcons name={showTopUp ? "close" : "plus"} size={16} color={Colors.primary} />
                <Text style={s.topUpText}>{showTopUp ? "Close" : "Top up"}</Text>
              </Pressable>
            </View>
          </View>

          {showTopUp ? (
            canTopUp
              ? <TopUp user={user} available={available} limits={topUp} onDone={() => { load(); }} />
              : <View style={s.card}><Notice tone="info">Top-ups use MTN MoMo or Airtel Money, which are not set up on this server yet. You can still pay rides with Cash.</Notice></View>
          ) : null}

          <Section title="Payment methods">
            {PAYMENT_METHODS.map((m) => {
              const on = available[m.key] !== false;
              return (
                <View key={m.key} style={s.methodRow}>
                  <View style={[s.methodBadge, { backgroundColor: m.color }]}><MaterialCommunityIcons name={m.icon} size={16} color={m.ink} /></View>
                  <View style={s.flex}>
                    <Text style={s.methodLabel}>{m.label}</Text>
                    <Text style={s.methodHint}>{m.key === "wallet" ? "Pay rides from your balance" : m.key === "cash" ? "Pay the driver at the end of the trip" : `Approve with your PIN · ${m.hint}`}</Text>
                  </View>
                  <Text style={[s.state, on ? s.stateOn : s.stateOff]}>{on ? "Available" : "Not set up yet"}</Text>
                </View>
              );
            })}
          </Section>

          <Section title="Discount vouchers">
            <View style={s.pad}>
              <Text style={s.help}>Have a code? Check it here, then add it when you book or pay a ride.</Text>
              <VoucherCheck key={visit} />
              {vouchers.length ? vouchers.map((v) => (
                <View key={v.code} style={s.voucher}>
                  <MaterialCommunityIcons name="ticket-percent" size={20} color={Colors.accent} />
                  <View style={s.flex}>
                    <Text style={s.voucherCode}>{v.code} <Text style={s.voucherOff}>· {voucherText(v)}</Text></Text>
                    <Text style={s.methodHint}>{v.title ? `${v.title} · ` : ""}{v.expiresAt ? `Valid until ${new Date(v.expiresAt).toLocaleDateString()}` : "No expiry date"}</Text>
                  </View>
                </View>
              )) : <Text style={s.empty}>No vouchers available right now.</Text>}
            </View>
          </Section>

          <Section title="Wallet activity">
            {!wallet ? <ActivityIndicator color={Colors.primary} style={s.loader} /> : wallet.transactions.length ? wallet.transactions.map((t) => (
              <View key={t._id} style={s.tx}>
                <View style={[s.txIcon, { backgroundColor: methodInfo(t.method)?.color || Colors.primary }]}>
                  <MaterialCommunityIcons name={t.type === "topup" ? "arrow-down-bold" : "car"} size={16} color={methodInfo(t.method)?.ink || Colors.white} />
                </View>
                <View style={s.flex}>
                  <Text style={s.txTitle}>{t.type === "topup" ? "Wallet top-up" : "Ride payment"} · {methodLabel(t.method)}</Text>
                  <Text style={s.methodHint}>
                    {new Date(t.createdAt).toLocaleString()}{t.voucherCode ? ` · voucher ${t.voucherCode}` : ""}
                    {t.status === "failed" && t.failureReason ? ` · ${t.failureReason}` : ""}
                  </Text>
                </View>
                <View style={s.txRight}>
                  <Text style={[s.txAmount, t.type === "topup" && t.status === "completed" && { color: "#15803D" }]}>
                    {t.type === "topup" ? "+" : "−"}{rwf(t.amount)}
                  </Text>
                  <Text style={[s.txStatus, t.status === "completed" ? s.stateOn : t.status === "failed" ? s.stateFail : s.statePending]}>
                    {t.status === "completed" ? "Completed" : t.status === "failed" ? "Failed" : "Waiting"}
                  </Text>
                </View>
              </View>
            )) : <Text style={[s.empty, s.pad]}>No wallet activity yet.</Text>}
          </Section>

          <Section title="Paid rides">
            {paidRides.length ? paidRides.map((r) => (
              <View key={String(r._id || r.id)} style={s.tx}>
                <View style={[s.txIcon, { backgroundColor: "#EFF8FA" }]}><MaterialCommunityIcons name="car" size={16} color={Colors.primary} /></View>
                <View style={s.flex}>
                  <Text style={s.txTitle} numberOfLines={1}>{r.pickup?.address || "Pickup"} → {r.dropoff?.address || "Destination"}</Text>
                  <Text style={s.methodHint}>{methodLabel(r.paymentMethod)}{r.discount ? ` · saved ${rwf(r.discount)}` : ""} · {new Date(r.paidAt || r.updatedAt || r.createdAt).toLocaleDateString()}</Text>
                </View>
                <Text style={s.txAmount}>{rwf(r.amountPaid ?? r.fare)}</Text>
              </View>
            )) : <Text style={[s.empty, s.pad]}>No paid rides yet. Your payments will appear here.</Text>}
          </Section>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, children }) {
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>{title}</Text>
      <View style={s.card}>{children}</View>
    </View>
  );
}

function VoucherCheck() {
  const [applied, setApplied] = useState(null);
  return applied ? (
    <View>
      <VoucherField applied={applied} onApply={setApplied} onRemove={() => setApplied(null)} />
      <Text style={s.validNote}>This voucher is valid for you. Enter it when you book or pay a ride.</Text>
    </View>
  ) : <VoucherField applied={null} onApply={setApplied} onRemove={() => setApplied(null)} />;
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
  flex: { flex: 1 },
  mt: { marginTop: 10 },
  page: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: 14, paddingBottom: 32 },
  column: { width: "100%", maxWidth: 560, alignSelf: "center" },
  title: { fontSize: 22, fontWeight: "800", color: Colors.textPrimary },
  subtitle: { fontSize: 12.5, color: Colors.textSecondary, marginTop: 2, marginBottom: 12 },

  balanceCard: { backgroundColor: Colors.primary, borderRadius: 18, padding: 16 },
  balanceTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  balanceIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  balanceLabel: { color: "rgba(255,255,255,0.8)", fontSize: 12, fontWeight: "600" },
  balanceValue: { color: Colors.white, fontSize: 26, fontWeight: "800", marginTop: 1 },
  balanceLoader: { alignSelf: "flex-start", marginTop: 6 },
  balanceBottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14, gap: 8 },
  balanceMeta: { flex: 1, color: "rgba(255,255,255,0.8)", fontSize: 11.5 },
  topUpBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: Colors.white, paddingHorizontal: 14, height: 34, borderRadius: 17 },
  topUpText: { color: Colors.primary, fontWeight: "800", fontSize: 13 },

  section: { marginTop: 14 },
  sectionTitle: { fontSize: 11.5, fontWeight: "800", color: Colors.textSecondary, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 6, marginLeft: 4 },
  card: { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: "#E6ECEF", overflow: "hidden", marginTop: 10 },
  pad: { padding: 12 },
  panelTitle: { fontSize: 15, fontWeight: "800", color: Colors.textPrimary, marginBottom: 10 },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: Colors.textPrimary, marginBottom: 6 },
  help: { fontSize: 11.5, color: Colors.textSecondary, marginTop: 8, marginBottom: 4 },
  validNote: { fontSize: 11.5, color: "#15803D", marginTop: -4, marginBottom: 6 },
  empty: { fontSize: 12.5, color: Colors.textSecondary, paddingVertical: 6 },
  loader: { margin: 14 },

  methodRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#F0F3F5" },
  methodBadge: { width: 30, height: 30, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  methodLabel: { fontSize: 13.5, fontWeight: "700", color: Colors.textPrimary },
  methodHint: { fontSize: 11, color: Colors.textSecondary, marginTop: 1 },
  state: { fontSize: 10.5, fontWeight: "800", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: "hidden" },
  stateOn: { color: "#15803D", backgroundColor: "#F0FDF4" },
  stateOff: { color: "#92400E", backgroundColor: "#FFFBEB" },
  stateFail: { color: Colors.danger, backgroundColor: "#FEF2F2" },
  statePending: { color: "#92400E", backgroundColor: "#FFFBEB" },

  voucher: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: "#F0F3F5" },
  voucherCode: { fontSize: 13.5, fontWeight: "800", color: Colors.textPrimary, letterSpacing: 0.5 },
  voucherOff: { fontWeight: "600", color: Colors.primary, letterSpacing: 0 },

  tx: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#F0F3F5" },
  txIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  txTitle: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary },
  txRight: { alignItems: "flex-end" },
  txAmount: { fontSize: 13.5, fontWeight: "800", color: Colors.textPrimary },
  txStatus: { fontSize: 10, fontWeight: "800", marginTop: 3, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 8, overflow: "hidden" },

  presets: { flexDirection: "row", gap: 8, marginBottom: 8 },
  preset: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: "#DFE6EA", backgroundColor: Colors.white },
  presetOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  presetText: { fontSize: 12.5, fontWeight: "700", color: Colors.textPrimary },
  presetTextOn: { color: Colors.white },
});
