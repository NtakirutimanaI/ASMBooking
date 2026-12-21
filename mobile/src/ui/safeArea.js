// react-native-safe-area-context with light / dark mode styles.
import React, { forwardRef } from "react";
import { SafeAreaView as Base } from "react-native-safe-area-context";
import { mapStyle } from "../theme/engine";

export * from "react-native-safe-area-context";
export const SafeAreaView = forwardRef(function DRSafeArea({ style, ...rest }, ref) {
  return <Base ref={ref} {...rest} style={mapStyle(style)} />;
});
