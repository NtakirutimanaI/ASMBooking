import React from "react";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors } from "../theme/colors";

export function TabIcon({ name, focused, color, size = 24 }) {
  const iconColor = color || (focused ? Colors.primary : Colors.textLight);
  return <MaterialCommunityIcons name={name} size={size} color={iconColor} />;
}
