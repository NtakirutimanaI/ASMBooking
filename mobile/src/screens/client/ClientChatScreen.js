import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, FlatList, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { StatusBar } from "expo-status-bar";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getRideChatMessages, sendRideChatMessage } from "../../services/api";

export function ClientChatScreen({ route, navigation }) {
  const rideId = route?.params?.rideId;
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!rideId) return;
    try {
      setError("");
      const res = await getRideChatMessages(rideId);
      setMessages(res.data || []);
    } catch (e) {
      setError(e.message || "Failed to load chat");
    } finally {
      setLoading(false);
    }
  }, [rideId]);

  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);

  const send = async () => {
    if (!text.trim()) return;
    setSending(true);
    try {
      await sendRideChatMessage(rideId, text.trim());
      setText("");
      load();
    } catch (e) {
      setError(e.message || "Failed to send");
    } finally {
      setSending(false);
    }
  };

  const senderName = (sender) => {
    if (!sender) return "Unknown";
    const name = String(sender.name || "").trim();
    if (name) return name;
    return sender.role === "driver" ? "Driver" : "User";
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <StatusBar style="auto" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}>Back</Text></TouchableOpacity>
        <Text style={styles.title}>Ride chat</Text>
        <View style={{ width: 40 }} />
      </View>
      {error ? <Text style={styles.err}>{error}</Text> : null}
      {loading ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 20 }} /> : (
        <FlatList
          contentContainerStyle={{ padding: spacing.md }}
          data={messages}
          keyExtractor={(m) => String(m._id || m.id || Math.random())}
          renderItem={({ item }) => (
            <View style={styles.bubble}>
              <Text style={styles.meta}>{senderName(item.sender)} • {new Date(item.createdAt || Date.now()).toLocaleString()}</Text>
              <Text style={styles.msg}>{String(item.text || "").replace(/\ufffd/g, "").trim()}</Text>
            </View>
          )}
          ListEmptyComponent={<Text style={styles.empty}>No messages yet. Say hello to your driver/admin context.</Text>}
        />
      )}
      <View style={styles.row}>
        <TextInput style={styles.input} value={text} onChangeText={setText} placeholder="Message..." />
        <TouchableOpacity style={styles.send} onPress={send} disabled={sending}>
          {sending ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.sendText}>Send</Text>}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: spacing.lg, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  back: { color: Colors.primary, fontWeight: "700" },
  title: { fontSize: 18, fontWeight: "800" },
  err: { color: Colors.danger, padding: spacing.md },
  bubble: { backgroundColor: "#fff", padding: 10, borderRadius: 10, marginBottom: 8, borderWidth: 1, borderColor: Colors.border },
  meta: { fontSize: 10, color: Colors.textSecondary },
  msg: { marginTop: 4, color: Colors.textPrimary },
  empty: { textAlign: "center", color: Colors.textSecondary, marginTop: 24 },
  row: { flexDirection: "row", padding: spacing.md, backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: Colors.border, gap: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, padding: 10 },
  send: { backgroundColor: Colors.primary, paddingHorizontal: 16, borderRadius: 10, justifyContent: "center" },
  sendText: { color: "#fff", fontWeight: "800" },
});
