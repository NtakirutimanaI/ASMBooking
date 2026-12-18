import React from "react";
import { Platform, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LanguageProvider } from "./src/components/LanguageContext";
import RootNavigator from "./src/navigation/RootNavigator";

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
                <RootNavigator />
              </View>
            </View>
          ) : (
            <RootNavigator />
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
