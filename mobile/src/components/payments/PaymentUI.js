// Shared payment pieces: method picker, voucher field, mobile money approval tracker
// and the "Pay for this ride" sheet used by Bookings and Ride details.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "../../ui/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { checkVoucher, confirmRidePayment, getPaymentConfig, getTransaction, getWallet } from "../../services/api";
import { PAYMENT_METHODS, discountFor, methodInfo, methodKey, networkProblem, rwf, voucherText } from "../../constants/payments";
import { Button, Field, Notice } from "../auth/AuthUI";

// ---------- which methods are switched on (server decides) ----------
export function usePaymentConfig() {
  const [available, setAvailable] = useState({ mtn_momo: false, airtel_money: false, cash: true, wallet: true });
  const [topUp, setTopUp] = useState({ min: 500, max: 500000 });
  const load = useCallback(async () => {
    try {
      const res = await getPaymentConfig();
      setAvailable(Object.fromEntries((res.data?.methods || []).map((m) => [m.key, !!m.available])));
      if (res.data?.topUp) setTopUp(res.data.topUp);
    } catch {
      // keep defaults: cash and wallet only
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { available, topUp, reload: load };
}

// ---------- method picker ----------
export function MethodPicker({ value, onChange, available = {}, only, compact }) {
  const list = PAYMENT_METHODS.filter((m) => !only || only.includes(m.key));
  return (
    <View style={s.grid}>
      {list.map((m) => {
        const on = methodKey(value) === m.key;
        const off = available[m.key] === false;
        return (
          <Pressable
            key={m.key}
            onPress={() => !off && onChange(m.key)}
            style={[s.tile, compact && s.tileCompact, on && s.tileOn, off && s.tileOff]}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, disabled: off }}
            accessibilityLabel={`${m.label}${off ? ", not available yet" : ""}`}
          >
            <View style={[s.badge, { backgroundColor: m.color }]}>
              <MaterialCommunityIcons name={m.icon} size={compact ? 14 : 16} color={m.ink} />
            </View>
            <View style={s.flex}>
              <Text style={[s.tileLabel, on && s.tileLabelOn]} numberOfLines={1}>{m.label}</Text>
              {!compact ? <Text style={s.tileHint} numberOfLines={1}>{off ? "Not set up yet" : m.hint}</Text> : off ? <Text style={s.tileHint}>Soon</Text> : null}
            </View>
            {on ? <MaterialCommunityIcons name="check-circle" size={16} color={Colors.primary} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------- voucher ----------
// applied: { code, discountType, discountValue, discount } or null
export function VoucherField({ fare, applied, onApply, onRemove, initialCode = "" }) {
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const apply = async (value = code) => {
    const c = String(value || "").trim().toUpperCase();
    if (!c) { setError("Enter a voucher code."); return; }
    setBusy(true); setError("");
    try {
      const res = await checkVoucher(c, fare);
      onApply(res.data);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => { if (initialCode && !applied) apply(initialCode); }, []);

  if (applied) {
    return (
      <View style={s.applied}>
        <MaterialCommunityIcons name="ticket-percent" size={18} color="#15803D" />
        <Text style={s.appliedText}>
          <Text style={s.bold}>{applied.code}</Text> · {voucherText(applied)}
          {fare && discountFor(applied, fare) ? `  (−${rwf(discountFor(applied, fare))})` : ""}
        </Text>
        <Text style={s.link} onPress={() => { onRemove(); setCode(""); }}>Remove</Text>
      </View>
    );
  }
  return (
    <View>
      <View style={s.voucherRow}>
        <Field
          style={s.flex}
          icon="ticket-percent-outline"
          placeholder="Voucher code"
          value={code}
          onChangeText={(v) => { setCode(v.toUpperCase()); setError(""); }}
          autoCapitalize="characters"
          error={error}
          returnKeyType="done"
          onSubmitEditing={() => apply()}
        />
        <Button title="Apply" variant="outline" onPress={() => apply()} loading={busy} style={s.applyBtn} />
      </View>
    </View>
  );
}

// ---------- follow a mobile money prompt until it is approved or declined ----------
const POLL_MS = 4000;
const GIVE_UP_MS = 5 * 60 * 1000;
export function useTransactionWatch(onFinish) {
  const [tx, setTx] = useState(null);
  const timer = useRef(null);
  const started = useRef(0);
  const finish = useRef(onFinish);
  finish.current = onFinish;
  const stop = useCallback(() => { if (timer.current) clearTimeout(timer.current); timer.current = null; }, []);
  const poll = useCallback(async (id) => {
    try {
      const res = await getTransaction(id);
      setTx(res.data);
      if (res.data.status !== "pending") { stop(); finish.current?.(res.data); return; }
    } catch {
      // network hiccup: try again
    }
    if (Date.now() - started.current > GIVE_UP_MS) { stop(); setTx((t) => (t ? { ...t, timedOut: true } : t)); return; }
    timer.current = setTimeout(() => poll(id), POLL_MS);
  }, [stop]);
  const watch = useCallback((first) => {
    stop();
    setTx(first);
    started.current = Date.now();
    timer.current = setTimeout(() => poll(first._id), POLL_MS);
  }, [poll, stop]);
  const checkNow = useCallback(() => { if (tx?._id) { stop(); started.current = Date.now(); poll(tx._id); } }, [poll, stop, tx]);
  useEffect(() => stop, [stop]);
  return { tx, watch, checkNow, reset: () => { stop(); setTx(null); } };
}

export function ApprovalWaiting({ tx, onCheck, onClose }) {
  const m = methodInfo(tx?.method);
  return (
    <View style={s.wait}>
      <View style={[s.waitBadge, { backgroundColor: m?.color || Colors.primary }]}>
        <MaterialCommunityIcons name="cellphone-message" size={26} color={m?.ink || Colors.white} />
      </View>
      <Text style={s.waitTitle}>Approve on your phone</Text>
      <Text style={s.waitText}>
        {m?.label} sent a payment request of <Text style={s.bold}>{rwf(tx?.amount)}</Text> to <Text style={s.bold}>{tx?.phone}</Text>.
        {"\n"}Enter your PIN on the phone to approve it.
      </Text>
      {tx?.timedOut ? (
        <Notice tone="warning">Still waiting for the approval. If you approved it, tap "Check again".</Notice>
      ) : (
        <View style={s.waitRow}><ActivityIndicator color={Colors.primary} /><Text style={s.waitHint}>Waiting for confirmation…</Text></View>
      )}
      <Button title="Check again" variant="outline" icon="refresh" onPress={onCheck} style={s.stretch} />
      {onClose ? <Button title="Close" variant="ghost" onPress={onClose} style={s.stretch} /> : null}
    </View>
  );
}

// ---------- pay a ride ----------
export function PayRideSheet({ ride, visible, onClose, onPaid }) {
  const { user } = useAuth();
  const { available } = usePaymentConfig();
  const fare = Math.round(Number(ride?.fare) || 0);
  const [method, setMethod] = useState("cash");
  const [phone, setPhone] = useState("");
  const [voucher, setVoucher] = useState(null);
  const [balance, setBalance] = useState(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const { tx, watch, checkNow, reset } = useTransactionWatch((t) => {
    if (t.status === "completed") { setDone(`Paid ${rwf(t.amount)} with ${methodInfo(t.method)?.label}.`); onPaid?.(); }
    else setError(t.failureReason || "The payment was not completed.");
  });

  useEffect(() => {
    if (!visible) return;
    const initial = methodKey(ride?.paymentMethod || user?.paymentPrefs?.method);
    setMethod(PAYMENT_METHODS.some((m) => m.key === initial) ? initial : "cash");
    setVoucher(null); setError(""); setDone(""); reset();
    getWallet().then((r) => setBalance(r.data.balance)).catch(() => setBalance(null));
    // A mobile money prompt may still be open from earlier: pick it up again.
    if (ride?.paymentStatus === "processing" && ride?.paymentReference) {
      getTransaction(ride.paymentReference).then((r) => {
        if (r.data.status === "pending") watch(r.data);
        else if (r.data.status === "completed") { setDone(`Paid ${rwf(r.data.amount)} with ${methodInfo(r.data.method)?.label}.`); onPaid?.(); }
        else setError(r.data.failureReason || "The earlier payment was not completed. You can pay again.");
      }).catch(() => {});
    }
  }, [visible, ride?._id]);

  useEffect(() => {
    const m = methodInfo(method);
    // Saved mobile money number first, then the account's own number when it fits the network.
    const saved = user?.paymentPrefs?.method === method ? user?.paymentPrefs?.phone : "";
    if (m?.mobile) setPhone((p) => p || saved || (!networkProblem(method, user?.phone) ? String(user?.phone || "") : ""));
  }, [method, user?.phone]);

  // Paid before waiting/parking were added: only the rest is due, no new voucher.
  const prepaid = ride?.prepaid ? Math.round(Number(ride.prepaid.amount || 0) + Number(ride.prepaid.discount || 0)) : 0;
  const discount = prepaid ? 0 : discountFor(voucher, fare);
  const total = Math.max(0, fare - prepaid - discount);
  const isMobile = !!methodInfo(method)?.mobile && total > 0;

  const pay = async () => {
    setError("");
    if (available[method] === false) { setError(`${methodInfo(method)?.label} is not available yet.`); return; }
    if (isMobile) {
      const p = networkProblem(method, phone);
      if (p) { setError(p); return; }
    }
    if (method === "wallet" && balance !== null && balance < total) {
      setError(`Your wallet has ${rwf(balance)}. Top up in Wallet or choose another method.`);
      return;
    }
    setBusy(true);
    try {
      const res = await confirmRidePayment(ride._id || ride.id, method, { voucherCode: voucher?.code, phone: isMobile ? phone : undefined });
      if (res.transaction?.status === "pending") watch(res.transaction);
      else { setDone(`Paid ${rwf(res.transaction?.amount ?? total)} with ${methodInfo(method)?.label}.`); onPaid?.(); }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={s.flex} onPress={tx?.status === "pending" ? undefined : onClose} accessibilityLabel="Close" />
        <View style={s.sheet}>
          <View style={s.grabber} />
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>Pay for your ride</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close"><MaterialCommunityIcons name="close" size={22} color={Colors.textSecondary} /></Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.sheetBody}>
            {done ? (
              <View style={s.wait}>
                <MaterialCommunityIcons name="check-circle" size={48} color="#16A34A" />
                <Text style={s.waitTitle}>Payment complete</Text>
                <Text style={s.waitText}>{done}</Text>
                <Button title="Done" onPress={onClose} style={s.stretch} />
              </View>
            ) : tx?.status === "pending" ? (
              <ApprovalWaiting tx={tx} onCheck={checkNow} />
            ) : (
              <>
                <Text style={s.route} numberOfLines={2}>{ride?.pickup?.address || "Pickup"} → {ride?.dropoff?.address || "Destination"}</Text>
                <View style={s.sum}>
                  <Row label="Fare" value={rwf(fare)} />
                  {prepaid ? <Row label="Already paid" value={`−${rwf(prepaid)}`} green /> : null}
                  {discount ? <Row label={`Voucher ${voucher.code}`} value={`−${rwf(discount)}`} green /> : null}
                  <Row label="To pay" value={rwf(total)} strong />
                </View>
                <Text style={s.label}>Pay with</Text>
                <MethodPicker value={method} onChange={(k) => { setMethod(k); setError(""); }} available={available} />
                {method === "wallet" && balance !== null ? <Text style={s.small}>Wallet balance: <Text style={s.bold}>{rwf(balance)}</Text></Text> : null}
                {method === "cash" ? <Text style={s.small}>Pay the driver in cash, then confirm here.</Text> : null}
                {isMobile ? (
                  <Field label={`${methodInfo(method)?.label} number`} icon="phone-outline" placeholder={method === "mtn_momo" ? "078 123 4567" : "073 123 4567"} value={phone} onChangeText={(v) => { setPhone(v); setError(""); }} keyboardType="phone-pad" style={s.mt} />
                ) : null}
                {prepaid ? <Text style={[s.small, s.mt]}>Waiting or parking was added after your first payment. Pay the balance to finish.</Text> : (
                  <>
                    <Text style={[s.label, s.mt]}>Discount voucher</Text>
                    <VoucherField key={ride?._id} fare={fare} applied={voucher} onApply={setVoucher} onRemove={() => setVoucher(null)} initialCode={ride?.voucherCode || ""} />
                  </>
                )}
                <Notice tone="error">{error}</Notice>
                <Button
                  title={method === "cash" && total > 0 ? `I paid ${rwf(total)} in cash` : total === 0 ? "Confirm (fully covered)" : `Pay ${rwf(total)}`}
                  icon={isMobile ? "cellphone-check" : method === "wallet" ? "wallet" : "check"}
                  onPress={pay}
                  loading={busy}
                />
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Row({ label, value, strong, green }) {
  return (
    <View style={s.row}>
      <Text style={[s.rowLabel, strong && s.bold]}>{label}</Text>
      <Text style={[s.rowValue, strong && s.rowStrong, green && { color: "#15803D" }]}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  mt: { marginTop: 8 },
  bold: { fontWeight: "800", color: Colors.textPrimary },
  link: { color: Colors.primary, fontWeight: "700", fontSize: 12.5 },
  label: { fontSize: 12, fontWeight: "700", color: Colors.textPrimary, marginBottom: 6 },
  small: { fontSize: 12, color: Colors.textSecondary, marginTop: 6 },

  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { width: "48%", flexGrow: 1, flexDirection: "row", alignItems: "center", gap: 8, padding: 9, borderRadius: 12, borderWidth: 1, borderColor: "#DFE6EA", backgroundColor: Colors.white },
  tileCompact: { padding: 7 },
  tileOn: { borderColor: Colors.primary, borderWidth: 1.6, backgroundColor: "#EFF8FA" },
  tileOff: { opacity: 0.5 },
  badge: { width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  tileLabel: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary },
  tileLabelOn: { color: Colors.primary },
  tileHint: { fontSize: 10.5, color: Colors.textSecondary, marginTop: 1 },

  voucherRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  applyBtn: { height: 44, marginTop: 0, paddingHorizontal: 14 },
  applied: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 11, backgroundColor: "#F0FDF4", borderWidth: 1, borderColor: "#BBF7D0", marginBottom: 10 },
  appliedText: { flex: 1, fontSize: 12.5, color: "#15803D" },

  backdrop: { flex: 1, backgroundColor: "rgba(0,20,28,0.45)" },
  sheet: { backgroundColor: Colors.white, borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: "90%", width: "100%", maxWidth: 560, alignSelf: "center" },
  grabber: { width: 40, height: 4, borderRadius: 2, backgroundColor: "#DCE3E7", alignSelf: "center", marginTop: 8 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 10 },
  sheetTitle: { fontSize: 17, fontWeight: "800", color: Colors.textPrimary },
  sheetBody: { padding: 16, paddingBottom: 28 },
  route: { fontSize: 12.5, color: Colors.textSecondary, marginBottom: 10 },
  sum: { backgroundColor: "#F6F8F9", borderRadius: 12, padding: 10, marginBottom: 12 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  rowLabel: { fontSize: 13, color: Colors.textSecondary },
  rowValue: { fontSize: 13, color: Colors.textPrimary },
  rowStrong: { fontSize: 16, fontWeight: "800", color: Colors.primary },

  wait: { alignItems: "center", paddingVertical: 8, gap: 8 },
  stretch: { alignSelf: "stretch" },
  waitBadge: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  waitTitle: { fontSize: 17, fontWeight: "800", color: Colors.textPrimary },
  waitText: { fontSize: 13, color: Colors.textSecondary, textAlign: "center", lineHeight: 19 },
  waitRow: { flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 6 },
  waitHint: { fontSize: 12.5, color: Colors.textSecondary },
});
