import React from "react";
import { TouchableOpacity, StyleSheet } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors } from "../theme/colors";

export function HamburgerButton({ navigation }) {
  return (
    <TouchableOpacity
      style={styles.button}
      onPress={() => {
        if (navigation?.openDrawer) {
          navigation.openDrawer();
        } else if (navigation?.getParent?.()?.openDrawer) {
          navigation.getParent().openDrawer();
        } else if (navigation?.getParent?.()?.getParent?.()?.openDrawer) {
          navigation.getParent().getParent().openDrawer();
        }
      }}
      accessibilityLabel="Open menu"
    >
      <MaterialCommunityIcons name="menu" size={24} color={Colors.primary} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    padding: 12,
    hitSlop: { top: 8, bottom: 8, left: 8, right: 8 },
  },
});
