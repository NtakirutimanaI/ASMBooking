import React, { useEffect, useRef } from "react";
import { Animated, Text, TouchableOpacity, View, StyleSheet, Platform } from "../../ui/native";
import { Avatar } from "./Avatar";
import { CHAT } from "./chatUtils";

// In-app alert for a message in a conversation that is not on screen. Tap to open it.
export function NewMessageBanner({ banner, onPress, onHide }) {
  const y = useRef(new Animated.Value(-120)).current;
  useEffect(() => {
    Animated.spring(y, { toValue: 0, useNativeDriver: true, friction: 8 }).start();
    const t = setTimeout(() => Animated.timing(y, { toValue: -120, duration: 220, useNativeDriver: true }).start(() => onHide()), 4500);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View style={[styles.wrap, { transform: [{ translateY: y }] }]} pointerEvents="box-none">
      <TouchableOpacity style={styles.card} activeOpacity={0.9} onPress={onPress} accessibilityRole="button" accessibilityLabel="Open new message">
        <Avatar person={banner.sender} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>{banner.sender?.name || "New message"}</Text>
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
  name: { fontSize: 13, fontWeight: "800", color: CHAT.ink },
  text: { fontSize: 13, color: CHAT.muted, marginTop: 1 },
});
