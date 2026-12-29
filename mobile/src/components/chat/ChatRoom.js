// One DIRECT RIDE conversation (ride chat or support chat), the same for passengers, drivers and admins.
//
// Opened with one of: { conversationId } | { rideId } | { support: true } (own support chat) |
// { supportUserId } (administrators: a passenger's or driver's support chat).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList, TextInput, ActivityIndicator,
  KeyboardAvoidingView, Platform, Image, Modal, ScrollView, AppState, Alert, Linking, Pressable,
} from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { useIsFocused } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { chatApi } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { Avatar } from "./Avatar";
import { TypingBubble } from "./TypingDots";
import { MessageTicks } from "./MessageTicks";
import { CHAT, EMOJIS, dayLabel, laterStatus, lastSeenText, timeOf, carLine, SUPPORT_NAME } from "./chatUtils";
import { BrandLoader } from "../BrandLoader";
import { CallButton, useSupportPhone } from "../CallButton";

const MAX_TEXT = 2000;
const TYPING_SAFETY_MS = 8000; // hide "typing" if the stop event never arrives

function mergeMessages(prev, incoming) {
  const byId = new Map(prev.map((m) => [m._id, m]));
  incoming.forEach((m) => {
    const old = byId.get(m._id);
    byId.set(m._id, old ? { ...old, ...m, status: laterStatus(old.status, m.status) } : m);
  });
  return [...byId.values()].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
}

export function ChatRoom({ params = {}, navigation }) {
  const { user } = useAuth();
  const chat = useChat();
  const isFocused = useIsFocused();
  const myId = String(user?._id || user?.id || "");
  const isAdmin = user?.role === "admin";
  const supportPhone = useSupportPhone();

  const [conv, setConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [outbox, setOutbox] = useState([]);
  const [typers, setTypers] = useState({}); // userId -> name
  const [text, setText] = useState("");
  const [showEmoji, setShowEmoji] = useState(false);
  const [info, setInfo] = useState(false);
  const [viewer, setViewer] = useState(null); // large photo
  const convId = conv?._id || null;
  const typingTimers = useRef({});
  const myTyping = useRef({ on: false, last: 0, timer: null });
  const readSentFor = useRef(null);
  const inputRef = useRef(null);

  // ---- open the conversation ---------------------------------------------------------------
  const openConversation = useCallback(async () => {
    if (params.conversationId) return (await chatApi.get(params.conversationId)).data;
    if (params.rideId) return (await chatApi.openRide(params.rideId)).data;
    if (params.supportUserId || params.support) return (await chatApi.openSupport(params.supportUserId)).data;
    throw new Error("Choose a conversation from Messages.");
  }, [params.conversationId, params.rideId, params.supportUserId, params.support]);

  useEffect(() => {
    let alive = true;
    setLoading(true); setError(""); setMessages([]); setConv(null);
    openConversation()
      .then((c) => { if (alive) setConv(c); })
      .catch((e) => { if (alive) { setError(e.message || "Could not open this conversation"); setLoading(false); } });
    return () => { alive = false; };
  }, [openConversation]);

  const refreshConv = useCallback(async () => {
    if (!convId) return;
    try { setConv((await chatApi.get(convId)).data); } catch { /* keep the header as it was */ }
  }, [convId]);

  const loadLatest = useCallback(async () => {
    if (!convId) return;
    try {
      const res = await chatApi.messages(convId);
      setMessages((prev) => mergeMessages(prev, res.data || []));
      setHasMore(!!res.hasMore);
      setError("");
    } catch (e) {
      setError(e.message || "Could not load messages");
    } finally {
      setLoading(false);
    }
  }, [convId]);

  const loadEarlier = useCallback(async () => {
    if (!convId || !hasMore || loadingMore || !messages.length) return;
    setLoadingMore(true);
    try {
      const res = await chatApi.messages(convId, messages[0].createdAt);
      setMessages((prev) => mergeMessages(prev, res.data || []));
      setHasMore(!!res.hasMore);
    } catch { /* try again on the next scroll */ } finally { setLoadingMore(false); }
  }, [convId, hasMore, loadingMore, messages]);

  // ---- live updates ------------------------------------------------------------------------
  const clearTyper = useCallback((uid) => {
    clearTimeout(typingTimers.current[uid]);
    delete typingTimers.current[uid];
    setTypers((t) => { if (!(uid in t)) return t; const n = { ...t }; delete n[uid]; return n; });
  }, []);

  const updatePerson = useCallback((uid, patch) => {
    setConv((c) => {
      if (!c) return c;
      const fix = (p) => (p && String(p._id) === String(uid) ? { ...p, ...patch } : p);
      return { ...c, counterpart: fix(c.counterpart), members: (c.members || []).map(fix) };
    });
  }, []);

  useEffect(() => {
    if (!convId) return undefined;
    chat.join(convId);
    loadLatest();
    setOutbox(chat.pendingFor(convId));
    const offs = [
      chat.on("connect", () => { chat.join(convId); loadLatest(); refreshConv(); }),
      chat.on("resume", () => { loadLatest(); readSentFor.current = null; }),
      chat.on("message", (p) => {
        if (p.conversationId !== convId) return;
        setMessages((prev) => mergeMessages(prev, [p.message]));
        if (!p.message.mine) clearTyper(String(p.message.sender?._id)); // they sent it: no longer typing
      }),
      chat.on("sent", (p) => {
        if (p.conversationId !== convId) return;
        if (p.message) setMessages((prev) => mergeMessages(prev, [p.message]));
        setOutbox(chat.pendingFor(convId));
      }),
      chat.on("outbox", (cid) => { if (cid === convId) setOutbox(chat.pendingFor(convId)); }),
      chat.on("status", (p) => {
        if (p.conversationId !== convId) return;
        setMessages((prev) => prev.map((m) => (m._id === p.messageId ? { ...m, status: laterStatus(m.status, p.status) } : m)));
      }),
      chat.on("typing", (p) => {
        if (p.conversationId !== convId || String(p.userId) === myId) return;
        const uid = String(p.userId);
        if (!p.typing) { clearTyper(uid); return; }
        setTypers((t) => ({ ...t, [uid]: p.name || "Someone" }));
        clearTimeout(typingTimers.current[uid]);
        typingTimers.current[uid] = setTimeout(() => clearTyper(uid), TYPING_SAFETY_MS);
      }),
      chat.on("presence", (p) => updatePerson(p.userId, { online: !!p.online, lastSeen: p.online ? null : p.lastSeen })),
      chat.on("support-presence", (p) => updatePerson("support", { online: !!p.online })),
      chat.on("disconnect", () => { Object.keys(typingTimers.current).forEach(clearTyper); }),
    ];
    return () => {
      offs.forEach((off) => off());
      const st = myTyping.current;
      clearTimeout(st.timer);
      if (st.on) { st.on = false; chat.typing(convId, false); }
      Object.keys(typingTimers.current).forEach((k) => clearTimeout(typingTimers.current[k]));
      typingTimers.current = {};
      chat.leave(convId);
    };
  }, [convId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- read receipts: only while this conversation is on screen ------------------------------
  useEffect(() => {
    chat.setActive(isFocused ? convId : null);
    return () => chat.setActive(null);
  }, [isFocused, convId]); // eslint-disable-line react-hooks/exhaustive-deps

  const lastIncoming = useMemo(() => [...messages].reverse().find((m) => !m.mine), [messages]);
  useEffect(() => {
    if (!isFocused || !convId || !lastIncoming || AppState.currentState !== "active") return;
    if (readSentFor.current === lastIncoming._id) return;
    readSentFor.current = lastIncoming._id;
    chat.markRead(convId);
  }, [isFocused, convId, lastIncoming]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- typing (mine) -----------------------------------------------------------------------
  const stopTyping = useCallback(() => {
    const st = myTyping.current;
    clearTimeout(st.timer);
    if (st.on && convId) { st.on = false; chat.typing(convId, false); }
  }, [convId, chat]);

  const onChangeText = (v) => {
    setText(v);
    if (!convId) return;
    const st = myTyping.current;
    if (!v.trim()) { stopTyping(); return; }
    const now = Date.now();
    if (!st.on || now - st.last > 3000) { chat.typing(convId, true); st.on = true; st.last = now; }
    clearTimeout(st.timer);
    st.timer = setTimeout(stopTyping, 2500);
  };

  // ---- sending -----------------------------------------------------------------------------
  const canWrite = !!convId && !(conv?.type === "ride" && conv?.counterpart?.placeholder && !isAdmin);

  const onSend = () => {
    const t = text.trim();
    if (!t || !canWrite) return;
    if (t.length > MAX_TEXT) { Alert.alert("Message too long", `Messages can be up to ${MAX_TEXT} characters.`); return; }
    setText("");
    stopTyping();
    chat.send(convId, { text: t });
    setOutbox(chat.pendingFor(convId));
  };

  const onAttach = async () => {
    if (!canWrite) return;
    try {
      if (Platform.OS !== "web") {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) { Alert.alert("Permission needed", "Allow photo access to send a picture."); return; }
      }
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 });
      if (r.canceled || !r.assets?.[0]) return;
      const a = r.assets[0];
      chat.send(convId, { text: "", image: { uri: a.uri, name: a.fileName || "photo.jpg", type: a.mimeType || "image/jpeg" } });
      setOutbox(chat.pendingFor(convId));
    } catch (e) {
      Alert.alert("Photo not sent", e.message || "Could not open your photos.");
    }
  };

  const onFailedPress = (item) => {
    Alert.alert("Message not sent", item.error || "The message could not be sent.", [
      { text: "Delete", style: "destructive", onPress: () => chat.discard(item.clientId) },
      { text: "Cancel", style: "cancel" },
      { text: "Retry", onPress: () => chat.retry(item.clientId) },
    ]);
  };

  // ---- rows: messages + messages still in the outbox, with day separators (newest first) -----
  const rows = useMemo(() => {
    const stored = new Set(messages.map((m) => m.clientId).filter(Boolean));
    const local = outbox.filter((o) => !stored.has(o.clientId)).map((o) => ({
      _id: `local-${o.clientId}`, clientId: o.clientId, mine: true, local: true,
      kind: o.image || o.attachment ? "image" : "text", text: o.text,
      attachment: o.attachment || (o.image ? { url: o.image.uri } : null),
      createdAt: new Date(o.createdAt).toISOString(), status: o.status, error: o.error,
      sender: { _id: myId, name: user?.name },
    }));
    const all = [...messages, ...local];
    const out = [];
    let lastDay = null;
    all.forEach((m, i) => {
      const day = dayLabel(m.createdAt);
      if (day !== lastDay) { out.push({ _id: `day-${m.createdAt}`, separator: day }); lastDay = day; }
      const next = all[i + 1];
      const prev = all[i - 1];
      const senderKey = (x) => (x ? `${x.mine}-${x.sender?._id}` : null);
      out.push({ ...m, firstOfGroup: senderKey(prev) !== senderKey(m) || dayLabel(prev.createdAt) !== day, lastOfGroup: senderKey(next) !== senderKey(m) || (next && dayLabel(next.createdAt) !== day) });
    });
    return out.reverse();
  }, [messages, outbox, myId, user?.name]);

  // ---- header ------------------------------------------------------------------------------
  const cp = conv?.counterpart;
  const typingNames = Object.values(typers);
  const isGroupView = isAdmin && conv?.type === "ride";
  // Passengers and drivers see only the essentials: "DIRECT RIDE Support", or the driver's
  // name with the car name and plate number.
  const simpleSupport = !isAdmin && conv?.type === "support";
  const simpleDriver = !isAdmin && conv?.type === "ride" && cp?.role === "driver";
  const subtitle = (simpleSupport || simpleDriver) ? (typingNames.length ? "typing…" : "") : typingNames.length
    ? (isGroupView || conv?.type === "support" && isAdmin ? `${typingNames[0]} is typing…` : "typing…")
    : cp?.placeholder ? "Waiting for a driver to be assigned"
      : cp?.support ? (cp.online ? "Online · usually replies quickly" : "We will reply as soon as possible")
        : lastSeenText(cp);
  const detailLine = (() => {
    if (!conv || simpleSupport) return "";
    if (simpleDriver) return carLine(cp);
    const bits = [];
    if (cp?.role === "driver" && cp.vehicle) {
      const v = cp.vehicle;
      const car = v.category || v.type || v.model;
      if (car) bits.push(car.charAt(0).toUpperCase() + car.slice(1));
      if (v.plate) bits.push(v.plate);
    }
    if (conv.ride?.ref) bits.push(conv.ride.ref);
    if (!bits.length && cp?.roleLabel && !cp?.support) bits.push(cp.roleLabel);
    return bits.join(" · ");
  })();
  const title = isGroupView ? conv?.title || cp?.name : cp?.name;

  const goBack = () => {
    if (navigation?.canGoBack?.()) navigation.goBack();
    else navigation?.navigate?.("Messages");
  };

  // ---- rendering ---------------------------------------------------------------------------
  const renderItem = ({ item }) => {
    if (item.separator) {
      return <View style={styles.dayWrap}><Text style={styles.day}>{item.separator}</Text></View>;
    }
    const mine = item.mine;
    const showName = !mine && item.firstOfGroup && (isGroupView || (cp && String(item.sender?._id) !== String(cp._id)));
    const showAvatar = !mine && item.lastOfGroup;
    const failed = item.status === "failed";
    const bubble = (
      <View style={[styles.bubble, mine ? styles.mine : styles.theirs, mine && item.lastOfGroup && styles.mineTail, !mine && item.lastOfGroup && styles.theirsTail, failed && styles.failedBubble]}>
        {showName ? <Text style={[styles.sender, { color: item.sender?.role === "driver" ? "#B45309" : item.sender?.role === "admin" ? Colors.primary : "#15803D" }]} numberOfLines={1}>{item.sender?.name}</Text> : null}
        {item.kind === "image" && item.attachment?.url ? (
          <TouchableOpacity activeOpacity={0.85} onPress={() => setViewer({ uri: item.attachment.url, title: mine ? "You" : item.sender?.name })}>
            <Image source={{ uri: item.attachment.url }} style={styles.photo} resizeMode="cover" accessibilityLabel="Photo" />
            {item.local && item.status === "pending" ? <View style={styles.photoBusy}><ActivityIndicator color="#fff" /></View> : null}
          </TouchableOpacity>
        ) : null}
        {item.text ? <Text style={styles.msgText} selectable>{item.text}</Text> : null}
        <View style={styles.metaRow}>
          <Text style={styles.time}>{timeOf(item.createdAt)}</Text>
          {mine ? <MessageTicks status={item.status || "sent"} size={15} /> : null}
        </View>
      </View>
    );
    return (
      <View style={[styles.row, mine ? styles.rowMine : styles.rowTheirs, item.lastOfGroup && { marginBottom: 6 }]}>
        {!mine ? <View style={styles.sideAvatar}>{showAvatar ? <Avatar person={item.sender} size={26} /> : null}</View> : null}
        <View style={{ maxWidth: "80%", alignItems: mine ? "flex-end" : "flex-start" }}>
          {failed ? <Pressable onPress={() => onFailedPress(item)} accessibilityRole="button" accessibilityLabel="Message not sent. Tap to retry">{bubble}</Pressable> : bubble}
          {failed ? <Text style={styles.failedText} onPress={() => onFailedPress(item)}>{item.error || "Not sent."} </Text> : null}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={[styles.header, conv?.type === "support" && styles.headerSupport]}>
        <TouchableOpacity onPress={goBack} style={styles.headerBtn} accessibilityRole="button" accessibilityLabel="Back" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <MaterialCommunityIcons name="arrow-left" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        {conv ? (
          <TouchableOpacity style={styles.headerMain} onPress={() => setInfo(true)} accessibilityRole="button" accessibilityLabel="Contact details">
            <TouchableOpacity onPress={() => (cp?.avatar ? setViewer({ uri: cp.avatar, title: cp.name }) : setInfo(true))} accessibilityLabel="View profile photo">
              <Avatar person={cp} size={40} showStatus />
            </TouchableOpacity>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.headerName, conv?.type === "support" && { color: "#DC2626" }]} numberOfLines={1}>{simpleSupport ? SUPPORT_NAME : title}</Text>
              {subtitle ? <Text style={[styles.headerSub, typingNames.length ? { color: CHAT.read, fontWeight: "700" } : cp?.online ? { color: "#15803D" } : null]} numberOfLines={1}>{subtitle}</Text> : null}
              {detailLine ? <Text style={styles.headerDetail} numberOfLines={1}>{detailLine}</Text> : null}
            </View>
          </TouchableOpacity>
        ) : <View style={{ flex: 1 }}><Text style={styles.headerName}>Messages</Text></View>}
        {/* Passengers and drivers can phone support straight from the support chat */}
        {conv?.type === "support" && !isAdmin ? <CallButton phone={supportPhone} icon label="Call support" style={{ marginRight: 2 }} testID="chat-call-support" /> : null}
        {conv ? (
          <TouchableOpacity onPress={() => setInfo(true)} style={styles.headerBtn} accessibilityLabel="Contact details">
            <MaterialCommunityIcons name="information-outline" size={22} color={Colors.textPrimary} />
          </TouchableOpacity>
        ) : null}
      </View>
      {!chat.connected && chat.enabled ? (
        <View style={styles.offline}><MaterialCommunityIcons name="wifi-off" size={14} color="#92400E" keepColor /><Text keepColor style={styles.offlineText}>Connecting… messages will be sent when you are back online</Text></View>
      ) : null}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.body}>
          {loading ? (
            <BrandLoader />
          ) : error && !conv ? (
            <View style={styles.center}>
              <MaterialCommunityIcons name="chat-alert-outline" size={40} color={Colors.textLight} />
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation?.navigate?.("Messages")}><Text keepColor style={styles.primaryBtnText}>Open Messages</Text></TouchableOpacity>
            </View>
          ) : (
            <FlatList
              inverted
              data={rows}
              keyExtractor={(m) => m._id}
              renderItem={renderItem}
              contentContainerStyle={{ paddingHorizontal: 8, paddingVertical: 8 }}
              onEndReached={loadEarlier}
              onEndReachedThreshold={0.3}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={typingNames.length ? <TypingBubble name={isGroupView || isAdmin ? typingNames[0] : null} /> : null}
              ListFooterComponent={loadingMore ? <ActivityIndicator style={{ margin: 10 }} color={Colors.primary} /> : null}
              ListEmptyComponent={(
                <View style={styles.center}>
                  <Avatar person={cp} size={64} />
                  <Text style={styles.emptyTitle}>{cp?.placeholder ? "No driver yet" : simpleSupport ? SUPPORT_NAME : simpleDriver ? cp?.name || "Driver" : `Say hello to ${cp?.name || "them"} 👋`}</Text>
                  {simpleDriver && detailLine ? <Text style={styles.emptyWho}>{detailLine}</Text> : null}
                  {!cp?.placeholder && !simpleSupport && !simpleDriver ? (
                    <Text style={styles.emptyWho}>
                      {cp?.support ? "DIRECT RIDE support · administrators" : [conv?.type === "ride" ? (cp?.role === "driver" ? "Your driver" : cp?.role === "passenger" ? "Your passenger" : cp?.roleLabel) : cp?.roleLabel, detailLine].filter(Boolean).join(" · ")}
                    </Text>
                  ) : null}
                  {simpleSupport || simpleDriver ? null : <Text style={styles.emptyText}>{cp?.placeholder ? "You can chat as soon as a driver is assigned to this booking." : "Messages are delivered instantly. You will see ✓ when sent, ✓✓ when delivered and green ✓✓ when read."}</Text>}
                </View>
              )}
            />
          )}
          {error && conv ? <Text style={styles.inlineError}>{error}</Text> : null}
        </View>

        {showEmoji ? (
          <View style={styles.emojiBar}>
            {EMOJIS.map((e) => (
              <TouchableOpacity key={e} onPress={() => onChangeText(text + e)} style={styles.emojiBtn} accessibilityLabel={`Insert ${e}`}><Text style={{ fontSize: 22 }}>{e}</Text></TouchableOpacity>
            ))}
          </View>
        ) : null}

        <View style={styles.composer}>
          <View style={styles.inputWrap}>
            <TouchableOpacity onPress={() => setShowEmoji((v) => !v)} style={styles.iconBtn} accessibilityLabel="Emoji" disabled={!canWrite}>
              <MaterialCommunityIcons name={showEmoji ? "keyboard-outline" : "emoticon-happy-outline"} size={22} color={CHAT.muted} />
            </TouchableOpacity>
            <TextInput
              ref={inputRef}
              style={styles.input}
              value={text}
              onChangeText={onChangeText}
              placeholder={canWrite ? "Message" : "Chat opens when a driver is assigned"}
              editable={canWrite}
              multiline
              maxLength={MAX_TEXT}
              onBlur={stopTyping}
              accessibilityLabel="Message"
            />
            <TouchableOpacity onPress={onAttach} style={styles.iconBtn} accessibilityLabel="Send a photo" disabled={!canWrite}>
              <MaterialCommunityIcons name="camera-outline" size={22} color={CHAT.muted} />
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={[styles.sendBtn, (!text.trim() || !canWrite) && { opacity: 0.5 }]} onPress={onSend} disabled={!text.trim() || !canWrite} accessibilityRole="button" accessibilityLabel="Send">
            <MaterialCommunityIcons name="send" size={20} color="#fff" keepColor />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <ContactInfo visible={info} conv={conv} isAdmin={isAdmin} role={user?.role} typing={typingNames.length > 0} onClose={() => setInfo(false)} onPhoto={(p) => p.avatar && setViewer({ uri: p.avatar, title: p.name })} navigation={navigation} />

      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <View style={styles.viewer}>
          <View style={styles.viewerBar}>
            <Text keepColor style={styles.viewerTitle} numberOfLines={1}>{viewer?.title || ""}</Text>
            <TouchableOpacity onPress={() => setViewer(null)} accessibilityLabel="Close photo" style={{ padding: 8 }}>
              <MaterialCommunityIcons name="close" size={26} color="#fff" keepColor />
            </TouchableOpacity>
          </View>
          {viewer ? <Image source={{ uri: viewer.uri }} style={{ flex: 1 }} resizeMode="contain" /> : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function InfoRow({ icon, label, value, onPress }) {
  if (!value) return null;
  return (
    <TouchableOpacity disabled={!onPress} onPress={onPress} style={styles.infoRow}>
      <MaterialCommunityIcons name={icon} size={18} color={Colors.primary} />
      <View style={{ flex: 1 }}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={[styles.infoValue, onPress && { color: Colors.primary }]}>{value}</Text>
      </View>
    </TouchableOpacity>
  );
}

function PersonCard({ p, onPhoto, showContact }) {
  if (!p) return null;
  const v = p.vehicle || {};
  return (
    <View style={styles.personCard}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <TouchableOpacity onPress={() => onPhoto(p)} disabled={!p.avatar}><Avatar person={p} size={56} showStatus /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.personName}>{p.name}</Text>
          <Text style={styles.personRole}>{p.support ? "Customer support" : p.roleLabel}</Text>
          {!p.placeholder ? <Text style={[styles.personRole, p.online && { color: "#15803D" }]}>{p.support ? (p.online ? "Online" : "Offline") : lastSeenText(p)}</Text> : null}
        </View>
      </View>
      {showContact ? <InfoRow icon="phone-outline" label="Phone" value={p.phone} onPress={p.phone ? () => Linking.openURL(`tel:${p.phone}`) : null} /> : null}
      {showContact ? <InfoRow icon="email-outline" label="Email" value={p.email} /> : null}
      {p.role === "driver" ? (
        <>
          <InfoRow icon="car-outline" label="Vehicle" value={[v.category || v.type, v.model, v.color].filter(Boolean).map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join(" · ")} />
          <InfoRow icon="card-text-outline" label="Plate number" value={v.plate} />
        </>
      ) : null}
    </View>
  );
}

function ContactInfo({ visible, conv, isAdmin, role, onClose, onPhoto, navigation }) {
  if (!conv) return null;
  const people = isAdmin && conv.type === "ride" ? conv.members || [] : [conv.counterpart];
  const ride = conv.ride;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.sheetHandle} />
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
          <Text style={styles.sheetTitle}>{conv.type === "support" ? "Support conversation" : "Ride conversation"}</Text>
          {people.map((p) => <PersonCard key={p?._id || "x"} p={p} onPhoto={onPhoto} showContact={isAdmin} />)}
          {ride ? (
            <View style={styles.personCard}>
              <Text style={styles.infoLabel}>Booking</Text>
              <InfoRow icon="pound" label="Reference" value={ride.ref} />
              <InfoRow icon="progress-check" label="Status" value={ride.status ? ride.status.replace(/_/g, " ") : null} />
              <InfoRow icon="map-marker-outline" label="Pickup" value={ride.pickup} />
              <InfoRow icon="flag-checkered" label="Drop-off" value={ride.dropoff} />
              <InfoRow icon="car-info" label="Vehicle category" value={ride.category} />
              {role === "passenger" ? (
                <TouchableOpacity style={styles.primaryBtn} onPress={() => { onClose(); navigation?.navigate?.("ClientRideDetails", { rideId: ride._id }); }}>
                  <Text keepColor style={styles.primaryBtnText}>Open booking</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // DIRECT RIDE support chats are marked red (driver and passenger chats are not).
  headerSupport: { borderBottomWidth: 3, borderBottomColor: "#DC2626", backgroundColor: "#FEF2F2" },
  supportAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#DC2626", alignItems: "center", justifyContent: "center" },
  emptyWho: { fontSize: 13.5, fontWeight: "700", color: Colors.primary, marginTop: 4, textAlign: "center" },
  safe: { flex: 1, backgroundColor: "#fff" },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 6, paddingVertical: 6, gap: 4, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: Colors.border },
  headerBtn: { padding: 8 },
  headerMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minWidth: 0 },
  headerName: { fontSize: 16, fontWeight: "800", color: CHAT.ink },
  headerSub: { fontSize: 12, color: CHAT.muted, marginTop: 1 },
  headerDetail: { fontSize: 11, color: Colors.primary, fontWeight: "700", marginTop: 1 },
  offline: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#FEF3C7", paddingHorizontal: 12, paddingVertical: 5 },
  offlineText: { fontSize: 11, color: "#92400E", flex: 1 },
  body: { flex: 1, backgroundColor: CHAT.wallpaper },
  center: { alignItems: "center", padding: 24, gap: 10 },
  errorText: { color: Colors.textSecondary, textAlign: "center" },
  inlineError: { color: Colors.danger, fontSize: 12, textAlign: "center", paddingVertical: 4, backgroundColor: "#fff" },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: CHAT.ink, textAlign: "center" },
  emptyText: { fontSize: 12, color: CHAT.muted, textAlign: "center", maxWidth: 300 },
  dayWrap: { alignItems: "center", marginVertical: 8 },
  day: { fontSize: 11, color: CHAT.muted, backgroundColor: "#fff", paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8, overflow: "hidden", fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "flex-end", marginBottom: 2 },
  rowMine: { justifyContent: "flex-end" },
  rowTheirs: { justifyContent: "flex-start" },
  sideAvatar: { width: 30, marginRight: 2, alignItems: "flex-start" },
  bubble: { borderRadius: 14, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 4, shadowColor: "#000", shadowOpacity: 0.05, shadowRadius: 1, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  mine: { backgroundColor: CHAT.mine },
  theirs: { backgroundColor: CHAT.theirs },
  mineTail: { borderBottomRightRadius: 4 },
  theirsTail: { borderBottomLeftRadius: 4 },
  failedBubble: { borderWidth: 1, borderColor: "#FCA5A5" },
  sender: { fontSize: 12, fontWeight: "800", marginBottom: 2 },
  msgText: { fontSize: 15, color: CHAT.ink, lineHeight: 20 },
  metaRow: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 3, marginTop: 1 },
  time: { fontSize: 10, color: CHAT.muted },
  failedText: { fontSize: 11, color: Colors.danger, marginTop: 2, marginRight: 4 },
  photo: { width: 220, height: 220, borderRadius: 10, marginBottom: 4, backgroundColor: "#cfd8dc" },
  photoBusy: { position: "absolute", left: 0, right: 0, top: 0, bottom: 4, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.25)", borderRadius: 10 },
  emojiBar: { flexDirection: "row", flexWrap: "wrap", backgroundColor: "#fff", paddingHorizontal: 6, paddingVertical: 4, borderTopWidth: 1, borderTopColor: Colors.border },
  emojiBtn: { padding: 5 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 6, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: CHAT.wallpaper },
  inputWrap: { flex: 1, flexDirection: "row", alignItems: "flex-end", backgroundColor: "#fff", borderRadius: 22, paddingHorizontal: 4, minHeight: 44 },
  iconBtn: { padding: 9 },
  input: { flex: 1, fontSize: 15, maxHeight: 110, paddingTop: Platform.OS === "ios" ? 12 : 9, paddingBottom: Platform.OS === "ios" ? 12 : 9, color: CHAT.ink },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  primaryBtn: { backgroundColor: Colors.primary, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16, alignItems: "center", marginTop: 6 },
  primaryBtnText: { color: "#fff", fontWeight: "800" },
  viewer: { flex: 1, backgroundColor: "#000" },
  viewerBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: Platform.OS === "ios" ? 50 : 24, paddingHorizontal: 12 },
  viewerTitle: { color: "#fff", fontSize: 16, fontWeight: "700", flex: 1 },
  sheetBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 18, borderTopRightRadius: 18, maxHeight: "75%" },
  sheetHandle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#CBD5E1", marginTop: 8 },
  sheetTitle: { fontSize: 16, fontWeight: "800", color: CHAT.ink },
  personCard: { borderWidth: 1, borderColor: Colors.border, borderRadius: 12, padding: 12, gap: 8 },
  personName: { fontSize: 16, fontWeight: "800", color: CHAT.ink },
  personRole: { fontSize: 12, color: CHAT.muted, marginTop: 1 },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  infoLabel: { fontSize: 11, color: CHAT.muted, fontWeight: "700", textTransform: "uppercase" },
  infoValue: { fontSize: 14, color: CHAT.ink },
});

