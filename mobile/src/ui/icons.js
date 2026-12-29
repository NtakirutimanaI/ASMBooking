// MaterialCommunityIcons that follow light / dark mode (icon colour treated like text).
import React, { forwardRef, useContext } from "react";
import MaterialCommunityIconsBase from "@expo/vector-icons/MaterialCommunityIcons";
import { mapStyle, themeColor } from "../theme/engine";
import { OnYellow } from "./onYellow";

const MaterialCommunityIcons = forwardRef(function DRIcon({ color, style, keepColor, ...rest }, ref) {
  // Driver palette: icons on yellow are black, other brand icons yellow (theme/engine.js).
  const onYellow = useContext(OnYellow);
  return <MaterialCommunityIconsBase ref={ref} {...rest} color={themeColor("icon", color, keepColor || false, onYellow)} style={mapStyle(style, keepColor || false, onYellow)} />;
});
MaterialCommunityIcons.glyphMap = MaterialCommunityIconsBase.glyphMap;
MaterialCommunityIcons.getImageSource = MaterialCommunityIconsBase.getImageSource;
MaterialCommunityIcons.loadFont = MaterialCommunityIconsBase.loadFont;
MaterialCommunityIcons.font = MaterialCommunityIconsBase.font;

export default MaterialCommunityIcons;
