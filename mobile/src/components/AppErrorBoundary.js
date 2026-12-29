// If a screen fails to draw, show a calm DIRECT RIDE page with one plain sentence and TRY AGAIN,
// never the red developer screen or lines of code. Also catches errors outside screens
// (button handlers, timers): they show a short plain message instead of crashing the app.
import React from "react";
import { View, Text, TouchableOpacity, Image, StyleSheet, Alert, LogBox } from "../ui/native";
import { Colors } from "../theme/colors";
import { friendlyErrorMessage } from "../utils/friendlyError";

// Developer warning boxes (yellow / red banners at the bottom) are not shown to people.
try { LogBox.ignoreAllLogs(true); } catch (_) { /* web */ }

let lastShown = 0;
const showPlain = (error) => {
  const now = Date.now();
  if (now - lastShown < 4000) return; // one message at a time
  lastShown = now;
  Alert.alert("Sorry", friendlyErrorMessage(error));
};

// Errors thrown outside drawing (a tap, a timer, a reply from the server): plain message, no crash.
const EU = global.ErrorUtils;
if (EU?.setGlobalHandler && !global.__drErrorHandler) {
  global.__drErrorHandler = true;
  EU.setGlobalHandler((error, isFatal) => {
    console.log(`App error${isFatal ? " (fatal)" : ""}:`, error?.message || error);
    showPlain(error);
  });
}

export class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.log("Screen error:", error?.message || error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <View style={styles.page} accessibilityRole="alert">
        <View style={styles.badge}>
          <Image source={require("../../assets/direct_ride.png")} style={styles.logo} resizeMode="contain" />
        </View>
        <Text style={styles.title} keepColor>Something went wrong</Text>
        <Text style={styles.body} keepColor>{friendlyErrorMessage(this.state.error)}</Text>
        <TouchableOpacity onPress={() => this.setState({ error: null })} style={styles.btn} accessibilityRole="button" testID="error-try-again">
          <Text style={styles.btnText} keepColor>TRY AGAIN</Text>
        </TouchableOpacity>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center", padding: 28 },
  badge: { width: 104, height: 104, borderRadius: 52, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", padding: 18, borderWidth: 3, borderColor: Colors.accent, marginBottom: 22 },
  logo: { width: "100%", height: "100%" },
  title: { color: "#FFFFFF", fontSize: 21, fontWeight: "800", marginBottom: 8, textAlign: "center" },
  body: { color: "rgba(255,255,255,0.85)", fontSize: 15, lineHeight: 22, textAlign: "center", marginBottom: 26 },
  btn: { backgroundColor: Colors.accent, borderRadius: 8, paddingHorizontal: 34, height: 50, alignItems: "center", justifyContent: "center" },
  btnText: { color: Colors.primaryDark, fontSize: 16, fontWeight: "800", letterSpacing: 0.5 },
});
