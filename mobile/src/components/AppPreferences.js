// Language and light / dark mode, in the Settings look (grey group bars, plain rows).
// The one place these choices live: passenger, driver and admin Settings all show it.
import React from "react";
import { View, Text, TouchableOpacity, StyleSheet, Switch } from "../ui/native";
import MaterialCommunityIcons from "../ui/icons";
import { Colors } from "../theme/colors";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "./LanguageContext";
import { updateProfile } from "../services/api";

export function AppPreferences() {
  const { setUser } = useAuth();
  const { t, language, languages, changeLanguage, isDark, toggleTheme } = useLanguage();

  const pickLanguage = async (code) => {
    if (code === language) return;
    updateProfile({ language: code }).then((r) => setUser(r.data)).catch(() => {}); // messages from DIRECT RIDE use it too
    await changeLanguage(code);
  };

  return (
    <View>
      <View style={styles.group}><Text style={styles.groupText}>{t("Language")}</Text></View>
      {languages.map((l) => {
        const on = l.code === language;
        return (
          <TouchableOpacity key={l.code} style={styles.row} onPress={() => pickLanguage(l.code)} accessibilityRole="button" accessibilityState={{ selected: on }} testID={`settings-language-${l.code}`}>
            {/* Language names stay in their own language. */}
            <Text style={styles.label} numberOfLines={1}>{String(l.label)}</Text>
            {on ? <MaterialCommunityIcons name="check" size={22} color={Colors.primary} /> : null}
          </TouchableOpacity>
        );
      })}
      <View style={styles.row}>
        <Text style={styles.label}>{t("Dark mode")}</Text>
        <Switch value={!!isDark} onValueChange={toggleTheme} trackColor={{ true: Colors.primary }} testID="settings-dark" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { backgroundColor: "#E4E4E4", paddingHorizontal: 20, paddingVertical: 10 },
  groupText: { fontSize: 15, color: "#7A868C" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 52, paddingHorizontal: 20, paddingVertical: 8, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#ECEEEF" },
  label: { flex: 1, fontSize: 15.5, color: Colors.textPrimary },
});
