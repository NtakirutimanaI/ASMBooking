// Admin driver management: register drivers, edit their records and documents, verify them and
// manage their account status. Uses the same server records as the web portal.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl, ActivityIndicator, TextInput, Alert, ScrollView,
  Modal, Image, Linking, KeyboardAvoidingView, Platform,
} from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { SummaryBand } from "../../components/ui/Kit";
import * as ImagePicker from "expo-image-picker";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors, spacing, radius } from "../../theme/colors";
import {
  getAdminDrivers, getAdminDriver, getAdminDriverOptions, createAdminDriver, updateAdminDriver, uploadAdminDriverDocument, reviewAdminDriverDocument,
  submitAdminDriver, reviewAdminDriver, setAdminDriverStatus,
} from "../../services/api";
import { Pager, usePaged } from "../../components/Pager";
import { BrandLoader } from "../../components/BrandLoader";

// Same pill colours as the rest of the app: amber waiting, teal to fix, green done, red stopped.
const VERIFY = {
  draft: { label: "Draft", bg: "#EEF1F2", text: "#4B575D" },
  pending: { label: "To review", bg: "#FEF3C7", text: "#B45309" },
  corrections_requested: { label: "Corrections", bg: "#E0F0F4", text: "#00566C" },
  rejected: { label: "Rejected", bg: "#FEE2E2", text: "#B91C1C" },
  approved: { label: "Approved", bg: "#DCFCE7", text: "#15803D" },
};
const DOC_STATUS = {
  missing: { label: "Missing", color: Colors.textLight },
  pending: { label: "To review", color: "#B45309" },
  approved: { label: "Accepted", color: "#15803D" },
  rejected: { label: "Not accepted", color: Colors.danger },
};
const DOCS = [
  ["profileImage", "Profile photo"],
  ["licenseImage", "Driving licence"],
  ["nationalIdImage", "National ID"],
  ["vehicleRegistration", "Vehicle registration"],
  ["insurance", "Insurance certificate"],
  ["inspectionCertificate", "Inspection certificate"],
];
const FILTERS = [["", "All"], ["pending", "To review"], ["corrections_requested", "Corrections"], ["approved", "Approved"], ["draft", "Drafts"], ["rejected", "Rejected"], ["suspended", "Suspended"]];
const EMPTY = {
  name: "", email: "", phone: "", driverCode: "", password: "", address: "", emergencyContactName: "", emergencyContactPhone: "",
  licenseNumber: "", licenseExpiry: "", nationalId: "",
  vehicleCategory: "", vehicleMake: "", vehicleModel: "", vehicleNumber: "", vehicleColor: "", vehicleYear: "", vehicleCapacity: "",
  insuranceExpiry: "", inspectionExpiry: "",
};
const when = (v) => (v ? new Date(v).toLocaleString() : "—");

const pickPhoto = async () => {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) { Alert.alert("Permission needed", "Allow access to photos to upload documents."); return null; }
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  return { uri: a.uri, name: a.fileName || undefined, type: a.mimeType || undefined };
};

function StatusPill({ status }) {
  const v = VERIFY[status] || VERIFY.pending;
  return <View style={[s.pill, { backgroundColor: v.bg }]}><Text style={[s.pillText, { color: v.text }]}>{v.label}</Text></View>;
}

export function AdminDriversScreen({ navigation }) {
  const [drivers, setDrivers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null); // { mode, driver }

  const load = useCallback(async () => {
    try {
      setError("");
      const [res, opts] = await Promise.all([getAdminDrivers(), getAdminDriverOptions().catch(() => ({ data: { categories: [] } }))]);
      setDrivers(res.data || []);
      setCategories(opts.data?.categories || []);
    } catch (e) {
      setError(e.message || "Failed to load drivers");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const replace = (rec) => setDrivers((list) => (list.some((d) => d._id === rec._id) ? list.map((d) => (d._id === rec._id ? { ...d, ...rec } : d)) : [rec, ...list]));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return drivers.filter((d) => {
      if (filter === "suspended" ? d.driverStatus !== "suspended" : filter && d.verificationStatus !== filter) return false;
      if (!q) return true;
      return [d.name, d.email, d.phone, d.driverCode, d.vehicleNumber, d.vehicleModel, d.licenseNumber].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [drivers, query, filter]);
  const paged = usePaged(filtered, { resetKey: `${query}|${filter}` });
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([k]) => [k || "all", !k ? drivers.length : drivers.filter((d) => (k === "suspended" ? d.driverStatus === "suspended" : d.verificationStatus === k)).length])), [drivers]);
  const toReview = drivers.filter((d) => d.verificationStatus === "pending").length;

  return (
    <SafeAreaView style={s.container} edges={[]}>
      <SummaryBand items={[
        { value: drivers.length, label: "Drivers" },
        { value: toReview, label: "To review" },
        { value: drivers.filter((d) => d.verificationStatus === "approved").length, label: "Approved" },
        { value: drivers.filter((d) => d.isOnline).length, label: "Online" },
      ]} />
      <View style={s.head}>
        <View style={s.searchRow}>
          <View style={s.search}>
            <MaterialCommunityIcons name="magnify" size={20} color="#7A868C" />
            <TextInput style={s.searchInput} value={query} onChangeText={setQuery} placeholder="Search name, code, phone, plate" autoCapitalize="none" />
            {query ? <TouchableOpacity onPress={() => setQuery("")} accessibilityLabel="Clear search"><MaterialCommunityIcons name="close-circle" size={18} color="#7A868C" /></TouchableOpacity> : null}
          </View>
          <TouchableOpacity style={s.addBtn} onPress={() => setForm({ mode: "create" })} accessibilityRole="button" accessibilityLabel="Register driver" testID="admin-driver-register">
            <MaterialCommunityIcons name="account-plus-outline" size={18} color="#fff" />
            <Text style={s.addText} keepColor>REGISTER</Text>
          </TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
          {FILTERS.map(([k, label]) => {
            const on = filter === k;
            const n = counts[k || "all"];
            return (
              <TouchableOpacity key={k || "all"} onPress={() => setFilter(k)} style={[s.chip, on && s.chipOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                <Text style={[s.chipText, on && s.chipTextOn]} keepColor>{label}</Text>
                {n ? <Text style={[s.chipCount, on && s.chipTextOn]} keepColor>{n}</Text> : null}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {error ? <Text style={s.error}>{error}</Text> : null}
      {loading ? <BrandLoader /> : (
        <FlatList
          contentContainerStyle={s.list}
          data={paged.rows}
          keyExtractor={(item) => String(item._id)}
          ListFooterComponent={<Pager paged={paged} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[Colors.primary]} />}
          ListEmptyComponent={<Text style={s.empty}>{drivers.length ? "No drivers match." : "No drivers yet. Tap Register to add one."}</Text>}
          renderItem={({ item }) => {
            const suspended = item.driverStatus === "suspended";
            const docsDone = item.documentsRequired && item.documentsUploaded >= item.documentsRequired;
            return (
              <TouchableOpacity style={s.card} onPress={() => setOpenId(item._id)} activeOpacity={0.85} accessibilityLabel={`Open ${item.name}`} testID={`admin-driver-${item._id}`}>
                <View style={s.cardTop}>
                  <View>
                    {item.profileImage ? <Image source={{ uri: item.profileImage }} style={s.avatar} /> : (
                      <View style={[s.avatar, s.avatarEmpty]}><Text style={s.avatarText} keepColor>{(item.name || "D").slice(0, 1).toUpperCase()}</Text></View>
                    )}
                    <View style={[s.onlineDot, { backgroundColor: suspended ? "#B91C1C" : item.isOnline ? "#16A34A" : "#AAB2B8" }]} />
                  </View>
                  <View style={s.flex}>
                    <Text style={s.name} numberOfLines={1}>{item.name}</Text>
                    <Text style={s.meta} numberOfLines={1}>{item.driverCode || "—"} · {item.phone || item.email}</Text>
                  </View>
                  <StatusPill status={item.verificationStatus} />
                </View>
                <View style={s.cardFoot}>
                  <View style={s.footItem}>
                    <MaterialCommunityIcons name="car-side" size={16} color="#7A868C" />
                    <Text style={s.footText} numberOfLines={1}>{[item.vehicleMake, item.vehicleModel].filter(Boolean).join(" ") || "No vehicle"} · {item.vehicleNumber || "No plate"}</Text>
                  </View>
                  <View style={s.footRight}>
                    <MaterialCommunityIcons name={docsDone ? "file-check-outline" : "file-alert-outline"} size={15} color={docsDone ? "#15803D" : "#B45309"} />
                    <Text style={[s.footText, { color: docsDone ? "#15803D" : "#B45309" }]}>{item.documentsUploaded}/{item.documentsRequired}</Text>
                    {(item.alerts || []).length ? <MaterialCommunityIcons name="alert-outline" size={16} color="#B45309" /> : null}
                    <Text style={[s.state, suspended ? s.stateRed : item.isOnline ? s.stateOn : null]}>{suspended ? "Suspended" : item.isOnline ? "Online" : "Offline"}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {openId ? (
        <DriverDetail
          id={openId}
          onClose={() => setOpenId(null)}
          onChanged={replace}
          onEdit={(d) => setForm({ mode: "edit", driver: d })}
          onMessage={(d) => { setOpenId(null); navigation?.navigate("ChatRoom", { supportUserId: d._id }); }}
        />
      ) : null}
      {form ? (
        <DriverForm
          mode={form.mode}
          driver={form.driver}
          categories={categories}
          onClose={() => setForm(null)}
          onSaved={(rec, temporaryPassword) => {
            replace(rec);
            setForm(null);
            if (form.mode === "create") {
              Alert.alert("Driver registered", `Driver code: ${rec.driverCode}${temporaryPassword ? `\nTemporary password: ${temporaryPassword}\n\nGive it to the driver privately. It is shown only now.` : ""}`);
              setOpenId(rec._id);
            } else if (openId === rec._id) { setOpenId(null); setTimeout(() => setOpenId(rec._id), 0); }
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

// ------------------------------------------------------------------ detail
function DriverDetail({ id, onClose, onChanged, onEdit, onMessage }) {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [decision, setDecision] = useState("approve");
  const [reason, setReason] = useState("");
  const [marks, setMarks] = useState({});
  // Approve / Reject one document on its own (outside a full application review).
  const [rejecting, setRejecting] = useState({}); // key -> note being typed
  const [suspendReason, setSuspendReason] = useState("");
  const [askSuspend, setAskSuspend] = useState(false);

  const load = useCallback(async () => {
    try { setD((await getAdminDriver(id)).data); } catch (e) { setErr(e.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const run = async (key, fn, ok) => {
    setBusy(key); setErr("");
    try {
      const r = await fn();
      setD(r.data); onChanged(r.data);
      if (ok) Alert.alert("Saved", ok);
      return true;
    } catch (e) { setErr(e.message); return false; } finally { setBusy(""); }
  };

  const upload = async (key, label) => {
    const img = await pickPhoto();
    if (img) await run(`doc-${key}`, () => uploadAdminDriverDocument(id, key, img), `${label} uploaded.`);
  };

  const reviewDoc = async (key, label, status) => {
    const note = String(rejecting[key] || "").trim();
    if (status === "rejected" && note.length < 3) { Alert.alert("Reason needed", "Say why the document is not accepted."); return; }
    const done = await run(`rev-${key}`, () => reviewAdminDriverDocument(id, key, status, note), status === "approved" ? `${label} approved. The driver was notified.` : `${label} not accepted. The driver was asked for a new one.`);
    if (done) setRejecting((x) => { const n = { ...x }; delete n[key]; return n; });
  };

  const decide = async () => {
    const done = await run("review", () => reviewAdminDriver(id, { decision, reason, documents: marks }), {
      approve: "Driver approved and notified.", reject: "Application rejected. The driver was notified.", corrections: "Corrections requested. The driver was notified.",
    }[decision]);
    if (done) { setReviewing(false); setReason(""); setMarks({}); }
  };

  const suspended = d?.driverStatus === "suspended";
  const canSubmit = d && ["draft", "corrections_requested", "rejected"].includes(d.verificationStatus);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.container} edges={["top", "bottom"]}>
        <View style={s.modalHead}>
          <TouchableOpacity onPress={onClose} accessibilityLabel="Close"><MaterialCommunityIcons name="arrow-left" size={24} color={Colors.textPrimary} /></TouchableOpacity>
          <Text style={s.modalTitle} numberOfLines={1}>{d?.name || "Driver"}</Text>
          {d ? <TouchableOpacity onPress={() => onEdit(d)} accessibilityLabel="Edit driver"><MaterialCommunityIcons name="pencil-outline" size={22} color={Colors.primary} /></TouchableOpacity> : <View style={{ width: 22 }} />}
        </View>
        {!d ? <View style={s.center}>{err ? <Text style={s.error}>{err}</Text> : <BrandLoader />}</View> : (
          <ScrollView contentContainerStyle={{ padding: spacing.md, paddingBottom: 40 }}>
            <View style={s.profileTop}>
              {d.profileImage ? <Image source={{ uri: d.profileImage }} style={s.bigAvatar} /> : <View style={[s.bigAvatar, s.avatarEmpty]}><Text style={s.avatarText}>{(d.name || "D").slice(0, 1)}</Text></View>}
              <View style={{ flex: 1 }}>
                <Text style={s.code}>{d.driverCode}</Text>
                <Text style={s.meta}>{d.phone} · {d.email}</Text>
                <View style={s.row}>
                  <StatusPill status={d.verificationStatus} />
                  {suspended ? <Text style={[s.small, { color: Colors.danger }]}>Suspended</Text> : <Text style={s.small}>{d.isOnline ? "● Online" : "Offline"}</Text>}
                </View>
              </View>
            </View>
            {d.correctionNote ? <Text style={s.notePurple}>Corrections asked: {d.correctionNote}</Text> : null}
            {d.verificationStatus === "rejected" && d.rejectionReason ? <Text style={s.noteRed}>Rejection reason: {d.rejectionReason}</Text> : null}
            {suspended && d.statusReason ? <Text style={s.noteRed}>Suspended: {d.statusReason}</Text> : null}
            {(d.alerts || []).map((a) => <Text key={a.field} style={a.level === "danger" ? s.noteRed : s.noteAmber}>{a.message}</Text>)}
            {err ? <Text style={s.error}>{err}</Text> : null}

            <View style={s.actions}>
              {canSubmit ? <Action icon="send" label="Submit" onPress={() => run("submit", () => submitAdminDriver(id), "Submitted for verification.")} busy={busy === "submit"} primary /> : null}
              {d.verificationStatus !== "draft" ? <Action icon="shield-check-outline" label="Review" onPress={() => { setReviewing(true); setDecision(d.verificationStatus === "approved" ? "corrections" : "approve"); }} primary={!canSubmit} /> : null}
              {suspended
                ? <Action icon="play" label="Reactivate" onPress={() => run("status", () => setAdminDriverStatus(id, "active"), "Driver reactivated and notified.")} busy={busy === "status"} />
                : <Action icon="pause" label="Suspend" onPress={() => setAskSuspend(true)} />}
              <Action icon="chat-outline" label="Message" onPress={() => onMessage(d)} />
            </View>

            {askSuspend ? (
              <View style={s.box}>
                <Text style={s.label}>Reason for suspension (sent to the driver)</Text>
                <TextInput style={[s.input, { minHeight: 60 }]} multiline value={suspendReason} onChangeText={setSuspendReason} placeholder="e.g. Repeated late pickups" />
                <View style={s.row}>
                  <Action icon="pause" label="Suspend driver" danger busy={busy === "status"} onPress={async () => {
                    if (suspendReason.trim().length < 3) { Alert.alert("Reason needed", "Write why the driver is suspended."); return; }
                    if (await run("status", () => setAdminDriverStatus(id, "suspended", suspendReason.trim()), "Driver suspended and notified.")) { setAskSuspend(false); setSuspendReason(""); }
                  }} />
                  <Action icon="close" label="Cancel" onPress={() => setAskSuspend(false)} />
                </View>
              </View>
            ) : null}

            {reviewing ? (
              <View style={s.box}>
                <Text style={s.section}>Verification decision</Text>
                <View style={s.row}>
                  {[["approve", "Approve"], ["corrections", "Corrections"], ["reject", "Reject"]].map(([k, label]) => (
                    <TouchableOpacity key={k} onPress={() => setDecision(k)} style={[s.chip, decision === k && s.chipOn]}><Text style={[s.chipText, decision === k && s.chipTextOn]}>{label}</Text></TouchableOpacity>
                  ))}
                </View>
                {decision !== "approve" ? (
                  <>
                    <Text style={s.label}>{decision === "reject" ? "Reason (sent to the driver)" : "What must be corrected (sent to the driver)"}</Text>
                    <TextInput style={[s.input, { minHeight: 70 }]} multiline value={reason} onChangeText={setReason} placeholder="e.g. The licence photo is not clear" />
                  </>
                ) : <Text style={s.small}>Approving accepts every document. Mark documents "Not accepted" below and choose Corrections if one must be replaced.</Text>}
                <View style={s.row}>
                  <Action icon="check" label="Confirm" primary busy={busy === "review"} onPress={() => {
                    if (decision !== "approve" && reason.trim().length < 3) { Alert.alert("Note needed", "Explain the decision to the driver."); return; }
                    decide();
                  }} />
                  <Action icon="close" label="Cancel" onPress={() => { setReviewing(false); setMarks({}); }} />
                </View>
              </View>
            ) : null}

            <Text style={s.section}>Documents ({d.documentsUploaded}/{d.documentsRequired})</Text>
            {DOCS.map(([key, label]) => {
              const doc = d.documents?.[key] || {};
              const mark = marks[key];
              const st = DOC_STATUS[mark?.status || doc.status] || DOC_STATUS.missing;
              return (
                <View key={key} style={s.docRow}>
                  <TouchableOpacity disabled={!doc.url} onPress={() => Linking.openURL(doc.url)} accessibilityLabel={`Open ${label}`}>
                    {doc.uploaded && doc.kind !== "pdf" ? <Image source={{ uri: doc.url }} style={s.docThumb} /> : (
                      <View style={[s.docThumb, s.docThumbEmpty]}><MaterialCommunityIcons name={doc.uploaded ? "file-pdf-box" : "image-off-outline"} size={22} color={Colors.textSecondary} /></View>
                    )}
                  </TouchableOpacity>
                  <View style={{ flex: 1 }}>
                    <Text style={s.docLabel}>{label}</Text>
                    <Text style={[s.small, { color: st.color, fontWeight: "700" }]}>{st.label}</Text>
                    {doc.note && !mark ? <Text style={[s.small, { color: Colors.danger }]}>{doc.note}</Text> : null}
                    {reviewing && doc.uploaded ? (
                      <View style={[s.row, { marginTop: 4 }]}>
                        <TouchableOpacity onPress={() => setMarks((m) => ({ ...m, [key]: { ...m[key], status: "approved" } }))} style={[s.miniBtn, mark?.status === "approved" && { backgroundColor: "#138744" }]}><Text style={[s.miniText, mark?.status === "approved" && { color: "#fff" }]}>Accept</Text></TouchableOpacity>
                        <TouchableOpacity onPress={() => setMarks((m) => ({ ...m, [key]: { ...m[key], status: "rejected" } }))} style={[s.miniBtn, mark?.status === "rejected" && { backgroundColor: Colors.danger }]}><Text style={[s.miniText, mark?.status === "rejected" && { color: "#fff" }]}>Not accepted</Text></TouchableOpacity>
                      </View>
                    ) : null}
                    {mark?.status === "rejected" ? <TextInput style={[s.input, { marginTop: 4, paddingVertical: 6 }]} placeholder="What is wrong?" value={mark.note || ""} onChangeText={(t) => setMarks((m) => ({ ...m, [key]: { ...m[key], note: t } }))} /> : null}
                    {/* Waiting for review (or not accepted): decide on this document alone. */}
                    {!reviewing && doc.uploaded && doc.status !== "approved" ? (
                      <View style={[s.row, { marginTop: 4 }]}>
                        <TouchableOpacity disabled={!!busy} onPress={() => reviewDoc(key, label, "approved")} style={[s.miniBtn, { backgroundColor: "#138744" }]} testID={`doc-approve-${key}`}>
                          {busy === `rev-${key}` ? <ActivityIndicator color="#fff" size="small" /> : <Text style={[s.miniText, { color: "#fff" }]}>Approve</Text>}
                        </TouchableOpacity>
                        {rejecting[key] === undefined ? (
                          <TouchableOpacity disabled={!!busy} onPress={() => setRejecting((x) => ({ ...x, [key]: "" }))} style={s.miniBtn} testID={`doc-reject-${key}`}><Text style={s.miniText}>Reject</Text></TouchableOpacity>
                        ) : (
                          <TouchableOpacity disabled={!!busy} onPress={() => reviewDoc(key, label, "rejected")} style={[s.miniBtn, { backgroundColor: Colors.danger }]} testID={`doc-reject-send-${key}`}><Text style={[s.miniText, { color: "#fff" }]}>Send rejection</Text></TouchableOpacity>
                        )}
                      </View>
                    ) : null}
                    {!reviewing && rejecting[key] !== undefined ? <TextInput style={[s.input, { marginTop: 4, paddingVertical: 6 }]} placeholder="Why is it not accepted?" value={rejecting[key]} onChangeText={(t) => setRejecting((x) => ({ ...x, [key]: t }))} /> : null}
                  </View>
                  <TouchableOpacity onPress={() => upload(key, label)} disabled={!!busy} accessibilityLabel={`Upload ${label}`}>
                    {busy === `doc-${key}` ? <ActivityIndicator color={Colors.primary} /> : <MaterialCommunityIcons name="upload" size={22} color={Colors.primary} />}
                  </TouchableOpacity>
                </View>
              );
            })}

            <Text style={s.section}>Profile</Text>
            <Info label="Address" value={d.address} />
            <Info label="Emergency contact" value={[d.emergencyContactName, d.emergencyContactPhone].filter(Boolean).join(" · ")} />
            <Info label="Driving licence" value={[d.licenseNumber, d.licenseExpiry && `expires ${d.licenseExpiry}`].filter(Boolean).join(" · ")} />
            <Info label="National ID" value={d.nationalId} />

            <Text style={s.section}>Vehicle</Text>
            <Info label="Category" value={d.vehicleCategoryName} />
            <Info label="Vehicle" value={[d.vehicleMake, d.vehicleModel, d.vehicleColor, d.vehicleYear].filter(Boolean).join(" · ")} />
            <Info label="Plate number" value={d.vehicleNumber} />
            <Info label="Seats" value={d.vehicleCapacity} />
            <Info label="Insurance expiry" value={d.insuranceExpiry} />
            <Info label="Inspection expiry" value={d.inspectionExpiry} />

            <Text style={s.section}>History</Text>
            {(d.history || []).map((h, i) => (
              <View key={i} style={s.historyRow}>
                <View style={s.dot} />
                <View style={{ flex: 1 }}>
                  <Text style={s.historyTitle}>{String(h.action).replace(/_/g, " ")}</Text>
                  <Text style={s.small}>{when(h.at)} · {h.byName || h.byRole || "system"}</Text>
                  {h.note ? <Text style={s.meta}>{h.note}</Text> : null}
                  {(h.changes || []).length ? <Text style={s.small}>Changed: {h.changes.join(", ")}</Text> : null}
                </View>
              </View>
            ))}
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}

function Action({ icon, label, onPress, primary, danger, busy }) {
  return (
    <TouchableOpacity onPress={onPress} disabled={busy} style={[s.action, primary && s.actionPrimary, danger && s.actionDanger]}>
      {busy ? <ActivityIndicator size="small" color={primary || danger ? "#fff" : Colors.primary} /> : <MaterialCommunityIcons name={icon} size={16} color={primary || danger ? "#fff" : Colors.primary} />}
      <Text style={[s.actionText, (primary || danger) && { color: "#fff" }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function Info({ label, value }) {
  return (
    <View style={s.info}>
      <Text style={s.infoLabel}>{label}</Text>
      <Text style={s.infoValue}>{value || value === 0 ? String(value) : "—"}</Text>
    </View>
  );
}

// ------------------------------------------------------------------ create / edit
function DriverForm({ mode, driver, categories, onClose, onSaved }) {
  const editing = mode === "edit";
  const [v, setV] = useState(() => (editing ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, String(driver?.[k] ?? "")])) : { ...EMPTY }));
  const [docs, setDocs] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (t) => setV((x) => ({ ...x, [k]: t }));

  const save = async (submit) => {
    setBusy(true); setError("");
    try {
      const fields = { ...v };
      if (editing) Object.keys(fields).forEach((k) => { if (k === "password" || String(fields[k] ?? "") === String(driver?.[k] ?? "")) delete fields[k]; });
      else { Object.keys(fields).forEach((k) => { if (fields[k] === "") delete fields[k]; }); if (submit) fields.submit = "true"; }
      const r = editing ? await updateAdminDriver(driver._id, fields, docs) : await createAdminDriver(fields, docs);
      onSaved(r.data, r.temporaryPassword);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const F = ({ k, label, ...p }) => (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput style={s.input} value={v[k]} onChangeText={set(k)} {...p} />
    </View>
  );

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.container} edges={["top", "bottom"]}>
        <View style={s.modalHead}>
          <TouchableOpacity onPress={onClose} accessibilityLabel="Close"><MaterialCommunityIcons name="close" size={24} color={Colors.textPrimary} /></TouchableOpacity>
          <Text style={s.modalTitle}>{editing ? `Edit ${driver.name}` : "Register a driver"}</Text>
          <View style={{ width: 24 }} />
        </View>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView contentContainerStyle={{ padding: spacing.md, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            {error ? <Text style={s.noteRed}>{error}</Text> : null}
            <Text style={s.section}>Personal details</Text>
            {F({ k: "name", label: "Full name *" })}
            {F({ k: "phone", label: "Phone number *", keyboardType: "phone-pad", placeholder: "0788 123 456" })}
            {F({ k: "email", label: "Email *", keyboardType: "email-address", autoCapitalize: "none" })}
            {F({ k: "driverCode", label: "Driver code", autoCapitalize: "characters", placeholder: editing ? "" : "Leave empty to generate" })}
            {!editing ? F({ k: "password", label: "Password", secureTextEntry: true, placeholder: "Leave empty for a temporary password" }) : null}
            {F({ k: "address", label: "Address" })}
            {F({ k: "emergencyContactName", label: "Emergency contact name" })}
            {F({ k: "emergencyContactPhone", label: "Emergency contact phone", keyboardType: "phone-pad" })}

            <Text style={s.section}>Licence and identity</Text>
            {F({ k: "licenseNumber", label: "Driving licence number" })}
            {F({ k: "licenseExpiry", label: "Licence expiry (YYYY-MM-DD)", placeholder: "2030-12-31" })}
            {F({ k: "nationalId", label: "National ID number", keyboardType: "number-pad" })}

            <Text style={s.section}>Vehicle</Text>
            <Text style={s.label}>Vehicle category</Text>
            <View style={[s.row, { flexWrap: "wrap", marginBottom: 10 }]}>
              {categories.map((c) => (
                <TouchableOpacity key={c._id} onPress={() => set("vehicleCategory")(c._id)} style={[s.chip, v.vehicleCategory === c._id && s.chipOn]}>
                  <Text style={[s.chipText, v.vehicleCategory === c._id && s.chipTextOn]}>{c.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {F({ k: "vehicleNumber", label: "Plate number", autoCapitalize: "characters", placeholder: "RAD 123 A" })}
            {F({ k: "vehicleMake", label: "Make" })}
            {F({ k: "vehicleModel", label: "Model" })}
            {F({ k: "vehicleColor", label: "Colour" })}
            {F({ k: "vehicleYear", label: "Year", keyboardType: "number-pad" })}
            {F({ k: "vehicleCapacity", label: "Seats", keyboardType: "number-pad" })}
            {F({ k: "insuranceExpiry", label: "Insurance expiry (YYYY-MM-DD)" })}
            {F({ k: "inspectionExpiry", label: "Inspection expiry (YYYY-MM-DD)" })}

            <Text style={s.section}>Documents</Text>
            <Text style={s.small}>Photos of each document. Stored privately; only administrators and the driver can open them.</Text>
            {DOCS.map(([key, label]) => {
              const picked = docs[key];
              const current = driver?.documents?.[key];
              return (
                <TouchableOpacity key={key} style={s.docRow} onPress={async () => { const img = await pickPhoto(); if (img) setDocs((x) => ({ ...x, [key]: img })); }}>
                  {picked ? <Image source={{ uri: picked.uri }} style={s.docThumb} />
                    : current?.uploaded && current.kind !== "pdf" ? <Image source={{ uri: current.url }} style={s.docThumb} />
                      : <View style={[s.docThumb, s.docThumbEmpty]}><MaterialCommunityIcons name={current?.uploaded ? "file-pdf-box" : "camera-plus-outline"} size={22} color={Colors.textSecondary} /></View>}
                  <View style={{ flex: 1 }}>
                    <Text style={s.docLabel}>{label}</Text>
                    <Text style={s.small}>{picked ? "New photo selected" : current?.uploaded ? "Uploaded · tap to replace" : "Tap to add"}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}

            <View style={[s.row, { marginTop: 16 }]}>
              {editing ? <Action icon="content-save-outline" label={busy ? "Saving…" : "Save changes"} primary busy={busy} onPress={() => save(false)} /> : (
                <>
                  <Action icon="content-save-outline" label="Save draft" busy={busy} onPress={() => save(false)} />
                  <Action icon="send" label="Save and submit" primary busy={busy} onPress={() => save(true)} />
                </>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  head: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#E6E8E9", paddingTop: 10 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16 },
  search: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, height: 42, borderRadius: 8, backgroundColor: "#F1F3F4" },
  searchInput: { flex: 1, fontSize: 14, color: Colors.textPrimary },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 6, height: 42, backgroundColor: Colors.primary, paddingHorizontal: 12, borderRadius: 4 },
  addText: { color: "#fff", fontWeight: "800", fontSize: 12.5, letterSpacing: 0.4 },
  filters: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: "#EEF1F2" },
  chipOn: { backgroundColor: Colors.primary },
  chipText: { fontSize: 13.5, fontWeight: "700", color: "#3D484E" },
  chipTextOn: { color: Colors.white },
  chipCount: { fontSize: 12, fontWeight: "800", color: "#7A868C" },
  list: { padding: 14, paddingBottom: 28, width: "100%", maxWidth: 900, alignSelf: "center" },
  card: { backgroundColor: Colors.white, borderRadius: 14, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: "#E9EDEF" },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  avatarEmpty: { backgroundColor: "#E0F0F4", alignItems: "center", justifyContent: "center" },
  avatarText: { color: Colors.primary, fontWeight: "900", fontSize: 18 },
  onlineDot: { position: "absolute", right: 0, bottom: 0, width: 13, height: 13, borderRadius: 7, borderWidth: 2, borderColor: Colors.white },
  name: { fontSize: 15.5, fontWeight: "800", color: Colors.textPrimary },
  meta: { fontSize: 12.5, color: "#7A868C", marginTop: 2 },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 9 },
  pillText: { fontSize: 11.5, fontWeight: "800" },
  cardFoot: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#F0F2F3" },
  footItem: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 },
  footRight: { flexDirection: "row", alignItems: "center", gap: 6 },
  footText: { flexShrink: 1, fontSize: 12.5, fontWeight: "600", color: "#4B575D" },
  state: { fontSize: 11.5, fontWeight: "800", color: "#7A868C", marginLeft: 4 },
  stateOn: { color: "#15803D" },
  stateRed: { color: "#B91C1C" },
  empty: { textAlign: "center", color: "#7A868C", padding: 24 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  small: { fontSize: 11.5, color: "#7A868C" },
  container: { flex: 1, backgroundColor: Colors.background },
  error: { color: Colors.danger, paddingHorizontal: spacing.md, paddingBottom: 8 },
  center: { padding: 32, alignItems: "center" },
  modalHead: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: spacing.md, paddingVertical: 12, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle: { flex: 1, fontSize: 17, fontWeight: "800", color: Colors.textPrimary },
  profileTop: { flexDirection: "row", gap: 12, alignItems: "center", marginBottom: 8 },
  bigAvatar: { width: 64, height: 64, borderRadius: 32 },
  code: { fontSize: 16, fontWeight: "800", color: Colors.textPrimary, letterSpacing: 0.5 },
  notePurple: { backgroundColor: "#F3E8FF", color: "#6B21A8", padding: 8, borderRadius: 8, marginTop: 6, fontSize: 12.5 },
  noteRed: { backgroundColor: "#FDECEC", color: "#B91C1C", padding: 8, borderRadius: 8, marginTop: 6, fontSize: 12.5 },
  noteAmber: { backgroundColor: "#FFF4DD", color: "#92400E", padding: 8, borderRadius: 8, marginTop: 6, fontSize: 12.5 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  action: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: radius.md, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  actionPrimary: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  actionDanger: { backgroundColor: Colors.danger, borderColor: Colors.danger },
  actionText: { fontSize: 13, fontWeight: "700", color: Colors.primary },
  box: { backgroundColor: Colors.white, borderRadius: radius.md, borderWidth: 1, borderColor: Colors.border, padding: 12, marginTop: 12 },
  section: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary, marginTop: 18, marginBottom: 8 },
  docRow: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: Colors.white, borderRadius: radius.md, borderWidth: 1, borderColor: Colors.border, padding: 10, marginBottom: 8 },
  docThumb: { width: 52, height: 52, borderRadius: 8, backgroundColor: "#E6F1F4" },
  docThumbEmpty: { alignItems: "center", justifyContent: "center" },
  docLabel: { fontSize: 13.5, fontWeight: "700", color: Colors.textPrimary },
  miniBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: Colors.border },
  miniText: { fontSize: 11.5, fontWeight: "700", color: Colors.textPrimary },
  info: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: Colors.divider, gap: 12 },
  infoLabel: { fontSize: 12.5, color: Colors.textSecondary },
  infoValue: { fontSize: 13, color: Colors.textPrimary, fontWeight: "600", flexShrink: 1, textAlign: "right" },
  historyRow: { flexDirection: "row", gap: 10, marginBottom: 10 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: Colors.primary, marginTop: 5 },
  historyTitle: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary, textTransform: "capitalize" },
  field: { marginBottom: 10 },
  label: { fontSize: 12, fontWeight: "700", color: Colors.textSecondary, marginBottom: 4 },
  input: { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: Colors.textPrimary },
});
