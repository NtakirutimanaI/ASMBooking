// expo-status-bar that follows the app's light / dark mode instead of the phone's.
import React from "react";
import { StatusBar as Base } from "expo-status-bar";
import { isDark, themeColor } from "../theme/engine";

export function StatusBar({ style, backgroundColor, ...rest }) {
  const dark = isDark();
  const barStyle = dark ? (style === "dark" || style === "auto" || !style ? "light" : style) : style;
  return <Base {...rest} style={barStyle} backgroundColor={themeColor("bg", backgroundColor)} />;
}
