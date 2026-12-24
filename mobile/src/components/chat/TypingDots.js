import React, { useEffect, useRef } from "react";
import { Animated, Easing, View, StyleSheet } from "../../ui/native";
import { CHAT } from "./chatUtils";

// Three dots that rise and fade in turn, shown only while a real "typing" event is active.
export function TypingDots({ color = CHAT.muted, size = 7 }) {
  const dots = [useRef(new Animated.Value(0)).current, useRef(new Animated.Value(0)).current, useRef(new Animated.Value(0)).current];
  useEffect(() => {
    const anims = dots.map((v, i) => Animated.loop(Animated.sequence([
      Animated.delay(i * 160),
      Animated.timing(v, { toValue: 1, duration: 300, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 300, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      Animated.delay((2 - i) * 160 + 200),
    ])));
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={styles.row} accessibilityLabel="typing">
      {dots.map((v, i) => (
        <Animated.View
          key={i}
          keepColor
          style={{
            width: size, height: size, borderRadius: size / 2, backgroundColor: color, marginHorizontal: 2,
            opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
            transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.6] }) }],
          }}
        />
      ))}
    </View>
  );
}

// The incoming "bubble" holding the dots, at the bottom of a conversation.
export function TypingBubble({ name }) {
  return (
    <View style={styles.bubbleRow}>
      <View style={styles.bubble}>
        <TypingDots />
      </View>
      {name ? <Animated.Text style={styles.name} numberOfLines={1}>{`${name} is typing…`}</Animated.Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", height: 14 },
  bubbleRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 4, gap: 8 },
  bubble: { backgroundColor: CHAT.theirs, borderRadius: 16, borderTopLeftRadius: 4, paddingHorizontal: 14, paddingVertical: 11 },
  name: { fontSize: 11, color: CHAT.muted, fontStyle: "italic", flexShrink: 1 },
});
