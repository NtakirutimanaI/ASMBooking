// Country dropdown and phone number with a country-code dropdown, in the underlined sign-up style.
// Both open the same searchable list of countries.
import React, { useMemo, useState } from "react";
import { FlatList, Modal, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { COUNTRIES, flagOf } from "../../constants/countries";

function CountryList({ visible, title, onPick, onClose, showDial }) {
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/^\+/, "");
    return t ? COUNTRIES.filter((c) => c.name.toLowerCase().includes(t) || c.dial.startsWith(t) || c.code.toLowerCase() === t) : COUNTRIES;
  }, [q]);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.sheet} edges={["top", "bottom"]}>
        <View style={s.sheetHead}>
          <Text style={s.sheetTitle}>{title}</Text>
          <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
            <MaterialCommunityIcons name="close" size={24} color="#1F2A30" />
          </TouchableOpacity>
        </View>
        <View style={s.search}>
          <MaterialCommunityIcons name="magnify" size={20} color={Colors.textSecondary} />
          <TextInput style={s.searchInput} value={q} onChangeText={setQ} placeholder="Search country or code" placeholderTextColor={Colors.textLight} autoCorrect={false} />
        </View>
        <FlatList
          data={rows}
          keyExtractor={(c) => c.code}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <TouchableOpacity style={s.row} onPress={() => { setQ(""); onPick(item); }} accessibilityRole="button">
              <Text style={s.flag}>{flagOf(item.code)}</Text>
              <Text style={s.rowName}>{item.name}</Text>
              {showDial ? <Text style={s.rowDial}>+{item.dial}</Text> : null}
            </TouchableOpacity>
          )}
          ListEmptyComponent={<Text style={s.empty}>No country found.</Text>}
        />
      </SafeAreaView>
    </Modal>
  );
}

export function CountryField({ label = "Country", country, onChange, error }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TouchableOpacity style={[s.line, !!error && s.lineError]} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${label}: ${country?.name || "choose"}`} testID="signup-country">
        <Text style={s.flagBig}>{flagOf(country?.code)}</Text>
        <Text style={s.value} numberOfLines={1}>{country?.name || "Choose a country"}</Text>
        <MaterialCommunityIcons name="menu-down" size={22} color={Colors.textSecondary} />
      </TouchableOpacity>
      {error ? <Text style={s.error}>{error}</Text> : null}
      <CountryList visible={open} title="Choose your country" onClose={() => setOpen(false)} onPick={(c) => { setOpen(false); onChange(c); }} />
    </View>
  );
}

export function PhoneField({ label = "Phone Number", dial, onDialChange, value, onChangeText, error, inputRef, ...props }) {
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <View style={[s.line, focused && s.lineFocused, !!error && s.lineError]}>
        <TouchableOpacity style={s.dial} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`Country code +${dial}`} testID="signup-dial">
          <Text style={s.dialText}>+{dial}</Text>
          <MaterialCommunityIcons name="menu-down" size={18} color={Colors.textSecondary} />
        </TouchableOpacity>
        <TextInput
          ref={inputRef}
          style={s.input}
          value={value}
          onChangeText={onChangeText}
          placeholder="700000000"
          placeholderTextColor={Colors.textLight}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityLabel={label}
          {...props}
        />
      </View>
      {error ? <Text style={s.error}>{error}</Text> : null}
      <CountryList visible={open} title="Country code" showDial onClose={() => setOpen(false)} onPick={(c) => { setOpen(false); onDialChange(c); }} />
    </View>
  );
}

const s = StyleSheet.create({
  field: { marginBottom: 18 },
  label: { fontSize: 13.5, fontWeight: "700", color: "#1F2A30", marginBottom: 2 },
  line: { flexDirection: "row", alignItems: "center", height: 46, borderBottomWidth: 1, borderBottomColor: "#DDE3E7" },
  lineFocused: { borderBottomColor: Colors.primary, borderBottomWidth: 2 },
  lineError: { borderBottomColor: Colors.danger },
  flagBig: { fontSize: 22, marginRight: 10 },
  value: { flex: 1, fontSize: 15, color: Colors.textPrimary },
  dial: { flexDirection: "row", alignItems: "center", paddingRight: 12 },
  dialText: { fontSize: 15, color: Colors.textPrimary },
  input: { flex: 1, fontSize: 15, color: Colors.textPrimary, height: 44, paddingVertical: 0, ...(Platform.OS === "web" ? { outlineStyle: "none" } : null) },
  error: { fontSize: 11.5, color: Colors.danger, marginTop: 4 },
  sheet: { flex: 1, backgroundColor: Colors.white },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 14 },
  sheetTitle: { fontSize: 18, fontWeight: "800", color: "#1F2A30" },
  search: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 20, marginBottom: 6, borderBottomWidth: 1, borderBottomColor: "#DDE3E7", height: 44 },
  searchInput: { flex: 1, fontSize: 15, color: Colors.textPrimary, ...(Platform.OS === "web" ? { outlineStyle: "none" } : null) },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#F1F4F6" },
  flag: { fontSize: 20, marginRight: 12 },
  rowName: { flex: 1, fontSize: 15, color: Colors.textPrimary },
  rowDial: { fontSize: 14, color: Colors.textSecondary },
  empty: { textAlign: "center", color: Colors.textSecondary, marginTop: 24 },
});
