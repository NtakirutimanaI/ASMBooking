// Driver palette (theme/engine.js): true inside a yellow fill, so text and icons there are
// drawn black. Shared by ui/native.js and ui/safeArea.js.
import { createContext } from "react";
import { StyleSheet } from "react-native";
import { isYellowFill } from "../theme/engine";

export const OnYellow = createContext(false);
// The fill a view paints (after the palette), for its children: yellow -> true, any other opaque
// colour -> false, none -> unchanged.
export function fillOf(style, current) {
  const bg = StyleSheet.flatten(style)?.backgroundColor;
  if (typeof bg !== "string" || bg === "transparent") return current;
  return isYellowFill(bg);
}
