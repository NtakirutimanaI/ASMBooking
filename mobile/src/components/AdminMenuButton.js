import React from "react";
import { TouchableOpacity, StyleSheet } from "react-native";
import { useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors } from "../theme/colors";

export function AdminMenuButton() {
  const navigation = useNavigation();

  const openDrawer = () => {
    // Try multiple ways to open drawer for nested navigators
    if (typeof navigation.openDrawer === "function") {
      navigation.openDrawer();
    } else if (navigation.dispatch) {
      navigation.dispatch({ type: "OPEN_DRAWER" });
    } else if (navigation.getParent) {
      const parent = navigation.getParent();
      if (parent && typeof parent.openDrawer === "function") {
        parent.openDrawer();
      } else if (parent && parent.dispatch) {
        parent.dispatch({ type: "OPEN_DRAWER" });
      }
    }
  };

  return (
    <TouchableOpacity style={styles.button} onPress={openDrawer} accessibilityLabel="Open admin menu" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
      <MaterialCommunityIcons name="menu" size={26} color={Colors.textPrimary} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: Colors.lightGrey, borderWidth: 1, borderColor: Colors.border },
});
