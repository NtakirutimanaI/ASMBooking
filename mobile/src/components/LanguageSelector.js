import React, { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Modal, SafeAreaView, ScrollView } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useLanguage } from "./LanguageContext";
import { Colors, spacing, radius } from "./colors";

const LANG_OPTIONS = [
  { code: "en", name: "English", nativeName: "English", flag: "🇺🇸" },
  { code: "rw", name: "Kinyarwanda", nativeName: "Ikinyarwanda", flag: "🇷🇼" },
  { code: "fr", name: "Français", nativeName: "Français", flag: "🇫🇷" },
];

export function LanguageSelector({ style, iconOnly = false }) {
  const { language, changeLanguage, t } = useLanguage();
  const [modalVisible, setModalVisible] = useState(false);
  const currentLang = LANG_OPTIONS.find((l) => l.code === language) || LANG_OPTIONS[0];

  if (iconOnly) {
    return (
      <TouchableOpacity style={[styles.iconBtn, style]} onPress={() => setModalVisible(true)} accessibilityLabel={t("selectLanguage")}>
        <MaterialCommunityIcons name="translate" size={24} color={Colors.textPrimary} />
      </TouchableOpacity>
    );
  }

  return (
    <View>
      <TouchableOpacity style={[styles.btn, style]} onPress={() => setModalVisible(true)}>
        <MaterialCommunityIcons name="translate" size={20} color={Colors.primary} />
        <Text style={styles.btnText}>{currentLang.nativeName}</Text>
        <MaterialCommunityIcons name="chevron-down" size={16} color={Colors.textSecondary} />
      </TouchableOpacity>

      <Modal visible={modalVisible} animationType="slide" transparent={true} onRequestClose={() => setModalVisible(false)}>
        <SafeAreaView style={styles.modalOverlay}>
          <TouchableOpacity onPress={() => setModalVisible(false)} style={styles.backdrop} />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t("selectLanguage")}</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <MaterialCommunityIcons name="close" size={24} color={Colors.textPrimary} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.modalList}>
              {LANG_OPTIONS.map((lang) => (
                <TouchableOpacity
                  key={lang.code}
                  style={[styles.langItem, language === lang.code && styles.langItemActive]}
                  onPress={() => {
                    changeLanguage(lang.code);
                    setModalVisible(false);
                  }}
                >
                  <Text style={styles.langFlag}>{lang.flag}</Text>
                  <View style={styles.langInfo}>
                    <Text style={[styles.langName, language === lang.code && styles.langNameActive]}>{lang.nativeName}</Text>
                    <Text style={styles.langEnglish}>{lang.name}</Text>
                  </View>
                  {language === lang.code ? <MaterialCommunityIcons name="check-circle" size={22} color={Colors.primary} /> : null}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  btn: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md },
  btnText: { fontSize: 13, fontWeight: "600", color: Colors.textPrimary },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  modalContent: { backgroundColor: Colors.white, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: spacing.lg, maxHeight: "80%" },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.lg },
  modalTitle: { fontSize: 18, fontWeight: "700", color: Colors.textPrimary },
  modalList: { gap: 4 },
  langItem: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, paddingHorizontal: 12, borderRadius: radius.md },
  langItemActive: { backgroundColor: Colors.lightGrey },
  langFlag: { fontSize: 24 },
  langInfo: { flex: 1 },
  langName: { fontSize: 16, fontWeight: "700", color: Colors.textPrimary },
  langNameActive: { color: Colors.primary },
  langEnglish: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
});