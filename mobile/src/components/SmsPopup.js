// A small popup that shows a notification the way a phone shows a text message: the sender at the
// top, the message in a grey bubble, the time under it. Used for money notifications (debt added,
// debt paid) so drivers read the details at a glance, like an SMS from their mobile-money service.
import React from "react";
import { Modal, View, Text, TouchableOpacity, Pressable, StyleSheet } from "../ui/native";
import MaterialCommunityIcons from "../ui/icons";
import { Colors } from "../theme/colors";
import { useLanguage } from "./LanguageContext";

const BUBBLE = "#ECEFF1";
const INK = "#1F2A30";
const GREY = "#7A868C";

// Debt notifications open in the popup.
export const isSmsNotification = (title) => /^debt (added|paid|payment confirmed)/i.test(String(title || "").trim());

const dateText = (iso) => {
  const d = new Date(iso || Date.now());
  if (Number.isNaN(d.getTime())) return { day: "", time: "" };
  const day = d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return { day, time };
};

// message: { title, message, createdAt }. onAction / actionLabel: optional button (e.g. "Pay debt").
export function SmsPopup({ message, onClose, actionLabel, onAction }) {
  const { t } = useLanguage();
  const visible = !!message;
  const { day, time } = dateText(message?.createdAt);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel={t("Close")}>
        {/* Taps inside the card do not close it. */}
        <Pressable style={styles.card} onPress={() => {}} accessibilityViewIsModal testID="sms-popup">
          <View style={styles.header}>
            <View style={styles.avatar}><Text style={styles.avatarText} keepColor>DR</Text></View>
            <View style={styles.flex}>
              <Text style={styles.sender} numberOfLines={1}>DIRECT RIDE</Text>
              <Text style={styles.sub} numberOfLines={1}>{`${t("Text message")}${day ? ` · ${day}` : ""}`}</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityRole="button" accessibilityLabel={t("Close")} testID="sms-popup-close">
              <MaterialCommunityIcons name="close" size={22} color={GREY} />
            </TouchableOpacity>
          </View>

          <View style={styles.thread}>
            {message?.title ? <Text style={styles.subject}>{message.title}</Text> : null}
            <View style={styles.bubble}>
              <Text style={styles.text} selectable>{message?.message || ""}</Text>
            </View>
            <Text style={styles.time}>{time}</Text>
          </View>

          <View style={styles.actions}>
            <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={onClose} accessibilityRole="button">
              <Text style={styles.btnGhostText}>{t("OK")}</Text>
            </TouchableOpacity>
            {onAction && actionLabel ? (
              <TouchableOpacity style={[styles.btn, styles.btnMain]} onPress={onAction} accessibilityRole="button" testID="sms-popup-action">
                <Text style={styles.btnMainText} keepColor>{actionLabel}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: 22 },
  card: { width: "100%", maxWidth: 380, backgroundColor: Colors.white, borderRadius: 18, overflow: "hidden" },
  flex: { flex: 1, minWidth: 0 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#ECEEEF" },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  avatarText: { color: Colors.white, fontWeight: "800", fontSize: 14 },
  sender: { fontSize: 16, fontWeight: "800", color: INK },
  sub: { fontSize: 12, color: GREY, marginTop: 1 },
  thread: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, backgroundColor: Colors.white },
  subject: { fontSize: 12, fontWeight: "700", color: GREY, textAlign: "center", marginBottom: 10 },
  bubble: { alignSelf: "flex-start", maxWidth: "92%", backgroundColor: BUBBLE, borderRadius: 18, borderBottomLeftRadius: 4, paddingHorizontal: 14, paddingVertical: 10 },
  text: { fontSize: 15, lineHeight: 21, color: INK },
  time: { fontSize: 11, color: GREY, marginTop: 4, marginLeft: 6 },
  actions: { flexDirection: "row", gap: 10, padding: 14 },
  btn: { flex: 1, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  btnGhost: { borderWidth: 1, borderColor: "#D5DADD" },
  btnGhostText: { fontSize: 14, fontWeight: "800", color: INK },
  btnMain: { backgroundColor: Colors.primary },
  btnMainText: { fontSize: 14, fontWeight: "800", color: Colors.white },
});
