// Drop-in replacement for "react-native" used by every DIRECT RIDE screen.
// It re-exports React Native and swaps the building blocks that show text or colour
// for versions that translate (src/i18n) and follow light / dark mode (src/theme/engine).
// In English + light mode they pass everything through unchanged.
import React, { createContext, forwardRef, useContext } from "react";
import * as RN from "react-native";
import { tr, trChildren } from "../i18n";
import { isDark, mapStyle, themeColor, darkPalette } from "../theme/engine";

export * from "react-native";

const InsideText = createContext(false);
const defaultInk = () => (isDark() ? { color: darkPalette().text } : null);

// `keepColor` opts a single element out of dark-mode colour changes (e.g. dark ink on MTN yellow).
const themed = (style, keep) => (keep ? style : mapStyle(style));

export const Text = forwardRef(function DRText({ children, style, keepColor, accessibilityLabel, ...rest }, ref) {
  const nested = useContext(InsideText);
  const base = !nested && !keepColor ? defaultInk() : null;
  const mapped = themed(style, keepColor);
  return (
    <InsideText.Provider value>
      <RN.Text ref={ref} {...rest} accessibilityLabel={tr(accessibilityLabel)} style={base ? [base, mapped] : mapped}>
        {trChildren(children)}
      </RN.Text>
    </InsideText.Provider>
  );
});

export const TextInput = forwardRef(function DRTextInput({ style, placeholder, placeholderTextColor, accessibilityLabel, keepColor, ...rest }, ref) {
  const base = defaultInk();
  return (
    <RN.TextInput
      ref={ref}
      {...rest}
      placeholder={tr(placeholder)}
      accessibilityLabel={tr(accessibilityLabel)}
      placeholderTextColor={isDark() ? "#8A9AA3" : placeholderTextColor}
      style={base && !keepColor ? [base, themed(style)] : themed(style, keepColor)}
    />
  );
});

const withStyles = (Component, keys = ["style"]) => {
  const Wrapped = forwardRef(function DRThemed(props, ref) {
    if (!isDark() && !props.accessibilityLabel) return <Component ref={ref} {...props} />;
    const next = { ...props };
    if (isDark() && !props.keepColor) keys.forEach((k) => { if (props[k]) next[k] = mapStyle(props[k]); });
    if (props.accessibilityLabel) next.accessibilityLabel = tr(props.accessibilityLabel);
    delete next.keepColor;
    return <Component ref={ref} {...next} />;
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
  return <RN.ActivityIndicator ref={ref} {...rest} color={themeColor("ink", color)} />;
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
    return <RN.Animated.Text ref={ref} {...rest} style={base ? [base, mapStyle(style)] : mapStyle(style)}>{trChildren(children)}</RN.Animated.Text>;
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
export const Alert = {
  ...RN.Alert,
  alert: (title, message, buttons, options) => {
    if (RN.Platform.OS === "web") return webAlert(tr(title), tr(message), trButtons(buttons));
    return RN.Alert.alert(tr(title), tr(message), trButtons(buttons), options);
  },
  prompt: (title, message, buttons, ...more) => RN.Alert.prompt(tr(title), tr(message), typeof buttons === "function" ? buttons : trButtons(buttons), ...more),
};

// Share sheets carry translated text as well.
export const Share = {
  ...RN.Share,
  share: (content, options) => RN.Share.share({ ...content, ...(content?.message ? { message: tr(content.message) } : {}), ...(content?.title ? { title: tr(content.title) } : {}) }, options),
};
