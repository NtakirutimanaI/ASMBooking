// Wraps React Navigation navigators so titles, tab / drawer labels and header, tab bar and
// drawer colours follow the selected language and light / dark mode. Screens are unchanged:
//   const Tab = themedNavigator(createBottomTabNavigator());
import React from "react";
import { DefaultTheme, DarkTheme } from "@react-navigation/native";
import { tr } from "../i18n";
import { isDark, mapStyle, themeColor, darkPalette, isDriverPalette } from "../theme/engine";

const TEXT_KEYS = ["title", "tabBarLabel", "drawerLabel", "headerTitle", "headerBackTitle", "tabBarAccessibilityLabel", "drawerAccessibilityLabel"];
const STYLE_KEYS = ["headerStyle", "headerTitleStyle", "headerLeftContainerStyle", "headerRightContainerStyle", "tabBarStyle", "tabBarLabelStyle", "tabBarItemStyle", "drawerStyle", "drawerItemStyle", "drawerLabelStyle", "labelStyle", "sceneStyle", "sceneContainerStyle", "cardStyle", "contentStyle", "overlayColor"];
const COLOR_KEYS = {
  tabBarActiveTintColor: "ink", tabBarInactiveTintColor: "ink", drawerActiveTintColor: "ink", drawerInactiveTintColor: "ink",
  headerTintColor: "ink", drawerActiveBackgroundColor: "bg", drawerInactiveBackgroundColor: "bg", tabBarActiveBackgroundColor: "bg",
};

function mapOptions(o) {
  if (!o || typeof o !== "object") return o;
  const out = { ...o };
  TEXT_KEYS.forEach((k) => { if (typeof out[k] === "string") out[k] = tr(out[k]); });
  if (isDark() || isDriverPalette()) {
    STYLE_KEYS.forEach((k) => { if (out[k] && typeof out[k] === "object") out[k] = mapStyle(out[k]); });
    Object.entries(COLOR_KEYS).forEach(([k, kind]) => { if (typeof out[k] === "string") out[k] = themeColor(kind, out[k]); });
  }
  return out;
}
export const navOptions = (opts) => (typeof opts === "function" ? (args) => mapOptions(opts(args)) : mapOptions(opts));

function mapScreens(children, Screen, Group) {
  return React.Children.map(children, (child) => {
    if (!React.isValidElement(child)) return child;
    if (child.type === Screen) return React.cloneElement(child, { options: navOptions(child.props.options) });
    if (child.type === React.Fragment || child.type === Group) {
      return React.cloneElement(child, child.type === Group ? { screenOptions: navOptions(child.props.screenOptions) } : {}, mapScreens(child.props.children, Screen, Group));
    }
    return child;
  });
}

export function themedNavigator(nav) {
  const Base = nav.Navigator;
  function Navigator({ screenOptions, children, ...rest }) {
    return <Base {...rest} screenOptions={navOptions(screenOptions)}>{mapScreens(children, nav.Screen, nav.Group)}</Base>;
  }
  return { ...nav, Navigator };
}

// Theme for <NavigationContainer theme={...}>: default backgrounds of screens and cards.
export function navigationTheme() {
  if (!isDark()) return DefaultTheme;
  const p = darkPalette();
  return { ...DarkTheme, colors: { ...DarkTheme.colors, primary: p.primary, background: p.page, card: p.card, text: p.text, border: p.border } };
}
