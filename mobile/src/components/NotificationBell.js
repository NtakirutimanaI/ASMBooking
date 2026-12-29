// The notifications bell with the number not read yet (red). Shown at the top of every page for
// passengers, drivers and administrators; tapping it opens the Notifications page. The count
// refreshes when a page opens and the moment a new notification arrives.
// For passengers and drivers (or with `summary`), tapping it first shows a short summary: how many are new and the
// latest three titles, with "See all" to open the full page.
import React, { useCallback, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Modal, Pressable } from "../ui/native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "../ui/icons";
import { Colors } from "../theme/colors";
import { getNotifications } from "../services/api";
import { useLanguage } from "./LanguageContext";
import { useChat } from "../context/ChatContext";
import { useAuth } from "../context/AuthContext";
import { Shake } from "./Motion";

const SUMMARY_COUNT = 3;
function ago(value, t) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(value || 0).getTime()) / 60000));
  if (mins < 1) return t("Just now");
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h`;
  return `${Math.round(hours / 24)} d`;
}

export function NotificationBell({ color = Colors.textPrimary, size = 26, style, summary }) {
  const navigation = useNavigation();
  const { user } = useAuth() || {};
  // Passengers and drivers see the short summary first; administrators go straight to the page.
  if (summary === undefined) summary = !!user && user.role !== "admin";
  const { t } = useLanguage();
  const { on } = useChat() || {};
  const [unread, setUnread] = useState(0);
  const [ring, setRing] = useState(0); // bumps on each new notification: the bell wiggles
  const [latest, setLatest] = useState([]);
  const [open, setOpen] = useState(false);
  useFocusEffect(useCallback(() => {
    let live = true;
    const count = () => getNotifications().then((r) => {
      if (!live) return;
      const list = r.data || [];
      setUnread(list.filter((n) => !n.read).length);
      setLatest([...list].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, SUMMARY_COUNT));
    }).catch(() => {});
    count();
    const off = on ? on("notification", () => { count(); setRing((n) => n + 1); }) : null;
    return () => { live = false; off?.(); };
  }, [on]));
  const seeAll = () => { setOpen(false); navigation.navigate("ClientNotifications"); };
  return (
    <>
    <TouchableOpacity onPress={() => (summary ? setOpen(true) : navigation.navigate("ClientNotifications"))} style={[styles.btn, style]} accessibilityRole="button" accessibilityLabel={t("Notifications")} testID="bell">
      <Shake trigger={ring}><MaterialCommunityIcons name="bell" size={size} color={color} /></Shake>
      {unread > 0 ? <View style={styles.badge}><Text style={styles.badgeText} keepColor>{unread > 9 ? "9+" : unread}</Text></View> : null}
    </TouchableOpacity>
    {summary ? (
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.shade} onPress={() => setOpen(false)} keepColor="always" testID="bell-summary-close">
          <Pressable style={styles.panel} onPress={() => {}} keepColor="always" testID="bell-summary">
            <View style={styles.panelHead}>
              <Text style={styles.panelTitle} keepColor="always">Notifications</Text>
              <Text style={[styles.panelCount, unread > 0 && styles.panelCountNew]} keepColor="always">{unread > 0 ? `${unread} ${t("new")}` : t("All read")}</Text>
            </View>
            {latest.length ? latest.map((n, i) => (
              <View key={n._id || i} style={[styles.item, i > 0 && styles.itemLine]} keepColor="always">
                <View style={[styles.dot, !n.read && styles.dotNew]} keepColor="always" />
                <Text style={[styles.itemTitle, !n.read && styles.itemTitleNew]} numberOfLines={1} keepColor="always">{n.title || t("Notification")}</Text>
                <Text style={styles.itemTime} keepColor="always">{ago(n.createdAt, t)}</Text>
              </View>
            )) : <Text style={styles.empty} keepColor="always">No notifications yet</Text>}
            <TouchableOpacity onPress={seeAll} style={styles.seeAll} keepColor="always" accessibilityRole="button" testID="bell-summary-all">
              <Text style={styles.seeAllText} keepColor="always">See all</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  btn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 4, right: 3, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 3, backgroundColor: "#DC2626", alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: Colors.white },
  badgeText: { color: Colors.white, fontSize: 10, fontWeight: "800" },
  // The short summary (driver home): a small card under the top right corner.
  shade: { flex: 1, backgroundColor: "rgba(0,0,0,0.25)", alignItems: "flex-end", paddingTop: 96, paddingHorizontal: 14 },
  panel: { width: 290, maxWidth: "100%", backgroundColor: "#FFFFFF", borderRadius: 16, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, elevation: 10, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  panelHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  panelTitle: { fontSize: 16, fontWeight: "800", color: "#111111" },
  panelCount: { fontSize: 12, fontWeight: "700", color: "#6E6E6E" },
  panelCountNew: { color: "#C2410C" },
  item: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9 },
  itemLine: { borderTopWidth: 1, borderTopColor: "#F0F0F0" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#D4D4D4" },
  dotNew: { backgroundColor: "#EA580C" },
  itemTitle: { flex: 1, fontSize: 13.5, color: "#4B4B4B" },
  itemTitleNew: { color: "#111111", fontWeight: "700" },
  itemTime: { fontSize: 11.5, color: "#8A8A8A" },
  empty: { fontSize: 13.5, color: "#6E6E6E", paddingVertical: 12 },
  seeAll: { alignItems: "center", paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#F0F0F0", marginTop: 2 },
  seeAllText: { color: "#111111", fontWeight: "800", fontSize: 14 },
});
