// Shown to driver accounts that an administrator has not approved yet.
// Drivers cannot go online or receive bookings until approval (the server enforces this too).
import React, { useCallback, useEffect, useState } from "react";
import { Image, RefreshControl, ScrollView, StyleSheet, Text, View } from "../../ui/native";
import { StatusBar } from "../../ui/statusBar";
import { SafeAreaView } from "../../ui/safeArea";
import MaterialCommunityIcons from "../../ui/icons";
import { useAuth } from "../../context/AuthContext";
import { getVerificationStatus } from "../../services/api";
import { Colors } from "../../theme/colors";
import { BRAND_GREEN, Button, Notice } from "../../components/auth/AuthUI";

const DOCS = [
  ["profileImage", "Profile photograph"],
  ["licenseImage", "Driving licence"],
  ["nationalIdImage", "National ID"],
  ["vehicleRegistration", "Vehicle registration"],
  ["insurance", "Vehicle insurance"],
  ["inspectionCertificate", "Inspection certificate"],
];

const LOOK = {
  pending: { icon: "timer-sand", color: "#B45309", bg: "#FFFBEB", title: "Application under review", text: "Our team is checking your documents. This usually takes 1–2 working days. We'll notify you as soon as there is a decision." },
  rejected: { icon: "close-octagon-outline", color: Colors.danger, bg: "#FEF2F2", title: "Application needs changes", text: "Your application was not approved yet. Fix the points below and submit it again." },
  corrections_requested: { icon: "file-document-edit-outline", color: "#7E22CE", bg: "#F3E8FF", title: "Corrections needed", text: "Our team checked your application and needs a few changes. Fix the points below and submit it again." },
  draft: { icon: "file-document-edit-outline", color: Colors.primary, bg: "#EFF8FA", title: "Application being prepared", text: "DIRECT RIDE is preparing your driver record. You will be notified when it is submitted for verification." },
  approved: { icon: "check-decagram", color: BRAND_GREEN, bg: "#F0FDF4", title: "You're approved!", text: "Opening your driver dashboard…" },
  not_applied: { icon: "file-document-edit-outline", color: Colors.primary, bg: "#EFF8FA", title: "Finish your application", text: "Complete your driver application to start receiving bookings." },
};

const POLL_MS = 30000;

export function DriverApplicationStatusScreen({ navigation }) {
  const { user, refreshUser, logout } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await getVerificationStatus();
      setData(res.data || {});
      setError("");
      if (res.data?.verificationStatus === "approved" || res.data?.isVerified) await refreshUser();
    } catch (e) {
      setError(e.message);
    }
  }, [refreshUser]);

  useEffect(() => {
    load();
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => navigation.addListener("focus", load), [navigation, load]);

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const status = data?.verificationStatus || user?.verificationStatus || "pending";
  const look = LOOK[status] || LOOK.pending;
  const docs = data?.documents || {};
  const submitted = data?.submittedAt ? new Date(data.submittedAt) : null;

  return (
    <SafeAreaView style={s.page} edges={["top", "bottom"]}>
      <StatusBar style="light" backgroundColor={Colors.primaryDark} />
      <View style={s.header}>
        <Text style={s.hello}>Hi {String(user?.name || "driver").split(" ")[0]}</Text>
        <Text style={s.headerSub}>Driver application</Text>
      </View>
      <ScrollView contentContainerStyle={s.scroll} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.white} />}>
        <View style={s.column}>
          <View style={s.card}>
            <View style={[s.badge, { backgroundColor: look.bg }]}>
              <MaterialCommunityIcons name={look.icon} size={30} color={look.color} />
            </View>
            <Text style={s.title}>{look.title}</Text>
            <Text style={s.text}>{look.text}</Text>
            {status === "rejected" && data?.rejectionReason ? <Notice tone="error">Reason: {data.rejectionReason}</Notice> : null}
            {status === "corrections_requested" && data?.correctionNote ? <Notice tone="error">To correct: {data.correctionNote}</Notice> : null}
            {data?.driverStatus === "suspended" ? <Notice tone="error">Your driver account is suspended{data.statusReason ? `: ${data.statusReason}` : ""}.</Notice> : null}
            <Notice tone="error">{error}</Notice>

            <View style={s.meta}>
              <Meta label="Driver code" value={data?.driverCode || user?.driverCode || "—"} strong />
              <Meta label="Submitted" value={submitted && !isNaN(submitted) ? submitted.toLocaleDateString() : "—"} />
            </View>
            {data?.vehicle?.model ? <Meta label="Vehicle" value={`${data.vehicle.model} · ${data.vehicle.number || ""}`} /> : null}
          </View>

          <View style={s.card}>
            <Text style={s.section}>Documents</Text>
            {DOCS.map(([key, label]) => {
              const review = data?.documentReviews?.[key] || {};
              const refused = review.status === "rejected";
              const ok = docs[key] && !refused;
              return (
                <View key={key} style={s.docRow}>
                  {docs[key] && review.kind !== "pdf" ? <Image source={{ uri: docs[key] }} style={s.thumb} /> : <View style={[s.thumb, s.thumbEmpty]}>{docs[key] ? <MaterialCommunityIcons name="file-pdf-box" size={18} color={Colors.textSecondary} /> : null}</View>}
                  <View style={s.docText}>
                    <Text style={s.docLabel}>{label}</Text>
                    {refused ? <Text style={s.docNote}>Please replace{review.note ? `: ${review.note}` : ""}</Text> : null}
                  </View>
                  <MaterialCommunityIcons name={ok ? "check-circle" : "alert-circle-outline"} size={18} color={ok ? BRAND_GREEN : Colors.danger} />
                </View>
              );
            })}
          </View>

          {status === "rejected" || status === "corrections_requested" || status === "not_applied" ? (
            <Button title={status === "not_applied" ? "Continue application" : "Fix and resubmit"} icon="pencil-outline" variant="outline" color={Colors.primary} onPress={() => navigation.navigate("DriverRegistration")} style={s.lightBtn} />
          ) : (
            <Button title="Check status now" icon="refresh" variant="outline" onPress={onRefresh} loading={refreshing} style={s.lightBtn} />
          )}
          <Button title="Sign out" variant="ghost" color={Colors.white} icon="logout" onPress={logout} style={s.signOut} />
          <Text style={s.foot}>The status refreshes automatically every 30 seconds.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Meta({ label, value, strong }) {
  return (
    <View style={s.metaItem}>
      <Text style={s.metaLabel}>{label}</Text>
      <Text style={[s.metaValue, strong && s.metaStrong]}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.primaryDark },
  header: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 14 },
  hello: { color: Colors.white, fontSize: 20, fontWeight: "800" },
  headerSub: { color: "rgba(255,255,255,0.75)", fontSize: 13, marginTop: 2 },
  scroll: { paddingHorizontal: 16, paddingBottom: 24 },
  column: { width: "100%", maxWidth: 420, alignSelf: "center", gap: 12 },
  card: { backgroundColor: "rgba(255,255,255,0.96)", borderRadius: 18, padding: 16 },
  badge: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", alignSelf: "center", marginBottom: 10 },
  title: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, textAlign: "center" },
  text: { fontSize: 13, color: Colors.textSecondary, textAlign: "center", lineHeight: 19, marginTop: 4, marginBottom: 12 },
  meta: { flexDirection: "row", gap: 10 },
  metaItem: { flex: 1, backgroundColor: "#F6F8F9", borderRadius: 10, padding: 10, marginBottom: 8 },
  metaLabel: { fontSize: 10.5, fontWeight: "700", color: Colors.textSecondary, textTransform: "uppercase", letterSpacing: 0.4 },
  metaValue: { fontSize: 13.5, color: Colors.textPrimary, marginTop: 2 },
  metaStrong: { fontWeight: "800", letterSpacing: 0.5 },
  section: { fontSize: 14, fontWeight: "800", color: Colors.textPrimary, marginBottom: 6 },
  docRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6 },
  thumb: { width: 30, height: 30, borderRadius: 7, marginRight: 10, backgroundColor: "#E6F1F4" },
  thumbEmpty: { borderWidth: 1, borderColor: "#DFE6EA", borderStyle: "dashed", backgroundColor: "transparent" },
  docText: { flex: 1 },
  docNote: { fontSize: 11.5, color: Colors.danger, marginTop: 1 },
  docLabel: { flex: 1, fontSize: 13, color: Colors.textPrimary },
  lightBtn: { backgroundColor: "rgba(255,255,255,0.95)", borderColor: "transparent" },
  signOut: { marginTop: 0 },
  foot: { textAlign: "center", fontSize: 11.5, color: "rgba(255,255,255,0.7)" },
});
