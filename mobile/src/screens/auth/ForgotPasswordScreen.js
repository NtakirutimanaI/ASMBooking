import React, { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ScrollView,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { BrandLogo } from "../../components/BrandLogo";
import { AppInput } from "../../components/AppInput";
import { AppButton } from "../../components/AppButton";

export function ForgotPasswordScreen({ navigation }) {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const handleSend = async () => {
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    setLoading(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 700));
      setSent(true);
    } finally {
      setLoading(false);
    }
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
          <View style={styles.iconWrap}>
            <MaterialCommunityIcons name="email-outline" size={34} color={Colors.primary} />
          </View>
          <Text style={styles.title}>Reset password</Text>
          <Text style={styles.subtitle}>Enter the email linked to your account and we will send you a reset link.</Text>

          {error ? <Text style={styles.error}>{error}</Text> : null}
          {sent ? (
            <View style={styles.successBox}>
              <MaterialCommunityIcons name="check-circle-outline" size={22} color={Colors.success} />
              <Text style={styles.successText}>If that account exists, a reset link is on its way.</Text>
            </View>
          ) : null}

          <View style={styles.fieldSpace}>
            <Text style={styles.label}>Email</Text>
            <AppInput
              hint="you@example.com"
              icon="mail-outline"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
          </View>

          <AppButton title={loading ? "Sending..." : "Send reset link"} onPress={handleSend} loading={loading} />

          <TouchableOpacity style={styles.backWrap} onPress={() => navigation.navigate("Login")}>
            <Text style={styles.backText}>Back to sign in</Text>
          </TouchableOpacity>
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
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: Colors.lightGrey,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: spacing.lg,
  },
  title: { fontSize: 24, fontWeight: "700", color: Colors.textPrimary, marginBottom: 6, textAlign: "center" },
  subtitle: { fontSize: 14, color: Colors.textSecondary, marginBottom: 18, lineHeight: 20, textAlign: "center" },
  error: { color: Colors.danger, marginBottom: 12, fontSize: 13, lineHeight: 18 },
  successBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.lightGrey,
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  successText: { flex: 1, color: Colors.textPrimary, fontSize: 13, lineHeight: 18, marginLeft: 9 },
  fieldSpace: { marginBottom: 14 },
  label: { fontSize: 13, fontWeight: "600", color: Colors.textSecondary, marginBottom: 7 },
  backWrap: { alignItems: "center", marginTop: 18, paddingVertical: 6 },
  backText: { color: Colors.primary, fontSize: 14, fontWeight: "700" },
});