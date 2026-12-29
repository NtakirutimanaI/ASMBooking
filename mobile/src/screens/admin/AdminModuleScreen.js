// Admin sections opened from the drawer (same names as the web console): Payments & Financials,
// Pricing & Commission, Promotions & Marketing, Support & Complaints, Notifications,
// Reports & Analytics and Settings & Security. Every figure comes from the backend admin API (no sample data).
import React, { useCallback, useMemo, useState } from "react";
import { View, Text, TextInput, ScrollView, TouchableOpacity, StyleSheet, Alert, RefreshControl, ActivityIndicator, Switch, Image, Platform, useWindowDimensions } from "../../ui/native";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { methodLabel, rwf } from "../../constants/payments";
import {
  getAdminStats, getAdminRides, getAdminUsers, getAdminWithdrawals, decideWithdrawal,
  getAdminPromotions, createAdminPromotion, getAdminComplaints, updateAdminComplaint,
  sendAdminNotification, getAdminAuditLogs, getAdminSettings, getPaymentConfig,
  getAdminPolicies, createAdminPolicy, updateAdminPolicy, publishAdminPolicy, duplicateAdminPolicy, deleteAdminPolicy,
  getDocumentOptions, getDocuments, previewReport, generateReport, createInvoice, voidDocument, shareDocumentLink,
  getAdminVehicleCategoryOptions, getAdminVehicleCategories, getAdminVehicleCategory, createVehicleCategory, updateVehicleCategory,
  setVehicleCategoryStatus, deleteVehicleCategory, uploadVehicleCategoryImage, removeVehicleCategoryImage,
  createFleetVehicle, updateFleetVehicle, removeFleetVehicle,
  getPricingOverview, getPricingZones, getPricingRules, createPricingRule, updatePricingRule, editPricingRule,
  publishPricingRule, deactivatePricingRule, deletePricingRule, simulateFare,
  getTripChargeSettings, saveTripChargeSettings, updateAdminSettings,
  createPricingZone, updatePricingZone, getRoadSections, createRoadSection, updateRoadSection, verifyRoadSection,
  updatePricingSettings, getPricingHistory, getSignupSettings, saveSignupSettings, getContactSettings, saveContactSettings, getSoundSettings, saveSoundSettings, getAssignmentSettings, saveAssignmentSettings, getPaymentSplit, savePaymentSplit, getDriverBalances, confirmDebtPayment,
  getAdminPolicyAcceptances, getAdminActionLog, getDocumentShares, revokeDocumentShare,
} from "../../services/api";
import { shareDocumentFile, shareLinkText } from "../../utils/documents";
import { PolicyText } from "../../components/policies/PolicyUI";
import { Pager, usePaged } from "../../components/Pager";
import { AppPreferences } from "../../components/AppPreferences";
import { BrandLoader } from "../../components/BrandLoader";
import { TONES, previewTone, setSoundSettings } from "../../utils/notifySound";

const GREEN = "#00566C";
const TEXT = "#1F2A30";
const MUTED = "#7A868C";
const BLUE = "#00708A";
const AMBER = "#B45309";
const RED = "#B91C1C";
const PURPLE = "#003D50";

const STATUS_COLORS = {
  completed: GREEN, paid: GREEN, approved: GREEN, resolved: GREEN, active: GREEN, connected: GREEN,
  pending: AMBER, processing: AMBER, investigating: AMBER, requested: AMBER, unpaid: AMBER,
  accepted: BLUE, arrived: BLUE, picked_up: BLUE, in_progress: BLUE, open: BLUE,
  cancelled: RED, rejected: RED, failed: RED, escalated: RED, expired: RED, inactive: MUTED,
  published: GREEN, draft: AMBER, archived: MUTED, issued: GREEN, void: RED, superseded: MUTED,
  unpublished: MUTED, maintenance: AMBER,
};
// Long figures (e.g. "1,250,000 RWF") get a smaller font so they fit a half-width card.
const valueSize = (v) => { const n = String(v ?? "").length; return n > 13 ? 11.5 : n > 9 ? 13 : n > 7 ? 15 : 17; };
const count = (v) => Number(v || 0).toLocaleString();
const when = (v) => {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
};
const idOf = (x) => String(x?._id || x?.id || "");
const nameOf = (x) => (x && typeof x === "object" ? x.name || x.email || "" : "");

// Loads data for a section; refreshes each time the section is opened.
function useAdminData(loader) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    try {
      setError("");
      setData(await loader());
    } catch (e) {
      setError(e.message || "Could not load data");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loader]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const refresh = () => { setRefreshing(true); load(); };
  return { data, setData, error, loading, refreshing, refresh, reload: load };
}

// ---------- shared building blocks ----------
function Page({ state, intro, children }) {
  const { loading, error, refreshing, refresh, reload } = state;
  return (
    <ScrollView style={s.page} contentContainerStyle={s.pageContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={GREEN} />} keyboardShouldPersistTaps="handled">
      {intro ? <Text style={s.intro}>{intro}</Text> : null}
      {error ? (
        <View style={s.errorBox}>
          <Text style={s.errorText}>{error}</Text>
          <TouchableOpacity onPress={reload}><Text style={s.retry}>Retry</Text></TouchableOpacity>
        </View>
      ) : null}
      {loading && !state.data ? <BrandLoader /> : children}
    </ScrollView>
  );
}

function Stats({ items }) {
  const { width } = useWindowDimensions();
  const inner = Math.min(width, 900) - 28;
  const columns = Math.max(2, Math.floor((inner + 8) / 158));
  const cardWidth = `${100 / columns}%`;
  return (
    <View style={s.grid}>
      {items.map((it) => (
        <View key={it.label} style={[s.cell, { width: cardWidth }]}>
        <View style={s.stat}>
          <View style={s.statIcon}>
            <MaterialCommunityIcons name={it.icon} size={17} color="#C9DCE2" />
          </View>
          <View style={s.statBody}>
            <Text style={[s.statValue, { color: "#EBBD3D", fontSize: valueSize(it.value) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{it.value}</Text>
            <Text style={s.statLabel} numberOfLines={2}>{it.label}</Text>
          </View>
        </View>
        </View>
      ))}
    </View>
  );
}

const Section = ({ title, right, children }) => (
  <View style={s.section}>
    <View style={s.sectionHead}>
      <Text style={s.sectionTitle} numberOfLines={1}>{title}</Text>
      {right ? <Text style={s.sectionRight} numberOfLines={1}>{right}</Text> : null}
    </View>
    {children}
  </View>
);

const Badge = ({ status }) => {
  const key = String(status || "").toLowerCase();
  const color = STATUS_COLORS[key] || MUTED;
  return (
    <View style={[s.badge, { backgroundColor: color + "1F" }]}>
      <Text style={[s.badgeText, { color }]} numberOfLines={1}>{key.replace(/_/g, " ")}</Text>
    </View>
  );
};

const Row = ({ icon, title, sub, meta, status, children, color = GREEN }) => (
  <View style={s.row}>
    <View style={s.rowTop}>
      {icon ? <View style={[s.rowIcon, { backgroundColor: color + "1A" }]}><MaterialCommunityIcons name={icon} size={18} color={color} /></View> : null}
      <View style={s.rowBody}>
        <Text style={s.rowTitle} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={s.rowSub} numberOfLines={2}>{sub}</Text> : null}
        {meta ? <Text style={s.rowMeta} numberOfLines={1}>{meta}</Text> : null}
      </View>
      {status ? <Badge status={status} /> : null}
    </View>
    {children}
  </View>
);

const Empty = ({ text }) => (
  <View style={s.empty}>
    <MaterialCommunityIcons name="inbox-outline" size={26} color={MUTED} />
    <Text style={s.emptyText}>{text}</Text>
  </View>
);

const Chips = ({ options, value, onChange, testID }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
    {options.map((o) => (
      <TouchableOpacity key={o.value} testID={testID ? `${testID}-${o.value}` : undefined} style={[s.chip, value === o.value && s.chipOn]} onPress={() => onChange(o.value)}>
        <Text style={[s.chipText, value === o.value && s.chipTextOn]}>{o.label}</Text>
      </TouchableOpacity>
    ))}
  </ScrollView>
);

const SmallButton = ({ label, onPress, color = GREEN, outline, disabled, testID, compact }) => (
  <TouchableOpacity testID={testID} disabled={disabled} onPress={onPress} style={[s.smallBtn, compact && s.smallBtnCompact, outline ? { borderColor: color, borderWidth: 1 } : { backgroundColor: color }, disabled && { opacity: 0.5 }]}>
    <Text style={[s.smallBtnText, compact && s.smallBtnTextCompact, { color: outline ? color : "#FFFFFF" }]}>{label}</Text>
  </TouchableOpacity>
);

const Field = ({ label, ...props }) => (
  <View style={s.field}>
    <Text style={s.fieldLabel}>{label}</Text>
    <TextInput placeholderTextColor="#9AA5AB" style={[s.input, props.multiline && { height: 90, textAlignVertical: "top" }]} {...props} />
  </View>
);

// ---------- Payments & Finance ----------
const loadFinance = async () => {
  const [stats, rides, withdrawals] = await Promise.all([getAdminStats(), getAdminRides(), getAdminWithdrawals()]);
  return { stats: stats.data || {}, rides: rides.data || [], withdrawals: withdrawals.data || [] };
};

// Payments: shown as the Payments tab of Pricing & commission; `top` is that page's tab row.
export function AdminFinanceScreen({ route, top = null }) {
  const state = useAdminData(loadFinance);
  const [busy, setBusy] = useState("");
  const [tab, setTab] = useState(top ? "withdrawals" : route?.params?.tab || "withdrawals");
  // Opened from elsewhere on a given tab (e.g. Pricing > Commission opens the fare split).
  React.useEffect(() => { if (route?.params?.tab) setTab(route.params.tab); }, [route?.params?.tab]);
  const { stats = {}, rides = [], withdrawals = [] } = state.data || {};

  const payments = useMemo(() => rides
    .filter((r) => ["paid", "processing", "failed"].includes(r.paymentStatus))
    .sort((a, b) => new Date(b.paidAt || b.updatedAt || b.createdAt) - new Date(a.paidAt || a.updatedAt || a.createdAt)), [rides]);
  const byMethod = useMemo(() => {
    const m = {};
    rides.filter((r) => r.paymentStatus === "paid").forEach((r) => { const k = methodLabel(r.paymentMethod); m[k] = (m[k] || 0) + Number(r.amountPaid ?? r.fare ?? 0); });
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [rides]);

  const decide = (w, status) => {
    const run = async () => {
      setBusy(idOf(w));
      try {
        await decideWithdrawal(idOf(w), status);
        state.setData((d) => ({ ...d, withdrawals: d.withdrawals.map((x) => (idOf(x) === idOf(w) ? { ...x, status } : x)) }));
      } catch (e) {
        Alert.alert("Update failed", e.message || "Could not update withdrawal");
      } finally {
        setBusy("");
      }
    };
    Alert.alert(status === "approved" ? "Approve withdrawal" : "Reject withdrawal", `${rwf(w.amount)} · ${nameOf(w.driver) || w.driverName || "Driver"}`, [
      { text: "Cancel", style: "cancel" },
      { text: status === "approved" ? "Approve" : "Reject", style: status === "approved" ? "default" : "destructive", onPress: run },
    ]);
  };

  const pendingCount = withdrawals.filter((w) => w.status === "pending").length;
  const pagedWithdrawals = usePaged(withdrawals, { resetKey: tab });
  const pagedPayments = usePaged(payments, { resetKey: tab });
  return (
    <Page state={state} intro={top ? null : "Payments received, platform commission and driver payouts."}>
      {top}
      <Stats items={[
        { label: "Total Customer Payments", value: rwf(stats.totalRevenue), icon: "cash-multiple", color: PURPLE },
        { label: "Platform Revenue", value: rwf(stats.platformRevenue), icon: "percent-outline" },
        { label: "Driver Earnings", value: rwf(stats.driverEarnings), icon: "steering", color: BLUE },
        { label: "Pending Withdrawals", value: rwf(stats.pendingWithdrawals), icon: "bank-transfer-out", color: AMBER },
      ]} />
      {byMethod.length ? (
        <Section title="Paid by method">
          <View style={s.card}>
            {byMethod.map(([label, amount], i) => (
              <View key={label} style={[s.kv, i > 0 && s.divider]}>
                <Text style={s.kvLabel}>{label}</Text>
                <Text style={s.kvValue}>{rwf(amount)}</Text>
              </View>
            ))}
          </View>
        </Section>
      ) : null}
      <Chips value={tab} onChange={setTab} options={[
        { value: "withdrawals", label: `Withdrawals (${pendingCount} pending)` },
        { value: "payments", label: `Ride payments (${payments.length})` },
        // Inside Pricing & commission these two have their own tabs.
        ...(top ? [] : [{ value: "balances", label: "Driver wallets & debts" }, { value: "split", label: "Fare split" }]),
      ]} />
      {tab === "balances" ? <DriverBalancesPanel /> : null}
      {tab === "split" ? <PaymentSplitPanel /> : null}
      {tab === "balances" || tab === "split" ? null : tab === "withdrawals" ? (
        withdrawals.length ? (
          <>
            {pagedWithdrawals.rows.map((w) => (
              <Row key={idOf(w)} icon="bank-transfer-out" title={`${rwf(w.amount)} · ${nameOf(w.driver) || w.driverName || "Driver"}`} sub={[methodLabel(w.method), w.account].filter(Boolean).join(" · ")} meta={when(w.createdAt)} status={w.status}>
                {w.status === "pending" ? (
                  <View style={s.actions}>
                    <SmallButton label="Approve" disabled={busy === idOf(w)} onPress={() => decide(w, "approved")} />
                    <SmallButton label="Reject" color={RED} outline disabled={busy === idOf(w)} onPress={() => decide(w, "rejected")} />
                  </View>
                ) : null}
              </Row>
            ))}
            <Pager paged={pagedWithdrawals} />
          </>
        ) : <Empty text="No withdrawal requests yet." />
      ) : payments.length ? (
        <>
          {pagedPayments.rows.map((r) => (
            <Row key={idOf(r)} icon="receipt" color={BLUE} title={`${rwf(r.amountPaid ?? r.fare)} · ${methodLabel(r.paymentMethod)}`} sub={[nameOf(r.passenger), nameOf(r.driver)].filter(Boolean).join(" → ")} meta={when(r.paidAt || r.updatedAt || r.createdAt)} status={r.paymentStatus} />
          ))}
          <Pager paged={pagedPayments} />
        </>
      ) : <Empty text="No ride payments yet." />}
    </Page>
  );
}

// ---------- Fare split and driver debt (also in the web console: Payments) ----------
const SPLIT_FIELDS = [["driverPercent", "Driver share (%)", "e.g. 80"], ["systemPercent", "System owner income (%)", "e.g. 17"], ["providerPercent", "Payment provider fee (%)", "e.g. 3"]];
function PaymentSplitPanel() {
  const part = usePart(async () => (await getPaymentSplit()).data || {});
  const [v, setV] = useState(null);
  const [busy, setBusy] = useState(false);
  React.useEffect(() => { if (part.data) setV(part.data); }, [part.data]);
  if (!v) return <PartState part={part} title="Fare split" />;
  const total = SPLIT_FIELDS.reduce((a, [k]) => a + (Number(v[k]) || 0), 0);
  const changed = JSON.stringify(v) !== JSON.stringify(part.data);
  const save = async () => {
    setBusy(true);
    try { await savePaymentSplit({ ...v, driverPercent: Number(v.driverPercent), systemPercent: Number(v.systemPercent), providerPercent: Number(v.providerPercent), minWithdrawal: Number(v.minWithdrawal) || 0 }); await part.reload(); Alert.alert("Saved", "New trips are shared this way when the driver taps End Trip."); }
    catch (e) { Alert.alert("Could not save", e.message || "Please try again."); } finally { setBusy(false); }
  };
  return (
    <Section title="Fare split">
      <View style={s.card}>
        <Text style={s.note}>How each paid fare is shared when the driver ends the trip. System owner + provider fee is the platform commission used in reports and bills. Parking goes to the driver in full. Total must be 100%.</Text>
        {SPLIT_FIELDS.map(([k, label, hint]) => <Field key={k} label={label} placeholder={hint} value={String(v[k] ?? "")} onChangeText={(t) => setV((x) => ({ ...x, [k]: t.replace(/[^0-9.]/g, "") }))} keyboardType="numeric" testID={`split-${k}`} />)}
        <Text style={[s.note, { color: total === 100 ? GREEN : RED, fontWeight: "800" }]}>Total: {total}%</Text>
        <Field label="System number (drivers pay debt here)" value={v.systemNumber || ""} onChangeText={(t) => setV((x) => ({ ...x, systemNumber: t }))} keyboardType="phone-pad" placeholder="e.g. 0788123456" testID="split-number" />
        <Field label="Name on the system number" value={v.systemNumberName || ""} onChangeText={(t) => setV((x) => ({ ...x, systemNumberName: t }))} placeholder="e.g. DIRECT RIDE Ltd" testID="split-number-name" />
        <Field label="Minimum driver withdrawal (RWF)" value={String(v.minWithdrawal ?? "")} onChangeText={(t) => setV((x) => ({ ...x, minWithdrawal: t.replace(/[^0-9]/g, "") }))} keyboardType="numeric" placeholder="e.g. 5000" testID="split-min-withdrawal" />
        <View style={s.actions}><SmallButton label={busy ? "Saving..." : "Save fare split"} disabled={busy || !changed || total !== 100} onPress={save} testID="split-save" /></View>
      </View>
    </Section>
  );
}

function DriverBalancesPanel() {
  const part = usePart(async () => (await getDriverBalances()).data || []);
  const [confirming, setConfirming] = useState(null); // { driver, amount, reference }
  const [busy, setBusy] = useState(false);
  const list = part.data || [];
  const paged = usePaged(list);
  if (!part.data) return <PartState part={part} title="Driver wallets & debts" />;
  const owed = list.reduce((a, d) => a + d.cashDebt, 0);
  const confirm = async () => {
    const amount = Number(confirming.amount);
    if (!(amount > 0)) return Alert.alert("Amount", "Enter the amount the driver sent.");
    setBusy(true);
    try { await confirmDebtPayment(confirming.driver._id, amount, confirming.reference); setConfirming(null); await part.reload(); Alert.alert("Confirmed", "The driver's debt was reduced."); }
    catch (e) { Alert.alert("Could not confirm", e.message || "Please try again."); } finally { setBusy(false); }
  };
  return (
    <Section title={`Driver wallets & debts · ${rwf(owed)} owed`}>
      {list.length ? (
        <>
          {paged.rows.map((d) => (
            <Row key={d._id} icon={d.cashDebt ? "hand-coin" : "wallet"} color={d.cashDebt ? RED : GREEN} title={d.name || "Driver"} sub={[d.phone, d.plateNumber].filter(Boolean).join(" · ")} meta={`Wallet ${rwf(d.walletBalance)} · Debt ${rwf(d.cashDebt)}`}>
              {d.cashDebt > 0 ? (
                confirming?.driver?._id === d._id ? (
                  <View style={{ gap: 6 }}>
                    <Field label="Amount received (RWF)" value={confirming.amount} onChangeText={(t) => setConfirming((c) => ({ ...c, amount: t.replace(/[^0-9]/g, "") }))} keyboardType="numeric" placeholder="e.g. 15000" testID="debt-amount" />
                    <Field label="Reference (transaction ID)" value={confirming.reference} onChangeText={(t) => setConfirming((c) => ({ ...c, reference: t }))} placeholder="e.g. MP241225.1430.A12345" testID="debt-ref" />
                    <View style={s.actions}>
                      <SmallButton label={busy ? "Saving..." : "Confirm payment"} disabled={busy} onPress={confirm} testID="debt-confirm" />
                      <SmallButton label="Cancel" outline color={RED} onPress={() => setConfirming(null)} />
                    </View>
                  </View>
                ) : (
                  <View style={s.actions}><SmallButton label="Confirm debt payment" onPress={() => setConfirming({ driver: d, amount: String(d.cashDebt), reference: "" })} /></View>
                )
              ) : null}
            </Row>
          ))}
          <Pager paged={paged} />
        </>
      ) : <Empty text="No driver has money in the wallet or debt." />}
    </Section>
  );
}

// ---------- Pricing & Commission / Promotions & Marketing ----------
const loadPromotions = async () => {
  const [promos, settings] = await Promise.all([getAdminPromotions(), getAdminSettings().catch(() => ({ data: null }))]);
  return { promos: promos.data || [], pricing: settings.data };
};
const EMPTY_PROMO = { code: "", title: "", discountType: "percent", discountValue: "", maxUses: "", expiresAt: "" };
const promoText = (p) => (p.discountType === "amount" ? `${rwf(p.discountValue)} off` : `${p.discountValue}% off`);
const promoStatus = (p) => {
  if (p.active === false) return "inactive";
  if (p.expiresAt && new Date(p.expiresAt) < new Date()) return "expired";
  if (p.maxUses && Number(p.uses || 0) >= Number(p.maxUses)) return "expired";
  return "active";
};

// Pricing & Commission: fares by location and the platform commission (web console: /pricing).
// Pricing & commission: prices, fees, the fare split, driver wallets and every payment.
export function AdminPricingScreen({ route }) {
  return <AdminPromotionsScreen part="pricing" route={route} />;
}

// Promotions & Marketing: discount vouchers (web console: /promotions).
export function AdminPromotionsScreen({ part = "promotions", route }) {
  const state = useAdminData(loadPromotions);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const { promos = [], pricing } = state.data || {};
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    const code = form.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,20}$/.test(code)) { Alert.alert("Check the code", "Voucher code must be 3-20 letters or numbers"); return; }
    const value = Number(form.discountValue);
    if (!value || value <= 0 || (form.discountType === "percent" && value > 100)) { Alert.alert("Check the discount", "Enter a valid discount"); return; }
    if (form.expiresAt && !/^\d{4}-\d{2}-\d{2}$/.test(form.expiresAt.trim())) { Alert.alert("Check the date", "Use the format YYYY-MM-DD"); return; }
    setSaving(true);
    try {
      const res = await createAdminPromotion({
        code, title: form.title.trim(), discountType: form.discountType, discountValue: value,
        maxUses: form.maxUses ? Number(form.maxUses) : undefined,
        expiresAt: form.expiresAt ? `${form.expiresAt.trim()}T23:59:59` : undefined,
      });
      state.setData((d) => ({ ...d, promos: [res.data, ...(d?.promos || [])] }));
      setForm(null);
      Alert.alert("Voucher created", `${code} is now available to passengers.`);
    } catch (e) {
      Alert.alert("Could not create voucher", e.message || "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const activeCount = promos.filter((p) => promoStatus(p) === "active").length;
  const totalUses = promos.reduce((sum, p) => sum + Number(p.uses || 0), 0);
  const pagedPromos = usePaged(promos);
  const commission = pricing ? `${Math.round(Number(pricing.commissionRate || 0) * 100)}%` : "-";
  if (part === "pricing") {
    return <PricingTabs state={state} commission={commission} route={route} />;
  }
  return (
    <Page state={state} intro="Discount vouchers for passengers.">
      <Stats items={[
        { label: "Vouchers", value: count(promos.length), icon: "ticket-percent-outline" },
        { label: "Active", value: count(activeCount), icon: "check-circle-outline", color: BLUE },
        { label: "Times used", value: count(totalUses), icon: "account-check-outline", color: PURPLE },
        { label: "Expired", value: count(promos.filter((p) => promoStatus(p) === "expired").length), icon: "calendar-remove-outline", color: AMBER },
      ]} />
      <Section title="Vouchers" right={form ? null : undefined}>
        {form ? (
          <View style={s.card}>
            <Field label="Voucher code" value={form.code} onChangeText={set("code")} placeholder="e.g. WEEKEND20" autoCapitalize="characters" testID="promo-code" />
            <Field label="Name (optional)" value={form.title} onChangeText={set("title")} placeholder="e.g. Weekend offer" />
            <Text style={s.fieldLabel}>Discount type</Text>
            <Chips value={form.discountType} onChange={set("discountType")} options={[{ value: "percent", label: "Percent (%)" }, { value: "amount", label: "Amount (RWF)" }]} />
            <Field label={form.discountType === "percent" ? "Discount (%)" : "Discount (RWF)"} value={form.discountValue} onChangeText={set("discountValue")} placeholder={form.discountType === "percent" ? "e.g. 10" : "e.g. 1000"} keyboardType="numeric" testID="promo-value" />
            <Field label="Maximum uses (optional)" value={form.maxUses} onChangeText={set("maxUses")} placeholder="e.g. 100" keyboardType="numeric" />
            <Field label="Expiry date (optional)" value={form.expiresAt} onChangeText={set("expiresAt")} placeholder="YYYY-MM-DD" />
            <View style={s.actions}>
              <SmallButton label={saving ? "Saving..." : "Create voucher"} disabled={saving} onPress={save} testID="promo-save" />
              <SmallButton label="Cancel" color={MUTED} outline onPress={() => setForm(null)} />
            </View>
          </View>
        ) : (
          <TouchableOpacity style={s.addBtn} onPress={() => setForm(EMPTY_PROMO)} testID="promo-new">
            <MaterialCommunityIcons name="plus" size={18} color="#FFFFFF" />
            <Text style={s.addBtnText}>New voucher</Text>
          </TouchableOpacity>
        )}
        {promos.length ? pagedPromos.rows.map((p) => (
          <Row key={idOf(p) || p.code} icon="ticket-percent-outline" title={`${p.code} · ${promoText(p)}`} sub={p.title || p.campaign || ""}
            meta={[`Used ${count(p.uses)}${p.maxUses ? ` / ${count(p.maxUses)}` : ""}`, p.expiresAt ? `Valid until ${new Date(p.expiresAt).toLocaleDateString()}` : "No expiry date"].join(" · ")}
            status={promoStatus(p)} />
        )) : <Empty text="No vouchers yet." />}
        <Pager paged={pagedPromos} />
      </Section>
    </Page>
  );
}

// Waiting time and parking fees (same rules as the web console: Pricing & Commission > Waiting & parking).
const WP_PARTS = [
  { key: "pickupWaiting", title: "Waiting at pickup", text: "From the driver's “Arrived” until the trip starts.", fields: [["freeMinutes", "Free minutes"], ["feePerMinute", "Fee per minute (RWF)"], ["maxMinutes", "Most minutes charged"]] },
  { key: "stopWaiting", title: "Waiting at stops", text: "Stops the driver times during the trip. Each stop has its own free minutes.", fields: [["freeMinutes", "Free minutes per stop"], ["feePerMinute", "Fee per minute (RWF)"], ["maxMinutes", "Most minutes charged"]] },
  { key: "parking", title: "Parking fees", text: "Paid by the driver, added to the fare at cost. No commission is taken on parking.", fields: [["maxPerTrip", "Most per trip (RWF)"], ["maxEntries", "Most fees per trip"], ["receiptRequiredAbove", "Receipt photo above (RWF)"]] },
];
// Known parking places and their fee (the airport has its own). Drivers pick from this list.
function ParkingPlacesEditor({ parking, onChange }) {
  const places = parking.places || [];
  const setPlace = (i, patch) => onChange({ ...parking, places: places.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  return (
    <View style={{ marginTop: 6, gap: 6 }}>
      <Text style={[s.kvValue, { marginTop: 4 }]}>Parking places and fees</Text>
      <Text style={s.note}>Drivers choose the place; its fee is added to the fare. A place with fee 0 is not offered.</Text>
      {places.map((p, i) => (
        <View key={p.id || i} style={[s.card, { padding: 10, gap: 4 }]}>
          <View style={s.switchRow}>
            <MaterialCommunityIcons name={p.airport ? "airplane" : "parking"} size={18} color={p.airport ? AMBER : GREEN} />
            <Text style={[s.kvLabel, { flex: 1 }]}>{p.airport ? "Airport" : `Place ${i + 1}`}</Text>
            <TouchableOpacity onPress={() => onChange({ ...parking, places: places.filter((_, j) => j !== i) })} accessibilityLabel="Remove place" testID={`place-remove-${i}`}>
              <MaterialCommunityIcons name="trash-can-outline" size={20} color={RED} />
            </TouchableOpacity>
          </View>
          <Field label="Name" value={p.name || ""} onChangeText={(t) => setPlace(i, { name: t })} placeholder="e.g. Kigali Heights parking" testID={`place-name-${i}`} />
          <Field label="Fee (RWF)" value={String(p.fee ?? "")} onChangeText={(t) => setPlace(i, { fee: t.replace(/[^\d]/g, "") })} keyboardType="numeric" placeholder="0" testID={`place-fee-${i}`} />
          <View style={s.switchRow}><Text style={[s.note, { flex: 1 }]}>This is an airport</Text><Switch value={!!p.airport} onValueChange={(on) => setPlace(i, { airport: on })} /></View>
        </View>
      ))}
      <View style={s.actions}>
        <SmallButton label="Add place" outline onPress={() => onChange({ ...parking, places: [...places, { name: "", fee: "", airport: false }] })} testID="place-add" />
      </View>
      <View style={s.switchRow}>
        <View style={{ flex: 1 }}><Text style={s.kvValue}>Allow other places</Text><Text style={s.note}>Drivers may type an amount for a place not listed (receipt rule applies).</Text></View>
        <Switch value={!!parking.allowOther} onValueChange={(on) => onChange({ ...parking, allowOther: on })} testID="parking-allow-other" />
      </View>
    </View>
  );
}

function WaitingParkingSettings() {
  const [v, setV] = useState(null);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cats, setCats] = useState([]);
  useFocusEffect(useCallback(() => {
    getTripChargeSettings().then((r) => { setV(r.data); setSaved(r.data); setError(""); }).catch((e) => setError(e.message || "Could not load"));
    getAdminVehicleCategories({ status: "all" }).then((r) => setCats(Array.isArray(r.data) ? r.data : r.data?.items || [])).catch(() => setCats([]));
  }, []));
  const setCat = (key, field, val) => setV((x) => ({ ...x, categories: { ...(x.categories || {}), [key]: { ...(x.categories?.[key] || {}), [field]: val } } }));
  const changed = v && JSON.stringify(v) !== JSON.stringify(saved);
  const set = (part, key, val) => setV((x) => ({ ...x, [part]: { ...x[part], [key]: val } }));
  const save = async () => {
    setBusy(true);
    try {
      const body = {};
      for (const p of WP_PARTS) {
        body[p.key] = { ...v[p.key] };
        for (const [f] of p.fields) body[p.key][f] = Number(String(v[p.key][f]).replace(",", "."));
      }
      body.parking.places = (v.parking.places || []).map((p) => ({ ...p, fee: Number(p.fee) || 0 }));
      const categories = {};
      Object.entries(v.categories || {}).forEach(([k, row]) => {
        const out = {};
        ["pickupFeePerMinute", "stopFeePerMinute"].forEach((f) => { if (row?.[f] !== "" && row?.[f] != null) out[f] = Number(row[f]); });
        if (Object.keys(out).length) categories[k] = out;
      });
      const r = await saveTripChargeSettings({ ...body, categories });
      setV(r.data); setSaved(r.data);
      Alert.alert("Saved", "Waiting & parking rules apply to new bookings.");
    } catch (e) {
      Alert.alert("Could not save", e.message || "Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Waiting & parking" right={v ? WP_PARTS.filter((p) => v[p.key]?.enabled).length ? "On" : "Off" : ""}>
      {error ? <Text style={s.errorText}>{error}</Text> : null}
      {!v ? (!error ? <BrandLoader /> : null) : (
        <View style={s.card}>
          {WP_PARTS.map((p, i) => (
            <View key={p.key} style={i > 0 && [s.divider, { paddingTop: 10, marginTop: 6 }]}>
              <View style={s.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.kvValue}>{p.title}</Text>
                  <Text style={s.note}>{p.text}</Text>
                </View>
                <Switch value={!!v[p.key].enabled} onValueChange={(on) => set(p.key, "enabled", on)} testID={`wp-${p.key}`} />
              </View>
              {v[p.key].enabled ? p.fields.map(([f, label]) => (
                <Field key={f} label={label} value={String(v[p.key][f] ?? "")} onChangeText={(t) => set(p.key, f, t.replace(/[^\d.]/g, ""))} keyboardType="numeric" placeholder="0" />
              )) : null}
              {p.key === "parking" && v.parking.enabled ? <ParkingPlacesEditor parking={v.parking} onChange={(pk) => setV((x) => ({ ...x, parking: pk }))} /> : null}
            </View>
          ))}
          {cats.length ? (
            <View style={[s.divider, { paddingTop: 10, marginTop: 6, gap: 4 }]}>
              <Text style={s.kvValue}>Fee per minute by vehicle category</Text>
              <Text style={s.note}>Leave empty to use the fee above.</Text>
              {cats.map((c) => (
                <View key={c._id || c.key} style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
                  <Text style={[s.kvLabel, { flex: 1, paddingBottom: 12 }]} numberOfLines={2}>{c.name}</Text>
                  {[["pickupFeePerMinute", "At pickup", "pickupWaiting"], ["stopFeePerMinute", "At stops", "stopWaiting"]].map(([f, label, part]) => (
                    <View key={f} style={{ width: 100 }}>
                      <Field label={label} value={String(v.categories?.[c.key]?.[f] ?? "")} onChangeText={(t) => setCat(c.key, f, t.replace(/[^\d.]/g, ""))} keyboardType="numeric" placeholder={String(v[part]?.feePerMinute ?? "")} />
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ) : null}
          <Text style={s.note}>Rides keep the rules shown when they were booked.</Text>
          <View style={s.actions}>
            <SmallButton label={busy ? "Saving..." : "Save rules"} disabled={busy || !changed} onPress={save} testID="wp-save" />
            {changed ? <SmallButton label="Undo" color={MUTED} outline onPress={() => setV(saved)} /> : null}
          </View>
        </View>
      )}
    </Section>
  );
}

// Location-based pricing: the same zones, versioned rules and engine as the web console.
// Prices for Kigali City and the four provinces; drafts are published with a confirmation.
const P_FIELDS = [["baseFare", "Base fare (RWF)"], ["pricePerKm", "Price per km (RWF)"], ["pricePerMinute", "Price per minute (RWF)"], ["minimumFare", "Minimum fare (RWF)"]];
const PERIOD = { day: "Daytime", night: "Night", lateNight: "Late night" };
function LocationPricing() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [region, setRegion] = useState("kigali");
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState("");
  const [sim, setSim] = useState({ from: "Nyarugenge", to: "Gasabo", result: null, loading: false, error: "" });
  const load = useCallback(async () => {
    try {
      const [o, z, r] = await Promise.all([getPricingOverview(), getPricingZones(), getPricingRules()]);
      setData({ ov: o.data, zones: z.data || [], rules: r.data || [] }); setError("");
    } catch (e) { setError(e.message || "Could not load pricing."); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const pagedRules = usePaged(useMemo(() => {
    if (!data) return [];
    const ids = new Set(data.zones.filter((z) => z.region === region).map((z) => z._id));
    return data.rules.filter((r) => ids.has(r.zone) && r.status !== "inactive").sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === "published" ? -1 : 1));
  }, [data, region]));
  if (error) return <Section title="Location pricing"><View style={s.card}><Text style={s.note}>{error}</Text><SmallButton label="Try again" onPress={load} /></View></Section>;
  if (!data) return <Section title="Location pricing"><BrandLoader /></Section>;
  const { ov, zones } = data;
  const reg = ov.regions.find((r) => r.key === region) || ov.regions[0];
  const zoneName = (id) => zones.find((z) => z._id === id)?.name || "";
  const run = async (key, fn, done) => { setBusy(key); try { await fn(); await load(); if (done) Alert.alert(done); } catch (e) { Alert.alert("Could not save", e.message || "Please try again."); } finally { setBusy(""); } };

  const save = async (publish) => {
    const prices = {};
    for (const [k, label] of P_FIELDS) {
      const v = String(form.prices[k] ?? "").trim();
      const n = v === "" ? 0 : Number(v);
      if (!Number.isFinite(n) || n < 0) { Alert.alert("Check the prices", `${label} must be a number.`); return; }
      prices[k] = n;
    }
    const night = Number(form.nightPercent || 0);
    const body = { name: form.name.trim(), zone: form.zone, category: form.category || "*", prices: { ...(form.base?.prices || {}), ...prices }, time: { ...(form.base?.time || {}), night: { ...(form.base?.time?.night || { start: "21:00", end: "05:00", fixed: 0 }), enabled: night > 0, percent: night } } };
    const go = () => run("save", async () => {
      const saved = form._id ? await updatePricingRule(form._id, body) : await createPricingRule(body);
      if (publish) await publishPricingRule(saved.data._id);
      setForm(null);
    }, publish ? "Prices published" : "Draft saved");
    if (publish) confirmAsk("Publish prices", `New bookings in ${zoneName(form.zone)} will use these prices. Bookings already made keep their price.`, "Publish", go);
    else go();
  };
  const openEditor = (r) => setForm({ _id: r._id, base: r, name: r.name, zone: r.zone, category: r.category, prices: Object.fromEntries(P_FIELDS.map(([k]) => [k, String(r.prices?.[k] ?? "")])), nightPercent: r.time?.night?.enabled ? String(r.time.night.percent || 0) : "" });
  const newVersion = (r) => run(`edit:${r._id}`, async () => { const d = await editPricingRule(r._id); openEditor(d.data); });

  const simulate = async () => {
    const a = ov.districts.find((d) => d.name === sim.from); const b = ov.districts.find((d) => d.name === sim.to);
    if (!a || !b || a.name === b.name) { Alert.alert("Choose two districts", "Pick a different pickup and destination."); return; }
    setSim((x) => ({ ...x, loading: true, error: "", result: null }));
    const date = new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 10);
    try {
      const r = await simulateFare({ pickup: { address: a.name, latitude: a.latitude, longitude: a.longitude }, dropoff: { address: b.name, latitude: b.latitude, longitude: b.longitude }, variants: [{ label: "Day", at: `${date}T12:00:00+02:00` }, { label: "Night", at: `${date}T22:30:00+02:00` }] });
      setSim((x) => ({ ...x, loading: false, result: r.data }));
    } catch (e) { setSim((x) => ({ ...x, loading: false, error: e.message || "Could not calculate." })); }
  };
  const districtsIn = (key) => ov.districts.filter((d) => d.region === key).map((d) => ({ value: d.name, label: d.name }));

  return (
    <>
      <Section title="Location pricing" right={ov.status === "live" ? "Zone prices in use" : "Category prices in use"}>
        <View style={s.card} testID="pricing-summary">
          <View style={s.kv}><Text style={s.kvLabel}>Active price rules</Text><Text style={s.kvValue}>{count(ov.activeRules)}</Text></View>
          <View style={[s.kv, s.divider]}><Text style={s.kvLabel}>Drafts</Text><Text style={s.kvValue}>{count(ov.draftRules)}</Text></View>
          <View style={[s.kv, s.divider]}><Text style={s.kvLabel}>Zones / road sections</Text><Text style={s.kvValue}>{count(ov.zones)} / {count(ov.roadSections)}</Text></View>
          <View style={[s.kv, s.divider]}><Text style={s.kvLabel}>Route service</Text><Text style={s.kvValue} numberOfLines={1}>{ov.routing?.provider === "none" ? "Not configured" : ov.routing?.provider === "google" ? "Google" : "OSRM"}</Text></View>
          {ov.routing?.provider === "none" ? <Text style={[s.note, { color: AMBER }]}>No route service on the server: distances are estimated and shown to passengers as approximate{ov.routing.allowApproximateRoutes ? "" : ", and bookings are refused"}.</Text> : null}
          <Text style={s.note}>Zones, road sections, history and commission are in the tabs above. The web console uses the same prices.</Text>
        </View>
        <Chips testID="pricing-region" value={region} onChange={(v) => { setRegion(v); setForm(null); }} options={ov.regions.map((r) => ({ value: r.key, label: `${r.name} (${r.rules})` }))} />
        {form ? (
          <View style={s.card} testID="pricing-form">
            <Field label="Rule name" value={form.name} onChangeText={(v) => setForm((f) => ({ ...f, name: v }))} placeholder={`e.g. ${reg.name} – standard`} testID="pricing-name" />
            <Text style={s.fieldLabel}>Zone</Text>
            <Chips value={form.zone} onChange={(v) => setForm((f) => ({ ...f, zone: v }))} options={zones.filter((z) => z.region === region && z.active !== false).map((z) => ({ value: z._id, label: z.name }))} />
            {P_FIELDS.map(([k, label]) => <Field key={k} label={label} value={form.prices[k]} onChangeText={(v) => setForm((f) => ({ ...f, prices: { ...f.prices, [k]: v } }))} keyboardType="numeric" placeholder="0" testID={`pricing-${k}`} />)}
            <Field label="Night increase 21:00–05:00 (%)" value={form.nightPercent} onChangeText={(v) => setForm((f) => ({ ...f, nightPercent: v }))} keyboardType="numeric" placeholder="0 = no night charge" />
            <Text style={s.note}>{form.base?.replaces ? "New version: the published prices stay in use until you publish this one." : "Applies to all vehicle categories. Category-specific rules can be added in the web console."}</Text>
            <View style={s.actions}>
              <SmallButton label={busy === "save" ? "Saving..." : "Publish"} disabled={!!busy} onPress={() => save(true)} testID="pricing-publish" />
              <SmallButton label="Save draft" color={BLUE} outline disabled={!!busy} onPress={() => save(false)} testID="pricing-draft" />
              <SmallButton label="Cancel" color={MUTED} outline onPress={() => setForm(null)} />
            </View>
          </View>
        ) : (
          <TouchableOpacity style={s.addBtn} onPress={() => setForm({ name: "", zone: reg.zoneId, category: "*", prices: { baseFare: "", pricePerKm: "", pricePerMinute: "0", minimumFare: "" }, nightPercent: "" })} testID="pricing-new">
            <MaterialCommunityIcons name="plus" size={18} color="#FFFFFF" />
            <Text style={s.addBtnText}>Add prices for {reg.name}</Text>
          </TouchableOpacity>
        )}
        {pagedRules.rows.length ? pagedRules.rows.map((r) => (
          <Row key={r._id} icon="tag-outline" title={r.name} status={r.status}
            sub={`${zoneName(r.zone)} · ${r.category === "*" ? "All categories" : r.category}${r.version ? ` · v${r.version}` : ""}`}
            meta={`${rwf(r.prices?.baseFare)} + ${rwf(r.prices?.pricePerKm)}/km · min ${rwf(r.prices?.minimumFare)}${r.time?.night?.enabled ? ` · night +${r.time.night.percent}%` : ""}`}>
            <View style={s.actions}>
              {r.status === "draft" ? <>
                <SmallButton compact label="Edit" color={BLUE} outline onPress={() => openEditor(r)} />
                <SmallButton compact label="Publish" disabled={!!busy} onPress={() => confirmAsk("Publish prices", `Publish “${r.name}”? Bookings already made keep their price.`, "Publish", () => run(`pub:${r._id}`, () => publishPricingRule(r._id), "Prices published"))} />
                <SmallButton compact label="Delete" color={RED} outline disabled={!!busy} onPress={() => confirmAsk("Delete draft", `Delete the draft “${r.name}”?`, "Delete", () => run(`del:${r._id}`, () => deletePricingRule(r._id), "Draft deleted"), true)} />
              </> : <>
                <SmallButton compact label="Edit (new version)" color={BLUE} outline disabled={!!busy} onPress={() => newVersion(r)} />
                <SmallButton compact label="Deactivate" color={RED} outline disabled={!!busy} onPress={() => confirmAsk("Deactivate prices", `Deactivate “${r.name}”? New bookings will use the category prices. Existing bookings do not change.`, "Deactivate", () => run(`off:${r._id}`, () => deactivatePricingRule(r._id), "Prices deactivated"), true)} />
              </>}
            </View>
          </Row>
        )) : <Empty text={`No prices set for ${reg.name}. Each vehicle category's own prices are used.`} />}
        <Pager paged={pagedRules} />
      </Section>

      <Section title="Fare simulator">
        <View style={s.card}>
          <Text style={s.fieldLabel}>Pickup district</Text>
          <Chips value={sim.from} onChange={(v) => setSim((x) => ({ ...x, from: v }))} options={districtsIn(region).concat(ov.districts.filter((d) => d.region !== region).map((d) => ({ value: d.name, label: d.name })))} />
          <Text style={s.fieldLabel}>Destination district</Text>
          <Chips value={sim.to} onChange={(v) => setSim((x) => ({ ...x, to: v }))} options={ov.districts.map((d) => ({ value: d.name, label: d.name }))} />
          <View style={s.actions}><SmallButton label={sim.loading ? "Calculating..." : "Calculate day and night fares"} disabled={sim.loading} onPress={simulate} testID="pricing-simulate" /></View>
          {sim.error ? <Text style={[s.note, { color: RED }]}>{sim.error}</Text> : null}
          {sim.result ? (
            <View testID="pricing-sim-result">
              <Text style={s.note}>{sim.result[0].route.distanceKm} km · about {sim.result[0].route.durationMin} min{sim.result[0].route.approximate ? " · approximate distance" : ""}</Text>
              {sim.result[0].fares.map((f, i) => (
                <View key={f.category.key} style={[{ paddingVertical: 8 }, i > 0 && s.divider]}>
                  <Text style={[s.kvLabel, { fontWeight: "700", color: TEXT }]} numberOfLines={1}>{f.category.name}</Text>
                  <Text style={[s.kvLabel, { marginTop: 2 }]} numberOfLines={2}>{sim.result.map((v) => `${PERIOD[v.fares[i]?.period] || v.label}: ${rwf(v.fares[i]?.total)}`).join("  ·  ")}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </Section>
    </>
  );
}

// ---------- Support & Complaints ----------
const loadSupport = async () => (await getAdminComplaints()).data || [];
const SUPPORT_FILTERS = ["all", "open", "investigating", "escalated", "resolved"];

export function AdminSupportScreen() {
  const state = useAdminData(loadSupport);
  const [filter, setFilter] = useState("all");
  const [notes, setNotes] = useState({});
  const [busy, setBusy] = useState("");
  const list = state.data || [];
  const shown = filter === "all" ? list : list.filter((c) => c.status === filter);

  const update = async (c, status) => {
    if (status === "resolved" && !(notes[idOf(c)] || c.resolution)) { Alert.alert("Add a resolution", "Write how the issue was resolved first."); return; }
    setBusy(idOf(c));
    try {
      const payload = { status, escalated: status === "escalated" ? true : c.escalated };
      if (notes[idOf(c)]) payload.resolution = notes[idOf(c)].trim();
      const res = await updateAdminComplaint(idOf(c), payload);
      state.setData((d) => d.map((x) => (idOf(x) === idOf(c) ? { ...x, ...(res.data || payload) } : x)));
    } catch (e) {
      Alert.alert("Update failed", e.message || "Could not update the request");
    } finally {
      setBusy("");
    }
  };

  const by = (st) => list.filter((c) => c.status === st).length;
  const pagedTickets = usePaged(shown, { resetKey: filter });
  return (
    <Page state={state} intro="Complaints, lost items and payment disputes from passengers and drivers.">
      <Stats items={[
        { label: "Open", value: count(by("open")), icon: "message-alert-outline", color: BLUE },
        { label: "Investigating", value: count(by("investigating")), icon: "magnify", color: AMBER },
        { label: "Escalated", value: count(by("escalated")), icon: "alert-outline", color: RED },
        { label: "Resolved", value: count(by("resolved")), icon: "check-circle-outline" },
      ]} />
      <Chips value={filter} onChange={setFilter} options={SUPPORT_FILTERS.map((f) => ({ value: f, label: f === "all" ? `All (${list.length})` : f.charAt(0).toUpperCase() + f.slice(1) }))} />
      {shown.length ? pagedTickets.rows.map((c) => (
        <Row key={idOf(c)} icon="headset" color={BLUE} title={`${String(c.type || "complaint").replace(/-/g, " ")} · ${c.reportedByName || "User"}`} sub={c.description} meta={when(c.createdAt)} status={c.status}>
          {c.resolution ? <Text style={s.resolution}>Resolution: {c.resolution}</Text> : null}
          {c.status !== "resolved" ? (
            <>
              <TextInput style={s.noteInput} placeholder="Resolution or note" placeholderTextColor="#9AA5AB" value={notes[idOf(c)] || ""} onChangeText={(v) => setNotes((n) => ({ ...n, [idOf(c)]: v }))} />
              <View style={s.actions}>
                {c.status === "open" ? <SmallButton label="Investigate" color={AMBER} disabled={busy === idOf(c)} onPress={() => update(c, "investigating")} /> : null}
                <SmallButton label="Resolve" disabled={busy === idOf(c)} onPress={() => update(c, "resolved")} />
                {c.status !== "escalated" ? <SmallButton label="Escalate" color={RED} outline disabled={busy === idOf(c)} onPress={() => update(c, "escalated")} /> : null}
              </View>
            </>
          ) : null}
        </Row>
      )) : <Empty text="No support requests here." />}
      <Pager paged={pagedTickets} />
    </Page>
  );
}

// ---------- Notifications ----------
const loadNotifyCounts = async () => {
  const users = (await getAdminUsers()).data || [];
  return { passengers: users.filter((u) => u.role === "passenger").length, drivers: users.filter((u) => u.role === "driver").length, all: users.length };
};

export function AdminNotificationsScreen() {
  const state = useAdminData(loadNotifyCounts);
  const [audience, setAudience] = useState("all");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState([]);
  const counts = state.data || {};

  const send = () => {
    if (!title.trim() || !message.trim()) { Alert.alert("Missing details", "Enter a title and a message."); return; }
    const target = { all: "everyone", passengers: "all passengers", drivers: "all drivers" }[audience];
    Alert.alert("Send notification", `Send "${title.trim()}" to ${target}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Send",
        onPress: async () => {
          setSending(true);
          try {
            const res = await sendAdminNotification({ title: title.trim(), message: message.trim(), audience });
            setSent((l) => [{ id: Date.now(), title: title.trim(), audience: target, recipients: res.data?.recipients ?? 0, at: new Date() }, ...l]);
            setTitle(""); setMessage("");
            Alert.alert("Notification sent", `Delivered in the app to ${res.data?.recipients ?? 0} account(s).`);
          } catch (e) {
            Alert.alert("Could not send", e.message || "Please try again.");
          } finally {
            setSending(false);
          }
        },
      },
    ]);
  };

  const pagedSent = usePaged(sent, { size: 5 });
  return (
    <Page state={state} intro="Send an in-app notification to passengers, drivers or everyone.">
      <View style={s.card}>
        <Text style={s.fieldLabel}>Send to</Text>
        <Chips value={audience} onChange={setAudience} options={[
          { value: "all", label: `Everyone (${count(counts.all)})` },
          { value: "passengers", label: `Passengers (${count(counts.passengers)})` },
          { value: "drivers", label: `Drivers (${count(counts.drivers)})` },
        ]} />
        <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Service update" maxLength={120} testID="notify-title" />
        <Field label="Message" value={message} onChangeText={setMessage} placeholder="Write the message" multiline maxLength={1000} testID="notify-message" />
        <View style={s.actions}>
          <SmallButton label={sending ? "Sending..." : "Send notification"} disabled={sending} onPress={send} testID="notify-send" />
        </View>
        <Text style={s.note}>SMS and e-mail delivery need a configured provider; this sends in-app notifications.</Text>
      </View>
      {sent.length ? (
        <Section title="Sent in this session">
          {pagedSent.rows.map((n) => <Row key={n.id} icon="bell-check-outline" title={n.title} sub={`${n.audience} · ${n.recipients} account(s)`} meta={when(n.at)} />)}
          <Pager paged={pagedSent} />
        </Section>
      ) : null}
    </Page>
  );
}

// ---------- Reports ----------

// Reports: download any report as PDF or Excel, with filters. The charts are on Home > Performance.
export function AdminReportsScreen() {
  return <ReportsDownload />;
}

const loadReportOptions = async () => ({ options: (await getDocumentOptions()).data });
function ReportsDownload() {
  const state = useAdminData(loadReportOptions);
  return <Page state={state} intro="Download any report as PDF or Excel. Files are kept in Bills & statements.">{state.data?.options ? <ReportsPanel options={state.data.options} /> : null}</Page>;
}

// ---------- Settings & Security: security tab ----------
const loadSecurity = async () => {
  const [users, logs] = await Promise.all([getAdminUsers(), getAdminAuditLogs().catch(() => ({ data: [] }))]);
  return { users: users.data || [], logs: logs.data || [] };
};

export function AdminSecurityScreen() {
  const state = useAdminData(loadSecurity);
  const { users = [], logs = [] } = state.data || {};
  const admins = users.filter((u) => u.role === "admin");
  const roleCount = (r) => users.filter((u) => u.role === r).length;
  const events = useMemo(() => logs.flatMap((r) => {
    const history = Array.isArray(r.statusHistory) && r.statusHistory.length ? r.statusHistory : [{ status: r.status, by: r.by, at: r.at || r.updatedAt || r.createdAt }];
    return history.map((h, i) => ({ key: `${idOf(r)}-${i}`, ride: idOf(r).slice(-6), status: h.status, by: h.by || "system", at: h.at, note: h.note }));
  }).sort((a, b) => new Date(b.at) - new Date(a.at)), [logs]);

  const pagedAdmins = usePaged(admins);
  const pagedEvents = usePaged(events);
  return (
    <Page state={state} intro="Who can do what, and a log of recent ride status changes.">
      <Stats items={[
        { label: "Admins", value: count(admins.length), icon: "shield-account-outline", color: RED },
        { label: "Drivers", value: count(roleCount("driver")), icon: "card-account-details-outline", color: BLUE },
        { label: "Passengers", value: count(roleCount("passenger")), icon: "account-group-outline" },
        { label: "Unverified drivers", value: count(users.filter((u) => u.role === "driver" && !u.isVerified).length), icon: "account-alert-outline", color: AMBER },
      ]} />
      <Section title="Administrator accounts">
        {admins.length ? pagedAdmins.rows.map((a) => <Row key={idOf(a)} icon="shield-account-outline" color={RED} title={a.name || "Admin"} sub={[a.email, a.phone].filter(Boolean).join(" · ")} meta={a.createdAt ? `Since ${new Date(a.createdAt).toLocaleDateString()}` : ""} />) : <Empty text="No admin accounts found." />}
        <Pager paged={pagedAdmins} />
      </Section>
      <Section title="Role permissions">
        <View style={s.card}>
          {[
            ["Administrator", "Full access to users, drivers, bookings, payments and settings"],
            ["Driver", "Own trips, availability, earnings and withdrawals"],
            ["Passenger", "Own bookings, wallet, vouchers and profile"],
          ].map(([role, text], i) => (
            <View key={role} style={[s.perm, i > 0 && s.divider]}>
              <Text style={s.permRole}>{role}</Text>
              <Text style={s.permText}>{text}</Text>
            </View>
          ))}
          <Text style={s.note}>Every request is checked on the server with the signed-in account's role.</Text>
        </View>
      </Section>
      <Section title="Activity log" right={`${events.length}`}>
        {events.length ? (
          <>
            {pagedEvents.rows.map((e) => <Row key={e.key} icon="history" color={MUTED} title={`Ride …${e.ride}`} sub={[`by ${e.by}`, e.note].filter(Boolean).join(" · ")} meta={when(e.at)} status={e.status} />)}
            <Pager paged={pagedEvents} />
          </>
        ) : <Empty text="No activity yet." />}
      </Section>
    </Page>
  );
}

// ---------- Settings & Security: settings tab ----------
const loadSettings = async () => {
  const [stats, config, pricing] = await Promise.all([
    getAdminStats(),
    getPaymentConfig().catch(() => ({ data: null })),
    getAdminSettings().catch(() => ({ data: null })),
  ]);
  return { stats: stats.data || {}, config: config.data, pricing: pricing.data };
};

export function AdminSettingsScreen() {
  const state = useAdminData(loadSettings);
  const { stats = {}, config, pricing } = state.data || {};
  const methods = config?.methods || config?.available || {};
  const methodRows = Array.isArray(methods)
    ? methods.map((m) => [methodLabel(m.key || m.method || m), m.available !== false])
    : Object.entries(methods).map(([k, v]) => [methodLabel(k), typeof v === "object" ? v.available !== false : !!v]);

  return (
    <Page state={state} intro="How the platform is connected and configured right now.">
      <AssignmentSettingsPanel />
      <SoundSettingsPanel />
      <ContactSettingsPanel />
      <SignupSettingsPanel />
      <Section title="Server">
        <View style={s.card}>
          {[
            ["API connection", state.error ? "Disconnected" : "Connected", state.error ? RED : GREEN],
            ["Database", stats.source === "database" ? "MongoDB" : stats.source ? "Offline data file" : "Unknown", TEXT],
            ["Accounts", count(stats.totalUsers), TEXT],
          ].map(([k, v, c], i) => (
            <View key={k} style={[s.kv, i > 0 && s.divider]}>
              <Text style={s.kvLabel}>{k}</Text>
              <Text style={[s.kvValue, { color: c }]}>{v}</Text>
            </View>
          ))}
        </View>
      </Section>
      <Section title="Payment methods">
        <View style={s.card}>
          {methodRows.length ? methodRows.map(([label, on], i) => (
            <View key={label} style={[s.kv, i > 0 && s.divider]}>
              <Text style={s.kvLabel}>{label}</Text>
              <View style={s.switchRow}>
                <Text style={[s.kvValue, { color: on ? GREEN : MUTED }]}>{on ? "Available" : "Not configured"}</Text>
                <Switch value={on} disabled />
              </View>
            </View>
          )) : <Text style={s.note}>Payment configuration could not be loaded.</Text>}
          <Text style={s.note}>MTN MoMo and Airtel Money switch on when their merchant keys are set on the server.</Text>
        </View>
      </Section>
      {pricing ? (
        <Section title="Pricing">
          <View style={s.card}>
            <View style={s.kv}>
              <Text style={s.kvLabel}>Platform commission</Text>
              <Text style={s.kvValue}>{Math.round(Number(pricing.commissionRate || 0) * 100)}%</Text>
            </View>
            {(pricing.categories || []).map((c) => (
              <View key={c.category} style={[s.kv, s.divider]}>
                <Text style={[s.kvLabel, { textTransform: "capitalize" }]}>{c.category}</Text>
                <Text style={s.kvValue} numberOfLines={1}>min {rwf(c.minimumFare)}</Text>
              </View>
            ))}
          </View>
        </Section>
      ) : null}
      <Section title="Language and appearance">
        <View style={s.card}>
          <Text style={s.note}>Use the language and dark/light buttons at the top right of the Dashboard. Your choice is saved on this device.</Text>
        </View>
      </Section>
    </Page>
  );
}

// ---------- Settings & Security (one section, as on the web console) ----------
export function AdminSettingsSecurityScreen() {
  const [tab, setTab] = useState("app");
  return (
    <View style={{ flex: 1 }}>
      <View style={s.tabBar}>
        <Chips value={tab} onChange={setTab} testID="settings-tab" options={[{ value: "app", label: "Language & display" }, { value: "settings", label: "Settings" }, { value: "security", label: "Security" }]} />
      </View>
      {tab === "app" ? <ScrollView><AppPreferences /></ScrollView> : tab === "settings" ? <AdminSettingsScreen /> : <AdminSecurityScreen />}
    </View>
  );
}

// ---------- Policies & Rules ----------
const loadPolicies = async () => (await getAdminPolicies()).data || [];
const POLICY_TYPES = [
  { value: "privacy", label: "Privacy Policy", icon: "shield-lock-outline" },
  { value: "terms", label: "Terms & Conditions", icon: "file-document-outline" },
  { value: "rules", label: "Rules & Regulations", icon: "scale-balance" },
];
const AUDIENCE_LABEL = { all: "Everyone", passenger: "Passengers", driver: "Drivers" };
const EMPTY_POLICY = { type: "privacy", title: "", summary: "", body: "", audience: "all", requiresAcceptance: true };
const confirmAsk = (title, message, label, onYes, destructive) =>
  Alert.alert(title, message, [{ text: "Cancel", style: "cancel" }, { text: label, style: destructive ? "destructive" : "default", onPress: onYes }]);

export function AdminPoliciesScreen() {
  const state = useAdminData(loadPolicies);
  const [type, setType] = useState("privacy");
  const [form, setForm] = useState(null); // { ...fields, _id? }
  const [accepts, setAccepts] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState("");
  const policies = state.data || [];
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const ofType = policies.filter((p) => p.type === type).sort((a, b) => (b.version || 0) - (a.version || 0) || String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const current = (t) => policies.find((p) => p.type === t && p.status === "published");
  const nextVersion = (t) => policies.filter((p) => p.type === t).reduce((m, p) => Math.max(m, Number(p.version || 0)), 0) + 1;

  const run = async (key, fn, done) => {
    setBusy(key);
    try {
      await fn();
      await state.reload();
      if (done) Alert.alert(done[0], done[1]);
    } catch (e) {
      Alert.alert("Could not complete the action", e.message || "Please try again.");
    } finally {
      setBusy("");
    }
  };

  const save = () => {
    const title = form.title.trim();
    const body = form.body.trim();
    if (title.length < 3) { Alert.alert("Check the title", "The title must be at least 3 characters."); return; }
    if (body.length < 20) { Alert.alert("Check the text", "Write the policy text (at least 20 characters)."); return; }
    const data = { type: form.type, title, body, summary: form.summary.trim(), audience: form.audience, requiresAcceptance: form.requiresAcceptance };
    run("save", async () => {
      if (form._id) await updateAdminPolicy(form._id, data);
      else await createAdminPolicy(data);
      setType(form.type);
      setForm(null);
    }, ["Draft saved", "Nobody sees a draft until you publish it."]);
  };

  const publish = (p) => {
    const live = current(p.type);
    confirmAsk(
      "Publish this policy?",
      `${p.title} becomes version ${nextVersion(p.type)} and is shown to ${AUDIENCE_LABEL[p.audience] || "everyone"}.` +
        (live ? ` The current version ${live.version} will be archived.` : "") +
        (p.requiresAcceptance !== false ? " Users will have to accept it before they continue using the app." : ""),
      "Publish",
      () => run(`pub-${p._id}`, () => publishAdminPolicy(p._id), ["Published", "The new version is live."])
    );
  };

  const remove = (p) => confirmAsk("Delete this draft?", `"${p.title}" will be removed. Published versions are never deleted.`, "Delete",
    () => run(`del-${p._id}`, () => deleteAdminPolicy(p._id)), true);

  const edit = (p) => setForm({ _id: p._id, type: p.type, title: p.title || "", summary: p.summary || "", body: p.body || "", audience: p.audience || "all", requiresAcceptance: p.requiresAcceptance !== false });

  const pagedPolicies = usePaged(ofType, { resetKey: type });
  if (preview) {
    return (
      <ScrollView style={s.page} contentContainerStyle={s.pageContent}>
        <TouchableOpacity onPress={() => setPreview(null)} style={s.backRow} testID="policy-preview-back">
          <MaterialCommunityIcons name="arrow-left" size={18} color={GREEN} />
          <Text style={s.retry}>Back to policies</Text>
        </TouchableOpacity>
        <View style={s.card}>
          <Text style={s.policyTitle}>{preview.title}</Text>
          <Text style={s.rowMeta}>{preview.status === "draft" ? "Draft preview" : `Version ${preview.version}`} · {AUDIENCE_LABEL[preview.audience] || "Everyone"}</Text>
          {preview.summary ? <Text style={[s.note, { marginBottom: 10 }]}>{preview.summary}</Text> : null}
          <PolicyText body={preview.body} />
        </View>
      </ScrollView>
    );
  }

  return (
    <Page state={state} intro="Write and publish the Privacy Policy, Terms & Conditions and Rules. Publishing creates a new version; users accept it before they continue.">
      <Stats items={POLICY_TYPES.map((t) => {
        const live = current(t.value);
        return { label: t.label, value: live ? `v${live.version}` : "None", icon: t.icon, color: live ? GREEN : MUTED };
      }).concat([{ label: "Acceptances (live)", value: count(policies.filter((p) => p.status === "published").reduce((n, p) => n + Number(p.acceptances || 0), 0)), icon: "account-check-outline", color: BLUE }])} />

      {form ? (
        <Section title={form._id ? "Edit draft" : "New draft"}>
          <View style={s.card}>
            {!form._id ? (
              <>
                <Text style={s.fieldLabel}>Type</Text>
                <Chips value={form.type} onChange={set("type")} options={POLICY_TYPES} testID="policy-type" />
              </>
            ) : null}
            <Field label="Title" value={form.title} onChangeText={set("title")} placeholder="e.g. Privacy Policy" maxLength={120} testID="policy-title" />
            <Field label="Short summary of changes (optional)" value={form.summary} onChangeText={set("summary")} placeholder="Shown to users above the text" maxLength={300} />
            <Text style={s.fieldLabel}>Applies to</Text>
            <Chips value={form.audience} onChange={set("audience")} options={Object.entries(AUDIENCE_LABEL).map(([value, label]) => ({ value, label }))} />
            <View style={s.kv}>
              <Text style={s.kvLabel}>Users must accept it</Text>
              <Switch value={form.requiresAcceptance} onValueChange={set("requiresAcceptance")} trackColor={{ true: GREEN }} />
            </View>
            <View style={s.field}>
              <Text style={s.fieldLabel}>Text</Text>
              <TextInput placeholderTextColor="#9AA5AB" style={[s.input, s.policyBody]} multiline value={form.body} onChangeText={set("body")}
                placeholder={"# Heading\nA paragraph of text.\n\n- A bullet point"} testID="policy-body" />
              <Text style={s.note}>Start a line with "# " for a heading and "- " for a bullet. Leave an empty line between paragraphs.</Text>
            </View>
            <View style={s.actions}>
              <SmallButton label={busy === "save" ? "Saving..." : "Save draft"} disabled={!!busy} onPress={save} testID="policy-save" />
              <SmallButton label="Preview" color={BLUE} outline onPress={() => setPreview({ ...form, status: "draft" })} />
              <SmallButton label="Cancel" color={MUTED} outline onPress={() => setForm(null)} />
            </View>
          </View>
        </Section>
      ) : (
        <TouchableOpacity style={s.addBtn} onPress={() => setForm({ ...EMPTY_POLICY, type, title: POLICY_TYPES.find((t) => t.value === type)?.label || "" })} testID="policy-new">
          <MaterialCommunityIcons name="plus" size={18} color="#FFFFFF" />
          <Text style={s.addBtnText}>New draft</Text>
        </TouchableOpacity>
      )}

      {accepts ? <PolicyAcceptances policy={accepts} onClose={() => setAccepts(null)} /> : null}
      <Chips value={type} onChange={setType} options={POLICY_TYPES} />
      <Section title={POLICY_TYPES.find((t) => t.value === type)?.label} right={`${ofType.length} version${ofType.length === 1 ? "" : "s"}`}>
        {ofType.length ? pagedPolicies.rows.map((p) => (
          <Row key={p._id} icon={POLICY_TYPES.find((t) => t.value === p.type)?.icon} title={p.title}
            sub={p.status === "draft" ? `Draft · updated ${when(p.updatedAt)}` : `Version ${p.version} · published ${when(p.publishedAt)}`}
            meta={`${AUDIENCE_LABEL[p.audience] || "Everyone"} · ${p.requiresAcceptance !== false ? "acceptance required" : "for information"}${p.status !== "draft" ? ` · accepted by ${count(p.acceptances)}` : ""}`}
            status={p.status} color={p.status === "published" ? GREEN : p.status === "draft" ? AMBER : MUTED}>
            <View style={s.actions}>
              <SmallButton label="View" color={BLUE} outline onPress={() => setPreview(p)} />
              {p.status === "draft" ? (
                <>
                  <SmallButton label="Edit" outline onPress={() => edit(p)} disabled={!!busy} />
                  <SmallButton label={busy === `pub-${p._id}` ? "Publishing..." : "Publish"} onPress={() => publish(p)} disabled={!!busy} testID="policy-publish" />
                  <SmallButton label="Delete" color={RED} outline onPress={() => remove(p)} disabled={!!busy} />
                </>
              ) : (
                <>
                  <SmallButton label="New version from this" outline disabled={!!busy}
                    onPress={() => run(`dup-${p._id}`, async () => { const r = await duplicateAdminPolicy(p._id); edit(r.data); })} />
                  <SmallButton label={`Accepted (${count(p.acceptances)})`} color={BLUE} outline onPress={() => setAccepts(p)} />
                </>
              )}
            </View>
          </Row>
        )) : <Empty text="Nothing written yet. Tap New draft to start." />}
        <Pager paged={pagedPolicies} />
      </Section>
      <PolicyChangeLog />
    </Page>
  );
}

// ---------- Pricing & commission: the same parts as the web console ----------
const PRICING_TABS = [
  { value: "prices", label: "Prices" }, { value: "zones", label: "Zones" }, { value: "roads", label: "Roads" },
  { value: "split", label: "Fare split" }, { value: "balances", label: "Wallets & debts" }, { value: "payments", label: "Payments" },
  { value: "history", label: "History" }, { value: "settings", label: "Settings" },
];
function PricingTabs({ state, commission, route }) {
  const [tab, setTab] = useState(route?.params?.tab || "prices");
  // Opened on a given tab (e.g. Home > Total Revenue opens Payments).
  React.useEffect(() => { if (route?.params?.tab) setTab(route.params.tab); }, [route?.params?.tab]);
  const chips = <Chips value={tab} onChange={setTab} options={PRICING_TABS} testID="pricing-tab" />;
  if (tab === "payments") return <AdminFinanceScreen top={chips} />;
  return (
    <Page state={state} intro={`Fares, fees, commission (${commission}), the fare split and every payment. Same as the web console.`}>
      {chips}
      {tab === "split" ? <PaymentSplitPanel /> : null}
      {tab === "balances" ? <DriverBalancesPanel /> : null}
      {tab === "prices" ? <><WaitingParkingSettings /><LocationPricing /></> : null}
      {tab === "zones" ? <ZonesPanel /> : null}
      {tab === "roads" ? <RoadsPanel /> : null}
      {tab === "history" ? <PricingHistoryPanel /> : null}
      {tab === "settings" ? <PricingSettingsPanel onSaved={state.reload} onOpenSplit={() => setTab("split")} /> : null}
    </Page>
  );
}

// Loads once, with a retry; `reload` refreshes after a change.
function usePart(fn) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => { try { setData(await fn()); setError(""); } catch (e) { setError(e.message || "Could not load."); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { reload(); }, [reload]);
  return { data, error, reload };
}
const PartState = ({ part, title }) => (part.error
  ? <Section title={title}><View style={s.card}><Text style={s.note}>{part.error}</Text><SmallButton label="Try again" onPress={part.reload} /></View></Section>
  : <Section title={title}><BrandLoader /></Section>);
const parsePoints = (text) => String(text || "").split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => { const [lat, lng] = l.split(/[\s,;]+/).map(Number); return [lng, lat]; });
const pointsText = (pts) => (pts || []).map(([lng, lat]) => `${lat}, ${lng}`).join("\n");
const LEVELS = [{ value: "district", label: "District" }, { value: "sector", label: "Sector" }, { value: "custom", label: "Custom area" }];
const LEVEL_NAME = { region: "Province / City", district: "District", sector: "Sector", custom: "Custom area" };

function ZonesPanel() {
  const part = usePart(async () => { const [o, z, r] = await Promise.all([getPricingOverview(), getPricingZones(), getPricingRules()]); return { ov: o.data, zones: z.data || [], rules: r.data || [] }; });
  const [region, setRegion] = useState("");
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState("");
  const list = useMemo(() => (part.data?.zones || []).filter((z) => !region || z.region === region)
    .sort((a, b) => a.region.localeCompare(b.region) || (a.level === "region" ? -1 : b.level === "region" ? 1 : a.name.localeCompare(b.name))), [part.data, region]);
  const paged = usePaged(list, { resetKey: region });
  if (!part.data) return <PartState part={part} title="Zones" />;
  const { ov, rules } = part.data;
  const published = (id) => rules.filter((r) => r.zone === id && r.status === "published").length;
  const area = (z) => (z.shape?.type === "circle" ? `Circle of ${z.shape.radiusKm} km` : z.shape?.type === "polygon" ? `Drawn area (${z.shape.points?.length || 0} points)` : [z.sector, z.district, ov.regions.find((r) => r.key === z.region)?.name].filter(Boolean).join(", "));
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const open = (z = {}) => setForm({ _id: z._id, name: z.name || "", nameRw: z.nameRw || "", level: z.level || "district", region: z.region || region || "kigali", district: z.district || "", sector: z.sector || "", priority: String(z.priority || 0), shapeType: z.shape?.type || "admin", lat: String(z.shape?.center?.[1] ?? ""), lng: String(z.shape?.center?.[0] ?? ""), radiusKm: String(z.shape?.radiusKm ?? 1), points: pointsText(z.shape?.points) });
  const save = async () => {
    const f = form;
    if (f.name.trim().length < 2) { Alert.alert("Name", "Give the zone a name."); return; }
    const shape = f.shapeType === "circle" ? { type: "circle", center: [Number(f.lng), Number(f.lat)], radiusKm: Number(f.radiusKm) } : f.shapeType === "polygon" ? { type: "polygon", points: parsePoints(f.points) } : { type: "admin" };
    const body = { name: f.name.trim(), nameRw: f.nameRw.trim(), level: f.level, region: f.region, district: f.level === "custom" ? "" : f.district, sector: f.level === "sector" ? f.sector.trim() : "", priority: Number(f.priority) || 0, shape };
    setBusy("save");
    try { if (f._id) await updatePricingZone(f._id, body); else await createPricingZone(body); setForm(null); await part.reload(); Alert.alert("Zone saved"); }
    catch (e) { Alert.alert("Could not save the zone", e.message || "Please try again."); } finally { setBusy(""); }
  };
  const toggle = (z) => confirmAsk(z.active === false ? "Switch zone on" : "Switch zone off",
    `${z.active === false ? "Switch on" : "Switch off"} “${z.name}”? ${z.active === false ? "Its published prices apply again." : "Trips there will use the district or province prices instead."}`,
    z.active === false ? "Switch on" : "Switch off",
    async () => { setBusy(z._id); try { await updatePricingZone(z._id, { active: z.active === false }); await part.reload(); } catch (e) { Alert.alert("Could not update", e.message || "Please try again."); } finally { setBusy(""); } }, z.active !== false);
  return (
    <Section title="Zones" right={`${list.length}`}>
      <Chips value={region} onChange={setRegion} options={[{ value: "", label: "All" }, ...ov.regions.map((r) => ({ value: r.key, label: r.name }))]} />
      <Text style={s.note}>The most specific zone wins: custom areas, then sectors, districts and the province or Kigali City.</Text>
      {form ? (
        <View style={s.card} testID="zone-form">
          <Field label="Name" value={form.name} onChangeText={set("name")} placeholder="e.g. Kigali Airport area" />
          <Field label="Name in Kinyarwanda (optional)" value={form.nameRw} onChangeText={set("nameRw")} placeholder="e.g. Ikibuga cy'indege" />
          <Text style={s.fieldLabel}>Level</Text>
          <Chips value={form.level} onChange={(v) => setForm((f) => ({ ...f, level: v, shapeType: v === "custom" && f.shapeType === "admin" ? "circle" : f.shapeType }))} options={LEVELS} />
          <Text style={s.fieldLabel}>Province / City</Text>
          <Chips value={form.region} onChange={(v) => setForm((f) => ({ ...f, region: v, district: "" }))} options={ov.regions.map((r) => ({ value: r.key, label: r.name }))} />
          {form.level !== "custom" ? <>
            <Text style={s.fieldLabel}>District</Text>
            <Chips value={form.district} onChange={set("district")} options={(ov.districts || []).filter((d) => d.region === form.region).map((d) => ({ value: d.name, label: d.name }))} />
          </> : null}
          {form.level === "sector" ? <Field label="Sector" value={form.sector} onChangeText={set("sector")} placeholder="e.g. Kimironko" /> : null}
          <Text style={s.fieldLabel}>Area on the map</Text>
          <Chips value={form.shapeType} onChange={set("shapeType")} options={[...(form.level !== "custom" ? [{ value: "admin", label: "From the address" }] : []), { value: "circle", label: "Circle" }, { value: "polygon", label: "Points" }]} />
          {form.shapeType === "circle" ? <View style={s.twoCol}>
            <View style={s.flex1}><Field label="Latitude" value={form.lat} onChangeText={set("lat")} keyboardType="numeric" placeholder="-1.9686" /></View>
            <View style={s.flex1}><Field label="Longitude" value={form.lng} onChangeText={set("lng")} keyboardType="numeric" placeholder="30.1395" /></View>
            <View style={s.flex1}><Field label="Radius km" value={form.radiusKm} onChangeText={set("radiusKm")} keyboardType="numeric" placeholder="e.g. 2" /></View>
          </View> : null}
          {form.shapeType === "polygon" ? <Field label="Points: one “latitude, longitude” per line (3 or more)" value={form.points} onChangeText={set("points")} multiline placeholder={"-1.95, 30.05\n-1.95, 30.10\n-1.99, 30.08"} /> : null}
          <Field label="Priority (higher wins on overlap)" value={form.priority} onChangeText={set("priority")} keyboardType="numeric" placeholder="e.g. 10" />
          <View style={s.actions}>
            <SmallButton label={busy === "save" ? "Saving..." : "Save zone"} disabled={!!busy} onPress={save} testID="zone-save" />
            <SmallButton label="Cancel" color={MUTED} outline onPress={() => setForm(null)} />
          </View>
        </View>
      ) : (
        <TouchableOpacity style={s.addBtn} onPress={() => open()} testID="zone-add">
          <MaterialCommunityIcons name="plus" size={18} color="#FFFFFF" />
          <Text style={s.addBtnText}>Add zone</Text>
        </TouchableOpacity>
      )}
      {paged.rows.map((z) => (
        <Row key={z._id} icon="map-marker-radius-outline" title={z.name} status={z.active === false ? "off" : "on"} color={z.active === false ? MUTED : GREEN}
          sub={`${LEVEL_NAME[z.level] || z.level} · ${area(z)}`} meta={`${published(z._id)} published price rule${published(z._id) === 1 ? "" : "s"}${z.nameRw ? ` · ${z.nameRw}` : ""}`}>
          {z.level === "region" ? <Text style={s.note}>Always on</Text> : (
            <View style={s.actions}>
              <SmallButton compact label="Edit" color={BLUE} outline onPress={() => open(z)} />
              <SmallButton compact label={z.active === false ? "Switch on" : "Switch off"} color={z.active === false ? GREEN : RED} outline disabled={!!busy} onPress={() => toggle(z)} />
            </View>
          )}
        </Row>
      ))}
      <Pager paged={paged} />
    </Section>
  );
}

const SURFACES = [{ value: "paved", label: "Paved" }, { value: "unpaved", label: "Unpaved" }];
const CONDITIONS = [{ value: "good", label: "Good" }, { value: "poor", label: "Poor" }, { value: "rough", label: "Rough" }, { value: "very_difficult", label: "Very difficult" }];
function RoadsPanel() {
  const part = usePart(async () => { const [o, r] = await Promise.all([getPricingOverview(), getRoadSections()]); return { ov: o.data, roads: r.data || [] }; });
  const [q, setQ] = useState("");
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState("");
  const list = useMemo(() => (part.data?.roads || []).filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase())), [part.data, q]);
  const paged = usePaged(list, { resetKey: q });
  if (!part.data) return <PartState part={part} title="Road sections" />;
  const cls = (k) => (part.data.ov.roadClasses || []).find((r) => r.key === k)?.label || k;
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const act = async (key, fn, done) => { setBusy(key); try { await fn(); await part.reload(); if (done) Alert.alert(done); } catch (e) { Alert.alert("Could not save", e.message || "Please try again."); } finally { setBusy(""); } };
  const save = () => {
    if (form.name.trim().length < 2) { Alert.alert("Name", "Give the road section a name."); return; }
    const body = { name: form.name.trim(), surface: form.surface, condition: form.condition, widthMeters: form.widthMeters === "" ? undefined : Number(form.widthMeters), notes: form.notes.trim(), points: parsePoints(form.points) };
    act("save", async () => { if (form._id) await updateRoadSection(form._id, body); else await createRoadSection(body); setForm(null); }, "Road section saved");
  };
  return (
    <Section title="Road sections" right={`${list.length}`}>
      <Text style={s.note}>Surface and condition are recorded separately. Only recorded sections that a route passes over are charged.</Text>
      {form ? (
        <View style={s.card} testID="road-form">
          <Field label="Name" value={form.name} onChangeText={set("name")} placeholder="e.g. Nyamata – Ruhuha feeder road" />
          <Text style={s.fieldLabel}>Surface</Text>
          <Chips value={form.surface} onChange={set("surface")} options={SURFACES} />
          <Text style={s.fieldLabel}>Condition</Text>
          <Chips value={form.condition} onChange={set("condition")} options={CONDITIONS} />
          <Field label="Width in metres (optional)" value={form.widthMeters} onChangeText={set("widthMeters")} keyboardType="numeric" placeholder="e.g. 50" />
          <Field label="Notes (optional)" value={form.notes} onChangeText={set("notes")} placeholder="e.g. potholes after km 3" />
          <Field label="Road line: one “latitude, longitude” per line (2 or more)" value={form.points} onChangeText={set("points")} multiline placeholder={"-2.1500, 30.0900\n-2.1700, 30.1200"} />
          <Text style={s.note}>Saving records the condition as confirmed today, in your name.</Text>
          <View style={s.actions}>
            <SmallButton label={busy === "save" ? "Saving..." : "Save road section"} disabled={!!busy} onPress={save} testID="road-save" />
            <SmallButton label="Cancel" color={MUTED} outline onPress={() => setForm(null)} />
          </View>
        </View>
      ) : (
        <>
          <Field label="Search" value={q} onChangeText={setQ} placeholder="Road section name" />
          <TouchableOpacity style={s.addBtn} onPress={() => setForm({ name: "", surface: "paved", condition: "good", widthMeters: "", notes: "", points: "" })} testID="road-add">
            <MaterialCommunityIcons name="plus" size={18} color="#FFFFFF" />
            <Text style={s.addBtnText}>Record road section</Text>
          </TouchableOpacity>
        </>
      )}
      {paged.rows.length ? paged.rows.map((r) => (
        <Row key={r._id} icon="road-variant" title={r.name} status={r.active === false ? "not used" : "used"} color={r.active === false ? MUTED : GREEN}
          sub={`${r.surface} · ${String(r.condition).replace("_", " ")} · ${cls(r.classification)}`} meta={`Confirmed ${when(r.verifiedAt)} · ${(r.points || []).length} points${r.notes ? ` · ${r.notes}` : ""}`}>
          <View style={s.actions}>
            <SmallButton compact label="Edit" color={BLUE} outline onPress={() => setForm({ _id: r._id, name: r.name, surface: r.surface, condition: r.condition, widthMeters: r.widthMeters == null ? "" : String(r.widthMeters), notes: r.notes || "", points: pointsText(r.points) })} />
            <SmallButton compact label="Confirm" outline disabled={!!busy} onPress={() => confirmAsk("Confirm road condition", `Confirm that “${r.name}” is still ${r.surface} and in ${String(r.condition).replace("_", " ")} condition today?`, "Confirm", () => act(r._id, () => verifyRoadSection(r._id), "Road condition confirmed"))} />
            <SmallButton compact label={r.active === false ? "Use" : "Stop"} color={r.active === false ? GREEN : RED} outline disabled={!!busy} onPress={() => confirmAsk(r.active === false ? "Use road section" : "Stop using road section", `${r.active === false ? "Use" : "Stop using"} “${r.name}” for road surcharges?`, r.active === false ? "Use it" : "Stop using", () => act(r._id, () => updateRoadSection(r._id, { active: r.active === false })), r.active !== false)} />
          </View>
        </Row>
      )) : <Empty text="No road sections recorded yet, so no trip has a road surcharge." />}
      <Pager paged={paged} />
    </Section>
  );
}

function PricingHistoryPanel() {
  const part = usePart(async () => (await getPricingHistory()).data || []);
  const paged = usePaged(part.data || []);
  if (!part.data) return <PartState part={part} title="Pricing changes" />;
  return (
    <Section title="Pricing changes" right={`${part.data.length}`}>
      {part.data.length ? paged.rows.map((a, i) => <Row key={a._id || i} icon="history" title={a.summary} sub={a.actorName || a.actor?.name || "Administrator"} meta={when(a.createdAt || a.at)} />) : <Empty text="No pricing changes yet." />}
      <Pager paged={paged} />
    </Section>
  );
}

function PricingSettingsPanel({ onSaved, onOpenSplit }) {
  const part = usePart(async () => { const [o, st] = await Promise.all([getPricingOverview(), getAdminSettings()]); return { ov: o.data, settings: st.data || {} }; });
  const [rate, setRate] = useState(null);
  const [engine, setEngine] = useState(null);
  const [busy, setBusy] = useState("");
  React.useEffect(() => {
    if (!part.data) return;
    setRate(String(Math.round(Number(part.data.settings.commissionRate || 0) * 1000) / 10));
    setEngine({ allowApproximateRoutes: !!part.data.ov.settings?.allowApproximateRoutes, quoteMinutes: String(part.data.ov.settings?.quoteMinutes || 30) });
  }, [part.data]);
  if (!part.data || rate === null || !engine) return <PartState part={part} title="Commission" />;
  const { ov, settings } = part.data;
  const saveEngine = async () => {
    const m = Number(engine.quoteMinutes);
    if (!Number.isFinite(m) || m < 5 || m > 240) { Alert.alert("Quote time", "Use 5 to 240 minutes."); return; }
    setBusy("engine");
    try { await updatePricingSettings({ allowApproximateRoutes: engine.allowApproximateRoutes, quoteMinutes: m }); await part.reload(); Alert.alert("Pricing settings saved"); }
    catch (e) { Alert.alert("Could not save", e.message || "Please try again."); } finally { setBusy(""); }
  };
  const provider = { google: "Google Directions", osrm: "OSRM" }[ov.routing?.provider] || "Not configured";
  return (
    <>
      <Section title="Commission">
        <View style={s.card}>
          <View style={s.kv}><Text style={s.kvLabel}>Platform commission (system owner + payment provider fee)</Text><Text style={s.kvValue}>{rate}%</Text></View>
          <View style={[s.kv, s.divider]}><Text style={s.kvLabel}>Driver share</Text><Text style={s.kvValue}>{settings.driverPercent ?? 100 - Number(rate)}%</Text></View>
          <Text style={s.note}>Set in Payments → Fare split, the one place for the commission. Each category's own prices are set in Vehicle categories.</Text>
          <View style={s.actions}><SmallButton label="Change in Fare split" onPress={onOpenSplit} testID="commission-open-split" /></View>
        </View>
      </Section>
      <Section title="Route service and quotes">
        <View style={s.card}>
          <View style={s.kv}><Text style={s.kvLabel}>Route service</Text><Text style={s.kvValue}>{provider}</Text></View>
          <View style={[s.kv, s.divider]}><Text style={s.kvLabel}>District detection</Text><Text style={s.kvValue} numberOfLines={1}>{ov.routing?.googleGeocoding ? "Google geocoding" : "Nearest district"}</Text></View>
          <View style={[s.kv, s.divider]}>
            <Text style={[s.kvLabel, { flex: 1 }]}>Allow approximate distances when the route service is down</Text>
            <Switch value={engine.allowApproximateRoutes} trackColor={{ true: GREEN }} onValueChange={(v) => (v
              ? confirmAsk("Allow approximate distances", "Prices will use estimated distances whenever the route service is unavailable. Passengers see that the distance is approximate.", "Allow", () => setEngine((e) => ({ ...e, allowApproximateRoutes: true })))
              : setEngine((e) => ({ ...e, allowApproximateRoutes: false })))} />
          </View>
          <Field label="A price shown to a passenger stays valid for (minutes)" value={engine.quoteMinutes} onChangeText={(v) => setEngine((e) => ({ ...e, quoteMinutes: v }))} keyboardType="numeric" placeholder="e.g. 15" />
          <View style={s.actions}><SmallButton label={busy === "engine" ? "Saving..." : "Save settings"} disabled={!!busy} onPress={saveEngine} /></View>
        </View>
      </Section>
    </>
  );
}

// ---------- Settings: what passengers see (contact) and are asked (sign-up) ----------
const CONTACT_FIELDS = [["website", "Website", "https://directride.rw"], ["email", "Contact email", "help@directride.rw"], ["phone", "Contact phone", "+250788000000"]];
// Notification sounds: the tone each kind of account hears when a notification or a message
// arrives. Tap a tone to hear it; Save applies it on every phone straight away.
const SOUND_ROLES = [["passenger", "Passengers"], ["driver", "Drivers"], ["admin", "Administrators"]];
// How bookings get a driver: the system picks one (auto) or an administrator assigns every booking (manual).
const ASSIGN_MODES = [
  { key: "auto", icon: "robot-outline", title: "Auto assign", text: "The system gives each new booking to a driver straight away: a free online driver, the passenger's favourite, or one finishing a trip nearby. If nobody answers in 3 minutes it tries the next driver, and asks you only when no driver is available." },
  { key: "manual", icon: "account-check-outline", title: "Manual assign", text: "The system never picks a driver. Every new booking waits for an administrator, and you are notified to assign a driver in Trips." },
];
function AssignmentSettingsPanel() {
  const part = usePart(async () => (await getAssignmentSettings()).data || {});
  const [mode, setMode] = useState(null);
  const [busy, setBusy] = useState(false);
  React.useEffect(() => { if (part.data?.mode) setMode(part.data.mode); }, [part.data]);
  if (!mode) return <PartState part={part} title="Driver assignment" />;
  const changed = mode !== part.data?.mode;
  const save = async () => {
    setBusy(true);
    try {
      await saveAssignmentSettings({ mode });
      await part.reload();
      Alert.alert("Saved", mode === "auto" ? "Auto assign is on. New bookings get a driver automatically." : "Manual assign is on. Every new booking waits for an administrator to assign a driver.");
    } catch (e) { Alert.alert("Could not save", e.message || "Please try again."); } finally { setBusy(false); }
  };
  return (
    <Section title="Driver assignment" right={part.data?.mode === "auto" ? "Auto" : "Manual"}>
      <View style={s.card}>
        {ASSIGN_MODES.map((m) => {
          const on = mode === m.key;
          return (
            <TouchableOpacity key={m.key} onPress={() => setMode(m.key)} style={[s.assignOption, on && s.assignOptionOn]} accessibilityRole="radio" accessibilityState={{ selected: on }} testID={`assign-${m.key}`}>
              <MaterialCommunityIcons name={on ? "radiobox-marked" : "radiobox-blank"} size={22} color={on ? GREEN : MUTED} />
              <View style={s.flex1}>
                <View style={s.assignHead}>
                  <MaterialCommunityIcons name={m.icon} size={18} color={on ? GREEN : TEXT} />
                  <Text style={[s.rowTitle, on && { color: GREEN }]}>{m.title}</Text>
                  {part.data?.mode === m.key ? <Text style={s.assignActive}>Active</Text> : null}
                </View>
                <Text style={s.note}>{m.text}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
        <Text style={s.note}>Applies to new bookings and to bookings still waiting for a driver. Drivers already assigned keep their trips.</Text>
        <View style={s.actions}><SmallButton label={busy ? "Saving..." : "Save"} disabled={busy || !changed} onPress={save} testID="assign-save" /></View>
      </View>
    </Section>
  );
}

function SoundSettingsPanel() {
  const part = usePart(async () => (await getSoundSettings()).data || {});
  const [v, setV] = useState(null);
  const [busy, setBusy] = useState(false);
  React.useEffect(() => { if (part.data) setV(part.data); }, [part.data]);
  if (!v) return <PartState part={part} title="Notification sounds" />;
  const changed = JSON.stringify(v) !== JSON.stringify(part.data);
  const pick = (r, key) => { setV((x) => ({ ...x, [r]: key })); previewTone(key); };
  const save = async () => {
    setBusy(true);
    try {
      const res = await saveSoundSettings(v);
      setSoundSettings(res?.data || v); // this phone too, at once
      await part.reload();
      Alert.alert("Saved", "Every phone now plays the selected tones for new notifications and messages.");
    } catch (e) { Alert.alert("Could not save", e.message || "Please try again."); } finally { setBusy(false); }
  };
  return (
    <Section title="Notification sounds">
      <View style={s.card}>
        {SOUND_ROLES.map(([r, label]) => (
          <View key={r} style={s.soundGroup}>
            <Text style={s.fieldLabel}>{label}</Text>
            <View style={s.soundRow}>
              {TONES.map((tone) => {
                const on = v[r] === tone.key;
                return (
                  <TouchableOpacity key={tone.key} onPress={() => pick(r, tone.key)} style={[s.soundChip, on && s.soundChipOn]} accessibilityRole="radio" accessibilityState={{ selected: on }} testID={`sound-${r}-${tone.key}`}>
                    <MaterialCommunityIcons name={tone.file ? (on ? "volume-high" : "music-note-outline") : "volume-off"} size={16} color={on ? Colors.white : GREEN} keepColor />
                    <Text style={[s.soundChipText, on && s.soundChipTextOn]} keepColor>{tone.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ))}
        <Text style={s.note}>Tap a tone to hear it. Played when a notification or a chat message arrives while the app is open, at the phone's media volume (silent mode stays silent).</Text>
        <View style={s.actions}><SmallButton label={busy ? "Saving..." : "Save sounds"} disabled={busy || !changed} onPress={save} testID="sounds-save" /></View>
      </View>
    </Section>
  );
}

function ContactSettingsPanel() {
  const part = usePart(async () => (await getContactSettings()).data || {});
  const [v, setV] = useState(null);
  const [busy, setBusy] = useState(false);
  React.useEffect(() => { if (part.data) setV(part.data); }, [part.data]);
  if (!v) return <PartState part={part} title="Contact details for passengers" />;
  const changed = JSON.stringify(v) !== JSON.stringify(part.data);
  const save = async () => {
    setBusy(true);
    try { await saveContactSettings(v); await part.reload(); Alert.alert("Saved", "Passengers see these under Settings → Reach us."); }
    catch (e) { Alert.alert("Could not save", e.message || "Please try again."); } finally { setBusy(false); }
  };
  return (
    <Section title="Contact details for passengers">
      <View style={s.card}>
        {CONTACT_FIELDS.map(([k, label, ph]) => <Field key={k} label={label} value={v[k] || ""} onChangeText={(t) => setV((x) => ({ ...x, [k]: t }))} placeholder={ph} autoCapitalize="none" testID={`contact-${k}`} />)}
        <Text style={s.note}>Shown in the app under Settings → Reach us. Leave a field empty to hide it; support chat is always offered.</Text>
        <View style={s.actions}><SmallButton label={busy ? "Saving..." : "Save contact details"} disabled={busy || !changed} onPress={save} testID="contact-save" /></View>
      </View>
    </Section>
  );
}
const SIGNUP_STEPS = [
  ["askName", "First and last name", "When off, the name is taken from the email address."],
  ["askPhone", "Country and phone number", "When off, passengers add their number later."],
  ["verifyPhone", "Confirm the phone by SMS code", "Needs the phone number step."],
  ["askTerms", "Terms and privacy checkboxes", "When off, passengers accept them at first sign-in."],
];
function SignupSettingsPanel() {
  const part = usePart(async () => (await getSignupSettings()).data || {});
  const [v, setV] = useState(null);
  const [busy, setBusy] = useState(false);
  React.useEffect(() => { if (part.data) setV(part.data); }, [part.data]);
  if (!v) return <PartState part={part} title="Passenger sign-up steps" />;
  const changed = JSON.stringify(v) !== JSON.stringify(part.data);
  const save = async () => {
    setBusy(true);
    try { await saveSignupSettings(v); await part.reload(); Alert.alert("Saved", "New sign-ups use these steps."); }
    catch (e) { Alert.alert("Could not save", e.message || "Please try again."); } finally { setBusy(false); }
  };
  return (
    <Section title="Passenger sign-up steps">
      <View style={s.card}>
        <Text style={s.note}>Always: email → code sent to that email → sign-up page with a password. Choose what else it asks.</Text>
        {SIGNUP_STEPS.map(([k, label, hint], i) => {
          const locked = k === "verifyPhone" && !v.askPhone;
          return (
            <View key={k} style={[s.kv, i > 0 && s.divider, locked && { opacity: 0.5 }]}>
              <View style={{ flex: 1, minWidth: 0 }}><Text style={[s.kvLabel, { color: TEXT, fontWeight: "700" }]}>{label}</Text><Text style={s.note}>{hint}</Text></View>
              <Switch value={!!v[k]} disabled={locked} trackColor={{ true: GREEN }} onValueChange={(on) => setV((x) => ({ ...x, [k]: on, ...(k === "askPhone" && !on ? { verifyPhone: false } : {}) }))} testID={`signup-${k}`} />
            </View>
          );
        })}
        <View style={s.actions}><SmallButton label={busy ? "Saving..." : "Save sign-up steps"} disabled={busy || !changed} onPress={save} testID="signup-save" /></View>
      </View>
    </Section>
  );
}

// ---------- Policies: who accepted a version, and the change log ----------
function PolicyAcceptances({ policy, onClose }) {
  const part = usePart(async () => (await getAdminPolicyAcceptances(policy._id)).data || {});
  const paged = usePaged(part.data?.recent || []);
  return (
    <Section title={`Accepted · ${policy.title} v${policy.version}`} right={part.data ? `${count(part.data.total)}` : ""}>
      {!part.data ? <BrandLoader /> : part.data.recent?.length
        ? paged.rows.map((a) => <Row key={`${a.user}-${a.policy}`} icon="account-check-outline" title={a.userName || a.name || String(a.user).slice(-8).toUpperCase()} sub={`v${a.version}${a.channel ? ` · ${a.channel}` : ""}`} meta={when(a.acceptedAt)} />)
        : <Empty text="No one has accepted this version yet." />}
      <Pager paged={paged} />
      <SmallButton label="Close" color={MUTED} outline onPress={onClose} />
    </Section>
  );
}
function PolicyChangeLog() {
  const part = usePart(async () => (await getAdminActionLog({ targetType: "policy", limit: 30 })).data || []);
  const paged = usePaged(part.data || []);
  if (!part.data) return null;
  return (
    <Section title="Policy change log" right={`${part.data.length}`}>
      {part.data.length ? paged.rows.map((l, i) => <Row key={l._id || i} icon="history" title={l.summary || l.action} sub={l.actorName || "Admin"} meta={when(l.createdAt)} />) : <Empty text="No policy changes recorded yet." />}
      <Pager paged={paged} />
    </Section>
  );
}

// ---------- Documents: share links and taking them back ----------
function DocumentShares({ doc, onClose }) {
  const part = usePart(async () => (await getDocumentShares(idOf(doc))).data || []);
  const [busy, setBusy] = useState("");
  const list = Array.isArray(part.data) ? part.data : part.data?.shares || [];
  const revoke = (sh) => confirmAsk("Stop this link", "Anyone holding this link will no longer be able to open the document.", "Stop link", async () => {
    setBusy(sh._id);
    try { await revokeDocumentShare(sh._id); await part.reload(); } catch (e) { Alert.alert("Could not stop the link", e.message || "Please try again."); } finally { setBusy(""); }
  }, true);
  return (
    <View style={s.card}>
      <Text style={s.rowTitle}>Share links · {doc.number}</Text>
      {!part.data ? <BrandLoader /> : list.length ? list.map((sh) => {
        const live = !sh.revokedAt && new Date(sh.expiresAt) > new Date();
        return (
          <View key={sh._id} style={[s.kv, s.divider]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.kvLabel, { color: TEXT }]} numberOfLines={1}>{sh.note || "Link"}</Text>
              <Text style={s.note}>{live ? `Until ${when(sh.expiresAt)}` : sh.revokedAt ? "Stopped" : "Expired"} · opened {sh.accessCount || 0}×{sh.createdByName ? ` · ${sh.createdByName}` : ""}</Text>
            </View>
            {live ? <SmallButton compact label={busy === sh._id ? "..." : "Stop"} color={RED} outline disabled={!!busy} onPress={() => revoke(sh)} /> : null}
          </View>
        );
      }) : <Text style={s.note}>No links made for this document.</Text>}
      <View style={s.actions}><SmallButton label="Close" color={MUTED} outline onPress={onClose} /></View>
    </View>
  );
}

// ---------- Billing & Reports ----------
const loadBilling = async () => {
  const [options, rides] = await Promise.all([getDocumentOptions(), getAdminRides()]);
  return { options: options.data, completed: (rides.data || []).filter((r) => r.status === "completed") };
};
// Every bill and report issued (share, void). Reports are made in Reports > Download;
// a trip's bill is made from Trips (BILL on a completed trip), which opens the bill form here.
const DOC_STATUS = { issued: "issued", void: "void", superseded: "superseded" };
const shortRef = (id) => String(id || "").slice(-8).toUpperCase();
const isDay = (v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v.trim());

// Trips > Bill opens this page on Bills with that trip chosen (params: { tab: "bills", ride }).
export function AdminBillingScreen({ route, navigation }) {
  const state = useAdminData(loadBilling);
  const [tab, setTab] = useState("archive");
  const startRide = route?.params?.ride || "";
  React.useEffect(() => { if (route?.params?.tab) setTab(route.params.tab); }, [route?.params?.tab, startRide]);
  const { options, completed = [] } = state.data || {};
  return (
    <Page state={state} intro="Every bill and report issued. To bill a trip, open it in Trips and tap BILL. Reports are made in Reports.">
      {options && tab === "bills" ? <BillsPanel rides={completed} startId={startRide} onStarted={() => navigation?.setParams({ ride: undefined, tab: undefined })} onBack={() => setTab("archive")} /> : null}
      {options && tab === "archive" ? <ArchivePanel /> : null}
    </Page>
  );
}

// Shares a stored document: the file itself through the phone's share sheet.
const shareFile = async (d) => {
  try {
    const r = await shareDocumentFile({ path: `/documents/${idOf(d)}/file`, number: d.number, format: d.format, title: d.title });
    if (r.saved) Alert.alert("Downloaded", `${d.number}.${d.format} was saved by your browser.`);
  } catch (e) { Alert.alert("Could not open the document", e.message || "Please try again."); }
};
const shareLink = async (d) => {
  try {
    const link = (await shareDocumentLink(idOf(d), 24, "Shared from the mobile app")).data;
    const r = await shareLinkText({ url: link.url, title: d.title, number: d.number, expiresAt: link.expiresAt });
    if (r.copied) Alert.alert("Link copied", "A download link valid for 24 hours was copied. Anyone with the link can open the document until it expires.");
  } catch (e) { Alert.alert("Could not create a link", e.message || "Please try again."); }
};
// Two buttons per document: Share (the file) and More (link, link list, void), so the list stays calm.
function DocActions({ d, onVoid, onLinks }) {
  const [more, setMore] = useState(false);
  const canLink = d.status === "issued";
  const canVoid = onVoid && d.kind === "invoice" && d.status === "issued";
  const extras = canLink || onLinks || canVoid;
  const pick = (fn) => () => { setMore(false); fn(); };
  return (
    <>
      <View style={s.actions}>
        <SmallButton compact label="Share" onPress={() => shareFile(d)} testID="doc-share-file" />
        {extras ? <SmallButton compact label={more ? "Less" : "More"} color={MUTED} outline onPress={() => setMore((v) => !v)} testID="doc-more" /> : null}
      </View>
      {more ? (
        <View style={s.actions}>
          {canLink ? <SmallButton compact label="Send link (24 h)" color={BLUE} outline onPress={pick(() => shareLink(d))} /> : null}
          {onLinks ? <SmallButton compact label="Manage links" color={BLUE} outline onPress={pick(() => onLinks(d))} /> : null}
          {canVoid ? <SmallButton compact label="Void" color={RED} outline onPress={pick(() => onVoid(d))} /> : null}
        </View>
      ) : null}
    </>
  );
}

// Report filters: values offered for each filter key. A report shows only the filters it accepts.
const STATUS_CHOICES = {
  status: ["requested", "assigned", "accepted", "in_progress", "completed", "cancelled"],
  paymentStatus: ["paid", "pending", "processing", "failed"],
  accountStatus: ["active", "deactivated", "suspended"],
  verification: ["approved", "pending", "corrections_requested", "rejected"],
  stars: ["5", "4", "3", "2", "1"],
};
const RECORD_STATUS = {
  complaints: ["open", "investigating", "resolved", "escalated"],
  promotions: ["active", "inactive", "expired"],
  safety: ["sos", "share_trip", "incident"],
};
const FILTER_TITLES = { status: "Trip status", paymentStatus: "Payment status", paymentMethod: "Payment method", accountStatus: "Account", verification: "Verification", stars: "Stars", recordStatus: "Status", category: "Vehicle category" };
const pretty = (v) => String(v).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const PERIODS = [
  ["all", "All time", () => ["", ""]],
  ["today", "Today", (n) => [ymd(n), ymd(n)]],
  ["7d", "7 days", (n) => [ymd(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 6)), ymd(n)]],
  ["30d", "30 days", (n) => [ymd(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 29)), ymd(n)]],
  ["month", "This month", (n) => [ymd(new Date(n.getFullYear(), n.getMonth(), 1)), ymd(n)]],
  ["lastMonth", "Last month", (n) => [ymd(new Date(n.getFullYear(), n.getMonth() - 1, 1)), ymd(new Date(n.getFullYear(), n.getMonth(), 0))]],
  ["year", "This year", (n) => [ymd(new Date(n.getFullYear(), 0, 1)), ymd(n)]],
];
const EMPTY_FILTERS = { from: "", to: "", driver: "", passenger: "", booking: "", location: "", vehicle: "", search: "", paymentStatus: "", paymentMethod: "", status: "", category: "", accountStatus: "", verification: "", stars: "", recordStatus: "" };

// Pick one person: type to narrow the list, tap a name.
function PersonFilter({ label, people, value, onChange }) {
  const [q, setQ] = useState("");
  const picked = people.find((p) => p._id === value);
  const t = q.trim().toLowerCase();
  const matches = people.filter((p) => !t || [p.name, p.plateNumber].some((v) => String(v || "").toLowerCase().includes(t))).slice(0, 12);
  return (
    <>
      <Text style={s.fieldLabel}>{label}</Text>
      {picked ? (
        <Chips value={value} onChange={() => onChange("")} options={[{ value, label: `${picked.name}  ✕` }]} />
      ) : (
        <>
          <TextInput value={q} onChangeText={setQ} placeholder={`Search ${label.toLowerCase()}`} placeholderTextColor={MUTED} style={s.input} />
          <Chips value="" onChange={onChange} options={[{ value: "", label: "All" }, ...matches.map((p) => ({ value: p._id, label: p.name }))]} />
        </>
      )}
    </>
  );
}

// Every report on the platform, with only the filters that apply to it. Preview on screen, then PDF or Excel.
function ReportsPanel({ options }) {
  const [category, setCategory] = useState("summary");
  const [f, setF] = useState(EMPTY_FILTERS);
  const [period, setPeriod] = useState("all");
  const [preview, setPreview] = useState(null);
  const [made, setMade] = useState(null);
  const [busy, setBusy] = useState("");
  const cat = options.categories.find((c) => c.value === category) || options.categories[0];
  const has = (k) => (cat?.filters || []).includes(k);
  const set = (k) => (v) => { setF((x) => ({ ...x, [k]: v })); setPreview(null); if (k === "from" || k === "to") setPeriod(""); };
  const pickPeriod = (key) => { const [from, to] = PERIODS.find((p) => p[0] === key)[2](new Date()); setF((x) => ({ ...x, from, to })); setPeriod(key); setPreview(null); };
  const filters = () => Object.fromEntries(Object.entries(f).filter(([k]) => has(k)).map(([k, v]) => [k, String(v).trim()]).filter(([, v]) => v));
  const used = Object.keys(filters()).filter((k) => k !== "from" && k !== "to").length;
  const run = async (kind) => {
    if (!isDay(f.from) || !isDay(f.to)) { Alert.alert("Check the dates", "Use the format YYYY-MM-DD, or leave the date empty."); return; }
    setBusy(kind);
    try {
      if (kind === "preview") setPreview((await previewReport(category, filters())).data);
      else { const d = (await generateReport(category, filters(), kind)).data; setMade(d); }
    } catch (e) { Alert.alert("Could not build the report", e.message || "Please try again."); }
    finally { setBusy(""); }
  };
  const groups = [...new Set(options.categories.map((c) => c.group || "Reports"))];
  const choices = (k) => (k === "recordStatus" ? RECORD_STATUS[category] || [] : k === "paymentMethod" ? (options.paymentMethods || []).map((m) => m.value) : k === "category" ? [...(options.vehicleCategories || []).map((c) => c.value), "none"] : STATUS_CHOICES[k] || []);
  const choiceLabel = (k, v) => (k === "paymentMethod" ? options.paymentMethods.find((m) => m.value === v)?.label : k === "category" ? (v === "none" ? "Not recorded" : options.vehicleCategories.find((c) => c.value === v)?.label) : k === "stars" ? `${v} ★` : null) || pretty(v);
  const pagedPreview = usePaged(preview?.rows || [], { resetKey: preview });
  return (
    <>
      <Section title="Report" right={`${options.categories.length} reports`}>
        <View style={s.card}>
          {groups.map((g) => (
            <View key={g}>
              <Text style={s.fieldLabel}>{g}</Text>
              <Chips value={category} onChange={(v) => { setCategory(v); setPreview(null); setMade(null); }} options={options.categories.filter((c) => (c.group || "Reports") === g).map((c) => ({ value: c.value, label: c.label }))} testID="report-cat" />
            </View>
          ))}
          <Text style={s.note}>{cat?.description}</Text>
        </View>
      </Section>
      <Section title="Filters" right={used ? `${used} set` : ""}>
        <View style={s.card}>
          {has("from") ? <>
            <Text style={s.fieldLabel}>Period</Text>
            <Chips value={period} onChange={pickPeriod} options={PERIODS.map(([value, label]) => ({ value, label }))} testID="report-period" />
            <View style={s.twoCol}>
              <View style={s.flex1}><Field label="From (YYYY-MM-DD)" value={f.from} onChangeText={set("from")} placeholder="2026-12-01" autoCapitalize="none" /></View>
              <View style={s.flex1}><Field label="To (YYYY-MM-DD)" value={f.to} onChangeText={set("to")} placeholder="2026-12-31" autoCapitalize="none" /></View>
            </View>
          </> : null}
          {["status", "recordStatus", "verification", "accountStatus", "paymentStatus", "paymentMethod", "category", "stars"].filter(has).map((k) => choices(k).length ? (
            <View key={k}>
              <Text style={s.fieldLabel}>{FILTER_TITLES[k]}</Text>
              <Chips value={f[k]} onChange={set(k)} options={[{ value: "", label: "Any" }, ...choices(k).map((v) => ({ value: v, label: choiceLabel(k, v) }))]} testID={`report-${k}`} />
            </View>
          ) : null)}
          {has("driver") ? <PersonFilter label="Driver" people={options.drivers || []} value={f.driver} onChange={set("driver")} /> : null}
          {has("passenger") ? <PersonFilter label="Passenger" people={options.passengers || []} value={f.passenger} onChange={set("passenger")} /> : null}
          {has("search") ? <Field label="Search" value={f.search} onChangeText={set("search")} placeholder="Name, phone, code or words" /> : null}
          {has("booking") ? <Field label="Booking ID" value={f.booking} onChangeText={set("booking")} placeholder="e.g. 8OX8UV2A" autoCapitalize="characters" /> : null}
          {has("location") ? <Field label="Location" value={f.location} onChangeText={set("location")} placeholder="Pickup or destination" /> : null}
          {has("vehicle") ? <Field label="Vehicle" value={f.vehicle} onChangeText={set("vehicle")} placeholder="Plate, model or type" /> : null}
          <View style={s.actions}>
            <SmallButton label={busy === "preview" ? "Loading..." : "Preview"} color={BLUE} outline disabled={!!busy} onPress={() => run("preview")} testID="report-preview" />
            <SmallButton label={busy === "pdf" ? "Generating..." : "PDF"} disabled={!!busy} onPress={() => run("pdf")} testID="report-pdf" />
            <SmallButton label={busy === "xlsx" ? "Generating..." : "Excel"} disabled={!!busy} onPress={() => run("xlsx")} testID="report-xlsx" />
            {used || f.from || f.to ? <SmallButton label="Clear" color={MUTED} outline disabled={!!busy} onPress={() => { setF(EMPTY_FILTERS); setPeriod("all"); setPreview(null); }} /> : null}
          </View>
        </View>
      </Section>
      {made ? (
        <Section title="Generated">
          <Row icon={made.format === "pdf" ? "file-pdf-box" : "file-excel-box"} color={made.format === "pdf" ? RED : GREEN} title={`${made.number} · ${made.title}`} sub={made.summary?.filterText} meta={`${made.format === "pdf" ? "PDF" : "Excel"} · ${count(made.rowCount)} ${made.rowCount === 1 ? "row" : "rows"} · kept in Bills & statements`} status="issued">
            <DocActions d={made} />
          </Row>
        </Section>
      ) : null}
      {preview ? (
        <Section title={`${preview.title} — preview`} right={`${count(preview.totalRows)} ${preview.totalRows === 1 ? "row" : "rows"}`}>
          <Stats items={preview.summary.slice(0, 6).map((x, i) => ({ label: x.label, value: typeof x.value === "number" ? count(x.value) : x.value, icon: ["chart-box-outline", "check-circle-outline", "cash-multiple", "percent-outline", "wallet-outline", "account-cash-outline"][i] || "chart-box-outline", color: [GREEN, BLUE, PURPLE, AMBER, GREEN, BLUE][i] }))} />
          {preview.rows.length ? pagedPreview.rows.map((r, i) => {
            const [first, ...rest] = preview.columns;
            return <Row key={i} title={String(r[first.key] ?? "")} sub={rest.slice(0, 4).map((c) => r[c.key]).filter((v) => v !== null && v !== undefined && v !== "").map((v) => (typeof v === "number" ? count(v) : String(v).length > 22 && /T\d\d:/.test(String(v)) ? when(v) : String(v))).join(" · ")} />;
          }) : <Empty text="No records match these filters." />}
          <Pager paged={pagedPreview} />
          {preview.totalRows > preview.rows.length ? <Text style={s.note}>Previewing {count(preview.rows.length)} of {count(preview.totalRows)} rows. The PDF or Excel file includes all of them.</Text> : null}
        </Section>
      ) : null}
    </>
  );
}

// The bill form for one completed trip (opened from Trips > BILL).
function BillsPanel({ rides, startId, onStarted, onBack }) {
  const [ride, setRide] = useState(null);
  React.useEffect(() => {
    const r = startId && rides.find((x) => idOf(x) === String(startId));
    if (r) { setRide(r); onStarted?.(); }
  }, [startId, rides]);
  const [recipient, setRecipient] = useState("passenger");
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState(null);

  const make = async (reissue) => {
    if (recipient === "other" && other.trim().length < 2) { Alert.alert("Recipient", "Enter the name of the person or company."); return; }
    setBusy(true);
    try {
      const d = (await createInvoice({ rideId: idOf(ride), recipientType: recipient, recipient: recipient === "other" ? { name: other.trim() } : undefined, reissue: !!reissue })).data;
      setMade(d);
    } catch (e) {
      if (e.code === "INVOICE_EXISTS" && e.data) {
        Alert.alert("Bill already exists", `${e.data.number} was already issued for this trip and recipient.`, [
          { text: "Cancel", style: "cancel" },
          { text: "Use existing", onPress: () => setMade(e.data) },
          { text: "Reissue", onPress: () => make(true) },
        ]);
      } else Alert.alert("Could not create the bill", e.message || "Please try again.");
    } finally { setBusy(false); }
  };

  if (ride) {
    return (
      <Section title={`Bill for trip #${shortRef(ride._id)}`}>
        <View style={s.card}>
          <View style={s.kv}><Text style={s.kvLabel}>Passenger</Text><Text style={s.kvValue}>{nameOf(ride.passenger) || "-"}</Text></View>
          <View style={[s.kv, s.divider]}><Text style={s.kvLabel}>Driver</Text><Text style={s.kvValue}>{nameOf(ride.driver) || "-"}</Text></View>
          <View style={[s.kv, s.divider]}><Text style={s.kvLabel}>Fare</Text><Text style={s.kvValue}>{rwf(ride.fare)}{ride.discount ? ` − ${rwf(ride.discount)}` : ""}</Text></View>
          <View style={[s.kv, s.divider]}><Text style={s.kvLabel}>Payment</Text><Text style={s.kvValue}>{methodLabel(ride.paymentMethod)} · {ride.paymentStatus || "pending"}</Text></View>
          <Text style={[s.fieldLabel, { marginTop: 10 }]}>Bill for</Text>
          <Chips value={recipient} onChange={(v) => { setRecipient(v); setMade(null); }} options={[{ value: "passenger", label: "Passenger" }, ...(ride.driver ? [{ value: "driver", label: "Driver statement" }] : []), { value: "other", label: "Other" }]} testID="bill-for" />
          {recipient === "other" ? <Field label="Name of person or company" value={other} onChangeText={setOther} placeholder="e.g. Kigali Travel Ltd" /> : null}
          <View style={s.actions}>
            <SmallButton label={busy ? "Generating..." : "Generate bill (PDF)"} disabled={busy} onPress={() => make(false)} testID="bill-generate" />
            <SmallButton label="Done" color={MUTED} outline onPress={() => { setRide(null); setMade(null); onBack?.(); }} />
          </View>
        </View>
        {made ? (
          <Row icon="file-pdf-box" color={RED} title={`${made.number}`} sub={made.title} meta={`${made.recipientName || ""} · ${rwf(made.total)}`} status={DOC_STATUS[made.status] || made.status}>
            <DocActions d={made} />
          </Row>
        ) : null}
      </Section>
    );
  }
  return <Empty text="Trip not found among completed trips. Open it again from Trips." />;
}

function ArchivePanel() {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [docs, setDocs] = useState(null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(5);
  const [total, setTotal] = useState(0);
  const [voiding, setVoiding] = useState(null);
  const [linksFor, setLinksFor] = useState(null);
  const [reason, setReason] = useState("");
  const load = useCallback(async () => {
    try { const r = await getDocuments({ q, kind, page, limit }); setDocs(r.data || []); setTotal(r.meta?.total || 0); }
    catch (e) { setDocs([]); Alert.alert("Could not load the archive", e.message || "Please try again."); }
  }, [q, kind, page, limit]);
  React.useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [load]);
  React.useEffect(() => { setPage(1); }, [q, kind]);
  const serverPaged = { page, pages: Math.max(1, Math.ceil(total / limit)), pageSize: limit, total, setPage, setPageSize: (n) => { setPage(1); setLimit(n); } };
  const doVoid = async () => {
    if (reason.trim().length < 5) { Alert.alert("Reason", "Give a reason (at least 5 characters)."); return; }
    try { await voidDocument(idOf(voiding), reason.trim()); setVoiding(null); setReason(""); load(); Alert.alert("Voided", "The invoice stays in the archive marked void. Its links no longer work."); }
    catch (e) { Alert.alert("Could not void", e.message || "Please try again."); }
  };
  return (
    <Section title="Document archive" right={`${count(total)} documents`}>
      <Field label="Search" value={q} onChangeText={setQ} placeholder="Number, title, recipient or booking" />
      <Chips value={kind} onChange={setKind} options={[{ value: "", label: "All" }, { value: "invoice", label: "Bills" }, { value: "report", label: "Reports" }]} />
      {voiding ? (
        <View style={s.card}>
          <Text style={s.rowTitle}>Void {voiding.number}?</Text>
          <Text style={s.note}>The invoice is kept in the archive marked void, and its share links stop working.</Text>
          <Field label="Reason" value={reason} onChangeText={setReason} placeholder="e.g. Issued to the wrong person" />
          <View style={s.actions}>
            <SmallButton label="Void invoice" color={RED} onPress={doVoid} />
            <SmallButton label="Cancel" color={MUTED} outline onPress={() => { setVoiding(null); setReason(""); }} />
          </View>
        </View>
      ) : null}
      {docs === null ? <BrandLoader /> : docs.length ? docs.map((d) => (
        <Row key={idOf(d)} icon={d.format === "pdf" ? "file-pdf-box" : "file-excel-box"} color={d.format === "pdf" ? RED : GREEN} title={`${d.number} · ${d.title}`}
          sub={d.kind === "invoice" ? `${d.recipientName || ""} · ${rwf(d.total)}` : d.summary?.filterText}
          meta={`${when(d.createdAt)} · ${d.createdByName || ""}`} status={DOC_STATUS[d.status] || d.status}>
          <DocActions d={d} onVoid={setVoiding} onLinks={setLinksFor} />
          {linksFor && idOf(linksFor) === idOf(d) ? <DocumentShares doc={d} onClose={() => setLinksFor(null)} /> : null}
        </Row>
      )) : <Empty text="No documents match." />}
      <Pager paged={serverPaged} />
    </Section>
  );
}


// ---------- Vehicle Categories ----------
const VC_FILTERS = [
  { value: "", label: "Active" }, { value: "published", label: "Published" }, { value: "draft", label: "Drafts" },
  { value: "unpublished", label: "Unpublished" }, { value: "archived", label: "Archived" },
];
const VC_ICONS = ["car", "car-side", "car-sports", "crown", "car-key", "highway", "car-estate", "car-electric", "leaf", "van-passenger", "bus", "bus-double-decker", "motorbike", "human-female", "camera", "taxi"];
const VC_EMPTY = { name: "", description: "", service: "request", tier: "ride", fixedFare: "0", vehicleType: "car", icon: "car", capacity: "4", currency: "RWF", baseFare: "", pricePerKm: "", pricePerMinute: "0", minimumFare: "0", averageSpeedKmh: "25", displayOrder: "", eligibleVehicleTypes: [], isAvailable: true };
const VEH_EMPTY = { plateNumber: "", make: "", model: "", color: "", year: "", capacity: "", driver: "", status: "active" };
const vcFare = (c, km, min) => Math.max(Number(c.minimumFare || 0), Math.round((Number(c.baseFare || 0) + Number(c.pricePerKm || 0) * km + Number(c.pricePerMinute || 0) * min) / 10) * 10);
const vcMoney = (n, cur = "RWF") => `${Math.round(Number(n) || 0).toLocaleString()} ${cur}`;
const loadVehicleCategoryOptions = async () => (await getAdminVehicleCategoryOptions()).data;

// Lets the administrator pick a photo from the phone (JPG/PNG/WebP).
const pickPhoto = async () => {
  if (Platform.OS !== "web") {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert("Photos", "Allow access to your photos to choose a vehicle image."); return null; }
  }
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [4, 3], quality: 0.8 });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  if (a.fileSize && a.fileSize > 5 * 1024 * 1024) { Alert.alert("Photo too large", "Choose a photo of 5 MB or less."); return null; }
  return { uri: a.uri, name: a.fileName || undefined, type: a.mimeType || undefined };
};

const VcThumb = ({ c, big, small }) => (
  <View style={[s.vcThumb, big && s.vcThumbBig, small && s.vcThumbSmall]}>
    {c.image ? <Image source={{ uri: c.image }} style={s.vcThumbImg} resizeMode="cover" /> : <MaterialCommunityIcons name={c.icon || "car"} size={big ? 46 : small ? 22 : 30} color={GREEN} />}
  </View>
);

export function AdminVehicleCategoriesScreen() {
  const [status, setStatus] = useState("");
  const loader = useCallback(async () => {
    const r = await getAdminVehicleCategories({ status });
    return { list: r.data || [], counts: r.counts || {} };
  }, [status]);
  const state = useAdminData(loader);
  const [options, setOptions] = useState(null);
  const [q, setQ] = useState("");
  const [form, setForm] = useState(null);
  const [openId, setOpenId] = useState("");
  const [busy, setBusy] = useState("");
  useFocusEffect(useCallback(() => { if (!options) loadVehicleCategoryOptions().then(setOptions).catch(() => {}); }, [options]));

  const { list = [], counts = {} } = state.data || {};
  const shown = list.filter((c) => { const t = q.trim().toLowerCase(); return !t || [c.name, c.key, c.description, c.vehicleType].some((v) => String(v || "").toLowerCase().includes(t)); });
  const totals = list.reduce((t, c) => ({ vehicles: t.vehicles + (c.stats?.activeVehicles || 0), available: t.available + (c.stats?.availableNow || 0) }), { vehicles: 0, available: 0 });

  const changeStatus = async (c, next) => {
    setBusy(`st-${c._id}`);
    try {
      await setVehicleCategoryStatus(c._id, next);
      await state.reload();
      Alert.alert("Saved", { published: `${c.name} is published. Passengers can book it.`, unpublished: `${c.name} is hidden from new bookings. Existing bookings are unchanged.`, archived: `${c.name} is archived. Its records are kept.` }[next]);
    } catch (e) { Alert.alert("Could not change the status", e.message); }
    finally { setBusy(""); }
  };
  const askDelete = (c) => Alert.alert(`Delete ${c.name}?`, "This permanently removes the category. It is only possible when no booking or vehicle uses it.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: async () => {
      try { await deleteVehicleCategory(c._id); setOpenId(""); await state.reload(); Alert.alert("Deleted", `${c.name} was deleted.`); }
      catch (e) {
        if (e.code === "CATEGORY_IN_USE") Alert.alert(`${c.name} is in use`, e.message, [{ text: "Cancel", style: "cancel" }, { text: "Archive instead", onPress: () => changeStatus(c, "archived") }]);
        else Alert.alert("Could not delete", e.message);
      }
    } },
  ]);

  const pagedCats = usePaged(shown, { resetKey: `${q}|${status}` });
  if (form) return <VehicleCategoryForm initial={form} options={options} onCancel={() => setForm(null)} onSaved={async (msg) => { setForm(null); await state.reload(); Alert.alert("Saved", msg); }} />;
  if (openId) return <VehicleCategoryDetail id={openId} options={options} onBack={() => { setOpenId(""); state.reload(); }} onEdit={(c) => setForm(c)} onStatus={changeStatus} onDelete={askDelete} />;

  return (
    <Page state={state} intro="The vehicle types passengers can book: photo, seats and prices. Published categories appear in the passenger app right away.">
      <Stats items={[
        { label: "Published", value: count(counts.published), icon: "check-decagram-outline", color: GREEN },
        { label: "Drafts", value: count(counts.draft), icon: "pencil-outline", color: AMBER },
        { label: "Registered vehicles", value: count(totals.vehicles), icon: "car-multiple", color: BLUE },
        { label: "Available now", value: count(totals.available), icon: "access-point", color: PURPLE },
      ]} />
      <View style={s.actions}>
        <SmallButton label="+ Add new category" onPress={() => setForm({ ...VC_EMPTY })} testID="vc-add" />
      </View>
      <Field label="Search" value={q} onChangeText={setQ} placeholder="Name, code or vehicle type" />
      <Chips value={status} onChange={setStatus} options={VC_FILTERS.map((f) => ({ ...f, label: f.value && counts[f.value] ? `${f.label} (${counts[f.value]})` : f.label }))} testID="vc-filter" />
      <Section title="Categories" right={`${shown.length}`}>
        {shown.length ? pagedCats.rows.map((c) => (
          <View key={c._id} style={[s.card, s.vcCard]} testID={`vc-row-${c.key}`}>
            <TouchableOpacity style={s.vcHead} onPress={() => setOpenId(c._id)} accessibilityRole="button" accessibilityLabel={`Open ${c.name}`}>
              <VcThumb c={c} small />
              <View style={s.flex1}>
                <View style={s.vcTitleRow}>
                  <Text style={[s.rowTitle, s.vcTitleText]} numberOfLines={1}>{c.name}</Text>
                  <Badge status={c.status} />
                </View>
                <Text style={s.rowSub} numberOfLines={1}>{({ request: "REQUEST", outside_kigali: "OUTSIDE KIGALI", rent: "RENT" })[c.service] || "REQUEST"} {c.tier === "vip" ? "VIP" : "Ride"} · {c.capacity} seats · {Number(c.fixedFare) > 0 ? `${vcMoney(c.fixedFare, c.currency)}${c.service === "rent" ? "/day" : ""}` : `from ${vcMoney(Math.max(c.baseFare, c.minimumFare || 0), c.currency)} · ${vcMoney(c.pricePerKm, c.currency)}/km`}</Text>
                <Text style={s.rowMeta} numberOfLines={1}>{c.stats?.activeVehicles || 0} vehicles · {c.stats?.availableNow || 0} available · {c.stats?.bookings || 0} bookings · ETA {c.stats?.avgArrivalMin != null ? `~${c.stats.avgArrivalMin} min` : "live"}</Text>
              </View>
            </TouchableOpacity>
            <View style={[s.actions, s.vcActions]}>
              {c.status !== "archived" ? <SmallButton compact label="Edit" color={BLUE} outline onPress={() => setForm(c)} /> : null}
              {["draft", "unpublished"].includes(c.status) ? <SmallButton compact label="Publish" disabled={busy === `st-${c._id}`} onPress={() => changeStatus(c, "published")} testID={`vc-publish-${c.key}`} /> : null}
              {c.status === "published" ? <SmallButton compact label="Unpublish" color={MUTED} outline disabled={busy === `st-${c._id}`} onPress={() => changeStatus(c, "unpublished")} /> : null}
              {c.status === "archived" ? <SmallButton compact label="Restore" color={BLUE} outline onPress={() => changeStatus(c, "unpublished")} /> : null}
              <SmallButton compact label="Vehicles" color={GREEN} outline onPress={() => setOpenId(c._id)} />
              {c.status !== "archived" ? <SmallButton compact label="Delete" color={RED} outline onPress={() => askDelete(c)} /> : null}
            </View>
          </View>
        )) : <Empty text={q ? "No category matches your search." : "No categories here yet."} />}
        <Pager paged={pagedCats} />
      </Section>
    </Page>
  );
}

function VehicleCategoryForm({ initial, options, onCancel, onSaved }) {
  const [f, setF] = useState(() => ({ ...VC_EMPTY, ...initial, capacity: String(initial.capacity ?? ""), baseFare: String(initial.baseFare ?? ""), pricePerKm: String(initial.pricePerKm ?? ""), pricePerMinute: String(initial.pricePerMinute ?? 0), minimumFare: String(initial.minimumFare ?? 0), fixedFare: String(initial.fixedFare ?? 0), service: initial.service || "request", tier: initial.tier || "ride", averageSpeedKmh: String(initial.averageSpeedKmh ?? 25), displayOrder: initial.displayOrder != null ? String(initial.displayOrder) : "", eligibleVehicleTypes: initial.eligibleVehicleTypes || [] }));
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const nums = { capacity: Number(f.capacity), baseFare: Number(f.baseFare), pricePerKm: Number(f.pricePerKm), pricePerMinute: Number(f.pricePerMinute || 0), minimumFare: Number(f.minimumFare || 0), fixedFare: Number(f.fixedFare || 0), averageSpeedKmh: Number(f.averageSpeedKmh || 25) };
  const save = async (publish) => {
    if (f.name.trim().length < 2) return setError("Enter a category name (at least 2 characters).");
    if (!Number.isInteger(nums.capacity) || nums.capacity < 1 || nums.capacity > 60) return setError("Passenger capacity must be a whole number from 1 to 60.");
    if (f.baseFare === "" || f.pricePerKm === "" || [nums.baseFare, nums.pricePerKm, nums.pricePerMinute, nums.minimumFare, nums.fixedFare].some((n) => !(n >= 0))) return setError("Enter the base fare and fare per km (numbers, not negative).");
    if (!(nums.averageSpeedKmh >= 5 && nums.averageSpeedKmh <= 120)) return setError("Average speed must be between 5 and 120 km/h.");
    setBusy(true); setError("");
    const body = { name: f.name.trim(), description: f.description, service: f.service || "request", tier: f.tier || "ride", vehicleType: f.vehicleType, icon: f.icon, currency: f.currency, eligibleVehicleTypes: f.eligibleVehicleTypes, isAvailable: !!f.isAvailable, ...nums, ...(f.displayOrder !== "" ? { displayOrder: Number(f.displayOrder) } : {}) };
    try {
      const saved = f._id ? (await updateVehicleCategory(f._id, body)).data : (await createVehicleCategory({ ...body, status: publish ? "published" : "draft" })).data;
      let note = "";
      if (photo) { try { await uploadVehicleCategoryImage(saved._id, photo); } catch (e) { note = ` The photo was not uploaded: ${e.message}`; } }
      onSaved(`${saved.name} was ${f._id ? "updated" : publish ? "created and published" : "saved as a draft"}.${note}`);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const nonBookable = !(options?.bookableCurrencies || ["RWF"]).includes(f.currency);
  return (
    <ScrollView style={s.page} contentContainerStyle={s.pageContent} keyboardShouldPersistTaps="handled">
      <Text style={s.sectionTitle}>{f._id ? `Edit ${initial.name}` : "Add new category"}</Text>
      {error ? <View style={s.errorBox}><Text style={s.errorText}>{error}</Text></View> : null}
      <View style={s.card}>
        <View style={s.vcHead}>
          <VcThumb c={{ ...f, image: photo?.uri || f.image }} big />
          <View style={s.flex1}>
            <SmallButton label={photo || f.image ? "Change photo" : "Choose photo"} color={BLUE} outline onPress={async () => { const p = await pickPhoto(); if (p) setPhoto(p); }} />
            <Text style={s.note}>JPG, PNG or WebP, up to 5 MB.</Text>
          </View>
        </View>
        <Field label="Vehicle / category name *" value={f.name} onChangeText={set("name")} maxLength={60} placeholder="e.g. Ride – 4 Seats" testID="vc-name" />
        <Field label="Description (passengers see it under the name; separate specs with ·)" value={f.description} onChangeText={set("description")} maxLength={300} multiline placeholder="e.g. SUV – 4 Seats · SUV – 7 Seats · Sunroof" />
        <Text style={s.fieldLabel}>Service on the passenger app</Text>
        <Chips value={f.service} onChange={set("service")} options={[{ value: "request", label: "REQUEST" }, { value: "outside_kigali", label: "OUTSIDE KIGALI" }, { value: "rent", label: "RENT" }]} />
        <Text style={s.fieldLabel}>Level</Text>
        <Chips value={f.tier} onChange={set("tier")} options={[{ value: "ride", label: f.service === "rent" ? "Ride / Sedan" : "Ride" }, { value: "vip", label: "VIP" }]} />
        <Text style={s.fieldLabel}>Vehicle type</Text>
        <Chips value={f.vehicleType} onChange={set("vehicleType")} options={(options?.vehicleKinds || ["car"]).map((k) => ({ value: k, label: k }))} />
        <Text style={s.fieldLabel}>Icon when there is no photo</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {VC_ICONS.map((ic) => (
            <TouchableOpacity key={ic} onPress={() => set("icon")(ic)} style={[s.vcIconPick, f.icon === ic && s.chipOn]} accessibilityLabel={ic}>
              <MaterialCommunityIcons name={ic} size={20} color={f.icon === ic ? "#FFFFFF" : GREEN} />
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
      <Section title="Capacity and pricing">
        <View style={s.card}>
          <View style={s.twoCol}>
            <View style={s.flex1}><Field label="Seats *" value={f.capacity} onChangeText={set("capacity")} keyboardType="number-pad" placeholder="e.g. 4" testID="vc-capacity" /></View>
            <View style={s.flex1}><Field label="Display order" value={f.displayOrder} onChangeText={set("displayOrder")} keyboardType="number-pad" placeholder="last" /></View>
          </View>
          <View style={s.twoCol}>
            <View style={s.flex1}><Field label="Base fare *" value={f.baseFare} onChangeText={set("baseFare")} keyboardType="numeric" placeholder="e.g. 1500" testID="vc-base" /></View>
            <View style={s.flex1}><Field label="Per km *" value={f.pricePerKm} onChangeText={set("pricePerKm")} keyboardType="numeric" placeholder="e.g. 700" testID="vc-perkm" /></View>
          </View>
          <View style={s.twoCol}>
            <View style={s.flex1}><Field label="Per minute" value={f.pricePerMinute} onChangeText={set("pricePerMinute")} keyboardType="numeric" placeholder="e.g. 0" /></View>
            <View style={s.flex1}><Field label="Minimum fare" value={f.minimumFare} onChangeText={set("minimumFare")} keyboardType="numeric" placeholder="e.g. 2000" /></View>
          </View>
          <Field label={f.service === "rent" ? "Fixed price per day (0 = use the fares)" : f.service === "outside_kigali" ? "Fixed price per trip, twice with a return trip (0 = use the fares)" : "Fixed price per trip (0 = use the fares)"} value={f.fixedFare} onChangeText={set("fixedFare")} keyboardType="numeric" placeholder="e.g. 10000" testID="vc-fixed" />
          <Field label="Average speed (km/h), for arrival times" value={f.averageSpeedKmh} onChangeText={set("averageSpeedKmh")} keyboardType="numeric" placeholder="e.g. 25" />
          <Text style={s.fieldLabel}>Currency</Text>
          <Chips value={f.currency} onChange={set("currency")} options={(options?.currencies || ["RWF"]).map((c) => ({ value: c, label: c }))} />
          {nonBookable ? <Text style={[s.note, { color: AMBER }]}>Payments are settled in RWF: a {f.currency} category can be saved as a draft but not published.</Text> : null}
          <Text style={s.note}>Examples: 2 km / 8 min → {vcMoney(vcFare(nums, 2, 8), f.currency)} · 5 km / 15 min → {vcMoney(vcFare(nums, 5, 15), f.currency)} · 12 km / 30 min → {vcMoney(vcFare(nums, 12, 30), f.currency)}</Text>
        </View>
      </Section>
      <Section title="Who can drive it">
        <View style={s.card}>
          <Text style={s.note}>Drivers with a vehicle registered in this category always qualify. Also allow drivers without a registered vehicle, by the vehicle type in their application:</Text>
          <View style={s.vcWrap}>
            {(options?.driverVehicleTypes || []).map((t) => {
              const on = f.eligibleVehicleTypes.includes(t);
              return <TouchableOpacity key={t} style={[s.chip, on && s.chipOn]} onPress={() => set("eligibleVehicleTypes")(on ? f.eligibleVehicleTypes.filter((x) => x !== t) : [...f.eligibleVehicleTypes, t])}><Text style={[s.chipText, on && s.chipTextOn]}>{t === "bike" ? "motorbike" : t}</Text></TouchableOpacity>;
            })}
          </View>
          <View style={[s.kv, s.divider]}>
            <Text style={s.kvLabel}>Available for booking</Text>
            <Switch value={!!f.isAvailable} onValueChange={set("isAvailable")} trackColor={{ true: GREEN }} />
          </View>
        </View>
      </Section>
      <View style={s.actions}>
        {f._id ? <SmallButton label={busy ? "Saving..." : "Save changes"} disabled={busy} onPress={() => save(false)} testID="vc-save" /> : <>
          <SmallButton label={busy ? "Saving..." : "Publish"} disabled={busy} onPress={() => save(true)} testID="vc-save-publish" />
          <SmallButton label="Save as draft" color={BLUE} outline disabled={busy} onPress={() => save(false)} testID="vc-save-draft" />
        </>}
        <SmallButton label="Cancel" color={MUTED} outline onPress={onCancel} />
      </View>
    </ScrollView>
  );
}

function VehicleCategoryDetail({ id, options, onBack, onEdit, onStatus, onDelete }) {
  const loader = useCallback(async () => (await getAdminVehicleCategory(id)).data, [id]);
  const state = useAdminData(loader);
  const c = state.data;
  const [veh, setVeh] = useState(null);
  const [busy, setBusy] = useState("");
  const setV = (k) => (v) => setVeh((x) => ({ ...x, [k]: v }));
  const drivers = (options?.drivers || []).slice().sort((a, b) => (b.approved - a.approved) || String(a.name).localeCompare(String(b.name)));

  const changePhoto = async () => {
    const p = await pickPhoto();
    if (!p) return;
    setBusy("img");
    try { await uploadVehicleCategoryImage(id, p); await state.reload(); } catch (e) { Alert.alert("Could not upload the photo", e.message); }
    finally { setBusy(""); }
  };
  const dropPhoto = async () => {
    setBusy("img");
    try { await removeVehicleCategoryImage(id); await state.reload(); } catch (e) { Alert.alert("Could not remove the photo", e.message); }
    finally { setBusy(""); }
  };
  const saveVehicle = async () => {
    if (!veh.plateNumber.trim()) { Alert.alert("Plate number", "Enter the plate number."); return; }
    setBusy("veh");
    const body = { ...veh, category: id, capacity: veh.capacity === "" ? undefined : Number(veh.capacity), year: veh.year === "" ? undefined : Number(veh.year) };
    delete body._id;
    try { if (veh._id) await updateFleetVehicle(veh._id, body); else await createFleetVehicle(body); setVeh(null); await state.reload(); }
    catch (e) { Alert.alert("Could not save the vehicle", e.message); }
    finally { setBusy(""); }
  };
  const dropVehicle = (v) => Alert.alert(`Remove ${v.plateNumber}?`, "Vehicles used by bookings are archived instead of deleted.", [
    { text: "Cancel", style: "cancel" },
    { text: "Remove", style: "destructive", onPress: async () => {
      try { const r = await removeFleetVehicle(v._id); await state.reload(); Alert.alert("Done", r.data.result === "archived" ? `${v.plateNumber} was archived.` : `${v.plateNumber} was deleted.`); }
      catch (e) { Alert.alert("Could not remove", e.message); }
    } },
  ]);

  const st = c?.stats || {};
  const archived = c?.status === "archived";
  const pagedVehicles = usePaged(c?.vehicles || [], { size: 5 });
  return (
    <Page state={state}>
      <View style={s.actions}><SmallButton label="‹ All categories" color={MUTED} outline onPress={onBack} testID="vc-back" /></View>
      {c ? <>
        <View style={s.card}>
          <View style={s.vcHead}>
            <VcThumb c={c} big />
            <View style={s.flex1}>
              <Text style={s.rowTitle}>{c.name}</Text>
              <Text style={s.rowSub}>{c.capacity} seats · {c.vehicleType} · code {c.key}</Text>
              <View style={{ flexDirection: "row", marginTop: 4 }}><Badge status={c.status} /></View>
            </View>
          </View>
          {c.description ? <Text style={s.note}>{c.description}</Text> : null}
          {!archived ? <View style={s.actions}>
            <SmallButton label={busy === "img" ? "Uploading..." : c.image ? "Change photo" : "Add photo"} color={BLUE} outline disabled={busy === "img"} onPress={changePhoto} />
            {c.image ? <SmallButton label="Remove photo" color={MUTED} outline disabled={busy === "img"} onPress={dropPhoto} /> : null}
          </View> : null}
          <View style={[s.kv, s.divider]}><Text style={s.kvLabel}>Prices</Text><Text style={s.kvValue}>{vcMoney(c.baseFare, c.currency)} + {vcMoney(c.pricePerKm, c.currency)}/km{c.pricePerMinute ? ` + ${vcMoney(c.pricePerMinute, c.currency)}/min` : ""}</Text></View>
          <View style={[s.kv, s.divider]}><Text style={s.kvLabel}>Minimum · 5 km trip</Text><Text style={s.kvValue}>{vcMoney(c.minimumFare, c.currency)} · {vcMoney(vcFare(c, 5, 15), c.currency)}</Text></View>
          <View style={[s.kv, s.divider]}><Text style={s.kvLabel}>Open to</Text><Text style={s.kvValue}>{(c.eligibleVehicleTypes || []).length ? c.eligibleVehicleTypes.join(", ") : "Registered vehicles only"}</Text></View>
          <View style={s.actions}>
            {!archived ? <SmallButton label="Edit" color={BLUE} outline onPress={() => onEdit(c)} /> : null}
            {["draft", "unpublished"].includes(c.status) ? <SmallButton label="Publish" onPress={async () => { await onStatus(c, "published"); state.reload(); }} /> : null}
            {c.status === "published" ? <SmallButton label="Unpublish" color={MUTED} outline onPress={async () => { await onStatus(c, "unpublished"); state.reload(); }} /> : null}
            {!archived ? <SmallButton label="Archive" color={MUTED} outline onPress={async () => { await onStatus(c, "archived"); state.reload(); }} /> : <SmallButton label="Restore" color={BLUE} outline onPress={async () => { await onStatus(c, "unpublished"); state.reload(); }} />}
            {!archived ? <SmallButton label="Delete" color={RED} outline onPress={() => onDelete(c)} /> : null}
          </View>
        </View>
        <Stats items={[
          { label: "Bookings (30 days)", value: count(st.bookings30), icon: "calendar-check-outline", color: BLUE },
          { label: "Completed", value: count(st.completed), icon: "check-circle-outline", color: GREEN },
          { label: "Revenue", value: rwf(st.revenue), icon: "cash-multiple", color: PURPLE },
          { label: "Avg. arrival", value: st.avgArrivalMin != null ? `${st.avgArrivalMin} min` : "—", icon: "clock-outline", color: AMBER },
        ]} />
        <Section title="Registered vehicles" right={`${st.availableNow || 0} available now`}>
          {!archived && !veh ? <View style={s.actions}><SmallButton label="+ Register vehicle" onPress={() => setVeh({ ...VEH_EMPTY })} testID="veh-add" /></View> : null}
          {veh ? (
            <View style={[s.card, { marginTop: 8 }]}>
              <Text style={s.rowTitle}>{veh._id ? `Edit ${veh.plateNumber}` : "Register a vehicle"}</Text>
              <View style={s.twoCol}>
                <View style={s.flex1}><Field label="Plate number *" value={veh.plateNumber} onChangeText={setV("plateNumber")} autoCapitalize="characters" placeholder="RAD 123 A" testID="veh-plate" /></View>
                <View style={s.flex1}><Field label={`Seats (min ${c.capacity})`} value={String(veh.capacity ?? "")} onChangeText={setV("capacity")} keyboardType="number-pad" placeholder={String(c.capacity)} /></View>
              </View>
              <View style={s.twoCol}>
                <View style={s.flex1}><Field label="Make" value={veh.make} onChangeText={setV("make")} placeholder="Toyota" /></View>
                <View style={s.flex1}><Field label="Model" value={veh.model} onChangeText={setV("model")} placeholder="Corolla" /></View>
              </View>
              <View style={s.twoCol}>
                <View style={s.flex1}><Field label="Colour" value={veh.color} onChangeText={setV("color")} placeholder="e.g. White" /></View>
                <View style={s.flex1}><Field label="Year" value={String(veh.year ?? "")} onChangeText={setV("year")} keyboardType="number-pad" placeholder="e.g. 2020" /></View>
              </View>
              <Text style={s.fieldLabel}>Driver</Text>
              <Chips value={veh.driver || ""} onChange={setV("driver")} options={[{ value: "", label: "No driver yet" }, ...drivers.map((d) => ({ value: d._id, label: `${d.name}${d.approved ? "" : " (pending)"}` }))]} testID="veh-driver" />
              <Text style={s.fieldLabel}>Status</Text>
              <Chips value={veh.status} onChange={setV("status")} options={["active", "inactive", "maintenance"].map((v) => ({ value: v, label: v }))} />
              <View style={s.actions}>
                <SmallButton label={busy === "veh" ? "Saving..." : "Save vehicle"} disabled={busy === "veh"} onPress={saveVehicle} testID="veh-save" />
                <SmallButton label="Cancel" color={MUTED} outline onPress={() => setVeh(null)} />
              </View>
            </View>
          ) : null}
          {(c.vehicles || []).length ? pagedVehicles.rows.map((v) => (
            <Row key={v._id} icon="car-info" color={v.driverOnline ? GREEN : MUTED} title={v.plateNumber} sub={[[v.make, v.model].filter(Boolean).join(" "), v.color, v.year, `${v.capacity || c.capacity} seats`].filter(Boolean).join(" · ")}
              meta={v.driverName ? `${v.driverName} · ${v.driverOnline ? (v.driverBusy ? "on a trip" : "online") : "offline"}` : "No driver assigned"} status={v.status}>
              {v.status !== "archived" && !archived ? <View style={s.actions}>
                <SmallButton label="Edit" color={BLUE} outline onPress={() => setVeh({ ...VEH_EMPTY, ...v, year: v.year || "", capacity: v.capacity || "", driver: v.driver || "" })} />
                <SmallButton label="Remove" color={RED} outline onPress={() => dropVehicle(v)} />
              </View> : null}
            </Row>
          )) : <Empty text="No vehicles registered in this category yet." />}
          <Pager paged={pagedVehicles} />
        </Section>
      </> : null}
    </Page>
  );
}

const s = StyleSheet.create({
  assignOption: { flexDirection: "row", gap: 10, alignItems: "flex-start", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#E2E8F0", marginBottom: 10 },
  assignOptionOn: { borderColor: GREEN, backgroundColor: "#E6F2F5" },
  assignHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 },
  assignActive: { marginLeft: "auto", fontSize: 11, fontWeight: "800", color: GREEN, backgroundColor: "#CCE3EA", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: "hidden" },
  soundGroup: { marginBottom: 12 },
  soundRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  soundChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 18, borderWidth: 1, borderColor: GREEN, backgroundColor: Colors.white },
  soundChipOn: { backgroundColor: GREEN },
  soundChipText: { fontSize: 13, fontWeight: "700", color: GREEN },
  soundChipTextOn: { color: Colors.white },
  vcHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  vcThumb: { width: 64, height: 48, borderRadius: 9, backgroundColor: "#E0F0F4", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  vcThumbSmall: { width: 46, height: 40, borderRadius: 8 },
  vcCard: { padding: 10 },
  vcTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  vcTitleText: { flexShrink: 1 },
  vcActions: { gap: 6, marginTop: 8 },
  vcThumbBig: { width: 112, height: 84, borderRadius: 12 },
  vcThumbImg: { width: "100%", height: "100%" },
  vcIconPick: { width: 40, height: 36, borderRadius: 9, borderWidth: 1, borderColor: "#D5E4E8", alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  vcWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  twoCol: { flexDirection: "row", gap: 8 },
  flex1: { flex: 1, minWidth: 0 },
  policyTitle: { fontSize: 18, fontWeight: "800", color: TEXT, marginBottom: 2 },
  policyBody: { height: 260, textAlignVertical: "top" },
  backRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  page: { flex: 1, backgroundColor: "#F5F6F7" },
  pageContent: { padding: 14, paddingBottom: 36, width: "100%", maxWidth: 900, alignSelf: "center" },
  intro: { fontSize: 12.5, color: MUTED, marginBottom: 10 },
  errorBox: { padding: 12, borderRadius: 9, backgroundColor: "#FFF0F0", marginBottom: 10 },
  errorText: { color: "#B42318", fontSize: 12 },
  retry: { color: GREEN, fontWeight: "800", marginTop: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
  cell: { paddingHorizontal: 4, paddingBottom: 8 },
  stat: { height: 64, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#003D50", borderRadius: 10, paddingHorizontal: 10 },
  statIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.12)" },
  statBody: { flex: 1, minWidth: 0 },
  statValue: { fontSize: 16, fontWeight: "900" },
  statLabel: { fontSize: 10.5, color: "#C9DCE2", lineHeight: 13 },
  tabBar: { paddingHorizontal: 16, paddingTop: 10, backgroundColor: "transparent" },
  section: { marginTop: 14 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, backgroundColor: "#E4E4E4", borderRadius: 6, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 8 },
  sectionTitle: { flex: 1, fontSize: 13, fontWeight: "800", color: "#4B575D", textTransform: "uppercase", letterSpacing: 0.4 },
  sectionRight: { fontSize: 12, color: MUTED },
  card: { backgroundColor: "#FFFFFF", borderRadius: 10, padding: 12, borderWidth: 1, borderColor: "#ECEEEF" },
  divider: { borderTopWidth: 1, borderTopColor: "#ECEEEF" },
  kv: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingVertical: 9 },
  kvLabel: { flex: 1, fontSize: 12.5, color: MUTED },
  kvValue: { fontSize: 13, fontWeight: "800", color: TEXT, flexShrink: 1, textAlign: "right" },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  note: { fontSize: 11.5, color: MUTED, marginTop: 8, lineHeight: 16 },
  row: { backgroundColor: "#FFFFFF", borderRadius: 10, padding: 11, borderWidth: 1, borderColor: "#ECEEEF", marginBottom: 8 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  rowIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 13.5, fontWeight: "800", color: TEXT, textTransform: "none" },
  rowSub: { fontSize: 12, color: MUTED, marginTop: 2 },
  rowMeta: { fontSize: 11, color: "#9AA5AB", marginTop: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 9, maxWidth: 120 },
  badgeText: { fontSize: 11, fontWeight: "800", textTransform: "capitalize" },
  empty: { alignItems: "center", padding: 22, gap: 6 },
  emptyText: { fontSize: 12.5, color: MUTED },
  chips: { gap: 8, paddingVertical: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 4, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: GREEN },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 12.5, fontWeight: "700", color: GREEN },
  chipTextOn: { color: "#FFFFFF" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  smallBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 4, minWidth: 90, alignItems: "center" },
  smallBtnCompact: { paddingHorizontal: 10, paddingVertical: 5, minWidth: 0, borderRadius: 8 },
  smallBtnTextCompact: { fontSize: 11.5 },
  smallBtnText: { fontSize: 12.5, fontWeight: "800" },
  addBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: GREEN, borderRadius: 10, paddingVertical: 11, marginBottom: 10 },
  addBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  field: { marginTop: 8 },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: TEXT, marginTop: 4 },
  input: { marginTop: 5, borderWidth: 1, borderColor: "#D5E4E8", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9, fontSize: 13.5, color: TEXT, backgroundColor: "#FFFFFF" },
  noteInput: { marginTop: 10, borderWidth: 1, borderColor: "#D5E4E8", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 8, fontSize: 13, color: TEXT },
  resolution: { fontSize: 12, color: GREEN, marginTop: 8 },
  perm: { paddingVertical: 9 },
  permRole: { fontSize: 13, fontWeight: "800", color: TEXT },
  permText: { fontSize: 12, color: MUTED, marginTop: 2 },
});
