// Documents Center (driver sidebar): the driver's documents and where each one stands, from
// GET /drivers/verification-status. Approved / In review / Action needed come from the review of
// each document by an administrator (Approve / Reject next to each document in the admin apps).
// Upload Document (missing or not accepted documents): a photo from the camera or the gallery is
// sent to POST /drivers/documents/:key and waits for review; the account's approval stays as it is.
// Approved documents are changed through support.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, RefreshControl, ActivityIndicator, Alert, Platform } from "../../ui/native";
import * as ImagePicker from "expo-image-picker";
import { SafeAreaView } from "../../ui/safeArea";
import MaterialCommunityIcons from "../../ui/icons";
import { getVerificationStatus, uploadMyDocument } from "../../services/api";
import { Colors } from "../../theme/colors";

// The documents the server asks for (all required), in the order of the application form.
const DOCS = [
  { key: "profileImage", label: "Profile photo", hint: "A clear photo of your face", icon: "account-circle-outline", tint: "#EDE9FE", color: "#6D28D9" },
  { key: "licenseImage", label: "Driving licence", hint: "Front side, all text readable", icon: "card-account-details-outline", tint: "#E0F2FE", color: "#0369A1" },
  { key: "nationalIdImage", label: "National ID", hint: "Front side of your ID card", icon: "card-account-details-star-outline", tint: "#E0E7FF", color: "#4338CA" },
  { key: "vehicleRegistration", label: "Carte Jaune", hint: "Vehicle registration certificate (Yellow card or Carte jaune)", icon: "car-outline", tint: "#FFEDD5", color: "#EA580C" },
  { key: "insurance", label: "Insurance", hint: "Active insurance policy", icon: "shield-check-outline", tint: "#DBEAFE", color: "#1D4ED8" },
  { key: "inspectionCertificate", label: "Inspection certificate", hint: "Latest technical inspection", icon: "clipboard-check-outline", tint: "#CCFBF1", color: "#0F766E" },
];

// missing | pending | approved | rejected  ->  the filter group and the chip on the card.
const groupOf = (st) => (st === "approved" ? "approved" : st === "pending" ? "review" : "action");
const CHIP = {
  missing: { label: "Missing", icon: "file-upload", fg: "#4B5563", bg: "#F3F4F6", border: "#D1D5DB" },
  rejected: { label: "Rejected", icon: "close-circle", fg: "#B91C1C", bg: "#FEF2F2", border: "#FECACA" },
  pending: { label: "In review", icon: "timer-sand", fg: "#C2410C", bg: "#FFF7ED", border: "#FED7AA" },
  approved: { label: "Approved", icon: "check-circle", fg: "#15803D", bg: "#F0FDF4", border: "#BBF7D0" },
};
const FILTERS = [
  { key: "all", label: "All" },
  { key: "action", label: "Action Needed" },
  { key: "review", label: "In Review" },
  { key: "approved", label: "Approved" },
];

export function DriverDocumentsScreen({ navigation }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState("all");

  const load = useCallback(async () => {
    try { const r = await getVerificationStatus(); setData(r?.data || {}); setError(""); }
    catch (e) { setError(e?.message || "Could not load your documents."); }
  }, []);
  useEffect(() => { load(); }, [load]);
  // Fresh again when coming back from the application form.
  useEffect(() => navigation.addListener("focus", load), [navigation, load]);
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const rows = useMemo(() => DOCS.map((d) => {
    const review = data?.documentReviews?.[d.key] || {};
    const status = review.status || (data?.documents?.[d.key] ? "pending" : "missing");
    return { ...d, status, note: review.note || "", group: groupOf(status) };
  }), [data]);
  const count = (g) => rows.filter((r) => r.group === g).length;
  const approved = count("approved");
  const pct = Math.round((approved / DOCS.length) * 100);
  const complete = approved === DOCS.length;
  const vs = data?.verificationStatus;
  const canUpload = !!data && data?.driverStatus !== "suspended";
  const [uploading, setUploading] = useState("");

  // Camera or gallery -> upload -> the page shows the document "In review".
  const pickAndUpload = (d) => {
    const go = async (camera) => {
      try {
        if (Platform.OS !== "web") {
          const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) { Alert.alert("Permission needed", camera ? "Allow camera access to take the photo." : "Allow photo access to choose the photo."); return; }
        }
        const opts = { mediaTypes: ["images"], quality: 0.7, allowsEditing: d.key === "profileImage", ...(d.key === "profileImage" ? { aspect: [1, 1] } : {}) };
        const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
        const a = r.canceled ? null : r.assets?.[0];
        if (!a) return;
        setUploading(d.key);
        const res = await uploadMyDocument(d.key, { uri: a.uri, name: a.fileName || `${d.key}.jpg`, type: a.mimeType || "image/jpeg" });
        if (res?.data) setData(res.data); else await load();
        Alert.alert("Document sent", "An administrator will review it. You will be notified.");
      } catch (e) {
        Alert.alert("Could not upload", e?.message || "Please try again.");
      } finally { setUploading(""); }
    };
    Alert.alert(d.label, "Add a clear photo of the original document.", [
      { text: "Cancel", style: "cancel" },
      { text: "Choose photo", onPress: () => go(false) },
      ...(Platform.OS !== "web" ? [{ text: "Take photo", onPress: () => go(true) }] : []),
    ]);
  };
  const shown = filter === "all" ? rows : rows.filter((r) => r.group === filter);

  return (
    <View style={s.page}>
      <SafeAreaView edges={["top"]} style={s.headBand}>
        <View style={s.head}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn} accessibilityRole="button" accessibilityLabel="Back" testID="documents-back">
            <MaterialCommunityIcons name="chevron-left" size={30} color="#111827" />
          </TouchableOpacity>
          <Text style={s.title}>Documents Center</Text>
          <View style={s.backBtn} />
        </View>
      </SafeAreaView>

      {!data && !error ? <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} /> : (
        <ScrollView contentContainerStyle={s.body} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
          {error ? (
            <TouchableOpacity style={s.error} onPress={load} accessibilityRole="button">
              <Text style={s.errorText}>{error}</Text>
              <Text style={s.errorLink}>Try again</Text>
            </TouchableOpacity>
          ) : null}

          {/* Summary: state, progress and the three counts. */}
          <View style={s.card}>
            <View style={[s.notice, complete && s.noticeOk]}>
              <MaterialCommunityIcons name={complete ? "check-decagram-outline" : "clipboard-alert-outline"} size={26} color={complete ? "#15803D" : "#374151"} />
              <View style={s.flex}>
                <Text style={s.noticeTitle}>{complete ? "Profile Complete" : vs === "pending" ? "Waiting for review" : vs === "approved" ? "Documents missing" : "Profile Incomplete"}</Text>
                <Text style={s.noticeText}>
                  {complete ? "All your documents are approved." : vs === "pending" ? "An administrator is checking your documents." : vs === "approved" ? "Your account is approved, but some documents are missing or need a new file. Upload them below." : "Upload your required documents to get authorized for trips."}
                </Text>
              </View>
            </View>
            <View style={s.progressRow}>
              <View style={s.flex}>
                <View style={s.progressHead}>
                  <Text style={s.progressTitle}>Required Documents</Text>
                  <Text style={s.progressCount}>{approved} of {DOCS.length} Verified</Text>
                </View>
                <View style={s.track}><View style={[s.fill, { width: `${pct}%` }]} /></View>
              </View>
              <View style={s.pct}><Text style={s.pctText} keepColor>{pct}%</Text></View>
            </View>
            <View style={s.stats}>
              <Stat icon="check-circle-outline" color="#15803D" value={approved} label="Approved" />
              <Stat icon="timer-sand" color="#EA580C" value={count("review")} label="In Review" />
              <Stat icon="alert-circle-outline" color="#DC2626" value={count("action")} label="Action Needed" />
            </View>
          </View>

          {/* Filter chips with counts. */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {FILTERS.map((f) => {
              const on = filter === f.key;
              const n = f.key === "all" ? rows.length : count(f.key);
              return (
                <TouchableOpacity key={f.key} onPress={() => setFilter(f.key)} style={[s.chip, on && s.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }} testID={`documents-filter-${f.key}`}>
                  <Text style={[s.chipText, on && s.chipTextOn]} keepColor={on}>{f.label}</Text>
                  {n ? <View style={[s.chipCount, on && s.chipCountOn]}><Text style={[s.chipCountText, on && s.chipTextOn]} keepColor={on}>{n}</Text></View> : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {shown.length ? shown.map((d) => {
            const chip = CHIP[d.status] || CHIP.missing;
            const action = canUpload && d.group === "action";
            return (
              <View key={d.key} style={s.doc} testID={`documents-${d.key}`}>
                <View style={s.docMain}>
                  <View style={[s.docIcon, { backgroundColor: d.tint }]}>
                    <MaterialCommunityIcons name={d.icon} size={26} color={d.color} keepColor />
                  </View>
                  <View style={s.flex}>
                    <View style={s.docHead}>
                      <Text style={s.docTitle} numberOfLines={1}>{d.label}</Text>
                      <View style={s.req}><Text style={s.reqText}>REQUIRED</Text></View>
                    </View>
                    <Text style={s.docHint}>{d.hint}</Text>
                    <View style={[s.status, { backgroundColor: chip.bg, borderColor: chip.border }]}>
                      <MaterialCommunityIcons name={chip.icon} size={15} color={chip.fg} keepColor />
                      <Text style={[s.statusText, { color: chip.fg }]} keepColor>{chip.label}</Text>
                    </View>
                    {d.note && d.status === "rejected" ? <Text style={s.note}>{d.note}</Text> : null}
                  </View>
                </View>
                {action ? (
                  <View style={s.docFoot}>
                    <TouchableOpacity style={[s.upload, !!uploading && uploading !== d.key && { opacity: 0.5 }]} disabled={!!uploading} onPress={() => pickAndUpload(d)} accessibilityRole="button" testID={`documents-upload-${d.key}`}>
                      {uploading === d.key ? <ActivityIndicator color={Colors.primaryDark} /> : (
                        <>
                          <MaterialCommunityIcons name="tray-arrow-up" size={18} color={Colors.primaryDark} keepColor />
                          <Text style={s.uploadText} keepColor>{d.status === "rejected" ? "Upload New File" : "Upload Document"}</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            );
          }) : <Text style={s.empty}>No documents here.</Text>}

          {complete ? (
            <TouchableOpacity onPress={() => navigation.navigate("ClientSafety")} accessibilityRole="button" style={s.help}>
              <MaterialCommunityIcons name="lifebuoy" size={18} color={Colors.primary} />
              <Text style={s.helpText}>To change an approved document, contact support.</Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

function Stat({ icon, color, value, label }) {
  return (
    <View style={s.stat}>
      <MaterialCommunityIcons name={icon} size={17} color={color} keepColor style={{ marginTop: 2 }} />
      <View style={s.flex}>
        <Text style={[s.statValue, { color }]} keepColor>{value}</Text>
        <Text style={s.statLabel} numberOfLines={1}>{label}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F3F5F8" },
  flex: { flex: 1, minWidth: 0 },
  headBand: { backgroundColor: "#EEF5FD" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, height: 64 },
  backBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontWeight: "800", color: "#111827" },
  body: { padding: 16, paddingBottom: 32 },
  error: { backgroundColor: "#FEF2F2", borderRadius: 12, padding: 12, marginBottom: 12 },
  errorText: { color: "#B91C1C", fontSize: 14 },
  errorLink: { color: Colors.primary, fontSize: 14, fontWeight: "800", marginTop: 4 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 16, elevation: 1, shadowColor: "#000", shadowOpacity: 0.05, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  notice: { flexDirection: "row", gap: 14, alignItems: "center", backgroundColor: "#F1F3F5", borderRadius: 12, padding: 14 },
  noticeOk: { backgroundColor: "#F0FDF4" },
  noticeTitle: { fontSize: 16, fontWeight: "800", color: "#1F2937" },
  noticeText: { fontSize: 14, color: "#4B5563", marginTop: 3, lineHeight: 20 },
  progressRow: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 18 },
  progressHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  progressTitle: { fontSize: 15, fontWeight: "800", color: "#111827" },
  progressCount: { fontSize: 14, color: "#374151" },
  track: { height: 8, borderRadius: 4, backgroundColor: "#E5E7EB", overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: Colors.accent },
  pct: { minWidth: 54, height: 40, borderRadius: 10, backgroundColor: "#FDF3DC", alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  pctText: { fontSize: 17, fontWeight: "800", color: "#111827" },
  stats: { flexDirection: "row", marginTop: 20, gap: 8 },
  stat: { flex: 1, flexDirection: "row", gap: 6 },
  statValue: { fontSize: 15, fontWeight: "800" },
  statLabel: { fontSize: 13, color: "#6B7280", marginTop: 1 },
  chips: { gap: 10, paddingVertical: 18 },
  chip: { flexDirection: "row", alignItems: "center", gap: 8, height: 46, paddingHorizontal: 20, borderRadius: 23, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E7EB" },
  chipOn: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  chipText: { fontSize: 15, color: "#374151" },
  chipTextOn: { color: "#111827", fontWeight: "800" },
  chipCount: { minWidth: 24, height: 24, borderRadius: 12, backgroundColor: "#E5E7EB", alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  chipCountOn: { backgroundColor: "rgba(0,0,0,0.12)" },
  chipCountText: { fontSize: 12, fontWeight: "800", color: "#374151" },
  doc: { backgroundColor: "#FFFFFF", borderRadius: 18, marginBottom: 18, overflow: "hidden", borderWidth: 1, borderColor: "#EEF0F2" },
  docMain: { flexDirection: "row", gap: 18, padding: 18 },
  docIcon: { width: 58, height: 58, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  docHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  docTitle: { flexShrink: 1, fontSize: 18, fontWeight: "800", color: "#111827" },
  req: { backgroundColor: "#F3F4F6", borderRadius: 5, paddingHorizontal: 7, paddingVertical: 3 },
  reqText: { fontSize: 11, fontWeight: "800", color: "#6B7280", letterSpacing: 0.5 },
  docHint: { fontSize: 15, color: "#6B7280", marginTop: 6, lineHeight: 21 },
  status: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 6, marginTop: 10 },
  statusText: { fontSize: 14, fontWeight: "800" },
  note: { fontSize: 13, color: "#B91C1C", marginTop: 6 },
  docFoot: { backgroundColor: "#F8F9FA", borderTopWidth: 1, borderTopColor: "#EEF0F2", paddingHorizontal: 18, paddingVertical: 16, alignItems: "flex-end" },
  upload: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: Colors.accent, borderRadius: 8, paddingHorizontal: 22, height: 42 },
  uploadText: { fontSize: 16, fontWeight: "800", color: Colors.primaryDark },
  empty: { textAlign: "center", color: "#6B7280", fontSize: 14, marginTop: 20 },
  help: { flexDirection: "row", alignItems: "center", gap: 8, justifyContent: "center", paddingVertical: 8 },
  helpText: { fontSize: 13.5, color: Colors.primary, fontWeight: "700" },
});
