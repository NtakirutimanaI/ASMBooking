import React, { useState } from "react";
import { View, TextInput, TouchableOpacity, StyleSheet } from "react-native";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { Colors } from "../theme/colors";

export function AppInput({
  hint,
  icon = "edit-outline",
  value,
  onChangeText,
  secureTextEntry,
  togglePassword,
  style,
  ...props
}) {
  const [visible, setVisible] = useState(false);
  const isSecure = Boolean(secureTextEntry);
  const showToggle = Boolean(togglePassword);

  return (
    <View style={[styles.container, style]}>
      <MaterialIcons name={icon} size={20} color={Colors.primary} style={styles.prefix} />
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={hint}
        placeholderTextColor={Colors.textLight}
        secureTextEntry={isSecure && !visible}
        autoCorrect={false}
        {...props}
      />
      {showToggle ? (
        <TouchableOpacity
          style={styles.toggle}
          onPress={() => setVisible((current) => !current)}
          accessibilityLabel={visible ? "Hide password" : "Show password"}
          accessibilityRole="button"
        >
          <MaterialIcons name={visible ? "visibility-off" : "visibility"} size={21} color={Colors.primary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderGrey,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 52,
  },
  prefix: { marginRight: 10 },
  input: { flex: 1, fontSize: 15, color: Colors.textPrimary, paddingVertical: 10 },
  toggle: { paddingLeft: 8, paddingVertical: 6 },
});