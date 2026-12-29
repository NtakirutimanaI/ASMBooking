import React, { useEffect, useRef } from "react";
import { Animated, Text, TouchableOpacity, View, StyleSheet, Platform } from "../../ui/native";
import { Avatar } from "./Avatar";
import { CHAT } from "./chatUtils";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";

// In-app alert for a message in a conversation that is not on screen, or for a new notification
// (banner.kind === "notification": booking received, driver matched, ...). Tap to open it.
const clock = (ms) => { const d = new Date(ms || Date.now()); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

export function NewMessageBanner({ banner, onPress, onHide }) {
  const y = useRef(new Animated.Value(-120)).current;
  useEffect(() => {
    Animated.spring(y, { toValue: 0, useNativeDriver: true, friction: 8 }).start();
    const t = setTimeout(() => Animated.timing(y, { toValue: -120, duration: 220, useNativeDriver: true }).start(() => onHide()), 4500);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View style={[styles.wrap, { transform: [{ translateY: y }] }]} pointerEvents="box-none">
      <TouchableOpacity style={styles.card} activeOpacity={0.9} onPress={onPress} accessibilityRole="button" accessibilityLabel={banner.kind === "notification" ? "Open notifications" : "Open new message"}>
        {banner.kind === "notification"
          ? <View style={styles.bell}><MaterialCommunityIcons name="bell-ring" size={20} color="#FFFFFF" keepColor /></View>
          : <Avatar person={banner.sender} size={36} />}
        <View style={{ flex: 1 }}>
          <View style={styles.top}>
            <Text style={[styles.name, { flex: 1 }]} numberOfLines={1}>{banner.kind === "notification" ? banner.title || "Notification" : banner.sender?.name || "New message"}</Text>
            <Text style={styles.time}>{clock(banner.at)}</Text>
          </View>
          <Text style={styles.text} numberOfLines={2}>{banner.text}</Text>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 10, right: 10, top: Platform.OS === "ios" ? 48 : 28, zIndex: 1000, elevation: 20 },
  card: {
    flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#fff", borderRadius: 14, padding: 10,
    borderLeftWidth: 4, borderLeftColor: CHAT.read,
    shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
  bell: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  name: { fontSize: 13, fontWeight: "800", color: CHAT.ink },
  text: { fontSize: 13, color: CHAT.muted, marginTop: 1 },
  top: { flexDirection: "row", alignItems: "center", gap: 8 },
  time: { fontSize: 11, color: CHAT.muted, fontWeight: "700" },
});
