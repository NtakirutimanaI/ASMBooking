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

export function RegisterScreen({ navigation }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { register } = useAuth();

  const handleRegister = async () => {
    setError("");
    if (!name.trim() || !email.trim() || !phone.trim() || !password || !confirmPassword) {
      setError("Please fill in every field, including your password confirmation.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!acceptedTerms) {
      setError("Please accept the terms to create your account.");
      return;
    }
    setLoading(true);
    try {
      await register({ name: name.trim(), email: email.trim(), phone: phone.trim(), password, role: "passenger" });
    } catch (e) {
      setError(e.message || "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  const handleTerms = () => {
    Alert.alert("Terms and conditions", "The full terms and conditions will be available in the next update.");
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
          <BrandLogo light size="compact" />
        </View>

        <View style={styles.card}>
          <Text style={styles.title}>Create account</Text>
          <Text style={styles.subtitle}>Join DIRECT RIDE and start booking rides with confidence.</Text>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.fieldSpace}>
            <Text style={styles.label}>Full name</Text>
            <AppInput hint="Your name" icon="person-outline" value={name} onChangeText={setName} />
          </View>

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
            <Text style={styles.label}>Phone number</Text>
            <AppInput hint="+250 788 000 000" icon="phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          </View>

          <View style={styles.fieldSpace}>
            <Text style={styles.label}>Password</Text>
            <AppInput
              hint="At least 8 characters"
              icon="lock-outline"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              togglePassword
              textContentType="newPassword"
            />
          </View>

          <View style={styles.fieldSpace}>
            <Text style={styles.label}>Confirm password</Text>
            <AppInput
              hint="Repeat your password"
              icon="lock-outline"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry
              togglePassword
              textContentType="newPassword"
            />
          </View>

          <TouchableOpacity
            style={styles.termsRow}
            onPress={() => setAcceptedTerms((current) => !current)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: acceptedTerms }}
          >
            <MaterialCommunityIcons
              name={acceptedTerms ? "checkbox-marked-circle" : "checkbox-blank-circle-outline"}
              size={22}
              color={Colors.primary}
            />
            <Text style={styles.termsText}>I agree to the terms of service and privacy policy.</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.termsLink} onPress={handleTerms}>
            <Text style={styles.termsLinkText}>Read the terms</Text>
          </TouchableOpacity>

          <AppButton title="Create Account" onPress={handleRegister} loading={loading} style={styles.button} />

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>Already have an account?</Text>
            <TouchableOpacity onPress={() => navigation.navigate("Login")}>
              <Text style={styles.footerLink}>Sign in</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.primary },
  scrollContent: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingTop: Platform.OS === "ios" ? 36 : 22, paddingBottom: spacing.xl },
  header: { alignItems: "center", marginBottom: spacing.lg },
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
  termsRow: { flexDirection: "row", alignItems: "flex-start", marginTop: 4 },
  termsText: { flex: 1, fontSize: 12.5, color: Colors.textSecondary, marginLeft: 9, lineHeight: 18 },
  termsLink: { alignSelf: "flex-end", marginTop: 8, paddingVertical: 2 },
  termsLinkText: { color: Colors.primary, fontSize: 12, fontWeight: "700" },
  button: { marginTop: 16 },
  footerRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 18, flexWrap: "wrap" },
  footerText: { color: Colors.textSecondary, fontSize: 13 },
  footerLink: { color: Colors.primary, fontSize: 13, fontWeight: "700", marginLeft: 4 },
});