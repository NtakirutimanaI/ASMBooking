// "Send email" from Messages: subject and message, sent by the server to DIRECT RIDE support
// (passengers, drivers) or, for administrators, to the chosen user.
import React, { useEffect, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Modal, ScrollView, ActivityIndicator, Alert, Platform, KeyboardAvoidingView } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { chatApi } from "../../services/api";
import { useLanguage } from "../LanguageContext";

const GREY = "#7A868C";
const SUBJECT_MAX = 120;
const MESSAGE_MAX = 3000;

// to: { name, email, userId } for an administrator's email to a user; null for support.
export function EmailComposer({ visible, to, onClose }) {
  const { t } = useLanguage();
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => { if (visible) { setSubject(""); setMessage(""); setError(""); } }, [visible, to?.userId]);

  const send = async () => {
    if (!subject.trim()) { setError(t("Write a subject.")); return; }
    if (!message.trim()) { setError(t("Write your message.")); return; }
    setSending(true); setError("");
    try {
      await chatApi.sendEmail(subject.trim(), message.trim(), to?.userId);
      Alert.alert(t("Email sent"), to ? t("Your email was sent to {0}.", { 0: to.name || to.email }) : t("Your email was sent to DIRECT RIDE support. We reply to your email address."));
      onClose();
    } catch (e) {
      setError(e.message || t("The email could not be sent. Please try again later."));
    } finally { setSending(false); }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <SafeAreaView edges={["top"]} style={styles.header}>
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={onClose} style={styles.headBtn} accessibilityRole="button" accessibilityLabel={t("Back")} testID="email-back">
              <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
            </TouchableOpacity>
            <Text style={styles.title}>{t("Send email")}</Text>
            <View style={styles.headBtn} />
          </View>
        </SafeAreaView>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.field}>
            <Text style={styles.label}>{t("To")}</Text>
            <View style={styles.toRow}>
              <MaterialCommunityIcons name={to ? "account" : "headset"} size={20} color={Colors.primary} />
              <Text style={styles.value} numberOfLines={1}>{to ? `${to.name || ""}${to.email ? ` · ${to.email}` : ""}` : t("DIRECT RIDE support")}</Text>
            </View>
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>{t("Subject")}</Text>
            <TextInput value={subject} onChangeText={(v) => { setSubject(v.slice(0, SUBJECT_MAX)); setError(""); }} maxLength={SUBJECT_MAX} placeholder={t("What is it about?")} placeholderTextColor="#9AA5AB" style={styles.input} testID="email-subject" />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>{t("Message")}</Text>
            <TextInput value={message} onChangeText={(v) => { setMessage(v.slice(0, MESSAGE_MAX)); setError(""); }} maxLength={MESSAGE_MAX} placeholder={t("Write your message")} placeholderTextColor="#9AA5AB" multiline textAlignVertical="top" style={[styles.input, styles.message]} testID="email-message" />
            <Text style={styles.count}>{message.length}/{MESSAGE_MAX}</Text>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </ScrollView>
        <SafeAreaView edges={["bottom"]} style={styles.footer}>
          <TouchableOpacity onPress={send} disabled={sending} style={[styles.btn, sending && styles.soft]} accessibilityRole="button" testID="email-send">
            {sending ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.btnText} keepColor>{t("SEND")}</Text>}
          </TouchableOpacity>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.white },
  header: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#E6E8E9" },
  headerRow: { flexDirection: "row", alignItems: "center", height: 50, paddingHorizontal: 14 },
  headBtn: { width: 44, height: 44, justifyContent: "center" },
  title: { flex: 1, fontSize: 17, fontWeight: "800", color: Colors.textPrimary, textAlign: "center" },
  body: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 20 },
  field: { paddingTop: 14, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: "#E6E8E9" },
  label: { fontSize: 14, fontWeight: "700", color: Colors.textPrimary },
  toRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 },
  value: { flex: 1, fontSize: 16, color: Colors.textPrimary },
  input: { fontSize: 16, color: Colors.textPrimary, paddingVertical: 8, marginTop: 4, ...(Platform.OS === "web" ? { outlineStyle: "none" } : null) },
  message: { minHeight: 160 },
  count: { fontSize: 12, color: GREY, textAlign: "right" },
  error: { color: Colors.danger, fontSize: 13.5, marginTop: 12 },
  footer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16, backgroundColor: Colors.white },
  btn: { height: 46, borderRadius: 4, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  soft: { opacity: 0.6 },
  btnText: { color: Colors.white, fontSize: 15, fontWeight: "800", letterSpacing: 0.4 },
});
