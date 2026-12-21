// Language (English / Kinyarwanda / Français) and light / dark mode buttons, shown side by
// side in the top-right corner of the passenger, driver and admin home screens only.
import React, { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "../ui/native";
import MaterialCommunityIcons from "../ui/icons";
import { Colors } from "../theme/colors";
import { useLanguage } from "./LanguageContext";
import { useAuth } from "../context/AuthContext";
import { updateProfile } from "../services/api";

export function HomePreferences({ style, tone = "light" }) {
  const { language, languages, changeLanguage, isDark, toggleTheme } = useLanguage();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const current = languages.find((l) => l.code === language) || languages[0];
  const onDarkBackground = tone === "dark";

  const pick = async (code) => {
    setOpen(false);
    if (code === language) return;
    // Saved on the account too, so messages from DIRECT RIDE can use it.
    if (user) updateProfile({ language: code }).catch(() => {});
    await changeLanguage(code);
  };

  return (
    <View style={[s.row, style]}>
      <Pressable
        onPress={() => setOpen(true)}
        style={[s.btn, onDarkBackground && s.btnOnDark]}
        accessibilityRole="button"
        accessibilityLabel="Change language"
        testID="pref-language"
      >
        <MaterialCommunityIcons name="translate" size={18} color={onDarkBackground ? Colors.white : Colors.primary} />
        <Text style={[s.code, onDarkBackground && s.codeOnDark]}>{current.short}</Text>
      </Pressable>
      <Pressable
        onPress={toggleTheme}
        style={[s.btn, s.square, onDarkBackground && s.btnOnDark]}
        accessibilityRole="switch"
        accessibilityState={{ checked: isDark }}
        accessibilityLabel={isDark ? "Switch to light mode" : "Switch to dark mode"}
        testID="pref-theme"
      >
        <MaterialCommunityIcons name={isDark ? "white-balance-sunny" : "weather-night"} size={19} color={onDarkBackground ? Colors.white : Colors.primary} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close">
          <View style={s.menu}>
            <Text style={s.menuTitle}>Language</Text>
            {languages.map((l) => {
              const on = l.code === language;
              return (
                <Pressable key={l.code} onPress={() => pick(l.code)} style={[s.item, on && s.itemOn]} accessibilityRole="radio" accessibilityState={{ selected: on }} testID={`pref-language-${l.code}`}>
                  <Text style={[s.badge, on && s.badgeOn]}>{l.short}</Text>
                  {/* Language names are shown in their own language and never translated. */}
                  <Text style={[s.itemText, on && s.itemTextOn]}>{l.label}</Text>
                  {on ? <MaterialCommunityIcons name="check" size={18} color={Colors.primary} /> : null}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  btn: { height: 40, minWidth: 40, paddingHorizontal: 10, borderRadius: 20, backgroundColor: Colors.white, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, elevation: 4, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  square: { width: 40, paddingHorizontal: 0 },
  btnOnDark: { backgroundColor: "rgba(255,255,255,0.16)", elevation: 0, shadowOpacity: 0 },
  code: { fontSize: 12, fontWeight: "800", color: Colors.primary, letterSpacing: 0.4 },
  codeOnDark: { color: Colors.white },
  backdrop: { flex: 1, backgroundColor: "rgba(0,20,28,0.45)", alignItems: "flex-end", paddingTop: 70, paddingRight: 14 },
  menu: { width: 220, backgroundColor: Colors.white, borderRadius: 16, padding: 8, elevation: 10, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
  menuTitle: { fontSize: 11, fontWeight: "800", color: Colors.textSecondary, textTransform: "uppercase", letterSpacing: 0.6, paddingHorizontal: 10, paddingVertical: 6 },
  item: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 10, borderRadius: 10 },
  itemOn: { backgroundColor: "#EFF8FA" },
  badge: { width: 30, textAlign: "center", fontSize: 11, fontWeight: "800", color: Colors.textSecondary, borderWidth: 1, borderColor: "#DFE6EA", borderRadius: 6, paddingVertical: 2 },
  badgeOn: { color: Colors.primary, borderColor: Colors.primary },
  itemText: { flex: 1, fontSize: 14, fontWeight: "600", color: Colors.textPrimary },
  itemTextOn: { color: Colors.primary, fontWeight: "800" },
});
