import React, { useState } from "react";
import { StyleSheet, Text } from "../../ui/native";
import { forgotPassword, resetPassword } from "../../services/api";
import { Colors } from "../../theme/colors";
import {
  AuthScreen, Button, Field, LinkText, Notice, OtpInput, PasswordStrength,
  deliveryNote, passwordProblem, useCountdown,
} from "../../components/auth/AuthUI";

// Password reset by SMS code: 1) email or phone  2) code + new password.
// The server gives the same answer whether or not the account exists.
export function ForgotPasswordScreen({ navigation, route }) {
  const [identifier, setIdentifier] = useState(route?.params?.identifier || "");
  const [step, setStep] = useState(0);
  const [delivery, setDelivery] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [left, setLeft] = useCountdown();

  const request = async (isResend = false) => {
    setError(""); setInfo("");
    if (!identifier.trim()) { setErrors({ identifier: "Enter your email or phone number." }); return; }
    setLoading(true);
    try {
      const res = await forgotPassword(identifier.trim());
      setDelivery(res.data?.delivery || "");
      setInfo(isResend ? "If the account exists, a new code was sent." : res.message);
      setLeft(60);
      setStep(1);
    } catch (e) {
      if (e.retryAfter) setLeft(e.retryAfter);
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const reset = async () => {
    setError("");
    const e = {};
    if (code.length !== 6) e.code = "Enter the 6-digit code.";
    e.password = passwordProblem(password);
    if (!e.password && password !== confirm) e.confirm = "Passwords do not match.";
    Object.keys(e).forEach((k) => !e[k] && delete e[k]);
    setErrors(e);
    if (Object.keys(e).length) return;
    setLoading(true);
    try {
      const res = await resetPassword(identifier.trim(), code, password);
      navigation.navigate("Login", { notice: res.message || "Your password was changed. You can now sign in.", identifier: identifier.trim() });
    } catch (err) {
      setError(err.message);
      setCode("");
    } finally {
      setLoading(false);
    }
  };

  if (step === 1) {
    return (
      <AuthScreen
        title="Set a new password"
        subtitle="Enter the code we sent by SMS to the phone number on your account."
        steps={{ index: 1, total: 2, label: "New password" }}
        onBack={() => { setStep(0); setInfo(""); setError(""); }}
      >
        <Notice tone="success">{info}</Notice>
        <Notice tone="info">{deliveryNote(delivery)}</Notice>
        <Notice tone="error">{error}</Notice>
        <Text style={s.label}>Verification code</Text>
        <OtpInput value={code} error={!!errors.code} onChange={(v) => { setCode(v); setErrors((p) => ({ ...p, code: "" })); }} />
        {errors.code ? <Text style={s.err}>{errors.code}</Text> : null}
        <Field style={s.gap} label="New password" icon="lock-outline" placeholder="8+ characters, letters and numbers" value={password}
          onChangeText={(v) => { setPassword(v); setErrors((p) => ({ ...p, password: "" })); }} error={errors.password}
          secureTextEntry togglePassword textContentType="newPassword" autoComplete="new-password" />
        <PasswordStrength password={password} />
        <Field label="Confirm new password" icon="lock-check-outline" placeholder="Repeat the new password" value={confirm}
          onChangeText={(v) => { setConfirm(v); setErrors((p) => ({ ...p, confirm: "" })); }} error={errors.confirm}
          secureTextEntry togglePassword textContentType="newPassword" autoComplete="new-password" />
        <Button title="Reset password" onPress={reset} loading={loading} style={s.cta} />
        <Text style={s.resend}>
          {left > 0 ? `Didn't get a code? Resend in ${left}s` : <>Didn't get a code? <LinkText onPress={() => request(true)}>Resend</LinkText></>}
        </Text>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title="Forgot your password?"
      subtitle="Enter your email or phone number. We'll text a reset code to the phone number on your account."
      steps={{ index: 0, total: 2, label: "Find your account" }}
      onBack={() => navigation.goBack()}
    >
      <Notice tone="error">{error}</Notice>
      <Field
        label="Email or phone number"
        icon="account-search-outline"
        placeholder="you@example.com or 0788 123 456"
        value={identifier}
        onChangeText={(v) => { setIdentifier(v); setErrors({}); }}
        error={errors.identifier}
        autoCapitalize="none"
        keyboardType="email-address"
        returnKeyType="send"
        onSubmitEditing={() => request()}
      />
      <Button title="Send reset code" onPress={() => request()} loading={loading} style={s.cta} />
      <Text style={s.resend}>
        Remembered it? <LinkText onPress={() => navigation.navigate("Login")}>Back to sign in</LinkText>
      </Text>
    </AuthScreen>
  );
}

const s = StyleSheet.create({
  label: { fontSize: 12, fontWeight: "700", color: Colors.textPrimary, marginBottom: 2 },
  err: { fontSize: 11.5, color: Colors.danger, marginBottom: 4 },
  gap: { marginTop: 8 },
  cta: { marginTop: 8 },
  resend: { textAlign: "center", fontSize: 12.5, color: Colors.textSecondary, marginTop: 14 },
});
