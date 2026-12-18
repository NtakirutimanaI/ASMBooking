import React, { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ScrollView,
  Alert,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { BrandLogo } from "../../components/BrandLogo";
import { AppInput } from "../../components/AppInput";
import { AppButton } from "../../components/AppButton";

export function LoginScreen({ navigation }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { login } = useAuth();

  const handleLogin = async () => {
    setError("");
    if (!email.trim() || !password) {
      setError("Enter your email and password to continue.");
      return;
    }
    setLoading(true);
    try {
      await login(email.trim(), password);
    } catch (e) {
      setError(e.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = () => {
    Alert.alert("Google sign-in", "Google sign-in is not configured yet.");
  };

  const fill = (emailValue, passwordValue) => {
    setEmail(emailValue);
    setPassword(passwordValue);
    setError("");
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <StatusBar style="light" backgroundColor={Colors.primary} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BrandLogo light />
        </View>

        <View style={styles.card}>
          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.subtitle}>Sign in to continue your ride and bookings.</Text>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.fieldSpace}>
            <Text style={styles.label}>Email</Text>
            <AppInput
              hint="you@example.com"
              icon="mail-outline"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              textContentType="emailAddress"
            />
          </View>

          <View style={styles.fieldSpace}>
            <Text style={styles.label}>Password</Text>
            <AppInput
              hint="Enter your password"
              icon="lock-outline"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              togglePassword
              textContentType="password"
            />
          </View>

          <View style={styles.row}>
            <TouchableOpacity
              style={styles.checkRow}
              onPress={() => setRememberMe((current) => !current)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: rememberMe }}
            >
              <MaterialCommunityIcons
                name={rememberMe ? "checkbox-marked-circle" : "checkbox-blank-circle-outline"}
                size={20}
                color={Colors.primary}
              />
              <Text style={styles.checkText}>Remember me</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.forgotWrap} onPress={() => navigation.navigate("ForgotPassword")}>
              <Text style={styles.forgotText}>Forgot password?</Text>
            </TouchableOpacity>
          </View>

          <AppButton title="Sign In" onPress={handleLogin} loading={loading} style={styles.button} />

          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>OR</Text>
            <View style={styles.dividerLine} />
          </View>

          <TouchableOpacity style={styles.googleButton} onPress={handleGoogle} activeOpacity={0.85}>
            <MaterialCommunityIcons name="google" size={22} color={Colors.primaryDark} />
            <Text style={styles.googleText}>Continue with Google</Text>
          </TouchableOpacity>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>New to DIRECT RIDE?</Text>
            <TouchableOpacity onPress={() => navigation.navigate("Register")}>
              <Text style={styles.footerLink}>Create an account</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.demoSection}>
            <Text style={styles.demoTitle}>Test accounts</Text>
            <View style={styles.demoRow}>
              <TouchableOpacity style={styles.demoChip} onPress={() => fill("passenger@asmbooking.com", "Passenger@123")}>
                <Text style={styles.demoChipText}>Passenger</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.demoChip} onPress={() => fill("driver@asmbooking.com", "Driver@123")}>
                <Text style={styles.demoChipText}>Driver</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.demoChip} onPress={() => fill("info@arrivalstayandmove.com", "ASMBooking123@")}>
                <Text style={styles.demoChipText}>Admin</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  scrollContent: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingTop: Platform.OS === "ios" ? 36 : 22, paddingBottom: spacing.xl },
  header: { alignItems: "center", marginBottom: spacing.xl },
  card: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.lg,
    flex: 1,
  },
  title: { fontSize: 24, fontWeight: "700", color: Colors.textPrimary, marginBottom: 6 },
  subtitle: { fontSize: 14, color: Colors.textSecondary, marginBottom: 18, lineHeight: 20 },
  error: { color: Colors.danger, marginBottom: 12, fontSize: 13, lineHeight: 18 },
  fieldSpace: { marginBottom: 14 },
  label: { fontSize: 13, fontWeight: "600", color: Colors.textSecondary, marginBottom: 7 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginVertical: 14 },
  checkRow: { flexDirection: "row", alignItems: "center" },
  checkText: { fontSize: 13, color: Colors.textSecondary, marginLeft: 7 },
  forgotWrap: { paddingVertical: 4 },
  forgotText: { color: Colors.primary, fontSize: 13, fontWeight: "600" },
  button: { marginTop: 4 },
  dividerRow: { flexDirection: "row", alignItems: "center", marginVertical: 20 },
  dividerLine: { flex: 1, height: 1, backgroundColor: Colors.borderGrey },
  dividerText: { color: Colors.textLight, fontSize: 12, marginHorizontal: 12, fontWeight: "600" },
  googleButton: {
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: Colors.borderGrey,
    backgroundColor: Colors.surface,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  googleText: { color: Colors.textPrimary, fontSize: 14, fontWeight: "600", marginLeft: 9 },
  footerRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 20, flexWrap: "wrap" },
  footerText: { color: Colors.textSecondary, fontSize: 13 },
  footerLink: { color: Colors.primary, fontSize: 13, fontWeight: "700", marginLeft: 4 },
  demoSection: { marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: Colors.borderGrey },
  demoTitle: { fontSize: 12, fontWeight: "700", color: Colors.textSecondary, marginBottom: 8 },
  demoRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  demoChip: { backgroundColor: Colors.lightGrey, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: Colors.borderGrey },
  demoChipText: { color: Colors.primary, fontSize: 12, fontWeight: "700" },
});