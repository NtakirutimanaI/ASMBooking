import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl, TextInput, Alert, ScrollView } from "../../ui/native";
import { SummaryBand, Tabs } from "../../components/ui/Kit";
import { useFocusEffect } from "@react-navigation/native";
import { AdminDriversScreen } from "./AdminDriversScreen";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getAdminUsers, updateAdminUser, deleteAdminUser } from "../../services/api";
import { Pager, usePaged } from "../../components/Pager";

const ROLES = ["passenger", "driver"];
const PROTECTED_ADMIN_EMAIL = "info@directride.com";
const isProtectedAdmin = (u) => String(u?.email || "").toLowerCase() === PROTECTED_ADMIN_EMAIL || String(u?._id || "") === "seed-admin-1";

// Admin > Users: one page with Passengers, Drivers and Admins tabs. Drivers is the full driver
// management page (applications, documents, vehicles); the other two are account lists.
// Open on a tab with navigate("AdminUsers", { tab: "drivers" }).
const TABS = [["passenger", "Passengers"], ["drivers", "Drivers"], ["admin", "Admins"]];

export function AdminUsersScreen({ navigation, route }) {
  const [tab, setTab] = useState("passenger");
  useFocusEffect(useCallback(() => {
    const want = route?.params?.tab;
    if (want) { setTab(want === "passengers" ? "passenger" : want === "admins" ? "admin" : want); navigation.setParams({ tab: undefined }); }
  }, [route?.params?.tab, navigation]));
  return (
    <View style={styles.container}>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === "drivers" ? <AdminDriversScreen navigation={navigation} /> : <AccountList key={tab} role={tab} navigation={navigation} />}
    </View>
  );
}

const NOUN = { passenger: ["passenger", "passengers", "Passengers"], admin: ["admin", "admins", "Admins"] };

// Accounts of one role (passenger or admin): search, edit, message and delete.
function AccountList({ role, navigation }) {
  const [one, many, Many] = NOUN[role];
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [savingId, setSavingId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: "", email: "", phone: "", role: "passenger" });

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await getAdminUsers();
      setUsers((res.data || []).filter((u) => u.role === role));
    } catch (e) {
      setError(e.message || `Failed to load ${many}`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [role, many]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => [u.name, u.email, u.phone].some((v) => String(v || "").toLowerCase().includes(q)));
  }, [users, query]);

  const openEdit = (user) => {
    if (isProtectedAdmin(user)) {
      Alert.alert("Not allowed", "The admin account cannot be changed.");
      return;
    }
    setEditing(user);
    setForm({ name: user.name || "", email: user.email || "", phone: user.phone || "", role: user.role || role });
  };

  const saveEdit = async () => {
    if (!editing) return;
    const id = editing._id || editing.id;
    setSavingId(id);
    try {
      const res = await updateAdminUser(id, form);
      const updated = res.data || { ...editing, ...form };
      // An account given another role leaves this tab (it is on that role's tab now).
      setUsers((prev) => prev.map((u) => ((u._id || u.id) === id ? { ...u, ...updated } : u)).filter((u) => u.role === role));
      setEditing(null);
    } catch (e) {
      Alert.alert("Update failed", e.message || "Could not update user");
    } finally {
      setSavingId(null);
    }
  };

  const confirmDelete = (user) => {
    const id = user._id || user.id;
    Alert.alert(`Delete ${one}`, `Delete ${user.name || user.email}? This cannot be undone.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setSavingId(id);
          try {
            await deleteAdminUser(id);
            setUsers((prev) => prev.filter((u) => (u._id || u.id) !== id));
          } catch (e) {
            Alert.alert("Delete failed", e.message || "Could not delete user");
          } finally {
            setSavingId(null);
          }
        },
      },
    ]);
  };

  const pagedUsers = usePaged(filtered, { resetKey: query });
  return (
    <View style={styles.container}>
      <SummaryBand items={[
        { value: users.length, label: Many },
        { value: users.filter((u) => { const d = new Date(u.createdAt); const n = new Date(); return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth(); }).length, label: "New this month" },
        role === "passenger" ? { value: users.reduce((sum, u) => sum + (Number(u.totalRides) || 0), 0), label: "Trips taken" } : null,
        { value: users.filter((u) => u.accountStatus && u.accountStatus !== "active").length, label: "Not active" },
      ]} />
      <View style={styles.searchWrap}>
        <View style={styles.searchBox}>
          <MaterialCommunityIcons name="magnify" size={20} color="#7A868C" />
          <TextInput style={styles.search} value={query} onChangeText={setQuery} placeholder="Search name, email, phone" autoCapitalize="none" />
          {query ? (
            <TouchableOpacity onPress={() => setQuery("")} accessibilityLabel="Clear search">
              <MaterialCommunityIcons name="close-circle" size={18} color="#7A868C" />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? (
        <View style={styles.center}><ActivityIndicator color={Colors.primary} /></View>
      ) : (
        <FlatList
          contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: 20 }}
          data={pagedUsers.rows}
          ListFooterComponent={<Pager paged={pagedUsers} />}
          keyExtractor={(item) => String(item._id || item.id)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          ListEmptyComponent={<Text style={styles.empty}>{query ? `No ${many} match your search.` : `No ${many} yet.`}</Text>}
          renderItem={({ item }) => {
            const id = item._id || item.id;
            const busy = savingId === id;
            return (
              <View style={styles.userCard}>
                <View style={styles.userInfo}>
                  <Text style={styles.userName}>{item.name}</Text>
                  <Text style={styles.userEmail}>{item.email}</Text>
                  <Text style={styles.userPhone}>{item.phone || "-"}</Text>
                  {item.accountStatus && item.accountStatus !== "active" ? (
                    <View style={[styles.rolePill, { backgroundColor: "#FEE2E2" }]}>
                      <Text style={[styles.rolePillText, { color: "#B91C1C" }]}>{String(item.accountStatus).replace(/_/g, " ")}</Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.actions}>
                  {isProtectedAdmin(item) ? (
                    <View style={styles.lockBadge} accessibilityLabel="Protected admin">
                      <MaterialCommunityIcons name="lock" size={18} color={Colors.textSecondary} />
                    </View>
                  ) : (
                    <View style={styles.iconRow}>
                      {item.role !== "admin" ? (
                        <TouchableOpacity style={[styles.iconBtn, styles.editBtn]} onPress={() => navigation?.navigate("ChatRoom", { supportUserId: item._id || item.id })} accessibilityLabel="Message user">
                          <MaterialCommunityIcons name="chat-outline" size={20} color={Colors.primary} />
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity style={[styles.iconBtn, styles.editBtn]} onPress={() => openEdit(item)} disabled={busy} accessibilityLabel="Edit user">
                        <MaterialCommunityIcons name="pencil" size={20} color={Colors.primary} />
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.iconBtn, styles.deleteBtn]} onPress={() => confirmDelete(item)} disabled={busy} accessibilityLabel={`Delete ${one}`}>
                        <MaterialCommunityIcons name="delete-outline" size={20} color={Colors.danger} />
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              </View>
            );
          }}
        />
      )}

      {editing ? (
        <View style={styles.modalWrap}>
          <View style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 4 }}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{`Edit ${one}`}</Text>
                <TouchableOpacity style={styles.iconBtn} onPress={() => setEditing(null)} accessibilityLabel="Close">
                  <MaterialCommunityIcons name="close" size={20} color={Colors.textPrimary} />
                </TouchableOpacity>
              </View>
              <TextInput style={styles.input} value={form.name} onChangeText={(v) => setForm((s) => ({ ...s, name: v }))} placeholder="Name" />
              <TextInput style={styles.input} value={form.email} onChangeText={(v) => setForm((s) => ({ ...s, email: v }))} placeholder="Email" autoCapitalize="none" />
              <TextInput style={styles.input} value={form.phone} onChangeText={(v) => setForm((s) => ({ ...s, phone: v }))} placeholder="Phone" />
              {/* Administrators keep their role here; passengers can be made drivers and back. */}
              {role !== "admin" ? (<>
              <Text style={styles.label}>Role</Text>
              <View style={styles.roleRow}>
                {ROLES.map((r) => (
                  <TouchableOpacity key={r} style={[styles.rolePick, form.role === r && styles.rolePickActive]} onPress={() => setForm((s) => ({ ...s, role: r }))} accessibilityLabel={`Set role ${r}`}>
                    <Text style={[styles.rolePickText, form.role === r && styles.rolePickTextActive]}>{r}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              </>) : null}
              <View style={styles.modalActions}>
                <TouchableOpacity style={[styles.iconActionBtn, styles.cancelBtn]} onPress={() => setEditing(null)} accessibilityLabel="Cancel">
                  <MaterialCommunityIcons name="close" size={22} color={Colors.textPrimary} />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.iconActionBtn, styles.saveBtn]} onPress={saveEdit} disabled={!!savingId} accessibilityLabel="Save">
                  {savingId ? <ActivityIndicator size="small" color="#fff" /> : <MaterialCommunityIcons name="check" size={24} color="#fff" />}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  searchWrap: { backgroundColor: Colors.white, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#E6E8E9", marginBottom: 10 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, height: 42, borderRadius: 8, backgroundColor: "#F1F3F4" },
  search: { flex: 1, fontSize: 14, color: Colors.textPrimary },
  container: { flex: 1, backgroundColor: Colors.background },
header: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  error: { color: Colors.danger, paddingHorizontal: spacing.md, paddingBottom: 8 },
  center: { padding: 32, alignItems: "center" },
  empty: { textAlign: "center", color: Colors.textSecondary, padding: 24 },
  userCard: { backgroundColor: Colors.white, borderRadius: 14, padding: 14, marginBottom: 10, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#E9EDEF" },
  userInfo: { flex: 1, paddingRight: 12 },
  userName: { fontSize: 15, fontWeight: "600", color: Colors.textPrimary },
  userEmail: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  userPhone: { fontSize: 12, color: Colors.textLight, marginTop: 2 },
  rolePill: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 9, marginTop: 6 },
  rolePillText: { fontSize: 11, fontWeight: "700", textTransform: "capitalize" },
  actions: { alignItems: "flex-end", justifyContent: "center" },
  iconRow: { flexDirection: "row", gap: 10 },
  iconBtn: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#f3f4f6" },
  editBtn: { backgroundColor: "#eef2ff" },
  deleteBtn: { backgroundColor: "#fef2f2" },
  lockBadge: { width: 40, height: 40, borderRadius: 12, backgroundColor: "#f8fafc", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: Colors.border },
  modalWrap: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "center", alignItems: "center", padding: spacing.md, zIndex: 20 },
  modalCard: { width: "92%", maxWidth: 340, maxHeight: "88%", backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.lg, alignSelf: "center" },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  modalTitle: { fontSize: 18, fontWeight: "700", color: Colors.textPrimary },
  input: { borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, padding: 12, fontSize: 14, color: Colors.textPrimary, marginBottom: 10 },
  label: { fontSize: 13, fontWeight: "600", color: Colors.textSecondary, marginBottom: 8 },
  roleRow: { flexDirection: "row", gap: 8, marginBottom: 16, flexWrap: "wrap" },
  rolePick: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: "#f3f4f6" },
  rolePickActive: { backgroundColor: Colors.primary },
  rolePickText: { color: Colors.textSecondary, fontWeight: "600", fontSize: 12, textTransform: "capitalize" },
  rolePickTextActive: { color: "#fff" },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10 },
  iconActionBtn: { width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  cancelBtn: { backgroundColor: "#f3f4f6" },
  saveBtn: { backgroundColor: Colors.primary },
});
