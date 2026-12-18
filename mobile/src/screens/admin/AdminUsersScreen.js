import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl, TextInput, Alert, ScrollView, Platform } from "react-native";
import { StatusBar } from "expo-status-bar";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { AdminMenuButton } from "../../components/AdminMenuButton";
import { getAdminUsers, updateAdminUser, deleteAdminUser } from "../../services/api";

const ROLES = ["passenger", "driver"];
const PROTECTED_ADMIN_EMAIL = "info@arrivalstayandmove.com";
const isProtectedAdmin = (u) => String(u?.email || "").toLowerCase() === PROTECTED_ADMIN_EMAIL || String(u?._id || "") === "seed-admin-1";

export function AdminUsersScreen() {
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
      setUsers(res.data || []);
    } catch (e) {
      setError(e.message || "Failed to load users");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => [u.name, u.email, u.role, u.phone].some((v) => String(v || "").toLowerCase().includes(q)));
  }, [users, query]);

  const openEdit = (user) => {
    if (isProtectedAdmin(user)) {
      Alert.alert("Not allowed", "The admin account cannot be changed.");
      return;
    }
    setEditing(user);
    setForm({ name: user.name || "", email: user.email || "", phone: user.phone || "", role: user.role === "driver" ? "driver" : "passenger" });
  };

  const saveEdit = async () => {
    if (!editing) return;
    const id = editing._id || editing.id;
    setSavingId(id);
    try {
      const res = await updateAdminUser(id, form);
      const updated = res.data || { ...editing, ...form };
      setUsers((prev) => prev.map((u) => ((u._id || u.id) === id ? { ...u, ...updated } : u)));
      setEditing(null);
    } catch (e) {
      Alert.alert("Update failed", e.message || "Could not update user");
    } finally {
      setSavingId(null);
    }
  };

  const confirmDelete = (user) => {
    const id = user._id || user.id;
    Alert.alert("Delete user", `Delete ${user.name || user.email}? This cannot be undone.`, [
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

  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
<View style={styles.header}>
        <View style={styles.headerRow}>
          <AdminMenuButton />
          <View style={styles.headerText}>
            <Text style={styles.title}>Manage Users</Text>
            <Text style={styles.subtitle}>{users.length} users</Text>
          </View>
        </View>
      </View>
      <View style={styles.searchWrap}>
        <MaterialCommunityIcons name="magnify" size={20} color={Colors.textLight} style={styles.searchIcon} />
        <TextInput style={styles.search} value={query} onChangeText={setQuery} placeholder="Search name, email, role..." autoCapitalize="none" />
        {query ? (
          <TouchableOpacity onPress={() => setQuery("")} style={styles.clearBtn} accessibilityLabel="Clear search">
            <MaterialCommunityIcons name="close" size={18} color={Colors.textLight} />
          </TouchableOpacity>
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? (
        <View style={styles.center}><ActivityIndicator color={Colors.primary} /></View>
      ) : (
        <FlatList
          contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: 20 }}
          data={filtered}
          keyExtractor={(item) => String(item._id || item.id)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          ListEmptyComponent={<Text style={styles.empty}>No users found.</Text>}
          renderItem={({ item }) => {
            const id = item._id || item.id;
            const busy = savingId === id;
            return (
              <View style={styles.userCard}>
                <View style={styles.userInfo}>
                  <Text style={styles.userName}>{item.name}</Text>
                  <Text style={styles.userEmail}>{item.email}</Text>
                  <Text style={styles.userPhone}>{item.phone || "-"}</Text>
                  <View style={[styles.rolePill, { backgroundColor: item.role === "driver" ? "#ecfdf5" : "#eef2ff" }]}>
                    <Text style={[styles.rolePillText, { color: item.role === "driver" ? Colors.success : Colors.primary }]}>{item.role}</Text>
                  </View>
                </View>
                <View style={styles.actions}>
                  {isProtectedAdmin(item) ? (
                    <View style={styles.lockBadge} accessibilityLabel="Protected admin">
                      <MaterialCommunityIcons name="lock" size={18} color={Colors.textSecondary} />
                    </View>
                  ) : (
                    <View style={styles.iconRow}>
                      <TouchableOpacity style={[styles.iconBtn, styles.editBtn]} onPress={() => openEdit(item)} disabled={busy} accessibilityLabel="Edit user">
                        <MaterialCommunityIcons name="pencil" size={20} color={Colors.primary} />
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.iconBtn, styles.deleteBtn]} onPress={() => confirmDelete(item)} disabled={busy} accessibilityLabel="Delete user">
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
                <Text style={styles.modalTitle}>Edit user</Text>
                <TouchableOpacity style={styles.iconBtn} onPress={() => setEditing(null)} accessibilityLabel="Close">
                  <MaterialCommunityIcons name="close" size={20} color={Colors.textPrimary} />
                </TouchableOpacity>
              </View>
              <TextInput style={styles.input} value={form.name} onChangeText={(v) => setForm((s) => ({ ...s, name: v }))} placeholder="Name" />
              <TextInput style={styles.input} value={form.email} onChangeText={(v) => setForm((s) => ({ ...s, email: v }))} placeholder="Email" autoCapitalize="none" />
              <TextInput style={styles.input} value={form.phone} onChangeText={(v) => setForm((s) => ({ ...s, phone: v }))} placeholder="Phone" />
              <Text style={styles.label}>Role</Text>
              <View style={styles.roleRow}>
                {ROLES.map((r) => (
                  <TouchableOpacity key={r} style={[styles.rolePick, form.role === r && styles.rolePickActive]} onPress={() => setForm((s) => ({ ...s, role: r }))} accessibilityLabel={`Set role ${r}`}>
                    <Text style={[styles.rolePickText, form.role === r && styles.rolePickTextActive]}>{r}</Text>
                  </TouchableOpacity>
                ))}
              </View>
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
  container: { flex: 1, backgroundColor: Colors.background },
header: { padding: spacing.lg, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  headerText: { flex: 1 },
  title: { fontSize: 20, fontWeight: "700", color: Colors.textPrimary },
  subtitle: { fontSize: 12, color: Colors.textSecondary, marginTop: 4 },
  searchWrap: { padding: spacing.md, paddingBottom: 8, position: "relative", justifyContent: "center" },
  searchIcon: { position: "absolute", left: 28, zIndex: 2, fontSize: 18, color: Colors.textLight },
  search: { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, paddingVertical: 12, paddingLeft: 38, paddingRight: 40, fontSize: 14 },
  clearBtn: { position: "absolute", right: 24, zIndex: 2, width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  clearText: { fontSize: 16, color: Colors.textLight },
  error: { color: Colors.danger, paddingHorizontal: spacing.md, paddingBottom: 8 },
  center: { padding: 32, alignItems: "center" },
  empty: { textAlign: "center", color: Colors.textSecondary, padding: 24 },
  userCard: { backgroundColor: Colors.white, borderRadius: radius.md, padding: spacing.md, marginBottom: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center", elevation: 1 },
  userInfo: { flex: 1, paddingRight: 12 },
  userName: { fontSize: 15, fontWeight: "600", color: Colors.textPrimary },
  userEmail: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  userPhone: { fontSize: 12, color: Colors.textLight, marginTop: 2 },
  rolePill: { alignSelf: "flex-start", marginTop: 8, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  rolePillText: { fontSize: 11, fontWeight: "700", textTransform: "capitalize" },
  actions: { alignItems: "flex-end", justifyContent: "center" },
  iconRow: { flexDirection: "row", gap: 10 },
  iconBtn: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#f3f4f6" },
  editBtn: { backgroundColor: "#eef2ff" },
  deleteBtn: { backgroundColor: "#fef2f2" },
  iconText: { fontSize: 18, color: Colors.primary, fontWeight: "700" },
  deleteIcon: { fontSize: 18 },
  lockBadge: { width: 40, height: 40, borderRadius: 12, backgroundColor: "#f8fafc", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: Colors.border },
  lockIcon: { fontSize: 16 },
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
  cancelIcon: { fontSize: 20, color: Colors.textPrimary, fontWeight: "700" },
  saveBtn: { backgroundColor: Colors.primary },
  saveIcon: { fontSize: 22, color: "#fff", fontWeight: "800" },
});
