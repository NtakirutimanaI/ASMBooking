// MaterialCommunityIcons that follow light / dark mode (icon colour treated like text).
import React, { forwardRef } from "react";
import MaterialCommunityIconsBase from "@expo/vector-icons/MaterialCommunityIcons";
import { mapStyle, themeColor } from "../theme/engine";

const MaterialCommunityIcons = forwardRef(function DRIcon({ color, style, keepColor, ...rest }, ref) {
  return <MaterialCommunityIconsBase ref={ref} {...rest} color={keepColor ? color : themeColor("ink", color)} style={keepColor ? style : mapStyle(style)} />;
});
MaterialCommunityIcons.glyphMap = MaterialCommunityIconsBase.glyphMap;
MaterialCommunityIcons.getImageSource = MaterialCommunityIconsBase.getImageSource;
MaterialCommunityIcons.loadFont = MaterialCommunityIconsBase.loadFont;
MaterialCommunityIcons.font = MaterialCommunityIconsBase.font;

export default MaterialCommunityIcons;
