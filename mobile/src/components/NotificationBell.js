// The notifications bell with the number not read yet (red). Shown at the top of every page for
// passengers, drivers and administrators; tapping it opens the Notifications page. The count
// refreshes when a page opens and the moment a new notification arrives.
import React, { useCallback, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "../ui/native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "../ui/icons";
import { Colors } from "../theme/colors";
import { getNotifications } from "../services/api";
import { useLanguage } from "./LanguageContext";
import { useChat } from "../context/ChatContext";

export function NotificationBell({ color = Colors.textPrimary, size = 26, style }) {
  const navigation = useNavigation();
  const { t } = useLanguage();
  const { on } = useChat() || {};
  const [unread, setUnread] = useState(0);
  useFocusEffect(useCallback(() => {
    let live = true;
    const count = () => getNotifications().then((r) => { if (live) setUnread((r.data || []).filter((n) => !n.read).length); }).catch(() => {});
    count();
    const off = on ? on("notification", count) : null;
    return () => { live = false; off?.(); };
  }, [on]));
  return (
    <TouchableOpacity onPress={() => navigation.navigate("ClientNotifications")} style={[styles.btn, style]} accessibilityRole="button" accessibilityLabel={t("Notifications")} testID="bell">
      <MaterialCommunityIcons name="bell" size={size} color={color} />
      {unread > 0 ? <View style={styles.badge}><Text style={styles.badgeText} keepColor>{unread > 9 ? "9+" : unread}</Text></View> : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 4, right: 3, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 3, backgroundColor: "#DC2626", alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: Colors.white },
  badgeText: { color: Colors.white, fontSize: 10, fontWeight: "800" },
});
