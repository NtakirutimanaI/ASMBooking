// Messages: every conversation of the signed-in account (ride chats and support), newest first.
// Same screen for passengers, drivers and administrators.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, FlatList, TextInput, ActivityIndicator, Modal, Pressable, RefreshControl } from "../../ui/native";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { chatApi, getAdminUsers } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { Avatar } from "../../components/chat/Avatar";
import { TypingDots } from "../../components/chat/TypingDots";
import { MessageTicks } from "../../components/chat/MessageTicks";
import { CHAT, listTime, laterStatus, ROLE_LABEL } from "../../components/chat/chatUtils";
import { Pager, usePaged } from "../../components/Pager";
import { EmailComposer } from "../../components/chat/EmailComposer";

export function ChatInboxScreen({ navigation }) {
  const { user } = useAuth();
  const chat = useChat();
  const isAdmin = user?.role === "admin";
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [typing, setTyping] = useState({}); // conversationId -> name
  const [picker, setPicker] = useState(false); // false | "chat" | "email" (administrators choose who)
  const [email, setEmail] = useState(null); // null closed; { to: null } support; { to: user } an administrator's email
  const reloadTimer = useRef(null);
  const typingTimers = useRef({});

  const load = useCallback(async () => {
    try {
      const res = await chatApi.conversations();
      setItems(res.data || []);
      setError("");
    } catch (e) {
      setError(e.message || "Could not load your messages");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const reloadSoon = useCallback(() => {
    clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(load, 250);
  }, [load]);

  useFocusEffect(useCallback(() => { load(); chat.refreshUnread(); }, [load])); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const offs = [
      chat.on("message", (p) => {
        reloadSoon();
        if (p.message?.mine) return;
        // They sent the message: they are no longer typing.
        clearTimeout(typingTimers.current[p.conversationId]);
        setTyping((t) => { if (!t[p.conversationId]) return t; const n = { ...t }; delete n[p.conversationId]; return n; });
      }),
      chat.on("status", (p) => setItems((list) => list.map((c) => (c.lastMessage && c.lastMessage._id === p.messageId
        ? { ...c, lastMessage: { ...c.lastMessage, status: laterStatus(c.lastMessage.status, p.status) } } : c)))),
      chat.on("typing", (p) => {
        const id = p.conversationId;
        clearTimeout(typingTimers.current[id]);
        if (!p.typing) { setTyping((t) => { const n = { ...t }; delete n[id]; return n; }); return; }
        setTyping((t) => ({ ...t, [id]: p.name }));
        typingTimers.current[id] = setTimeout(() => setTyping((t) => { const n = { ...t }; delete n[id]; return n; }), 8000);
      }),
      chat.on("presence", (p) => setItems((list) => list.map((c) => (String(c.counterpart?._id) === String(p.userId)
        ? { ...c, counterpart: { ...c.counterpart, online: !!p.online, lastSeen: p.lastSeen || null } } : c)))),
      chat.on("support-presence", (p) => setItems((list) => list.map((c) => (c.counterpart?.support ? { ...c, counterpart: { ...c.counterpart, online: !!p.online } } : c)))),
      chat.on("connect", reloadSoon),
      chat.on("resume", reloadSoon),
    ];
    return () => { offs.forEach((off) => off()); clearTimeout(reloadTimer.current); Object.values(typingTimers.current).forEach(clearTimeout); };
  }, [reloadSoon]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((c) => (filter === "unread" ? c.unread > 0 : true))
      .filter((c) => !q || [c.title, c.counterpart?.name, c.ride?.ref, ...(c.members || []).map((m) => m.name)].some((v) => String(v || "").toLowerCase().includes(q)))
      .sort((a, b) => new Date(b.lastMessageAt || 0) - new Date(a.lastMessageAt || 0));
  }, [items, search, filter]);
  const paged = usePaged(shown, { size: 10, resetKey: `${search}|${filter}` });
  const unreadChats = items.filter((c) => c.unread > 0).length;

  const open = (c) => navigation.navigate("ChatRoom", { conversationId: c._id });

  const renderItem = ({ item: c }) => {
    const unread = c.unread > 0;
    const lm = c.lastMessage;
    const typer = typing[c._id];
    const sub = c.type === "ride"
      ? [c.ride?.ref, isAdmin ? "Ride chat" : c.counterpart?.roleLabel].filter(Boolean).join(" · ")
      : isAdmin ? `Support · ${c.counterpart?.roleLabel || ""}` : "Customer support";
    return (
      <TouchableOpacity style={[styles.item, unread && styles.itemUnread]} onPress={() => open(c)} accessibilityRole="button" accessibilityLabel={`Conversation with ${c.title}${unread ? `, ${c.unread} unread` : ""}`}>
        <Avatar person={c.counterpart} size={50} showStatus />
        <View style={styles.itemBody}>
          <View style={styles.itemTop}>
            <Text style={[styles.name, unread && { fontWeight: "900" }]} numberOfLines={1}>{c.title}</Text>
            <Text style={[styles.time, unread && { color: CHAT.read, fontWeight: "800" }]}>{listTime(c.lastMessageAt)}</Text>
          </View>
          <Text style={styles.sub} numberOfLines={1}>{sub}</Text>
          <View style={styles.itemBottom}>
            {typer ? (
              <View style={styles.typingRow}><TypingDots color={CHAT.read} size={5} /><Text style={styles.typingText} numberOfLines={1}>{isAdmin || c.type === "support" ? `${typer} is typing…` : "typing…"}</Text></View>
            ) : (
              <View style={styles.previewRow}>
                {lm?.mine ? <MessageTicks status={lm.status || "sent"} size={15} /> : null}
                {lm?.kind === "image" ? <MaterialCommunityIcons name="camera" size={14} color={CHAT.muted} /> : null}
                <Text style={[styles.preview, unread && { color: CHAT.ink, fontWeight: "700" }]} numberOfLines={1}>
                  {lm?.senderName && !lm.mine ? `${lm.senderName}: ` : ""}{lm?.text || ""}
                </Text>
              </View>
            )}
            {unread ? <View style={styles.badge}><Text keepColor style={styles.badgeText}>{c.unread > 99 ? "99+" : c.unread}</Text></View> : null}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <View style={styles.searchBox}>
          <MaterialCommunityIcons name="magnify" size={18} color={CHAT.muted} />
          <TextInput style={styles.search} value={search} onChangeText={setSearch} placeholder="Search by name or booking" accessibilityLabel="Search conversations" />
          {search ? <TouchableOpacity onPress={() => setSearch("")} accessibilityLabel="Clear search"><MaterialCommunityIcons name="close-circle" size={16} color={CHAT.muted} /></TouchableOpacity> : null}
        </View>
        <TouchableOpacity style={styles.toolBtn} onPress={() => chat.setAlerts(!chat.alerts)} accessibilityLabel={chat.alerts ? "Turn off message alerts" : "Turn on message alerts"}>
          <MaterialCommunityIcons name={chat.alerts ? "bell-ring-outline" : "bell-off-outline"} size={20} color={chat.alerts ? Colors.primary : CHAT.muted} />
        </TouchableOpacity>
      </View>
      <View style={styles.chips}>
        {[["all", "All"], ["unread", `Unread${unreadChats ? ` (${unreadChats})` : ""}`]].map(([k, label]) => (
          <TouchableOpacity key={k} style={[styles.chip, filter === k && styles.chipOn]} onPress={() => setFilter(k)} accessibilityRole="button" accessibilityState={{ selected: filter === k }}>
            <Text style={[styles.chipText, filter === k && styles.chipTextOn]}>{label}</Text>
          </TouchableOpacity>
        ))}
        <View style={{ flex: 1 }} />
        {isAdmin ? (
          <TouchableOpacity style={styles.action} onPress={() => setPicker("chat")}>
            <MaterialCommunityIcons name="message-plus-outline" size={16} color="#fff" keepColor />
            <Text keepColor style={styles.actionText}>New message</Text>
          </TouchableOpacity>
        ) : user?.role === "driver" ? (
          <TouchableOpacity style={styles.action} onPress={() => navigation.navigate("ChatRoom", { support: true })}>
            <MaterialCommunityIcons name="headset" size={16} color="#fff" keepColor />
            <Text keepColor style={styles.actionText}>Contact support</Text>
          </TouchableOpacity>
        ) : null}
        {/* Passengers reach support from Safety & support. */}
        {user?.role !== "passenger" ? <TouchableOpacity style={styles.emailBtn} onPress={() => (isAdmin ? setPicker("email") : setEmail({ to: null }))} accessibilityRole="button" accessibilityLabel="Send email" testID="inbox-email">
          <MaterialCommunityIcons name="email-outline" size={16} color={Colors.primary} />
          <Text style={styles.emailText}>Email</Text>
        </TouchableOpacity> : null}
      </View>
      {!chat.connected && chat.enabled ? <Text style={styles.offline}>Connecting… new messages will appear when you are back online.</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 30 }} /> : (
        <FlatList
          data={paged.rows}
          keyExtractor={(c) => c._id}
          renderItem={renderItem}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          ListEmptyComponent={(
            <View style={styles.empty}>
              <MaterialCommunityIcons name="chat-outline" size={44} color={Colors.textLight} />
              <Text style={styles.emptyTitle}>{filter === "unread" ? "No unread messages" : search ? "No conversation matches your search" : "No messages yet"}</Text>
              <Text style={styles.emptyText}>
                {isAdmin
                  ? "Conversations from passengers and drivers appear here. Start one with New message, or from a booking."
                  : user?.role === "driver"
                    ? "Chat with your passengers from a trip, or contact DIRECT RIDE support."
                    : "Chat with your driver from a booking. For help, open Safety & support."}
              </Text>
            </View>
          )}
          ListFooterComponent={<Pager paged={paged} style={{ margin: 12 }} />}
        />
      )}
      <UserPicker
        visible={!!picker}
        title={picker === "email" ? "Send email" : "New message"}
        onClose={() => setPicker(false)}
        onPick={(u) => {
          const why = picker;
          setPicker(false);
          if (why === "email") setEmail({ to: { userId: String(u._id), name: u.name, email: u.email } });
          else navigation.navigate("ChatRoom", { supportUserId: u._id });
        }}
      />
      <EmailComposer visible={!!email} to={email?.to || null} onClose={() => setEmail(null)} />
    </View>
  );
}

// Administrators: choose a passenger or driver to message.
function UserPicker({ visible, title = "New message", onClose, onPick }) {
  const [users, setUsers] = useState([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    getAdminUsers().then((r) => setUsers((r.data || []).filter((u) => u.role === "passenger" || u.role === "driver"))).catch(() => setUsers([])).finally(() => setLoading(false));
  }, [visible]);
  const list = users.filter((u) => !q.trim() || [u.name, u.email, u.phone].some((v) => String(v || "").toLowerCase().includes(q.trim().toLowerCase()))).slice(0, 50);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.35)" }} onPress={onClose} />
      <View style={styles.sheet}>
        <Text style={styles.sheetTitle}>{title}</Text>
        <View style={[styles.searchBox, { marginBottom: 8 }]}>
          <MaterialCommunityIcons name="magnify" size={18} color={CHAT.muted} />
          <TextInput style={styles.search} value={q} onChangeText={setQ} placeholder="Search passengers and drivers" autoFocus />
        </View>
        {loading ? <ActivityIndicator color={Colors.primary} /> : (
          <FlatList
            data={list}
            keyExtractor={(u) => String(u._id)}
            renderItem={({ item: u }) => (
              <TouchableOpacity style={styles.pickRow} onPress={() => onPick(u)}>
                <Avatar person={{ _id: u._id, name: u.name, avatar: u.profileImage }} size={38} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>{u.name || "User"}</Text>
                  <Text style={styles.sub} numberOfLines={1}>{ROLE_LABEL[u.role]}{u.phone ? ` · ${u.phone}` : ""}</Text>
                </View>
              </TouchableOpacity>
            )}
            ListEmptyComponent={<Text style={styles.emptyText}>No passenger or driver found.</Text>}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  toolbar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingTop: 10 },
  searchBox: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#F0F2F5", borderRadius: 20, paddingHorizontal: 12, height: 40 },
  search: { flex: 1, fontSize: 14, paddingVertical: 0 },
  toolBtn: { padding: 8, borderRadius: 20, backgroundColor: "#F0F2F5" },
  chips: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: "#F0F2F5" },
  chipOn: { backgroundColor: "#DCF5E7" },
  chipText: { fontSize: 12, fontWeight: "700", color: CHAT.muted },
  chipTextOn: { color: "#15803D" },
  action: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: Colors.primary, borderRadius: 16, paddingHorizontal: 11, paddingVertical: 6 },
  actionText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  emailBtn: { flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1, borderColor: Colors.primary, borderRadius: 16, paddingHorizontal: 11, paddingVertical: 5, marginLeft: 6 },
  emailText: { color: Colors.primary, fontSize: 12, fontWeight: "800" },
  offline: { fontSize: 11, color: "#92400E", backgroundColor: "#FEF3C7", paddingHorizontal: 12, paddingVertical: 5 },
  error: { color: Colors.danger, paddingHorizontal: 12, paddingVertical: 4, fontSize: 12 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 10 },
  itemUnread: { backgroundColor: "#F3FBF6" },
  itemBody: { flex: 1, minWidth: 0 },
  itemTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, fontSize: 15, fontWeight: "700", color: CHAT.ink },
  time: { fontSize: 11, color: CHAT.muted },
  sub: { fontSize: 11, color: Colors.primary, fontWeight: "600", marginTop: 1 },
  itemBottom: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  previewRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 3, minWidth: 0 },
  preview: { flex: 1, fontSize: 13, color: CHAT.muted },
  typingRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  typingText: { fontSize: 13, color: CHAT.read, fontWeight: "700", flex: 1 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: CHAT.read, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  sep: { height: 1, backgroundColor: "#F1F5F9", marginLeft: 74 },
  empty: { alignItems: "center", padding: 32, gap: 8 },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: CHAT.ink, textAlign: "center" },
  emptyText: { fontSize: 12, color: CHAT.muted, textAlign: "center", maxWidth: 300 },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 14, maxHeight: "75%" },
  sheetTitle: { fontSize: 16, fontWeight: "800", color: CHAT.ink, marginBottom: 8 },
  pickRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
});
