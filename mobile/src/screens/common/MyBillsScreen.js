// Bills and invoices an administrator issued to the signed-in passenger or driver.
import React, { useCallback, useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl, Alert } from "../../ui/native";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { getMyBills } from "../../services/api";
import { shareDocumentFile } from "../../utils/documents";

const STATUS = {
  issued: { label: "Issued", color: "#15803D" },
  void: { label: "Void", color: "#B91C1C" },
  superseded: { label: "Replaced", color: "#64748B" },
};
const rwf = (n) => `${Math.round(Number(n || 0)).toLocaleString()} RWF`;
const when = (v) => (v ? new Date(v).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");

export function MyBillsScreen() {
  const [bills, setBills] = useState(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try { setError(""); setBills((await getMyBills()).data || []); }
    catch (e) { setError(e.message || "Could not load your bills"); setBills((b) => b || []); }
    finally { setRefreshing(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const open = async (b) => {
    setBusy(b._id);
    try {
      const r = await shareDocumentFile({ path: `/documents/mine/${b._id}/file`, number: b.number, format: b.format || "pdf", title: b.title });
      if (r.saved) Alert.alert("Downloaded", `${b.number} was saved by your browser.`);
    } catch (e) { Alert.alert("Could not open the bill", e.message || "Please try again."); }
    finally { setBusy(""); }
  };

  return (
    <ScrollView style={s.page} contentContainerStyle={s.body} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}>
      <Text style={s.intro}>Bills and invoices issued for your trips. Tap one to save it or share it.</Text>
      {error ? <Text style={s.error}>{error}</Text> : null}
      {bills === null ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 30 }} /> : null}
      {bills && !bills.length && !error ? (
        <View style={s.empty}>
          <MaterialCommunityIcons name="receipt-text-outline" size={34} color={Colors.textSecondary} />
          <Text style={s.emptyText}>No bills yet. When DIRECT RIDE issues a bill for one of your trips, it appears here.</Text>
        </View>
      ) : null}
      {(bills || []).map((b) => {
        const st = STATUS[b.status] || STATUS.issued;
        return (
          <TouchableOpacity key={b._id} style={s.item} onPress={() => open(b)} disabled={!!busy} testID="my-bill">
            <MaterialCommunityIcons name="file-pdf-box" size={28} color="#DC2626" />
            <View style={s.flex}>
              <Text style={s.title} numberOfLines={1}>{b.title}</Text>
              <Text style={s.meta}>{b.number} · {when(b.createdAt)}</Text>
              <Text style={[s.status, { color: st.color }]}>{st.label}{b.status === "issued" ? ` · ${rwf(b.total)}` : ""}</Text>
            </View>
            {busy === b._id ? <ActivityIndicator color={Colors.primary} /> : <MaterialCommunityIcons name="share-variant-outline" size={22} color={Colors.primary} />}
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.background },
  body: { padding: 16, paddingBottom: 40, width: "100%", maxWidth: 760, alignSelf: "center" },
  intro: { color: Colors.textSecondary, fontSize: 13, marginBottom: 12 },
  error: { color: "#B91C1C", marginBottom: 10 },
  flex: { flex: 1, minWidth: 0 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: Colors.white, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.border, marginBottom: 8 },
  title: { fontSize: 15, fontWeight: "700", color: Colors.textPrimary },
  meta: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  status: { fontSize: 12.5, fontWeight: "700", marginTop: 3 },
  empty: { alignItems: "center", gap: 10, marginTop: 40, paddingHorizontal: 20 },
  emptyText: { textAlign: "center", color: Colors.textSecondary },
});
