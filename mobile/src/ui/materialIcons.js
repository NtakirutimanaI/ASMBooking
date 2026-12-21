// MaterialIcons that follow light / dark mode.
import React, { forwardRef } from "react";
import Base from "@expo/vector-icons/MaterialIcons";
import { mapStyle, themeColor } from "../theme/engine";

const MaterialIcons = forwardRef(function DRMaterialIcon({ color, style, ...rest }, ref) {
  return <Base ref={ref} {...rest} color={themeColor("ink", color)} style={mapStyle(style)} />;
});
MaterialIcons.glyphMap = Base.glyphMap;
export default MaterialIcons;
