import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "../../ui/native";
import { useAuth } from "../../context/AuthContext";
import { showAlert } from "../../utils/dialog";
import { getAuthConfig } from "../../services/api";
import { Colors } from "../../theme/colors";
import { AuthScreen, Button, Check, Divider, Field, LinkText, Notice } from "../../components/auth/AuthUI";

// One sign-in for passengers, drivers and administrators: the account's role
// decides which part of the app opens afterwards.
export function LoginScreen({ navigation, route }) {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [deactivated, setDeactivated] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const passwordRef = useRef(null);
  const notice = route?.params?.notice;

  useEffect(() => {
    getAuthConfig().then((r) => setGoogleEnabled(!!r.data?.googleEnabled)).catch(() => {});
  }, []);

  useEffect(() => {
    if (route?.params?.identifier) setIdentifier(route.params.identifier);
  }, [route?.params?.identifier]);

  const submit = async (reactivate = false) => {
    setError("");
    const errs = {};
    if (!identifier.trim()) errs.identifier = "Enter your email or phone number.";
    if (!password) errs.password = "Enter your password.";
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;
    setLoading(true);
    try {
      await login(identifier.trim(), password, { remember, reactivate });
    } catch (e) {
      if (e.code === "ACCOUNT_DEACTIVATED") setDeactivated(true);
      else { setDeactivated(false); setError(e.message || "Sign-in failed. Please try again."); }
    } finally {
      setLoading(false);
    }
  };

  const google = () => {
    showAlert(
      "Google sign-in",
      googleEnabled
        ? "Google sign-in needs the installed DIRECT RIDE app (it is not available in Expo Go). Use your email or phone for now."
        : "Google sign-in is not set up yet. Use your email or phone number to sign in."
    );
  };

  return (
    <AuthScreen
      title="Welcome back"
      subtitle="Sign in with your email address or phone number."
      footer={
        <Text style={s.footer}>
          Want to earn with us? <LinkText style={s.footerLink} onPress={() => navigation.navigate("DriverSignup")}>Become a driver</LinkText>
        </Text>
      }
    >
      <Notice tone="success">{notice}</Notice>
      <Notice tone="error">{error}</Notice>
      {deactivated ? (
        <Notice
          tone="warning"
          action={<Button title="Reactivate and sign in" variant="outline" onPress={() => submit(true)} loading={loading} style={s.reactivate} />}
        >
          This account is deactivated. Reactivate it to continue using DIRECT RIDE.
        </Notice>
      ) : null}

      <Field
        label="Email or phone number"
        icon="account-outline"
        placeholder="you@example.com or 0788 123 456"
        value={identifier}
        onChangeText={(v) => { setIdentifier(v); setFieldErrors((p) => ({ ...p, identifier: "" })); setDeactivated(false); }}
        error={fieldErrors.identifier}
        autoCapitalize="none"
        keyboardType="email-address"
        textContentType="username"
        autoComplete="username"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <Field
        label="Password"
        icon="lock-outline"
        placeholder="Enter your password"
        value={password}
        onChangeText={(v) => { setPassword(v); setFieldErrors((p) => ({ ...p, password: "" })); }}
        error={fieldErrors.password}
        secureTextEntry
        togglePassword
        textContentType="password"
        autoComplete="current-password"
        returnKeyType="go"
        inputRef={passwordRef}
        onSubmitEditing={() => submit()}
      />

      <View style={s.row}>
        <Check checked={remember} onToggle={() => setRemember((v) => !v)}>Remember me</Check>
        <LinkText style={s.small} onPress={() => navigation.navigate("ForgotPassword", { identifier: identifier.trim() })}>Forgot password?</LinkText>
      </View>

      <Button title="Sign in" onPress={() => submit()} loading={loading && !deactivated} />

      <Divider text="OR" />
      <Button title="Continue with Google" icon="google" variant="outline" onPress={google} />

      <Text style={s.switch}>
        New to DIRECT RIDE? <LinkText onPress={() => navigation.navigate("Register")}>Create an account</LinkText>
      </Text>
    </AuthScreen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2, marginBottom: 12 },
  small: { fontSize: 12.5 },
  reactivate: { marginTop: 8, height: 38 },
  switch: { textAlign: "center", marginTop: 14, fontSize: 13, color: Colors.textSecondary },
  footer: { color: "rgba(255,255,255,0.85)", fontSize: 13 },
  footerLink: { color: Colors.accent },
});
