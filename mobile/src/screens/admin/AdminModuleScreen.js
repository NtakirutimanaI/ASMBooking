// Admin sections opened from the drawer: Payments & Finance, Pricing & Promotions,
// Customer Support, Notifications, Reports & Analytics, Security & Permissions and
// System Settings. Every figure comes from the backend admin API (no sample data).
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
} from "../../services/api";
import { shareDocumentFile, shareLinkText } from "../../utils/documents";
import { PolicyText } from "../../components/policies/PolicyUI";

const GREEN = "#078743";
const TEXT = "#17212B";
const MUTED = "#78858D";
const BLUE = "#1976D2";
const AMBER = "#D68A00";
const RED = "#DC4444";
const PURPLE = "#7C3AED";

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
      {loading && !state.data ? <ActivityIndicator color={GREEN} style={{ marginTop: 30 }} /> : children}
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
          <View style={[s.statIcon, { backgroundColor: (it.color || GREEN) + "1A" }]}>
            <MaterialCommunityIcons name={it.icon} size={18} color={it.color || GREEN} />
          </View>
          <View style={s.statBody}>
            <Text style={[s.statValue, { color: it.color || GREEN, fontSize: valueSize(it.value) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{it.value}</Text>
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

const SmallButton = ({ label, onPress, color = GREEN, outline, disabled, testID }) => (
  <TouchableOpacity testID={testID} disabled={disabled} onPress={onPress} style={[s.smallBtn, outline ? { borderColor: color, borderWidth: 1 } : { backgroundColor: color }, disabled && { opacity: 0.5 }]}>
    <Text style={[s.smallBtnText, { color: outline ? color : "#FFFFFF" }]}>{label}</Text>
  </TouchableOpacity>
);

const Field = ({ label, ...props }) => (
  <View style={s.field}>
    <Text style={s.fieldLabel}>{label}</Text>
    <TextInput placeholderTextColor="#9AA5AB" style={[s.input, props.multiline && { height: 90, textAlignVertical: "top" }]} {...props} />
  </View>
);

const ShowMore = ({ total, shown, onPress }) => (total > shown ? (
  <TouchableOpacity style={s.more} onPress={onPress}><Text style={s.moreText}>Show more ({total - shown})</Text></TouchableOpacity>
) : null);

// ---------- Payments & Finance ----------
const loadFinance = async () => {
  const [stats, rides, withdrawals] = await Promise.all([getAdminStats(), getAdminRides(), getAdminWithdrawals()]);
  return { stats: stats.data || {}, rides: rides.data || [], withdrawals: withdrawals.data || [] };
};

export function AdminFinanceScreen() {
  const state = useAdminData(loadFinance);
  const [busy, setBusy] = useState("");
  const [tab, setTab] = useState("withdrawals");
  const [limit, setLimit] = useState(15);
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
  return (
    <Page state={state} intro="Payments received, platform commission and driver payouts.">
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
      <Chips value={tab} onChange={(v) => { setTab(v); setLimit(15); }} options={[
        { value: "withdrawals", label: `Withdrawals (${pendingCount} pending)` },
        { value: "payments", label: `Ride payments (${payments.length})` },
      ]} />
      {tab === "withdrawals" ? (
        withdrawals.length ? (
          <>
            {withdrawals.slice(0, limit).map((w) => (
              <Row key={idOf(w)} icon="bank-transfer-out" title={`${rwf(w.amount)} · ${nameOf(w.driver) || w.driverName || "Driver"}`} sub={[methodLabel(w.method), w.account].filter(Boolean).join(" · ")} meta={when(w.createdAt)} status={w.status}>
                {w.status === "pending" ? (
                  <View style={s.actions}>
                    <SmallButton label="Approve" disabled={busy === idOf(w)} onPress={() => decide(w, "approved")} />
                    <SmallButton label="Reject" color={RED} outline disabled={busy === idOf(w)} onPress={() => decide(w, "rejected")} />
                  </View>
                ) : null}
              </Row>
            ))}
            <ShowMore total={withdrawals.length} shown={limit} onPress={() => setLimit((l) => l + 15)} />
          </>
        ) : <Empty text="No withdrawal requests yet." />
      ) : payments.length ? (
        <>
          {payments.slice(0, limit).map((r) => (
            <Row key={idOf(r)} icon="receipt" color={BLUE} title={`${rwf(r.amountPaid ?? r.fare)} · ${methodLabel(r.paymentMethod)}`} sub={[nameOf(r.passenger), nameOf(r.driver)].filter(Boolean).join(" → ")} meta={when(r.paidAt || r.updatedAt || r.createdAt)} status={r.paymentStatus} />
          ))}
          <ShowMore total={payments.length} shown={limit} onPress={() => setLimit((l) => l + 15)} />
        </>
      ) : <Empty text="No ride payments yet." />}
    </Page>
  );
}

// ---------- Pricing & Promotions ----------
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

export function AdminPromotionsScreen() {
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
  return (
    <Page state={state} intro="Discount vouchers passengers can use, and the stored fare table.">
      <Stats items={[
        { label: "Vouchers", value: count(promos.length), icon: "ticket-percent-outline" },
        { label: "Active", value: count(activeCount), icon: "check-circle-outline", color: BLUE },
        { label: "Times used", value: count(totalUses), icon: "account-check-outline", color: PURPLE },
        { label: "Commission", value: pricing ? `${Math.round(Number(pricing.commissionRate || 0) * 100)}%` : "-", icon: "percent-outline", color: AMBER },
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
        {promos.length ? promos.map((p) => (
          <Row key={idOf(p) || p.code} icon="ticket-percent-outline" title={`${p.code} · ${promoText(p)}`} sub={p.title || p.campaign || ""}
            meta={[`Used ${count(p.uses)}${p.maxUses ? ` / ${count(p.maxUses)}` : ""}`, p.expiresAt ? `Valid until ${new Date(p.expiresAt).toLocaleDateString()}` : "No expiry date"].join(" · ")}
            status={promoStatus(p)} />
        )) : <Empty text="No vouchers yet." />}
      </Section>
      {pricing?.categories?.length ? (
        <Section title="Stored fare table">
          <View style={s.card}>
            {pricing.categories.map((c, i) => (
              <View key={c.category} style={[s.kv, i > 0 && s.divider]}>
                <Text style={[s.kvLabel, { textTransform: "capitalize" }]}>{c.category}</Text>
                <Text style={s.kvValue} numberOfLines={1}>{rwf(c.baseFare)} + {rwf(c.pricePerKm)}/km</Text>
              </View>
            ))}
            <Text style={s.note}>Minimum fare and extra fees are stored per category. Booking fares are still worked out by the app's own fare rules.</Text>
          </View>
        </Section>
      ) : null}
    </Page>
  );
}

// ---------- Customer Support ----------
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
  return (
    <Page state={state} intro="Complaints, lost items and payment disputes from passengers and drivers.">
      <Stats items={[
        { label: "Open", value: count(by("open")), icon: "message-alert-outline", color: BLUE },
        { label: "Investigating", value: count(by("investigating")), icon: "magnify", color: AMBER },
        { label: "Escalated", value: count(by("escalated")), icon: "alert-outline", color: RED },
        { label: "Resolved", value: count(by("resolved")), icon: "check-circle-outline" },
      ]} />
      <Chips value={filter} onChange={setFilter} options={SUPPORT_FILTERS.map((f) => ({ value: f, label: f === "all" ? `All (${list.length})` : f.charAt(0).toUpperCase() + f.slice(1) }))} />
      {shown.length ? shown.map((c) => (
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
          {sent.map((n) => <Row key={n.id} icon="bell-check-outline" title={n.title} sub={`${n.audience} · ${n.recipients} account(s)`} meta={when(n.at)} />)}
        </Section>
      ) : null}
    </Page>
  );
}

// ---------- Reports & Analytics ----------
const loadReports = async () => {
  const [stats, rides] = await Promise.all([getAdminStats(), getAdminRides()]);
  return { stats: stats.data || {}, rides: rides.data || [] };
};

export function AdminReportsScreen() {
  const state = useAdminData(loadReports);
  const { stats = {}, rides = [] } = state.data || {};
  const total = stats.totalBookings || 0;
  const pct = (n) => (total ? `${Math.round((n / total) * 100)}%` : "0%");
  const statusRows = useMemo(() => {
    const m = {};
    rides.forEach((r) => { m[r.status] = (m[r.status] || 0) + 1; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [rides]);
  const categoryRows = useMemo(() => {
    const m = {};
    rides.forEach((r) => { const k = r.vehicleType || r.category || "car"; m[k] = (m[k] || 0) + 1; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [rides]);
  const months = (stats.monthlyRevenue || []).slice(-12).reverse();
  const maxMonth = Math.max(...months.map((m) => m.revenue || 0), 1);
  const avgFare = stats.completedRides ? Math.round((stats.totalRevenue || 0) / stats.completedRides) : 0;

  return (
    <Page state={state} intro="Bookings, revenue and usage worked out from the live data.">
      <Stats items={[
        { label: "Total Bookings", value: count(total), icon: "calendar-check-outline", color: BLUE },
        { label: "Completion rate", value: pct(stats.completedRides || 0), icon: "flag-checkered" },
        { label: "Cancellation rate", value: pct(stats.cancelledRides || 0), icon: "close-circle-outline", color: RED },
        { label: "Average fare", value: rwf(avgFare), icon: "cash", color: PURPLE },
        { label: "Passengers", value: count(stats.totalPassengers), icon: "account-group-outline" },
        { label: "Drivers", value: count(stats.totalDrivers), icon: "card-account-details-outline", color: BLUE },
      ]} />
      <Section title="Revenue by month">
        <View style={s.card}>
          {months.length ? months.map((m, i) => (
            <View key={m.label} style={[s.barRow, i > 0 && s.divider]}>
              <Text style={s.barLabel}>{m.label}</Text>
              <View style={s.barTrack}><View style={[s.barFill, { width: `${Math.max(((m.revenue || 0) / maxMonth) * 100, 2)}%` }]} /></View>
              <Text style={s.barValue} numberOfLines={1}>{rwf(m.revenue)}</Text>
            </View>
          )) : <Text style={s.note}>No completed rides with revenue yet.</Text>}
        </View>
      </Section>
      <Section title="Rides by status">
        <View style={s.card}>
          {statusRows.length ? statusRows.map(([st, n], i) => (
            <View key={st} style={[s.kv, i > 0 && s.divider]}>
              <Badge status={st} />
              <Text style={s.kvValue}>{count(n)}</Text>
            </View>
          )) : <Text style={s.note}>No rides yet.</Text>}
        </View>
      </Section>
      {categoryRows.length ? (
        <Section title="Rides by vehicle type">
          <View style={s.card}>
            {categoryRows.map(([k, n], i) => (
              <View key={k} style={[s.kv, i > 0 && s.divider]}>
                <Text style={[s.kvLabel, { textTransform: "capitalize" }]}>{k}</Text>
                <Text style={s.kvValue}>{count(n)}</Text>
              </View>
            ))}
          </View>
        </Section>
      ) : null}
    </Page>
  );
}

// ---------- Security & Permissions ----------
const loadSecurity = async () => {
  const [users, logs] = await Promise.all([getAdminUsers(), getAdminAuditLogs().catch(() => ({ data: [] }))]);
  return { users: users.data || [], logs: logs.data || [] };
};

export function AdminSecurityScreen() {
  const state = useAdminData(loadSecurity);
  const [limit, setLimit] = useState(20);
  const { users = [], logs = [] } = state.data || {};
  const admins = users.filter((u) => u.role === "admin");
  const roleCount = (r) => users.filter((u) => u.role === r).length;
  const events = useMemo(() => logs.flatMap((r) => {
    const history = Array.isArray(r.statusHistory) && r.statusHistory.length ? r.statusHistory : [{ status: r.status, by: r.by, at: r.at || r.updatedAt || r.createdAt }];
    return history.map((h, i) => ({ key: `${idOf(r)}-${i}`, ride: idOf(r).slice(-6), status: h.status, by: h.by || "system", at: h.at, note: h.note }));
  }).sort((a, b) => new Date(b.at) - new Date(a.at)), [logs]);

  return (
    <Page state={state} intro="Who can do what, and a log of recent ride status changes.">
      <Stats items={[
        { label: "Admins", value: count(admins.length), icon: "shield-account-outline", color: RED },
        { label: "Drivers", value: count(roleCount("driver")), icon: "card-account-details-outline", color: BLUE },
        { label: "Passengers", value: count(roleCount("passenger")), icon: "account-group-outline" },
        { label: "Unverified drivers", value: count(users.filter((u) => u.role === "driver" && !u.isVerified).length), icon: "account-alert-outline", color: AMBER },
      ]} />
      <Section title="Administrator accounts">
        {admins.length ? admins.map((a) => <Row key={idOf(a)} icon="shield-account-outline" color={RED} title={a.name || "Admin"} sub={[a.email, a.phone].filter(Boolean).join(" · ")} meta={a.createdAt ? `Since ${new Date(a.createdAt).toLocaleDateString()}` : ""} />) : <Empty text="No admin accounts found." />}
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
            {events.slice(0, limit).map((e) => <Row key={e.key} icon="history" color={MUTED} title={`Ride …${e.ride}`} sub={[`by ${e.by}`, e.note].filter(Boolean).join(" · ")} meta={when(e.at)} status={e.status} />)}
            <ShowMore total={events.length} shown={limit} onPress={() => setLimit((l) => l + 20)} />
          </>
        ) : <Empty text="No activity yet." />}
      </Section>
    </Page>
  );
}

// ---------- System Settings ----------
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

      <Chips value={type} onChange={setType} options={POLICY_TYPES} />
      <Section title={POLICY_TYPES.find((t) => t.value === type)?.label} right={`${ofType.length} version${ofType.length === 1 ? "" : "s"}`}>
        {ofType.length ? ofType.map((p) => (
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
                <SmallButton label="New version from this" outline disabled={!!busy}
                  onPress={() => run(`dup-${p._id}`, async () => { const r = await duplicateAdminPolicy(p._id); edit(r.data); })} />
              )}
            </View>
          </Row>
        )) : <Empty text="Nothing written yet. Tap New draft to start." />}
      </Section>
    </Page>
  );
}

// ---------- Billing & Reports ----------
const loadBilling = async () => {
  const [options, rides] = await Promise.all([getDocumentOptions(), getAdminRides()]);
  return { options: options.data, completed: (rides.data || []).filter((r) => r.status === "completed") };
};
const BILL_TABS = [{ value: "reports", label: "Reports" }, { value: "bills", label: "Bills" }, { value: "archive", label: "Archive" }];
const DOC_STATUS = { issued: "issued", void: "void", superseded: "superseded" };
const shortRef = (id) => String(id || "").slice(-8).toUpperCase();
const isDay = (v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v.trim());

export function AdminBillingScreen() {
  const state = useAdminData(loadBilling);
  const [tab, setTab] = useState("reports");
  const { options, completed = [] } = state.data || {};
  return (
    <Page state={state} intro="Trip bills and PDF or Excel reports from live records. Every document is numbered and kept in the archive.">
      <Chips value={tab} onChange={setTab} options={BILL_TABS} testID="billing-tab" />
      {options && tab === "reports" ? <ReportsPanel options={options} /> : null}
      {options && tab === "bills" ? <BillsPanel rides={completed} /> : null}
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
const DocActions = ({ d, onVoid }) => (
  <View style={s.actions}>
    <SmallButton label="Share / save file" onPress={() => shareFile(d)} testID="doc-share-file" />
    {d.status === "issued" ? <SmallButton label="Send link (24 h)" color={BLUE} outline onPress={() => shareLink(d)} /> : null}
    {onVoid && d.kind === "invoice" && d.status === "issued" ? <SmallButton label="Void" color={RED} outline onPress={() => onVoid(d)} /> : null}
  </View>
);

function ReportsPanel({ options }) {
  const [category, setCategory] = useState("summary");
  const [f, setF] = useState({ from: "", to: "", driver: "", passenger: "", booking: "", location: "", paymentStatus: "", status: "", category: "" });
  const [preview, setPreview] = useState(null);
  const [made, setMade] = useState(null);
  const [busy, setBusy] = useState("");
  const set = (k) => (v) => { setF((x) => ({ ...x, [k]: v })); setPreview(null); };
  const filters = () => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v).trim()]).filter(([, v]) => v));
  const run = async (kind) => {
    if (!isDay(f.from) || !isDay(f.to)) { Alert.alert("Check the dates", "Use the format YYYY-MM-DD, or leave the date empty."); return; }
    setBusy(kind);
    try {
      if (kind === "preview") setPreview((await previewReport(category, filters())).data);
      else { const d = (await generateReport(category, filters(), kind)).data; setMade(d); }
    } catch (e) { Alert.alert("Could not build the report", e.message || "Please try again."); }
    finally { setBusy(""); }
  };
  const cat = options.categories.find((c) => c.value === category);
  return (
    <>
      <Section title="Report">
        <Chips value={category} onChange={(v) => { setCategory(v); setPreview(null); }} options={options.categories.map((c) => ({ value: c.value, label: c.label }))} testID="report-cat" />
        <Text style={s.note}>{cat?.description}</Text>
      </Section>
      <Section title="Filters">
        <View style={s.card}>
          <View style={s.twoCol}>
            <View style={s.flex1}><Field label="From (YYYY-MM-DD)" value={f.from} onChangeText={set("from")} placeholder="2026-12-01" autoCapitalize="none" /></View>
            <View style={s.flex1}><Field label="To (YYYY-MM-DD)" value={f.to} onChangeText={set("to")} placeholder="2026-12-31" autoCapitalize="none" /></View>
          </View>
          <Text style={s.fieldLabel}>Driver</Text>
          <Chips value={f.driver} onChange={set("driver")} options={[{ value: "", label: "All drivers" }, ...options.drivers.map((d) => ({ value: d._id, label: d.name }))]} />
          <Text style={s.fieldLabel}>Passenger</Text>
          <Chips value={f.passenger} onChange={set("passenger")} options={[{ value: "", label: "All passengers" }, ...options.passengers.slice(0, 100).map((d) => ({ value: d._id, label: d.name }))]} />
          <Text style={s.fieldLabel}>Payment status</Text>
          <Chips value={f.paymentStatus} onChange={set("paymentStatus")} options={[{ value: "", label: "Any" }, ...["paid", "pending", "failed"].map((v) => ({ value: v, label: v }))]} />
          {(options.vehicleCategories || []).length ? <>
            <Text style={s.fieldLabel}>Vehicle category</Text>
            <Chips value={f.category} onChange={set("category")} options={[{ value: "", label: "All" }, ...options.vehicleCategories.map((c) => ({ value: c.value, label: c.label })), { value: "none", label: "Not recorded" }]} testID="report-vcat" />
          </> : null}
          <Text style={s.fieldLabel}>Trip status</Text>
          <Chips value={f.status} onChange={set("status")} options={[{ value: "", label: "Any" }, ...["completed", "cancelled", "assigned", "in_progress"].map((v) => ({ value: v, label: v.replace(/_/g, " ") }))]} />
          <Field label="Booking ID" value={f.booking} onChangeText={set("booking")} placeholder="e.g. 8-OX8UV2" autoCapitalize="characters" />
          <Field label="Location" value={f.location} onChangeText={set("location")} placeholder="Pickup or destination" />
          <View style={s.actions}>
            <SmallButton label={busy === "preview" ? "Loading..." : "Preview"} color={BLUE} outline disabled={!!busy} onPress={() => run("preview")} testID="report-preview" />
            <SmallButton label={busy === "pdf" ? "Generating..." : "PDF"} disabled={!!busy} onPress={() => run("pdf")} testID="report-pdf" />
            <SmallButton label={busy === "xlsx" ? "Generating..." : "Excel"} disabled={!!busy} onPress={() => run("xlsx")} testID="report-xlsx" />
          </View>
        </View>
      </Section>
      {made ? (
        <Section title="Generated">
          <Row icon={made.format === "pdf" ? "file-pdf-box" : "file-excel-box"} color={made.format === "pdf" ? RED : GREEN} title={`${made.number} · ${made.title}`} sub={made.summary?.filterText} meta={`${made.format === "pdf" ? "PDF" : "Excel"} · ${count(made.rowCount)} ${made.rowCount === 1 ? "row" : "rows"} · saved in the archive`} status="issued">
            <DocActions d={made} />
          </Row>
        </Section>
      ) : null}
      {preview ? (
        <Section title={`${preview.title} — preview`} right={`${count(preview.totalRows)} ${preview.totalRows === 1 ? "row" : "rows"}`}>
          <Stats items={preview.summary.slice(0, 6).map((x, i) => ({ label: x.label, value: typeof x.value === "number" ? count(x.value) : x.value, icon: ["chart-box-outline", "check-circle-outline", "cash-multiple", "percent-outline", "wallet-outline", "account-cash-outline"][i] || "chart-box-outline", color: [GREEN, BLUE, PURPLE, AMBER, GREEN, BLUE][i] }))} />
          {preview.rows.length ? preview.rows.slice(0, 15).map((r, i) => {
            const [first, ...rest] = preview.columns;
            return <Row key={i} title={String(r[first.key] ?? "")} sub={rest.slice(0, 4).map((c) => r[c.key]).filter((v) => v !== null && v !== undefined && v !== "").map((v) => (typeof v === "number" ? count(v) : String(v).length > 22 && /T\d\d:/.test(String(v)) ? when(v) : String(v))).join(" · ")} />;
          }) : <Empty text="No records match these filters." />}
          {preview.totalRows > 15 ? <Text style={s.note}>Showing 15 of {count(preview.totalRows)} rows. The PDF or Excel file includes all of them.</Text> : null}
        </Section>
      ) : null}
    </>
  );
}

function BillsPanel({ rides }) {
  const [q, setQ] = useState("");
  const [ride, setRide] = useState(null);
  const [recipient, setRecipient] = useState("passenger");
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState(null);
  const [shown, setShown] = useState(10);
  const list = rides.filter((r) => { const t = q.trim().toLowerCase(); return !t || [shortRef(r._id), r.passenger?.name, r.driver?.name, r.pickup?.address, r.dropoff?.address].some((v) => String(v || "").toLowerCase().includes(t)); });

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
            <SmallButton label="Back" color={MUTED} outline onPress={() => { setRide(null); setMade(null); }} />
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
  return (
    <Section title="Choose a completed trip" right={`${count(list.length)} trips`}>
      <Field label="Search" value={q} onChangeText={(v) => { setQ(v); setShown(10); }} placeholder="Booking ID, passenger, driver or place" />
      {list.length ? list.slice(0, shown).map((r) => (
        <TouchableOpacity key={idOf(r)} onPress={() => setRide(r)} testID="bill-ride">
          <Row icon="receipt" title={`#${shortRef(r._id)} · ${nameOf(r.passenger) || "Passenger"}`} sub={`${r.pickup?.address || ""} → ${r.dropoff?.address || ""}`} meta={`${rwf(r.fare)} · ${when(r.rideEndTime || r.updatedAt || r.createdAt)}`} />
        </TouchableOpacity>
      )) : <Empty text="No completed trips match." />}
      <ShowMore total={list.length} shown={shown} onPress={() => setShown((n) => n + 10)} />
    </Section>
  );
}

function ArchivePanel() {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [docs, setDocs] = useState(null);
  const [total, setTotal] = useState(0);
  const [voiding, setVoiding] = useState(null);
  const [reason, setReason] = useState("");
  const load = useCallback(async () => {
    try { const r = await getDocuments({ q, kind, limit: 30 }); setDocs(r.data || []); setTotal(r.meta?.total || 0); }
    catch (e) { setDocs([]); Alert.alert("Could not load the archive", e.message || "Please try again."); }
  }, [q, kind]);
  React.useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [load]);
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
      {docs === null ? <ActivityIndicator color={GREEN} style={{ marginTop: 20 }} /> : docs.length ? docs.map((d) => (
        <Row key={idOf(d)} icon={d.format === "pdf" ? "file-pdf-box" : "file-excel-box"} color={d.format === "pdf" ? RED : GREEN} title={`${d.number} · ${d.title}`}
          sub={d.kind === "invoice" ? `${d.recipientName || ""} · ${rwf(d.total)}` : d.summary?.filterText}
          meta={`${when(d.createdAt)} · ${d.createdByName || ""}`} status={DOC_STATUS[d.status] || d.status}>
          <DocActions d={d} onVoid={setVoiding} />
        </Row>
      )) : <Empty text="No documents match." />}
    </Section>
  );
}


// ---------- Vehicle Categories ----------
const VC_FILTERS = [
  { value: "", label: "Active" }, { value: "published", label: "Published" }, { value: "draft", label: "Drafts" },
  { value: "unpublished", label: "Unpublished" }, { value: "archived", label: "Archived" },
];
const VC_ICONS = ["car", "car-sports", "car-estate", "car-electric", "leaf", "van-passenger", "bus", "bus-double-decker", "motorbike", "human-female", "camera", "taxi"];
const VC_EMPTY = { name: "", description: "", vehicleType: "car", icon: "car", capacity: "4", currency: "RWF", baseFare: "", pricePerKm: "", pricePerMinute: "0", minimumFare: "0", averageSpeedKmh: "25", displayOrder: "", eligibleVehicleTypes: [], isAvailable: true };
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

const VcThumb = ({ c, big }) => (
  <View style={[s.vcThumb, big && s.vcThumbBig]}>
    {c.image ? <Image source={{ uri: c.image }} style={s.vcThumbImg} resizeMode="cover" /> : <MaterialCommunityIcons name={c.icon || "car"} size={big ? 46 : 30} color={GREEN} />}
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
        {shown.length ? shown.map((c) => (
          <View key={c._id} style={s.card} testID={`vc-row-${c.key}`}>
            <TouchableOpacity style={s.vcHead} onPress={() => setOpenId(c._id)} accessibilityRole="button" accessibilityLabel={`Open ${c.name}`}>
              <VcThumb c={c} />
              <View style={s.flex1}>
                <Text style={s.rowTitle} numberOfLines={1}>{c.name}</Text>
                <Text style={s.rowSub} numberOfLines={1}>{c.capacity} seats · from {vcMoney(Math.max(c.baseFare, c.minimumFare || 0), c.currency)} · {vcMoney(c.pricePerKm, c.currency)}/km</Text>
                <Text style={s.rowMeta} numberOfLines={1}>{c.stats?.activeVehicles || 0} vehicles · {c.stats?.availableNow || 0} available · {c.stats?.bookings || 0} bookings · ETA {c.stats?.avgArrivalMin != null ? `~${c.stats.avgArrivalMin} min` : "live"}</Text>
              </View>
              <Badge status={c.status} />
            </TouchableOpacity>
            <View style={s.actions}>
              {c.status !== "archived" ? <SmallButton label="Edit" color={BLUE} outline onPress={() => setForm(c)} /> : null}
              {["draft", "unpublished"].includes(c.status) ? <SmallButton label="Publish" disabled={busy === `st-${c._id}`} onPress={() => changeStatus(c, "published")} testID={`vc-publish-${c.key}`} /> : null}
              {c.status === "published" ? <SmallButton label="Unpublish" color={MUTED} outline disabled={busy === `st-${c._id}`} onPress={() => changeStatus(c, "unpublished")} /> : null}
              {c.status === "archived" ? <SmallButton label="Restore" color={BLUE} outline onPress={() => changeStatus(c, "unpublished")} /> : null}
              <SmallButton label="Vehicles" color={GREEN} outline onPress={() => setOpenId(c._id)} />
              {c.status !== "archived" ? <SmallButton label="Delete" color={RED} outline onPress={() => askDelete(c)} /> : null}
            </View>
          </View>
        )) : <Empty text={q ? "No category matches your search." : "No categories here yet."} />}
      </Section>
    </Page>
  );
}

function VehicleCategoryForm({ initial, options, onCancel, onSaved }) {
  const [f, setF] = useState(() => ({ ...VC_EMPTY, ...initial, capacity: String(initial.capacity ?? ""), baseFare: String(initial.baseFare ?? ""), pricePerKm: String(initial.pricePerKm ?? ""), pricePerMinute: String(initial.pricePerMinute ?? 0), minimumFare: String(initial.minimumFare ?? 0), averageSpeedKmh: String(initial.averageSpeedKmh ?? 25), displayOrder: initial.displayOrder != null ? String(initial.displayOrder) : "", eligibleVehicleTypes: initial.eligibleVehicleTypes || [] }));
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const nums = { capacity: Number(f.capacity), baseFare: Number(f.baseFare), pricePerKm: Number(f.pricePerKm), pricePerMinute: Number(f.pricePerMinute || 0), minimumFare: Number(f.minimumFare || 0), averageSpeedKmh: Number(f.averageSpeedKmh || 25) };
  const save = async (publish) => {
    if (f.name.trim().length < 2) return setError("Enter a category name (at least 2 characters).");
    if (!Number.isInteger(nums.capacity) || nums.capacity < 1 || nums.capacity > 60) return setError("Passenger capacity must be a whole number from 1 to 60.");
    if (f.baseFare === "" || f.pricePerKm === "" || [nums.baseFare, nums.pricePerKm, nums.pricePerMinute, nums.minimumFare].some((n) => !(n >= 0))) return setError("Enter the base fare and fare per km (numbers, not negative).");
    if (!(nums.averageSpeedKmh >= 5 && nums.averageSpeedKmh <= 120)) return setError("Average speed must be between 5 and 120 km/h.");
    setBusy(true); setError("");
    const body = { name: f.name.trim(), description: f.description, vehicleType: f.vehicleType, icon: f.icon, currency: f.currency, eligibleVehicleTypes: f.eligibleVehicleTypes, isAvailable: !!f.isAvailable, ...nums, ...(f.displayOrder !== "" ? { displayOrder: Number(f.displayOrder) } : {}) };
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
        <Field label="Description" value={f.description} onChangeText={set("description")} maxLength={300} multiline />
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
            <View style={s.flex1}><Field label="Seats *" value={f.capacity} onChangeText={set("capacity")} keyboardType="number-pad" testID="vc-capacity" /></View>
            <View style={s.flex1}><Field label="Display order" value={f.displayOrder} onChangeText={set("displayOrder")} keyboardType="number-pad" placeholder="last" /></View>
          </View>
          <View style={s.twoCol}>
            <View style={s.flex1}><Field label="Base fare *" value={f.baseFare} onChangeText={set("baseFare")} keyboardType="numeric" testID="vc-base" /></View>
            <View style={s.flex1}><Field label="Per km *" value={f.pricePerKm} onChangeText={set("pricePerKm")} keyboardType="numeric" testID="vc-perkm" /></View>
          </View>
          <View style={s.twoCol}>
            <View style={s.flex1}><Field label="Per minute" value={f.pricePerMinute} onChangeText={set("pricePerMinute")} keyboardType="numeric" /></View>
            <View style={s.flex1}><Field label="Minimum fare" value={f.minimumFare} onChangeText={set("minimumFare")} keyboardType="numeric" /></View>
          </View>
          <Field label="Average speed (km/h), for arrival times" value={f.averageSpeedKmh} onChangeText={set("averageSpeedKmh")} keyboardType="numeric" />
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
                <View style={s.flex1}><Field label="Colour" value={veh.color} onChangeText={setV("color")} /></View>
                <View style={s.flex1}><Field label="Year" value={String(veh.year ?? "")} onChangeText={setV("year")} keyboardType="number-pad" /></View>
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
          {(c.vehicles || []).length ? c.vehicles.map((v) => (
            <Row key={v._id} icon="car-info" color={v.driverOnline ? GREEN : MUTED} title={v.plateNumber} sub={[[v.make, v.model].filter(Boolean).join(" "), v.color, v.year, `${v.capacity || c.capacity} seats`].filter(Boolean).join(" · ")}
              meta={v.driverName ? `${v.driverName} · ${v.driverOnline ? (v.driverBusy ? "on a trip" : "online") : "offline"}` : "No driver assigned"} status={v.status}>
              {v.status !== "archived" && !archived ? <View style={s.actions}>
                <SmallButton label="Edit" color={BLUE} outline onPress={() => setVeh({ ...VEH_EMPTY, ...v, year: v.year || "", capacity: v.capacity || "", driver: v.driver || "" })} />
                <SmallButton label="Remove" color={RED} outline onPress={() => dropVehicle(v)} />
              </View> : null}
            </Row>
          )) : <Empty text="No vehicles registered in this category yet." />}
        </Section>
      </> : null}
    </Page>
  );
}

const s = StyleSheet.create({
  vcHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  vcThumb: { width: 64, height: 48, borderRadius: 9, backgroundColor: "#ECF6F0", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  vcThumbBig: { width: 112, height: 84, borderRadius: 12 },
  vcThumbImg: { width: "100%", height: "100%" },
  vcIconPick: { width: 40, height: 36, borderRadius: 9, borderWidth: 1, borderColor: "#DDE5E0", alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  vcWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  twoCol: { flexDirection: "row", gap: 8 },
  flex1: { flex: 1, minWidth: 0 },
  policyTitle: { fontSize: 18, fontWeight: "800", color: TEXT, marginBottom: 2 },
  policyBody: { height: 260, textAlignVertical: "top" },
  backRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  page: { flex: 1, backgroundColor: "#F5F7F6" },
  pageContent: { padding: 14, paddingBottom: 36, width: "100%", maxWidth: 900, alignSelf: "center" },
  intro: { fontSize: 12.5, color: MUTED, marginBottom: 10 },
  errorBox: { padding: 12, borderRadius: 9, backgroundColor: "#FFF0F0", marginBottom: 10 },
  errorText: { color: "#B42318", fontSize: 12 },
  retry: { color: GREEN, fontWeight: "800", marginTop: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
  cell: { paddingHorizontal: 4, paddingBottom: 8 },
  stat: { height: 64, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#FFFFFF", borderRadius: 12, paddingHorizontal: 8, borderWidth: 1, borderColor: "#E9EEEB" },
  statIcon: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  statBody: { flex: 1, minWidth: 0 },
  statValue: { fontSize: 16, fontWeight: "900" },
  statLabel: { fontSize: 10.5, color: MUTED, lineHeight: 13 },
  section: { marginTop: 14 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  sectionTitle: { flex: 1, fontSize: 15, fontWeight: "800", color: TEXT },
  sectionRight: { fontSize: 12, color: MUTED },
  card: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#E9EEEB" },
  divider: { borderTopWidth: 1, borderTopColor: "#EDF0EE" },
  kv: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingVertical: 9 },
  kvLabel: { flex: 1, fontSize: 12.5, color: MUTED },
  kvValue: { fontSize: 13, fontWeight: "800", color: TEXT, flexShrink: 1, textAlign: "right" },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  note: { fontSize: 11.5, color: MUTED, marginTop: 8, lineHeight: 16 },
  row: { backgroundColor: "#FFFFFF", borderRadius: 12, padding: 11, borderWidth: 1, borderColor: "#E9EEEB", marginBottom: 8 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  rowIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 13.5, fontWeight: "800", color: TEXT, textTransform: "none" },
  rowSub: { fontSize: 12, color: MUTED, marginTop: 2 },
  rowMeta: { fontSize: 11, color: "#9AA5AB", marginTop: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, maxWidth: 110 },
  badgeText: { fontSize: 10.5, fontWeight: "800", textTransform: "capitalize" },
  empty: { alignItems: "center", padding: 22, gap: 6 },
  emptyText: { fontSize: 12.5, color: MUTED },
  chips: { gap: 8, paddingVertical: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DDE5E0" },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 12, fontWeight: "700", color: TEXT },
  chipTextOn: { color: "#FFFFFF" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  smallBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 9, minWidth: 90, alignItems: "center" },
  smallBtnText: { fontSize: 12.5, fontWeight: "800" },
  addBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: GREEN, borderRadius: 10, paddingVertical: 11, marginBottom: 10 },
  addBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  field: { marginTop: 8 },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: TEXT, marginTop: 4 },
  input: { marginTop: 5, borderWidth: 1, borderColor: "#DDE5E0", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9, fontSize: 13.5, color: TEXT, backgroundColor: "#FFFFFF" },
  noteInput: { marginTop: 10, borderWidth: 1, borderColor: "#DDE5E0", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 8, fontSize: 13, color: TEXT },
  resolution: { fontSize: 12, color: GREEN, marginTop: 8 },
  more: { alignItems: "center", paddingVertical: 10 },
  moreText: { color: GREEN, fontWeight: "800", fontSize: 12.5 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  barLabel: { width: 62, fontSize: 11.5, color: MUTED },
  barTrack: { flex: 1, height: 10, backgroundColor: "#F1F5F3", borderRadius: 5, overflow: "hidden" },
  barFill: { height: 10, backgroundColor: Colors.primary, borderRadius: 5 },
  barValue: { width: 96, fontSize: 11.5, fontWeight: "700", color: TEXT, textAlign: "right" },
  perm: { paddingVertical: 9 },
  permRole: { fontSize: 13, fontWeight: "800", color: TEXT },
  permText: { fontSize: 12, color: MUTED, marginTop: 2 },
});
