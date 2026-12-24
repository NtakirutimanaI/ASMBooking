import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "../../ui/native";
import { useAuth } from "../../context/AuthContext";
import { Colors } from "../../theme/colors";
import { AuthScreen, Button, Field, Notice } from "../../components/auth/AuthUI";

// One sign-in for passengers, drivers and administrators: the account's role
// decides which part of the app opens afterwards.
export function LoginScreen({ navigation, route }) {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const remember = true; // stay signed in on this phone until logging out
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [deactivated, setDeactivated] = useState(false);
  const passwordRef = useRef(null);
  const notice = route?.params?.notice;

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

  return (
    <AuthScreen
      title="Login"
      onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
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
        label="Email or Phone number"
        icon="account-outline"
        placeholder="Email or Phone number"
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
        placeholder="Password"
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
        <Text style={s.forgot} onPress={() => navigation.navigate("ForgotPassword", { identifier: identifier.trim() })} accessibilityRole="link" suppressHighlighting>Forgot password?</Text>
      </View>

      <Button title="LOGIN" onPress={() => submit()} loading={loading && !deactivated} testID="login-submit" />

      <Text style={s.switch} onPress={() => navigation.navigate("Register")} accessibilityRole="link" suppressHighlighting>New? Sign up</Text>

    </AuthScreen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", marginTop: -6, marginBottom: 18 },
  forgot: { fontSize: 13.5, color: Colors.textSecondary },
  reactivate: { marginTop: 8, height: 38 },
  switch: { textAlign: "center", marginTop: 24, marginBottom: 10, fontSize: 17, fontWeight: "800", color: "#1F2A30" },
});
