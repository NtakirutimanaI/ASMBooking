import React, { useCallback, useEffect, useState } from "react";
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList, TextInput,
  ActivityIndicator, KeyboardAvoidingView, Platform, SafeAreaView, StatusBar,
} from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing } from "../../theme/colors";
import { getRideChatMessages, sendRideChatMessage } from "../../services/api";

const NAVY = "#101C32";
const GREEN = "#16A34A";
const BACKGROUND = "#F5F7FA";
const MUTED = "#64748B";
const WHITE = "#FFFFFF";

export function DriverChatScreen({ route, navigation }) {
  const rideId = route?.params?.rideId;
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!rideId) return;
    try {
      setError("");
      const res = await getRideChatMessages(rideId);
      setMessages(Array.isArray(res.data) ? res.data : []);
    } catch (e) {
      setError(e.message || "Failed to load chat");
    } finally {
      setLoading(false);
    }
  }, [rideId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [load]);

  const send = async () => {
    if (!text.trim()) return;
    try {
      await sendRideChatMessage(rideId, text.trim());
      setText("");
      load();
    } catch (e) {
      setError(e.message || "Failed to send");
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="dark-content" backgroundColor={WHITE} />
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton} accessibilityLabel="Go back">
            <MaterialCommunityIcons name="chevron-left" size={24} color={NAVY} />
          </TouchableOpacity>
          <Text style={styles.title}>Ride chat</Text>
          <View style={{ width: 44 }} />
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={GREEN} />
          </View>
        ) : (
          <FlatList
            contentContainerStyle={{ padding: spacing.md }}
            data={messages}
            keyExtractor={(m) => String(m._id || m.id || Math.random())}
            renderItem={({ item }) => (
              <View style={[styles.bubble, styles.bubbleMe]}>
                <View style={styles.messageInfo}>
                  <Text style={styles.meta}>{item.sender?.name || "You"}</Text>
                  <Text style={styles.msg}>{item.text}</Text>
                </View>
              </View>
            )}
            ListEmptyComponent={<Text style={styles.empty}>No messages yet.</Text>}
          />
        )}

        <View style={styles.row}>
          <TextInput style={styles.input} value={text} onChangeText={setText} placeholder="Message..." />
          <TouchableOpacity style={styles.send} onPress={send}>
            <MaterialCommunityIcons name="send" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },

  safeArea: {
    flex: 1,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.lg,
    backgroundColor: WHITE,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },

  backButton: {
    padding: 6,
  },

  title: {
    fontSize: 18,
    fontWeight: "800",
    color: NAVY,
  },

  errorBox: {
    backgroundColor: "#FEE2E2",
    borderRadius: 10,
    padding: spacing.md,
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
  },

  errorText: {
    color: Colors.danger,
    fontWeight: "700",
  },

  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  bubble: {
    backgroundColor: WHITE,
    padding: 10,
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    alignSelf: "flex-end",
    maxWidth: "85%",
  },

  bubbleMe: {
    alignSelf: "flex-end",
  },

  messageInfo: {
    flex: 1,
  },

  meta: {
    fontSize: 10,
    color: MUTED,
  },

  msg: {
    marginTop: 4,
    color: NAVY,
  },

  empty: {
    textAlign: "center",
    color: MUTED,
    marginTop: 24,
  },

  row: {
    flexDirection: "row",
    padding: spacing.md,
    backgroundColor: "#fff",
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    gap: 8,
  },

  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    padding: 10,
    color: NAVY,
    backgroundColor: WHITE,
  },

  send: {
    backgroundColor: NAVY,
    paddingHorizontal: 16,
    borderRadius: 10,
    justifyContent: "center",
  },
});
