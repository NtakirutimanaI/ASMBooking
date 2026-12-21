// Privacy Policy, Terms & Conditions and Rules published by administrators.
// - PolicyConsent: the mandatory checkbox on the registration screens.
// - PolicyGate: blocks the app until updated policies are accepted.
// - PoliciesScreen: read the current policies at any time.
import React, { useCallback, useEffect, useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, Modal, StyleSheet, ActivityIndicator } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { Check, LinkText, Notice, Button } from "../auth/AuthUI";
import { getPolicies, getPendingPolicies, acceptPolicies } from "../../services/api";
import { useAuth } from "../../context/AuthContext";

const TYPE_ICON = { privacy: "shield-lock-outline", terms: "file-document-outline", rules: "scale-balance" };
const when = (v) => (v ? new Date(v).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "");

// Plain-text policy with light formatting: "# " heading, "- " bullet, blank line = new paragraph.
// Text is never interpreted as HTML.
export function PolicyText({ body }) {
  const blocks = String(body || "").split(/\n{2,}/);
  return (
    <View>
      {blocks.map((block, i) => {
        const lines = block.split("\n");
        return (
          <View key={i} style={s.block}>
            {lines.map((line, j) => {
              if (/^#{1,3}\s/.test(line)) return <Text key={j} style={s.h}>{line.replace(/^#{1,3}\s/, "")}</Text>;
              if (/^[-*]\s/.test(line)) {
                return (
                  <View key={j} style={s.bulletRow}>
                    <Text style={s.bullet}>•</Text>
                    <Text style={s.p}>{line.replace(/^[-*]\s/, "")}</Text>
                  </View>
                );
              }
              return <Text key={j} style={s.p}>{line}</Text>;
            })}
          </View>
        );
      })}
    </View>
  );
}

export function PolicyViewer({ policy, onClose }) {
  return (
    <Modal visible={!!policy} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.viewer} edges={["top", "bottom"]}>
        <View style={s.viewerHead}>
          <View style={s.flex}>
            <Text style={s.viewerTitle} numberOfLines={2}>{policy?.title}</Text>
            <Text style={s.meta}>Version {policy?.version} · {when(policy?.publishedAt)}</Text>
          </View>
          <TouchableOpacity onPress={onClose} style={s.close} accessibilityLabel="Close" testID="policy-close">
            <MaterialCommunityIcons name="close" size={22} color={Colors.textPrimary} />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={s.viewerBody}>
          {policy?.summary ? <Notice tone="info">{policy.summary}</Notice> : null}
          <PolicyText body={policy?.body} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

// Published policies for a role ("passenger" when registering).
export function usePublishedPolicies(audience) {
  const [policies, setPolicies] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      const res = await getPolicies(audience);
      setPolicies(res.data || []);
    } catch (e) {
      setError(e.message || "Could not load the policies");
    } finally {
      setLoaded(true);
    }
  }, [audience]);
  useEffect(() => { load(); }, [load]);
  const required = policies.filter((p) => p.requiresAcceptance !== false);
  return { policies, required, loaded, error, reload: load, acceptedIds: required.map((p) => p._id) };
}

const joinLinks = (items, render) => items.flatMap((p, i) => {
  const sep = i === 0 ? [] : [i === items.length - 1 ? " and " : ", "];
  return [...sep, render(p)];
});

// The mandatory checkbox. Nothing is shown when no policy needs accepting.
export function PolicyConsent({ state, checked, onToggle }) {
  const [open, setOpen] = useState(null);
  if (!state.loaded) return <ActivityIndicator color={Colors.primary} style={{ marginVertical: 8 }} />;
  if (state.error) return <Notice tone="error" action={<LinkText onPress={state.reload}>Try again</LinkText>}>{state.error}</Notice>;
  if (!state.required.length) return null;
  return (
    <>
      <Check checked={checked} onToggle={onToggle}>
        I have read and accept the{" "}
        {joinLinks(state.required, (p) => <LinkText key={p._id} onPress={() => setOpen(p)}>{p.title}</LinkText>)}.
      </Check>
      <PolicyViewer policy={open} onClose={() => setOpen(null)} />
    </>
  );
}

// Shown instead of the app while a signed-in passenger or driver has policies to accept.
export function PolicyGate({ children }) {
  const { user, logout } = useAuth();
  const [pending, setPending] = useState(null);
  const [checked, setChecked] = useState(false);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const role = user?.role;

  const load = useCallback(async () => {
    if (!role || role === "admin") { setPending([]); return; }
    try {
      const res = await getPendingPolicies();
      setPending(res.data || []);
    } catch {
      setPending([]); // never lock someone out because the check itself failed
    }
  }, [role]);
  const uid = user?._id || user?.id;
  useEffect(() => { setPending(null); setChecked(false); load(); }, [load, uid]);

  if (pending === null) return <View style={s.loading}><ActivityIndicator color={Colors.primary} /></View>;
  if (!pending.length) return children;

  const accept = async () => {
    if (!checked) { setError("Tick the box to confirm you have read and accept them."); return; }
    setBusy(true); setError("");
    try {
      const res = await acceptPolicies(pending.map((p) => p._id));
      setPending(res.data?.pending || []);
      setChecked(false);
    } catch (e) {
      if (e.code === "POLICY_CHANGED") { setChecked(false); await load(); setError("The policies were just updated. Please review them again."); }
      else setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const updated = pending.some((p) => p.version > 1);
  return (
    <SafeAreaView style={s.gate} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={s.gateBody}>
        <View style={s.gateIcon}><MaterialCommunityIcons name="file-check-outline" size={30} color={Colors.primary} /></View>
        <Text style={s.gateTitle}>{updated ? "Our policies have been updated" : "Please review our policies"}</Text>
        <Text style={s.gateText}>To keep using DIRECT RIDE, read and accept the following:</Text>
        {pending.map((p) => (
          <TouchableOpacity key={p._id} style={s.item} onPress={() => setOpen(p)} testID={`policy-open-${p.type}`}>
            <MaterialCommunityIcons name={TYPE_ICON[p.type] || "file-document-outline"} size={22} color={Colors.primary} />
            <View style={s.flex}>
              <Text style={s.itemTitle}>{p.title}</Text>
              <Text style={s.meta}>Version {p.version} · {when(p.publishedAt)}</Text>
              {p.summary ? <Text style={s.itemSummary} numberOfLines={3}>{p.summary}</Text> : null}
            </View>
            <Text style={s.read}>Read</Text>
          </TouchableOpacity>
        ))}
        <Notice tone="error">{error}</Notice>
        <Check checked={checked} onToggle={() => { setChecked((v) => !v); setError(""); }}>
          I have read and accept {pending.length > 1 ? "these documents" : "this document"}.
        </Check>
        <Button title="Accept and continue" onPress={accept} loading={busy} style={s.cta} testID="policy-accept" />
        <TouchableOpacity onPress={logout} style={s.logout}><Text style={s.logoutText}>Log out</Text></TouchableOpacity>
      </ScrollView>
      <PolicyViewer policy={open} onClose={() => setOpen(null)} />
    </SafeAreaView>
  );
}

// Read-only list of the policies that apply to the signed-in user.
export function PoliciesScreen() {
  const { user } = useAuth();
  const state = usePublishedPolicies(user?.role === "driver" ? "driver" : user?.role === "passenger" ? "passenger" : undefined);
  const [open, setOpen] = useState(null);
  return (
    <ScrollView style={s.page} contentContainerStyle={s.pageBody}>
      {!state.loaded ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 30 }} /> : null}
      <Notice tone="error" action={<LinkText onPress={state.reload}>Try again</LinkText>}>{state.error}</Notice>
      {state.loaded && !state.error && !state.policies.length ? <Text style={s.empty}>No policies have been published yet.</Text> : null}
      {state.policies.map((p) => (
        <TouchableOpacity key={p._id} style={s.item} onPress={() => setOpen(p)}>
          <MaterialCommunityIcons name={TYPE_ICON[p.type] || "file-document-outline"} size={22} color={Colors.primary} />
          <View style={s.flex}>
            <Text style={s.itemTitle}>{p.title}</Text>
            <Text style={s.meta}>Version {p.version} · {when(p.publishedAt)}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={20} color={Colors.textSecondary} />
        </TouchableOpacity>
      ))}
      <PolicyViewer policy={open} onClose={() => setOpen(null)} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  block: { marginBottom: 12 },
  h: { fontSize: 16, fontWeight: "800", color: Colors.textPrimary, marginBottom: 4 },
  p: { flex: 1, fontSize: 14, lineHeight: 21, color: "#334155" },
  bulletRow: { flexDirection: "row", gap: 8, paddingLeft: 4 },
  bullet: { fontSize: 14, lineHeight: 21, color: Colors.textSecondary },
  viewer: { flex: 1, backgroundColor: Colors.white },
  viewerHead: { flexDirection: "row", alignItems: "center", gap: 10, padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  viewerTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary },
  viewerBody: { padding: 16, paddingBottom: 40, width: "100%", maxWidth: 760, alignSelf: "center" },
  close: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: Colors.lightGrey },
  meta: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: Colors.background },
  gate: { flex: 1, backgroundColor: Colors.background },
  gateBody: { padding: 20, paddingTop: 32, gap: 12, width: "100%", maxWidth: 560, alignSelf: "center" },
  gateIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: "#E6F1F4", alignItems: "center", justifyContent: "center", alignSelf: "center" },
  gateTitle: { fontSize: 21, fontWeight: "800", color: Colors.textPrimary, textAlign: "center" },
  gateText: { fontSize: 14, color: Colors.textSecondary, textAlign: "center", marginBottom: 4 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: Colors.white, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.border, marginBottom: 8 },
  itemTitle: { fontSize: 15, fontWeight: "700", color: Colors.textPrimary },
  itemSummary: { fontSize: 12.5, color: Colors.textSecondary, marginTop: 4 },
  read: { color: Colors.primary, fontWeight: "800", fontSize: 13 },
  cta: { marginTop: 4 },
  logout: { alignSelf: "center", padding: 10 },
  logoutText: { color: Colors.textSecondary, fontWeight: "700" },
  page: { flex: 1, backgroundColor: Colors.background },
  pageBody: { padding: 16, paddingBottom: 40, width: "100%", maxWidth: 760, alignSelf: "center" },
  empty: { textAlign: "center", color: Colors.textSecondary, marginTop: 30 },
});
