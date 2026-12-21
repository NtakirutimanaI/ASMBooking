import React, { useEffect, useState } from "react";
import { StyleSheet, Text } from "../../ui/native";
import { useAuth } from "../../context/AuthContext";
import { showAlert } from "../../utils/dialog";
import { getAuthConfig, sendPhoneCode } from "../../services/api";
import { Colors } from "../../theme/colors";
import {
  AuthScreen, Button, Check, Divider, Field, LinkText, Notice, PasswordStrength, Row,
  emailProblem, passwordProblem, phoneProblem,
} from "../../components/auth/AuthUI";
import { PhoneVerification } from "../../components/auth/PhoneVerification";
import { PolicyConsent, usePublishedPolicies } from "../../components/policies/PolicyUI";

// Passenger sign-up: 1) details  2) confirm the phone number with an SMS code.
// The account is created only after the phone is verified.
export function RegisterScreen({ navigation }) {
  const { register } = useAuth();
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", phone: "", password: "", confirm: "" });
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(0);
  const [sent, setSent] = useState(null); // { phone, delivery, resendAfterSeconds }
  const policies = usePublishedPolicies("passenger");
  const [config, setConfig] = useState({ phoneVerificationRequired: true, googleEnabled: false });

  useEffect(() => {
    getAuthConfig().then((r) => r.data && setConfig(r.data)).catch(() => {});
  }, []);

  const set = (k) => (v) => { setForm((p) => ({ ...p, [k]: v })); setErrors((p) => ({ ...p, [k]: "" })); };

  const validate = () => {
    const e = {};
    if (form.firstName.trim().length < 2) e.firstName = "Enter your first name.";
    if (form.lastName.trim().length < 1) e.lastName = "Enter your last name.";
    e.email = emailProblem(form.email);
    e.phone = phoneProblem(form.phone);
    e.password = passwordProblem(form.password);
    if (!e.password && form.password !== form.confirm) e.confirm = "Passwords do not match.";
    if (!form.confirm) e.confirm = "Repeat your password.";
    Object.keys(e).forEach((k) => !e[k] && delete e[k]);
    setErrors(e);
    if (Object.keys(e).length) return false;
    if (!policies.loaded || policies.error) { setError(policies.error || "The terms and privacy policy are still loading. Try again in a moment."); policies.reload(); return false; }
    if (!terms) { setError("Please accept the terms of service and privacy policy."); return false; }
    return true;
  };

  const create = async (phoneToken) => {
    await register({
      name: `${form.firstName.trim()} ${form.lastName.trim()}`.trim(),
      email: form.email.trim(),
      phone: sent?.phone || form.phone.trim(),
      password: form.password,
      ...(phoneToken ? { phoneToken } : {}),
      acceptedPolicies: policies.acceptedIds,
    });
    // Signed in: the app switches to the passenger home screen.
  };

  const next = async () => {
    setError("");
    if (!validate()) return;
    setLoading(true);
    try {
      if (!config.phoneVerificationRequired) { await create(null); return; }
      const res = await sendPhoneCode(form.phone.trim());
      setSent(res.data);
      setStep(1);
    } catch (e) {
      const samePhone = sent && form.phone.replace(/\D/g, "").slice(-9) === String(sent.phone).replace(/\D/g, "").slice(-9);
      if (e.retryAfter && samePhone) setStep(1); // a code was already sent to this number a moment ago
      else {
        if (e.code === "POLICY_CHANGED" || e.code === "POLICY_REQUIRED") { setTerms(false); policies.reload(); }
        setError(e.code === "POLICY_CHANGED" ? "Our policies were just updated. Please review and accept them again." : e.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const verified = async (phoneToken) => {
    try {
      await create(phoneToken);
    } catch (e) {
      setStep(0);
      if (e.code === "POLICY_CHANGED" || e.code === "POLICY_REQUIRED") { setTerms(false); policies.reload(); }
      setError(e.code === "POLICY_CHANGED" ? "Our policies were just updated. Please review and accept them again." : e.message);
    }
  };

  const terms_ = () => showAlert(
    "Terms and privacy",
    "DIRECT RIDE uses your name, phone number and email to create your account, arrange rides and keep trips safe. We never share your password, and you can delete your account at any time from your profile."
  );

  if (step === 1) {
    return (
      <AuthScreen
        title="Verify your phone"
        subtitle="This keeps your account and your rides secure."
        steps={{ index: 1, total: 2, label: "Verify phone" }}
        onBack={() => setStep(0)}
      >
        <PhoneVerification
          phone={sent?.phone || form.phone}
          delivery={sent?.delivery}
          resendAfter={sent?.resendAfterSeconds || 60}
          onVerified={verified}
          onChangeNumber={() => setStep(0)}
          verifyLabel="Verify and create account"
        />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title="Create your account"
      subtitle="Book rides in minutes. It only takes a moment."
      steps={config.phoneVerificationRequired ? { index: 0, total: 2, label: "Your details" } : null}
      onBack={() => navigation.goBack()}
      footer={
        <Text style={s.footer}>
          Want to drive instead? <LinkText style={s.footerLink} onPress={() => navigation.navigate("DriverSignup")}>Register as a driver</LinkText>
        </Text>
      }
    >
      <Notice tone="error">{error}</Notice>
      <Row>
        <Field style={s.half} label="First name" icon="account-outline" placeholder="e.g. Aline" value={form.firstName}
          onChangeText={set("firstName")} error={errors.firstName} autoCapitalize="words" textContentType="givenName" autoComplete="name-given" />
        <Field style={s.half} label="Last name" placeholder="e.g. Uwase" value={form.lastName}
          onChangeText={set("lastName")} error={errors.lastName} autoCapitalize="words" textContentType="familyName" autoComplete="name-family" />
      </Row>
      <Field label="Email" icon="email-outline" placeholder="you@example.com" value={form.email} onChangeText={set("email")}
        error={errors.email} autoCapitalize="none" keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
      <Field label="Phone number" icon="phone-outline" placeholder="0788 123 456" value={form.phone} onChangeText={set("phone")}
        error={errors.phone} hint={config.phoneVerificationRequired ? "We'll text a 6-digit code to confirm it." : undefined}
        keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" />
      <Field label="Password" icon="lock-outline" placeholder="8+ characters, letters and numbers" value={form.password}
        onChangeText={set("password")} error={errors.password} secureTextEntry togglePassword textContentType="newPassword" autoComplete="new-password" />
      <PasswordStrength password={form.password} />
      <Field label="Confirm password" icon="lock-check-outline" placeholder="Repeat your password" value={form.confirm}
        onChangeText={set("confirm")} error={errors.confirm} secureTextEntry togglePassword textContentType="newPassword" autoComplete="new-password" />

      {policies.required.length ? (
        <PolicyConsent state={policies} checked={terms} onToggle={() => { setTerms((v) => !v); setError(""); }} />
      ) : (
        <Check checked={terms} onToggle={() => { setTerms((v) => !v); setError(""); }}>
          I agree to the <LinkText onPress={terms_}>terms of service and privacy policy</LinkText>.
        </Check>
      )}

      <Button title={config.phoneVerificationRequired ? "Continue" : "Create account"} onPress={next} loading={loading} style={s.cta} />

      <Divider text="OR" />
      <Button
        title="Sign up with Google"
        icon="google"
        variant="outline"
        onPress={() => showAlert("Google sign-up", config.googleEnabled
          ? "Google sign-up needs the installed DIRECT RIDE app (it is not available in Expo Go). Use the form for now."
          : "Google sign-up is not set up yet. Use the form above to create your account.")}
      />

      <Text style={s.switch}>
        Already have an account? <LinkText onPress={() => navigation.navigate("Login")}>Sign in</LinkText>
      </Text>
    </AuthScreen>
  );
}

const s = StyleSheet.create({
  half: { flex: 1 },
  cta: { marginTop: 12 },
  switch: { textAlign: "center", marginTop: 14, fontSize: 13, color: Colors.textSecondary },
  footer: { color: "rgba(255,255,255,0.85)", fontSize: 13 },
  footerLink: { color: Colors.accent },
});
