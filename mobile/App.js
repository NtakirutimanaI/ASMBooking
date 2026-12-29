import React from "react";
import { KeyboardLift, Platform, StyleSheet, View } from "./src/ui/native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomBarGuard, SafeAreaProvider } from "./src/ui/safeArea";
import { LanguageProvider } from "./src/components/LanguageContext";
import RootNavigator from "./src/navigation/RootNavigator";
import { AppErrorBoundary } from "./src/components/AppErrorBoundary";
// Defines the background location task at start-up (Android may deliver positions without screens).
import "./src/services/backgroundLocation";

import Reanimated from "react-native-reanimated";
if (Reanimated.initialize) { Reanimated.initialize(); }

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LanguageProvider>
          {Platform.OS === "web" ? (
            <View style={styles.webRoot}>
              <View style={styles.phoneFrame}>
                <AppErrorBoundary><RootNavigator /></AppErrorBoundary>
              </View>
            </View>
          ) : (
            <BottomBarGuard><KeyboardLift><AppErrorBoundary><RootNavigator /></AppErrorBoundary></KeyboardLift></BottomBarGuard>
          )}
        </LanguageProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  webRoot: {
    flex: 1,
    minHeight: "100vh",
    backgroundColor: "#0f172a",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  phoneFrame: {
    width: 390,
    maxWidth: "100%",
    height: 844,
    maxHeight: "calc(100vh - 48px)",
    backgroundColor: "#ffffff",
    borderRadius: 36,
    overflow: "hidden",
    position: "relative",
    boxShadow: "0 24px 70px rgba(0,0,0,0.45), 0 0 0 10px #111827, 0 0 0 12px #374151",
  },
});
