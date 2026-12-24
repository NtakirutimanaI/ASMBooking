// "Payment method" on the trip map opens this page: a voucher code to validate, the
// available payment methods (tick = chosen), and "Add new payment method" to save a mobile
// money number on the account.
import React, { useEffect, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Modal, ActivityIndicator, Platform } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../LanguageContext";
import { PAYMENT_METHODS, networkProblem, voucherText } from "../../constants/payments";
import { checkVoucher, updateProfile } from "../../services/api";

const GREY = "#7A868C";
const MOBILE = PAYMENT_METHODS.filter((m) => m.mobile);
// "+250788123456" -> "788123456" (what goes after the fixed +250 in the number form)
const afterCode = (p) => {
  const d = String(p || "").replace(/\D/g, "");
  return d.startsWith("250") ? d.slice(3) : d.startsWith("0") ? d.slice(1) : d;
};
// "+250788123456" -> "078 812 3456"
const showNumber = (p) => {
  const d = String(p || "").replace(/\D/g, "");
  if (!d) return "";
  const local = d.startsWith("250") ? `0${d.slice(3)}` : d;
  return local.replace(/^(\d{3})(\d{3})(\d+)$/, "$1 $2 $3");
};

// startForm: open straight on the number form for that network (Payments page).
// hideVoucher: no voucher box (Payments page; vouchers are entered when booking).
export function PaymentMethodsPage({ visible, onClose, method, onMethod, available = {}, voucher, onVoucher, fare, startForm = "", hideVoucher = false }) {
  const { user, setUser } = useAuth();
  const { t } = useLanguage();
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [codeError, setCodeError] = useState("");
  const [view, setView] = useState("list"); // "list" | "add" (choose what to add) | "form" (enter the number) | "card"
  const [form, setForm] = useState({ method: "mtn_momo", phone: "" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const saved = user?.paymentPrefs || {};

  useEffect(() => {
    if (!visible) return;
    setCode(""); setCodeError(""); setFormError("");
    if (startForm) openForm(startForm); else setView("list");
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const validate = async () => {
    const c = code.trim().toUpperCase();
    if (!c) { setCodeError(t("Enter a voucher code.")); return; }
    setChecking(true); setCodeError("");
    try {
      const res = await checkVoucher(c, fare || undefined);
      onVoucher(res.data);
      setCode("");
    } catch (e) {
      setCodeError(e.message || t("This voucher code is not valid."));
    } finally { setChecking(false); }
  };

  const saveNew = async () => {
    const p = networkProblem(form.method, form.phone);
    if (p) { setFormError(p); return; }
    setSaving(true); setFormError("");
    try {
      const res = await updateProfile({ paymentPrefs: { method: form.method, phone: `+250${afterCode(form.phone)}` } });
      setUser(res.data);
      if (available[form.method] !== false) onMethod(form.method); // only a method that can be used now
      if (startForm) onClose(); else setView("list");
    } catch (e) {
      setFormError(e.message || t("Could not save. Try again."));
    } finally { setSaving(false); }
  };

  // From "Add payment methods": the number form for that mobile money network.
  const openForm = (key) => {
    const mine = saved.method === key && saved.phone ? afterCode(saved.phone) : "";
    setForm({ method: key, phone: mine });
    setFormError("");
    setView("form");
  };
  const back = () => (startForm && view === "form" ? onClose() : view === "form" || view === "card" ? setView("add") : view === "add" ? setView("list") : onClose());
  const formMethod = PAYMENT_METHODS.find((m) => m.key === form.method);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={back}>
      <View style={styles.page}>
        <SafeAreaView edges={["top"]} style={styles.header}>
          <TouchableOpacity onPress={back} style={styles.back} accessibilityRole="button" accessibilityLabel={t("Back")} testID="pay-back">
            <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
          </TouchableOpacity>
        </SafeAreaView>

        {view === "add" ? (
          <ScrollView>
            <View style={styles.list}>
              <Text style={styles.group}>{t("Add payment methods")}</Text>
              {MOBILE.map((m) => {
                const off = available[m.key] === false;
                return (
                  <TouchableOpacity key={m.key} onPress={() => openForm(m.key)} style={styles.row} accessibilityRole="button" testID={`pay-add-${m.key}`}>
                    <View style={[styles.badge, { backgroundColor: m.color }]}><Text style={[styles.badgeText, { color: m.ink }]} keepColor>{m.short}</Text></View>
                    <View style={styles.flex}>
                      <Text style={styles.addRowText}>{m.key === "mtn_momo" ? "MTN Mobile Money" : m.label}</Text>
                      {off ? <Text style={styles.rowSub}>{t("Save your number now; paying with it starts once DIRECT RIDE switches it on.")}</Text> : null}
                    </View>
                    <MaterialCommunityIcons name="chevron-right" size={20} color={GREY} />
                  </TouchableOpacity>
                );
              })}
              {/* DIRECT RIDE does not take cards yet. */}
              <TouchableOpacity onPress={() => setView("card")} style={styles.row} accessibilityRole="button" testID="pay-add-card">
                <View style={styles.cardBadge}><MaterialCommunityIcons name="credit-card-outline" size={24} color={GREY} /></View>
                <View style={styles.flex}>
                  <Text style={styles.addRowText}>{t("Debit / Credit Card")}</Text>
                  <Text style={styles.rowSub}>{t("Coming soon")}</Text>
                </View>
                <MaterialCommunityIcons name="chevron-right" size={20} color={GREY} />
              </TouchableOpacity>
            </View>
          </ScrollView>
        ) : view === "card" ? (
          /* Cards are added on the payment partner's own secure page, never typed into this app.
             No card partner is connected yet, so PROCEED stays off. */
          <View style={styles.cardPage}>
            <MaterialCommunityIcons name="credit-card-outline" size={110} color="#A3ABAF" />
            <Text style={styles.cardNote}>{t("To add a card you will be taken to a secure page of our payment partner. Your card details never pass through the DIRECT RIDE app.")}</Text>
            <Text style={styles.cardSoon}>{t("Card payments are coming soon.")}</Text>
            <View style={[styles.saveBtn, styles.wide, styles.off]} accessibilityRole="button" accessibilityState={{ disabled: true }} testID="pay-card-proceed">
              <Text style={styles.saveText} keepColor>{t("PROCEED")}</Text>
            </View>
          </View>
        ) : view === "form" ? (
          <ScrollView keyboardShouldPersistTaps="handled">
            <View style={styles.list}>
              <View style={styles.formHead}>
                <View style={[styles.badge, { backgroundColor: formMethod?.color }]}><Text style={[styles.badgeText, { color: formMethod?.ink }]} keepColor>{formMethod?.short}</Text></View>
                <Text style={styles.formTitle}>{form.method === "mtn_momo" ? "MTN Mobile Money" : formMethod?.label}</Text>
              </View>
              <Text style={styles.label}>{t("Phone number")}</Text>
              <View style={styles.phoneRow}>
                <Text style={styles.dial}>+250</Text>
                <TextInput
                  autoFocus
                  value={form.phone}
                  onChangeText={(v) => { setForm({ ...form, phone: v.replace(/[^\d]/g, "").slice(0, 10) }); setFormError(""); }}
                  placeholder={form.method === "mtn_momo" ? "780000000" : "730000000"}
                  placeholderTextColor="#9AA5AB"
                  keyboardType="phone-pad"
                  style={styles.phoneInput}
                  testID="pay-add-phone"
                />
              </View>
              <Text style={styles.rowSub}>{t(formMethod?.hint || "")}</Text>
              {formError ? <Text style={styles.error}>{formError}</Text> : null}
              <TouchableOpacity onPress={saveNew} disabled={saving} style={[styles.saveBtn, saving && styles.off]} accessibilityRole="button" testID="pay-add-save">
                {saving ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.saveText} keepColor>{t("SAVE")}</Text>}
              </TouchableOpacity>
            </View>
          </ScrollView>
        ) : (
        <ScrollView keyboardShouldPersistTaps="handled">
          {hideVoucher ? null : <View style={styles.voucherBand}>
            {voucher ? (
              <View style={styles.voucherRow}>
                <MaterialCommunityIcons name="ticket-percent" size={22} color="#15803D" />
                <Text style={styles.voucherOn} numberOfLines={2}>{voucher.code} · {voucherText(voucher)}</Text>
                <TouchableOpacity onPress={() => onVoucher(null)} accessibilityRole="button" testID="pay-voucher-remove">
                  <Text style={styles.action} keepColor>{t("REMOVE")}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.voucherRow}>
                <TextInput
                  value={code}
                  onChangeText={(v) => { setCode(v.toUpperCase()); setCodeError(""); }}
                  placeholder={t("Add a voucher code")}
                  placeholderTextColor={GREY}
                  autoCapitalize="characters"
                  returnKeyType="done"
                  onSubmitEditing={validate}
                  style={styles.voucherInput}
                  testID="pay-voucher"
                />
                <TouchableOpacity onPress={validate} disabled={checking} accessibilityRole="button" testID="pay-voucher-validate">
                  {checking ? <ActivityIndicator color={Colors.primary} /> : <Text style={styles.action} keepColor>{t("VALIDATE")}</Text>}
                </TouchableOpacity>
              </View>
            )}
            {codeError ? <Text style={styles.error}>{codeError}</Text> : null}
          </View>}

          <View style={styles.list}>
            <Text style={styles.group}>{t("Available payment methods")}</Text>
            {PAYMENT_METHODS.map((m) => {
              const off = available[m.key] === false;
              const on = m.key === method;
              const number = m.mobile && saved.method === m.key && saved.phone ? showNumber(saved.phone) : "";
              return (
                <TouchableOpacity key={m.key} disabled={off} onPress={() => { onMethod(m.key); onClose(); }} style={[styles.row, off && styles.off]} accessibilityRole="radio" accessibilityState={{ selected: on, disabled: off }} testID={`pay-method-${m.key}`}>
                  <View style={styles.tick}>{on ? <MaterialCommunityIcons name="check-circle" size={24} color={Colors.primary} /> : null}</View>
                  <MaterialCommunityIcons name={m.icon} size={28} color="#A3ABAF" />
                  <View style={styles.flex}>
                    <Text style={styles.rowText}>{m.label}{off ? ` (${t("soon")})` : ""}</Text>
                    {number ? <Text style={styles.rowSub}>{number}</Text> : null}
                  </View>
                </TouchableOpacity>
              );
            })}

            <TouchableOpacity onPress={() => setView("add")} style={styles.row} accessibilityRole="button" testID="pay-add">
              <View style={styles.tick}><MaterialCommunityIcons name="plus" size={26} color="#A3ABAF" /></View>
              <Text style={styles.addText} keepColor>{t("Add new payment method")}</Text>
              <MaterialCommunityIcons name="chevron-right" size={20} color={GREY} />
            </TouchableOpacity>
          </View>
        </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.white },
  flex: { flex: 1 },
  header: { backgroundColor: Colors.white, paddingHorizontal: 20, elevation: 3, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, zIndex: 2 },
  back: { width: 44, height: 50, justifyContent: "center" },
  voucherBand: { backgroundColor: "#F2F2F2", paddingHorizontal: 20, paddingTop: 18, paddingBottom: 18 },
  voucherRow: { flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1, borderBottomColor: "#E2E5E7", minHeight: 48 },
  voucherInput: { flex: 1, fontSize: 16, color: Colors.textPrimary, paddingVertical: 12, ...(Platform.OS === "web" ? { outlineStyle: "none" } : null) },
  voucherOn: { flex: 1, fontSize: 15, fontWeight: "700", color: "#15803D" },
  action: { color: Colors.primary, fontSize: 15, fontWeight: "800" },
  error: { color: Colors.danger, fontSize: 12.5, marginTop: 6 },
  list: { paddingHorizontal: 24, paddingTop: 12 },
  group: { fontSize: 14, color: GREY, marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 16, minHeight: 70, borderBottomWidth: 1, borderBottomColor: "#ECEEEF" },
  off: { opacity: 0.45 },
  tick: { width: 28, alignItems: "center" },
  rowText: { fontSize: 16, color: Colors.textPrimary },
  rowSub: { fontSize: 12.5, color: GREY, marginTop: 2 },
  addText: { flex: 1, fontSize: 16, fontWeight: "700", color: Colors.primary },
  badge: { width: 34, height: 26, borderRadius: 5, alignItems: "center", justifyContent: "center" },
  badgeText: { fontSize: 9.5, fontWeight: "900" },
  cardBadge: { width: 34, alignItems: "center" },
  addRowText: { fontSize: 16, fontWeight: "700", color: Colors.textPrimary },
  formHead: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 18 },
  formTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary },
  phoneRow: { flexDirection: "row", alignItems: "center", gap: 14, borderBottomWidth: 1, borderBottomColor: "#E2E5E7", marginBottom: 6 },
  dial: { fontSize: 16, color: Colors.textPrimary },
  phoneInput: { flex: 1, height: 44, fontSize: 16, color: Colors.textPrimary, ...(Platform.OS === "web" ? { outlineStyle: "none" } : null) },
  cardPage: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 22, paddingBottom: 60 },
  cardNote: { fontSize: 15, lineHeight: 22, color: Colors.textPrimary, textAlign: "center", marginTop: 18 },
  cardSoon: { fontSize: 14, fontWeight: "700", color: Colors.danger, textAlign: "center", marginTop: 10 },
  wide: { alignSelf: "stretch", marginTop: 14 },
  label: { fontSize: 14, fontWeight: "700", color: Colors.textPrimary, marginTop: 6 },
  saveBtn: { height: 46, borderRadius: 4, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center", marginTop: 8 },
  saveText: { color: Colors.white, fontSize: 16, fontWeight: "800" },
});
