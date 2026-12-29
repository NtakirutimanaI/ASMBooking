import React, { useState } from "react";
import { View, Text, Image, StyleSheet } from "../../ui/native";
import MaterialCommunityIcons from "../../ui/icons";
import { CHAT, colorFor, initialsOf } from "./chatUtils";

// Profile photo from the user's account, or their initials when they have none (or it fails to load).
// DIRECT RIDE Support shows an administrator's photo with a red ring, or a red headset mark.
const SUPPORT_RED = "#DC2626";

export function Avatar({ person, size = 40, showStatus = false }) {
  const [broken, setBroken] = useState(false);
  const uri = !broken && person?.avatar ? person.avatar : null;
  const dot = Math.max(10, Math.round(size * 0.28));
  return (
    <View style={{ width: size, height: size }}>
      {person?.support && uri ? (
        <Image source={{ uri }} onError={() => setBroken(true)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#dfe6e9", borderWidth: 2.5, borderColor: SUPPORT_RED }} accessibilityLabel="DIRECT RIDE Support photo" />
      ) : person?.support ? (
        <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: SUPPORT_RED }]}>
          <MaterialCommunityIcons name="headset" size={size * 0.52} color="#fff" keepColor />
        </View>
      ) : uri ? (
        <Image source={{ uri }} onError={() => setBroken(true)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#dfe6e9" }} accessibilityLabel={`${person?.name || "User"} photo`} />
      ) : (
        <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: colorFor(person?._id || person?.name) }]}>
          <Text keepColor style={{ color: "#fff", fontWeight: "800", fontSize: Math.max(11, size * 0.38) }}>{initialsOf(person?.name)}</Text>
        </View>
      )}
      {showStatus && person?.online ? (
        <View style={[styles.dot, { width: dot, height: dot, borderRadius: dot / 2 }]} accessibilityLabel="Online" />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  dot: { position: "absolute", right: 0, bottom: 0, backgroundColor: CHAT.online, borderWidth: 2, borderColor: "#fff" },
});
