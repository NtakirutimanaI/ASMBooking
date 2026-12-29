// react-native-safe-area-context with light / dark mode styles, plus one fix for Android phones.
//
// Android draws the app edge to edge, so the bottom of every screen sits behind the phone's
// navigation bar (the three buttons on Samsung and older phones, or the gesture line). On Android
// <BottomBarGuard> (App.js) keeps the whole app above that bar. Inside it the bottom inset is
// therefore 0: SafeAreaView drops its "bottom" edge and useSafeAreaInsets() reports bottom: 0,
// so screens that already kept clear of the bar are not pushed up twice. Pop-up windows (Modal
// in ui/native.js) are separate windows: <NoBottomGuard> turns the real inset back on there.
import React, { createContext, forwardRef, useContext } from "react";
import { Platform, View } from "react-native";
import { SafeAreaView as Base, useSafeAreaInsets as useRealInsets } from "react-native-safe-area-context";
import { mapStyle, isDriverPalette } from "../theme/engine";
import { OnYellow, fillOf } from "./onYellow";

export * from "react-native-safe-area-context";

const BottomHandled = createContext(false);
const ALL = ["top", "right", "bottom", "left"];

export const SafeAreaView = forwardRef(function DRSafeArea({ style, edges, ...rest }, ref) {
  const handled = useContext(BottomHandled);
  const list = edges ? (Array.isArray(edges) ? edges : Object.keys(edges).filter((k) => edges[k] !== "off")) : ALL;
  const kept = handled ? list.filter((e) => e !== "bottom") : edges;
  const onYellow = useContext(OnYellow);
  const mapped = mapStyle(style, false, onYellow);
  const view = <Base ref={ref} {...rest} edges={kept} style={mapped} />;
  if (!isDriverPalette()) return view;
  const fill = fillOf(mapped, onYellow);
  return fill === onYellow ? view : <OnYellow.Provider value={fill}>{view}</OnYellow.Provider>;
});

export function useSafeAreaInsets() {
  const insets = useRealInsets();
  const handled = useContext(BottomHandled);
  return handled ? { ...insets, bottom: 0 } : insets;
}

// App root (Android): the app stops just above the phone's navigation bar.
export function BottomBarGuard({ children }) {
  const insets = useRealInsets();
  if (Platform.OS !== "android") return children;
  return (
    <View style={mapStyle({ flex: 1, paddingBottom: insets.bottom, backgroundColor: "#FFFFFF" })}>
      <BottomHandled.Provider value>{children}</BottomHandled.Provider>
    </View>
  );
}

// Pop-up windows cover the whole screen again, so they handle the bar themselves.
export function NoBottomGuard({ children }) {
  return <BottomHandled.Provider value={false}>{children}</BottomHandled.Provider>;
}
