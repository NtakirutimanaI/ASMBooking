import React from "react";
import { TouchableOpacity, StyleSheet } from "../ui/native";
import { useNavigation, DrawerActions } from "@react-navigation/native";
import MaterialCommunityIcons from "../ui/icons";
import { Colors } from "../theme/colors";

// The panel each role's sidebar lives in, and the sidebar screen to return to.
const PANELS = [
  { main: "ClientMain", home: "ClientHome" },
  { main: "DriverMain", home: "DriverHome" },
];

// Opens the sidebar (drawer) of the passenger, driver or admin panel.
// React Navigation does not pass `navigation` to header buttons, so the
// button reads it from the screen it is shown on.
export function HamburgerButton({ navigation: navigationProp, color = Colors.primary, size = 24, style }) {
  const screenNavigation = useNavigation();
  const navigation = navigationProp || screenNavigation;

  const openMenu = () => {
    // 1. A sidebar above this screen: open it.
    let nav = navigation;
    let root = navigation;
    while (nav) {
      if (nav.getState?.()?.type === "drawer") {
        nav.dispatch(DrawerActions.openDrawer());
        return;
      }
      root = nav;
      nav = nav.getParent?.();
    }
    // 2. A screen opened on top of the panel (Safety, Chat, Trip, ...):
    //    go back to the panel and open its sidebar there.
    const routeNames = root?.getState?.()?.routeNames || [];
    const panel = PANELS.find((p) => routeNames.includes(p.main));
    if (panel) {
      root.navigate(panel.main, { screen: panel.home, params: { openMenu: Date.now() } });
    }
  };

  return (
    <TouchableOpacity
      style={[styles.button, style]}
      onPress={openMenu}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel="Open menu"
    >
      <MaterialCommunityIcons name="menu" size={size} color={color} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    padding: 12,
  },
});
