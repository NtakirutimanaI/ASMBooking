// Drop-in replacement for "react-native" used by every DIRECT RIDE screen.
// It re-exports React Native and swaps the building blocks that show text or colour
// for versions that translate (src/i18n) and follow light / dark mode (src/theme/engine).
// In English + light mode they pass everything through unchanged.
import React, { createContext, forwardRef, useContext } from "react";
import * as RN from "react-native";
import { tr, trChildren } from "../i18n";
import { isDark, mapStyle, themeColor, darkPalette, isDriverPalette, isYellowFill } from "../theme/engine";
import { friendlyErrorMessage } from "../utils/friendlyError";
import { NoBottomGuard } from "./safeArea";

export * from "react-native";

// React Native 0.88 no longer has StyleSheet.absoluteFillObject; screens spread it into styles
// (full-screen overlays, centred windows, the map pin). Same StyleSheet, with it put back.
const ABSOLUTE_FILL = Object.freeze({ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 });
export const StyleSheet = Object.create(RN.StyleSheet, {
  absoluteFillObject: { value: RN.StyleSheet.absoluteFillObject || ABSOLUTE_FILL, enumerable: true },
  absoluteFill: { value: RN.StyleSheet.absoluteFill || ABSOLUTE_FILL, enumerable: true },
});

const InsideText = createContext(false);
// Driver palette: true inside a yellow fill, so text and icons there are drawn black.
import { OnYellow, fillOf } from "./onYellow";
export { OnYellow };
// Phones with a large system font (common on Samsung and budget Android phones) can scale text
// so much that it no longer fits buttons and cards. Text still grows with the phone setting,
// up to 1.3x; a screen can pass its own maxFontSizeMultiplier.
const MAX_FONT_SCALE = 1.3;
const defaultInk = () => (isDark() ? { color: darkPalette().text } : null);

// `keepColor` opts a single element out of dark-mode colour changes (e.g. dark ink on MTN yellow);
// the driver palette still applies to it.
const themed = (style, keep, onYellow) => mapStyle(style, keep || false, onYellow);

export const Text = forwardRef(function DRText({ children, style, keepColor, accessibilityLabel, ...rest }, ref) {
  const nested = useContext(InsideText);
  const onYellow = useContext(OnYellow);
  const base = !nested && !keepColor ? defaultInk() : null;
  const mapped = themed(style, keepColor, onYellow);
  return (
    <InsideText.Provider value>
      <RN.Text ref={ref} maxFontSizeMultiplier={MAX_FONT_SCALE} {...rest} accessibilityLabel={tr(accessibilityLabel)} style={base ? [base, mapped] : mapped}>
        {trChildren(children)}
      </RN.Text>
    </InsideText.Provider>
  );
});

export const TextInput = forwardRef(function DRTextInput({ style, placeholder, placeholderTextColor, accessibilityLabel, keepColor, ...rest }, ref) {
  const base = defaultInk();
  const onYellow = useContext(OnYellow);
  return (
    <RN.TextInput
      ref={ref}
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      {...rest}
      placeholder={tr(placeholder)}
      accessibilityLabel={tr(accessibilityLabel)}
      placeholderTextColor={isDark() ? "#8A9AA3" : placeholderTextColor}
      style={base && !keepColor ? [base, themed(style, false, onYellow)] : themed(style, keepColor, onYellow)}
    />
  );
});

const withStyles = (Component, keys = ["style"]) => {
  const Wrapped = forwardRef(function DRThemed(props, ref) {
    const onYellow = useContext(OnYellow);
    const driver = isDriverPalette();
    if (!isDark() && !driver && !props.accessibilityLabel) return <Component ref={ref} {...props} />;
    const next = { ...props };
    if ((isDark() && !props.keepColor) || driver) keys.forEach((k) => { if (props[k]) next[k] = mapStyle(props[k], props.keepColor || false, onYellow); });
    if (props.accessibilityLabel) next.accessibilityLabel = tr(props.accessibilityLabel);
    delete next.keepColor;
    if (!driver || typeof next.style === "function") return <Component ref={ref} {...next} />;
    const fill = fillOf(next.style, onYellow);
    if (fill === onYellow) return <Component ref={ref} {...next} />;
    return <OnYellow.Provider value={fill}><Component ref={ref} {...next} /></OnYellow.Provider>;
  });
  Wrapped.displayName = `DR(${Component.displayName || Component.name || "Component"})`;
  return Wrapped;
};

export const View = withStyles(RN.View);
export const ScrollView = withStyles(RN.ScrollView, ["style", "contentContainerStyle"]);
export const FlatList = withStyles(RN.FlatList, ["style", "contentContainerStyle", "columnWrapperStyle", "ListHeaderComponentStyle", "ListFooterComponentStyle"]);
export const SectionList = withStyles(RN.SectionList, ["style", "contentContainerStyle"]);
export const TouchableOpacity = withStyles(RN.TouchableOpacity);
export const TouchableHighlight = withStyles(RN.TouchableHighlight);
export const Pressable = withStyles(RN.Pressable);
export const KeyboardAvoidingView = withStyles(RN.KeyboardAvoidingView, ["style", "contentContainerStyle"]);

// The keyboard on Android. The app is drawn edge to edge (behind the status and navigation
// bars), so Android no longer shrinks the window when the keyboard opens and the field being
// typed in ends up hidden behind it. KeyboardLift puts the content above the keyboard instead,
// as the old "resize" behaviour did. It wraps the whole app (App.js) and every pop-up window
// (Modal below), so every text field stays visible. Screens keep their own
// KeyboardAvoidingView for iOS only (behavior undefined on Android), so nothing is lifted twice.
export function KeyboardLift({ children }) {
  if (RN.Platform.OS !== "android") return children;
  return <RN.KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>{children}</RN.KeyboardAvoidingView>;
}
export const Modal = forwardRef(function DRModal({ children, ...rest }, ref) {
  return <RN.Modal ref={ref} {...rest}><NoBottomGuard><KeyboardLift>{children}</KeyboardLift></NoBottomGuard></RN.Modal>;
});
export const SafeAreaView = withStyles(RN.SafeAreaView);
export const ImageBackground = withStyles(RN.ImageBackground, ["style", "imageStyle"]);
// Uploaded files may have been saved with the address the server had at the time
// (e.g. an old Wi-Fi IP). Point them at the API server the app uses now.
let uploadOrigin = "";
export const setUploadOrigin = (origin) => { uploadOrigin = String(origin || "").replace(/\/+$/, ""); };
const fixUpload = (source) => {
  const uri = source && typeof source === "object" && !Array.isArray(source) ? source.uri : null;
  if (!uploadOrigin || typeof uri !== "string") return source;
  const m = /^https?:\/\/[^/]+(\/uploads\/.+)$/.exec(uri);
  return m && !uri.startsWith(uploadOrigin) ? { ...source, uri: uploadOrigin + m[1] } : source;
};
const ThemedImage = withStyles(RN.Image);
export const Image = React.forwardRef(function Image(props, ref) {
  return <ThemedImage ref={ref} {...props} source={fixUpload(props.source)} />;
});

export const ActivityIndicator = forwardRef(function DRActivity({ color, ...rest }, ref) {
  const onYellow = useContext(OnYellow);
  return <RN.ActivityIndicator ref={ref} {...rest} color={themeColor("icon", color, false, onYellow)} />;
});

export const Switch = forwardRef(function DRSwitch({ trackColor, ...rest }, ref) {
  const track = isDark() && trackColor ? { ...trackColor, false: themeColor("line", trackColor.false) } : trackColor;
  return <RN.Switch ref={ref} {...rest} trackColor={track} />;
});

export const Animated = {
  ...RN.Animated,
  View: withStyles(RN.Animated.View),
  Text: forwardRef(function DRAnimatedText({ children, style, ...rest }, ref) {
    const base = defaultInk();
    const onYellow = useContext(OnYellow);
    const mapped = mapStyle(style, false, onYellow);
    return <RN.Animated.Text ref={ref} {...rest} style={base ? [base, mapped] : mapped}>{trChildren(children)}</RN.Animated.Text>;
  }),
  ScrollView: withStyles(RN.Animated.ScrollView, ["style", "contentContainerStyle"]),
  FlatList: withStyles(RN.Animated.FlatList, ["style", "contentContainerStyle"]),
};

// Alerts and prompts are translated too (title, message and button labels).
const trButtons = (buttons) => (Array.isArray(buttons) ? buttons.map((b) => ({ ...b, text: tr(b.text) })) : buttons);
// React Native Web has no Alert: use the browser's dialogs so confirmations still work there.
function webAlert(title, message, buttons) {
  const text = [title, message].filter(Boolean).join("\n\n");
  const list = Array.isArray(buttons) && buttons.length ? buttons : [{ text: "OK" }];
  const cancel = list.find((b) => b.style === "cancel");
  const actions = list.filter((b) => b !== cancel);
  if (typeof window === "undefined") return;
  if (!cancel && actions.length <= 1) { window.alert(text); actions[0]?.onPress?.(); return; }
  // Two choices (or cancel plus one action): OK runs the action, Cancel the cancel button.
  const action = actions[actions.length - 1];
  if (window.confirm(action?.text ? `${text}\n\n→ ${action.text}?` : text)) action?.onPress?.();
  else cancel?.onPress?.();
}
// Messages are made plain first: technical error text becomes one short sentence (utils/friendlyError).
const plain = (message) => (typeof message === "string" || message instanceof Error ? friendlyErrorMessage(message) : message);
export const Alert = {
  ...RN.Alert,
  alert: (title, message, buttons, options) => {
    const text = message == null || message === "" ? message : plain(message);
    if (RN.Platform.OS === "web") return webAlert(tr(title), tr(text), trButtons(buttons));
    return RN.Alert.alert(tr(title), tr(text), trButtons(buttons), options);
  },
  prompt: (title, message, buttons, ...more) => RN.Alert.prompt(tr(title), tr(message), typeof buttons === "function" ? buttons : trButtons(buttons), ...more),
};

// Share sheets carry translated text as well.
export const Share = {
  ...RN.Share,
  share: (content, options) => RN.Share.share({ ...content, ...(content?.message ? { message: tr(content.message) } : {}), ...(content?.title ? { title: tr(content.title) } : {}) }, options),
};
