// Alert.alert does nothing in the web build (react-native-web), so messages and
// confirmations would silently disappear there. showAlert has the same signature
// and falls back to the browser's alert/confirm on web.
import { Alert, Platform } from "../ui/native";

export function showAlert(title, message, buttons) {
  if (Platform.OS !== "web") {
    Alert.alert(title, message, buttons);
    return;
  }
  const text = [title, message].filter(Boolean).join("\n\n");
  const list = Array.isArray(buttons) ? buttons : [];
  const actions = list.filter((b) => b.style !== "cancel");
  const cancel = list.find((b) => b.style === "cancel");
  if (!list.length || (actions.length <= 1 && !cancel)) {
    window.alert(text);
    actions[0]?.onPress?.();
    return;
  }
  // Web confirm offers one action and Cancel: use the last (main) action.
  const main = actions[actions.length - 1];
  if (window.confirm(text)) main?.onPress?.();
  else cancel?.onPress?.();
}

// Resolves true when the user confirms.
export const confirmAsync = (title, message, confirmText = "OK", destructive = false) =>
  new Promise((resolve) => {
    showAlert(title, message, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: confirmText, style: destructive ? "destructive" : "default", onPress: () => resolve(true) },
    ]);
  });
