import React from "react";
import { View, Text, StyleSheet } from "../../ui/native";
import { CHAT } from "./chatUtils";

// Green count of unread messages (hidden at zero).
export function UnreadBadge({ count, style }) {
  if (!count) return null;
  return (
    <View style={[styles.badge, style]} accessibilityLabel={`${count} unread messages`}>
      <Text keepColor style={styles.text}>{count > 99 ? "99+" : count}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: CHAT.read, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 },
  text: { color: "#fff", fontSize: 11, fontWeight: "800" },
});
