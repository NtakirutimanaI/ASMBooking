// Messages: every conversation of the signed-in account (ride chats and support), newest first.
// Same screen for passengers, drivers and administrators.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, FlatList, TextInput, ActivityIndicator, Modal, Pressable, RefreshControl } from "../../ui/native";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { chatApi, getAdminUsers, getMyRides, getDriverRides } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { Avatar } from "../../components/chat/Avatar";
import { TypingDots } from "../../components/chat/TypingDots";
import { MessageTicks } from "../../components/chat/MessageTicks";
import { CHAT, listTime, laterStatus, ROLE_LABEL, carLine, SUPPORT_NAME } from "../../components/chat/chatUtils";
import { Pager, usePaged } from "../../components/Pager";
import { EmailComposer } from "../../components/chat/EmailComposer";
import { BrandLoader } from "../../components/BrandLoader";
import { AdminSupportScreen } from "../admin/AdminModuleScreen";

const SUPPORT_RED = "#DC2626";

// Messages. Administrators get two tabs: chats, and complaints (lost items, accidents, disputes).
export function ChatInboxScreen({ navigation, route }) {
  const { user } = useAuth();
  const [tab, setTab] = useState(route?.params?.tab || "chats");
  useEffect(() => { if (route?.params?.tab) setTab(route.params.tab); }, [route?.params?.tab]);
  if (user?.role !== "admin") return <ChatList navigation={navigation} />;
  return (
    <View style={styles.flex1}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {[["chats", "Chats", "message-text-outline"], ["complaints", "Complaints", "headset"]].map(([k, label, icon]) => {
          const on = tab === k;
          return (
            <TouchableOpacity key={k} onPress={() => setTab(k)} style={[styles.tab, on && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }} testID={`messages-tab-${k}`}>
              <MaterialCommunityIcons name={icon} size={16} color={on ? "#FFFFFF" : Colors.textSecondary} />
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {tab === "complaints" ? <AdminSupportScreen /> : <ChatList navigation={navigation} />}
    </View>
  );
}

function ChatList({ navigation }) {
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
  const [contacts, setContacts] = useState(false); // passengers and drivers: who to chat with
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
  const paged = usePaged(shown, { resetKey: `${search}|${filter}` });
  const unreadChats = items.filter((c) => c.unread > 0).length;

  const open = (c) => navigation.navigate("ChatRoom", { conversationId: c._id });

  const renderItem = ({ item: c }) => {
    const unread = c.unread > 0;
    const lm = c.lastMessage;
    const typer = typing[c._id];
    // Passengers see only the driver's car name and plate; support is just "DIRECT RIDE Support".
    const withDriver = !isAdmin && c.type === "ride" && c.counterpart?.role === "driver";
    const sub = c.type === "ride"
      ? (withDriver ? carLine(c.counterpart) : [c.ride?.ref, isAdmin ? "Ride chat" : c.counterpart?.roleLabel].filter(Boolean).join(" · "))
      : isAdmin ? `Support · ${c.counterpart?.roleLabel || ""}` : "";
    return (
      <TouchableOpacity style={[styles.item, unread && styles.itemUnread, c.type === "support" && styles.itemSupport]} onPress={() => open(c)} accessibilityRole="button" accessibilityLabel={`Conversation with ${c.title}${unread ? `, ${c.unread} unread` : ""}`}>
        <Avatar person={c.counterpart} size={50} showStatus />
        <View style={styles.itemBody}>
          <View style={styles.itemTop}>
            <Text style={[styles.name, unread && { fontWeight: "900" }, c.type === "support" && !isAdmin && { color: SUPPORT_RED }]} numberOfLines={1}>{c.type === "support" && !isAdmin ? SUPPORT_NAME : c.title}</Text>
            <Text style={[styles.time, unread && { color: CHAT.read, fontWeight: "800" }]}>{listTime(c.lastMessageAt)}</Text>
          </View>
          {c.type === "support" && isAdmin ? (
            <View style={styles.supportTagRow}><View style={styles.supportTag}><Text keepColor style={styles.supportTagText}>DIRECT RIDE SUPPORT</Text></View><Text style={styles.sub} numberOfLines={1}>{c.counterpart?.roleLabel || ""}</Text></View>
          ) : sub ? <Text style={styles.sub} numberOfLines={1}>{sub}</Text> : null}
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
        <TouchableOpacity style={styles.action} onPress={() => (isAdmin ? setPicker("chat") : setContacts(true))} testID="inbox-new-chat">
          <MaterialCommunityIcons name="message-plus-outline" size={16} color="#fff" keepColor />
          <Text keepColor style={styles.actionText}>{isAdmin ? "New message" : "New chat"}</Text>
        </TouchableOpacity>
        {user?.role !== "passenger" ? <TouchableOpacity style={styles.emailBtn} onPress={() => (isAdmin ? setPicker("email") : setEmail({ to: null }))} accessibilityRole="button" accessibilityLabel="Send email" testID="inbox-email">
          <MaterialCommunityIcons name="email-outline" size={16} color={Colors.primary} />
          <Text style={styles.emailText}>Email</Text>
        </TouchableOpacity> : null}
      </View>
      {!chat.connected && chat.enabled ? <Text style={styles.offline}>Connecting… new messages will appear when you are back online.</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? <BrandLoader /> : (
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
                    ? "Tap New chat to message a passenger of your trips or DIRECT RIDE support."
                    : "Tap New chat to message your driver or DIRECT RIDE support."}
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
      <ContactPicker
        visible={contacts}
        role={user?.role}
        supportAvatar={items.find((c) => c.type === "support")?.counterpart?.avatar || null}
        onClose={() => setContacts(false)}
        onPick={(c) => { setContacts(false); navigation.navigate("ChatRoom", c.support ? { support: true } : { rideId: c.rideId }); }}
      />
      <EmailComposer visible={!!email} to={email?.to || null} onClose={() => setEmail(null)} />
    </View>
  );
}

// Passengers and drivers: who they can chat with, shown before the chat opens. DIRECT RIDE
// support (administrators), and the driver (or passenger) of each of their bookings.
const CHAT_STATUSES = ["assigned", "time_proposed", "accepted", "arrived", "picked_up", "in_progress", "completed"];
const LIVE = ["assigned", "time_proposed", "accepted", "arrived", "picked_up", "in_progress"];
function ContactPicker({ visible, role, onClose, onPick, supportAvatar }) {
  const [rides, setRides] = useState(null);
  const isDriver = role === "driver";
  useEffect(() => {
    if (!visible) return;
    setRides(null);
    (isDriver ? getDriverRides() : getMyRides())
      .then((r) => setRides((r.data || []).filter((x) => CHAT_STATUSES.includes(x.status) && (isDriver ? x.passenger : x.driver))))
      .catch(() => setRides([]));
  }, [visible, isDriver]);
  const people = (rides || [])
    .sort((a, b) => (LIVE.includes(b.status) - LIVE.includes(a.status)) || new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
    // Passengers: each driver once (their latest booking).
    .filter((r, i, all) => isDriver || all.findIndex((x) => String(x.driver?._id || x.driver) === String(r.driver?._id || r.driver)) === i)
    .slice(0, 20)
    .map((r) => {
      const who = (isDriver ? r.passenger : r.driver) || {};
      const id = String(r._id || r.id);
      const car = !isDriver ? carLine(who, { car: r.categorySnapshot?.name, plate: r.assignedPlateNumber }) : "";
      return {
        key: id, rideId: id, live: LIVE.includes(r.status), car,
        person: { _id: who._id, name: who.name, avatar: who.profileImage },
        name: who.name || (isDriver ? "Passenger" : "Driver"),
        role: isDriver ? "Your passenger" : "Your driver",
        detail: [car, `#${id.slice(-6).toUpperCase()}`, String(r.status || "").replace(/_/g, " ")].filter(Boolean).join(" · "),
        route: [r.pickup?.address, r.dropoff?.address].filter(Boolean).join(" → "),
      };
    });
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.35)" }} onPress={onClose} />
      <View style={styles.sheet}>
        <Text style={styles.sheetTitle}>Who do you want to chat with?</Text>
        <TouchableOpacity style={[styles.pickRow, styles.itemSupport, { paddingHorizontal: 8, borderRadius: 8 }]} onPress={() => onPick({ support: true })} testID="contact-support">
          <Avatar person={{ support: true, name: SUPPORT_NAME, avatar: supportAvatar }} size={44} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.name, { color: SUPPORT_RED }]} numberOfLines={1}>{SUPPORT_NAME}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={CHAT.muted} />
        </TouchableOpacity>
        <Text style={styles.pickHead}>{isDriver ? "Passengers of your trips" : "Drivers of your bookings"}</Text>
        {!rides ? <ActivityIndicator color={Colors.primary} /> : (
          <FlatList
            data={people}
            keyExtractor={(c) => c.key}
            renderItem={({ item: c }) => (
              <TouchableOpacity style={styles.pickRow} onPress={() => onPick(c)} testID={`contact-${c.key}`}>
                <Avatar person={c.person} size={44} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={[styles.name, { flexShrink: 1 }]} numberOfLines={1}>{c.name}</Text>
                    {c.live ? <View style={styles.liveDot} /> : null}
                  </View>
                  {isDriver ? (
                    <>
                      <Text style={styles.sub} numberOfLines={1}>{c.role} · {c.detail}</Text>
                      {c.route ? <Text style={styles.sub} numberOfLines={1}>{c.route}</Text> : null}
                    </>
                  ) : c.car ? <Text style={styles.sub} numberOfLines={1}>{c.car}</Text> : null}
                </View>
                <MaterialCommunityIcons name="chevron-right" size={22} color={CHAT.muted} />
              </TouchableOpacity>
            )}
            ListEmptyComponent={<Text style={styles.emptyText}>{isDriver ? "No passenger yet: they appear here once you are assigned a trip." : "No driver yet: your driver appears here once one is assigned to your booking."}</Text>}
          />
        )}
      </View>
    </Modal>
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
  flex1: { flex: 1 },
  tabs: { flexDirection: "row", gap: 8, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#E6E8E9" },
  tab: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: "#D7DDE0" },
  tabOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { fontSize: 13.5, fontWeight: "700", color: Colors.textSecondary },
  tabTextOn: { color: "#FFFFFF" },
  // DIRECT RIDE support chats are red, so they never look like a driver or passenger chat.
  supportIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: SUPPORT_RED, alignItems: "center", justifyContent: "center" },
  supportIconBig: { width: 50, height: 50, borderRadius: 25 },
  itemSupport: { borderLeftWidth: 4, borderLeftColor: SUPPORT_RED, backgroundColor: "#FEF2F2" },
  supportTagRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 1 },
  supportTag: { backgroundColor: SUPPORT_RED, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 },
  supportTagText: { color: "#fff", fontSize: 10.5, fontWeight: "900", letterSpacing: 0.4 },
  pickHead: { fontSize: 12, fontWeight: "800", color: CHAT.muted, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 10, marginBottom: 4 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#16A34A" },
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
