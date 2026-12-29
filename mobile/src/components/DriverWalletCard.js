// Driver wallet and debt (cash debt), on the Earnings page.
// - Wallet: the driver's share of trips paid through the system (End Trip), withdrawable.
// - Debt: what the driver owes DIRECT RIDE after cash trips. Paid with an MTN MoMo / Airtel
//   Money prompt on the phone, from the wallet, or by sending money to the system number and
//   asking an administrator to confirm it.
import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, TextInput, Alert, ActivityIndicator } from "../ui/native";
import MaterialCommunityIcons from "../ui/icons";
import { Colors } from "../theme/colors";
import { useLanguage } from "./LanguageContext";
import { useAuth } from "../context/AuthContext";
import { payDebtFromWallet, payDebtByPhone, getDebtPayment } from "../services/api";
import { Pager, usePaged } from "./Pager";

const RED = "#DC2626";
const GREEN = "#15803D";
const MUTED = "#7A868C";
const money = (n) => `${Math.round(Number(n) || 0).toLocaleString()} RWF`;
const when = (iso) => {
  const d = new Date(iso || 0);
  if (!d.getTime()) return "";
  return `${d.toLocaleDateString([], { day: "numeric", month: "short" })} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const ENTRY = {
  ride_share: { icon: "cash-plus", color: GREEN, sign: "+", label: "Trip share" },
  cash_debt: { icon: "alert-circle-outline", color: RED, sign: "", label: "Debt added" },
  debt_payment: { icon: "check-circle-outline", color: Colors.primary, sign: "", label: "Debt paid" },
  withdrawal: { icon: "bank-transfer-out", color: "#B45309", sign: "−", label: "Withdrawal" },
};

export function DriverWalletCard({ data, onChanged }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [phone, setPhone] = useState(user?.phone || "");
  const [busy, setBusy] = useState("");
  const [waiting, setWaiting] = useState(null); // pending phone payment
  const timer = useRef(null);
  useEffect(() => () => clearInterval(timer.current), []);

  const debt = Math.round(Number(data?.cashDebt) || 0);
  const wallet = Math.round(Number(data?.walletBalance) || 0);
  const entries = Array.isArray(data?.entries) ? data.entries : [];
  const paged = usePaged(entries, { size: 5 });

  const follow = (tx) => {
    setWaiting(tx);
    let tries = 0;
    clearInterval(timer.current);
    timer.current = setInterval(async () => {
      tries += 1;
      try {
        const r = await getDebtPayment(tx._id);
        const s = r.data?.status;
        if (s === "completed" || s === "failed" || tries > 40) {
          clearInterval(timer.current);
          setWaiting(null);
          if (s === "completed") Alert.alert(t("Debt paid"), t("Thank you. Your payment was received."));
          else if (s === "failed") Alert.alert(t("Payment not completed"), r.data?.failureReason || t("The payment was not approved."));
          onChanged?.();
        }
      } catch { /* keep waiting */ }
    }, 4000);
  };

  const payPhone = async (method) => {
    setBusy(method);
    try {
      const r = await payDebtByPhone(method, phone.trim(), debt);
      follow(r.data);
      Alert.alert(t("Check your phone"), t("Approve the payment of {0} on your phone.", { 0: money(debt) }));
    } catch (e) {
      Alert.alert(t("Pay debt"), e.message);
    } finally { setBusy(""); }
  };

  const payWallet = () => {
    const pay = Math.min(debt, wallet);
    Alert.alert(t("Pay from wallet"), t("Pay {0} of your debt from your wallet?", { 0: money(pay) }), [
      { text: t("CANCEL"), style: "cancel" },
      {
        text: t("PAY"), onPress: async () => {
          setBusy("wallet");
          try { await payDebtFromWallet(pay); onChanged?.(); } catch (e) { Alert.alert(t("Pay debt"), e.message); } finally { setBusy(""); }
        },
      },
    ]);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={[styles.tile, { borderColor: "#BBF7D0" }]}>
          <MaterialCommunityIcons name="wallet" size={20} color={GREEN} />
          <Text style={styles.tileLabel}>{t("Wallet")}</Text>
          <Text style={[styles.tileValue, { color: GREEN }]}>{money(wallet)}</Text>
        </View>
        <View style={[styles.tile, { borderColor: debt ? "#FECACA" : "#E6E8E9" }]}>
          <MaterialCommunityIcons name="hand-coin" size={20} color={debt ? RED : MUTED} />
          <Text style={styles.tileLabel}>{t("Debt")}</Text>
          <Text style={[styles.tileValue, { color: debt ? RED : MUTED }]}>{money(debt)}</Text>
        </View>
      </View>

      {debt > 0 ? (
        <View style={styles.debt}>
          <Text style={styles.debtHead}>{t("You owe DIRECT RIDE {0}", { 0: money(debt) })}</Text>
          <Text style={styles.debtSub}>{t("From cash trips. Pay it to keep withdrawing your income.")}</Text>
          {waiting ? (
            <View style={styles.waiting}>
              <ActivityIndicator color={Colors.primary} size="small" />
              <Text style={styles.waitingText}>{t("Waiting for you to approve {0} on your phone…", { 0: money(waiting.amount) })}</Text>
            </View>
          ) : (
            <>
              <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder={t("Phone number (07…)")} keyboardType="phone-pad" maxLength={15} />
              <View style={styles.btnRow}>
                {[["mtn_momo", "MTN MoMo", "#FFCB05", "#1A1A1A"], ["airtel_money", "Airtel Money", "#E40000", "#FFFFFF"]].map(([m, label, bg, fg]) => (
                  <TouchableOpacity key={m} style={[styles.btn, { backgroundColor: bg }]} disabled={!!busy} onPress={() => payPhone(m)} testID={`debt-${m}`}>
                    {busy === m ? <ActivityIndicator color={fg} size="small" /> : <Text style={[styles.btnText, { color: fg }]} keepColor>{label}</Text>}
                  </TouchableOpacity>
                ))}
              </View>
              {wallet > 0 ? (
                <TouchableOpacity style={[styles.btn, styles.walletBtn]} disabled={!!busy} onPress={payWallet} testID="debt-wallet">
                  {busy === "wallet" ? <ActivityIndicator color="#fff" size="small" /> : <Text style={[styles.btnText, { color: "#fff" }]} keepColor>{t("Pay from wallet")} ({money(Math.min(debt, wallet))})</Text>}
                </TouchableOpacity>
              ) : null}
            </>
          )}
          {data?.systemNumber ? (
            <Text style={styles.manual}>
              {t("Or send it to {0}{1} and ask DIRECT RIDE to confirm.", { 0: data.systemNumber, 1: data.systemNumberName ? ` (${data.systemNumberName})` : "" })}
            </Text>
          ) : null}
        </View>
      ) : null}

      {entries.length ? (
        <View style={styles.log}>
          <Text style={styles.logHead}>{t("Wallet history")}</Text>
          {paged.rows.map((e) => {
            const k = ENTRY[e.type] || { icon: "swap-horizontal", color: MUTED, sign: "", label: e.type };
            return (
              <View key={e._id} style={styles.entry}>
                <MaterialCommunityIcons name={k.icon} size={20} color={k.color} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.entryTitle}>{t(k.label)}{e.status === "pending" ? ` · ${t("pending")}` : e.status === "failed" ? ` · ${t("failed")}` : ""}</Text>
                  <Text style={styles.entrySub} numberOfLines={1}>{e.note || e.methodLabel} · {when(e.createdAt)}</Text>
                </View>
                <Text style={[styles.entryAmt, { color: k.color }]} keepColor>{k.sign}{money(e.amount)}</Text>
              </View>
            );
          })}
          <Pager paged={paged} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: "row", gap: 10 },
  tile: { flex: 1, backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, padding: 12, gap: 2 },
  tileLabel: { fontSize: 12, fontWeight: "700", color: MUTED, marginTop: 4 },
  tileValue: { fontSize: 18, fontWeight: "900" },
  debt: { backgroundColor: "#FEF2F2", borderRadius: 12, borderWidth: 1, borderColor: "#FECACA", padding: 14 },
  debtHead: { fontSize: 16, fontWeight: "900", color: RED },
  debtSub: { fontSize: 13, color: "#7F1D1D", marginTop: 2 },
  input: { backgroundColor: "#fff", borderRadius: 8, borderWidth: 1, borderColor: "#E6E8E9", height: 46, paddingHorizontal: 12, fontSize: 15, marginTop: 12 },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  btn: { flex: 1, height: 44, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  walletBtn: { flex: 0, alignSelf: "stretch", backgroundColor: Colors.primary, marginTop: 8 },
  btnText: { fontSize: 14, fontWeight: "800" },
  waiting: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12 },
  waitingText: { flex: 1, fontSize: 13.5, color: "#3D484E" },
  manual: { fontSize: 12.5, color: "#3D484E", marginTop: 10 },
  log: { backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#E6E8E9", padding: 12 },
  logHead: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary, marginBottom: 4 },
  entry: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#F1F3F4" },
  entryTitle: { fontSize: 14, fontWeight: "700", color: Colors.textPrimary },
  entrySub: { fontSize: 12, color: MUTED, marginTop: 1 },
  entryAmt: { fontSize: 14, fontWeight: "800" },
});
