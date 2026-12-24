// Slim bar at the bottom of every screen: offline state and changes waiting to be sent.
import React, { useEffect, useState } from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "../ui/native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "../ui/safeArea";
import { watchConnection } from "../services/api";
import { clearFailed, flushOutbox, subscribeOffline } from "../services/offline";

export function OfflineBanner() {
  const [s, setS] = useState({ online: true, pending: 0, sending: false, failed: [] });
  const insets = useSafeAreaInsets();
  useEffect(() => { watchConnection(); return subscribeOffline(setS); }, []);

  const showFailed = () => Alert.alert(
    "Not sent",
    s.failed.map((f) => `• ${f.error}`).join("\n"),
    [{ text: "OK", onPress: clearFailed }],
  );

  let icon, text, tone, onPress;
  if (!s.online) {
    icon = "cloud-offline-outline"; tone = styles.off;
    text = s.pending ? `Offline · ${s.pending} waiting to send` : "Offline · showing saved data";
  } else if (s.sending || s.pending) {
    icon = "cloud-upload-outline"; tone = styles.sync; onPress = flushOutbox;
    text = `Sending ${s.pending}…`;
  } else if (s.failed.length) {
    icon = "alert-circle-outline"; tone = styles.fail; onPress = showFailed;
    text = `${s.failed.length} change(s) not sent · tap`;
  } else return null;

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + 8 }]}>
      <TouchableOpacity activeOpacity={0.85} disabled={!onPress} onPress={onPress} style={[styles.bar, tone]}>
        <Ionicons name={icon} size={15} color="#fff" />
        <Text keepColor style={styles.text}>{text}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 999, elevation: 20 },
  bar: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  off: { backgroundColor: "#003D50" },
  sync: { backgroundColor: "#00566C" },
  fail: { backgroundColor: "#B42318" },
  text: { color: "#fff", fontSize: 12, fontWeight: "700" },
});
