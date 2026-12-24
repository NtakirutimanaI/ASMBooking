import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "../../ui/native";
import { useAuth } from "../../context/AuthContext";
import { showAlert } from "../../utils/dialog";
import { getAuthConfig, sendEmailCode, sendPhoneCode, verifyEmailCode } from "../../services/api";
import { Colors } from "../../theme/colors";
import {
  AuthScreen, Button, Check, Field, LinkText, Notice,
  deliveryNote, emailProblem, passwordProblem, useCountdown,
} from "../../components/auth/AuthUI";
import { PhoneVerification } from "../../components/auth/PhoneVerification";
import { PolicyViewer, usePublishedPolicies } from "../../components/policies/PolicyUI";
import { CountryField, PhoneField } from "../../components/auth/CountryFields";
import { DEFAULT_COUNTRY, internationalPhone } from "../../constants/countries";

// Passenger sign-up: email -> code sent to that email -> one "SIGN UP" page with name, country,
// phone number, password and the terms checkboxes -> Finish. Administrators choose what that
// page asks, and whether the phone is confirmed by SMS code (Settings & Security, web console).
export function RegisterScreen({ navigation }) {
  const { register } = useAuth();
  const [form, setForm] = useState({ email: "", code: "", firstName: "", lastName: "", phone: "", password: "" });
  const [steps, setSteps] = useState({ askName: true, askPhone: true, verifyPhone: false, askTerms: true });
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [dial, setDial] = useState(DEFAULT_COUNTRY.dial);
  const [privacy, setPrivacy] = useState(false);
  const [openPolicy, setOpenPolicy] = useState(null);
  const [phoneCheck, setPhoneCheck] = useState(true); // server requires the SMS code for a phone number
  const [page, setPage] = useState("email");
  const [emailSent, setEmailSent] = useState(null); // { email, delivery }
  const [emailToken, setEmailToken] = useState("");
  const [smsSent, setSmsSent] = useState(null); // { phone, delivery, resendAfterSeconds }
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [left, setLeft] = useCountdown();
  const lastNameRef = useRef(null);
  const phoneRef = useRef(null);
  const passwordRef = useRef(null);
  const policies = usePublishedPolicies("passenger");

  useEffect(() => {
    getAuthConfig().then((r) => {
      if (r.data?.signup) setSteps(r.data.signup);
      if (r.data) setPhoneCheck(r.data.phoneVerificationRequired !== false);
    }).catch(() => {});
  }, []);

  const pages = ["email", "code", "details"];
  const fullPhone = internationalPhone(dial, form.phone);
  const smsStep = steps.askPhone && steps.verifyPhone && phoneCheck;
  const goNext = () => { setError(""); setErrors({}); setPage(pages[pages.indexOf(page) + 1]); };
  const goBack = () => {
    setError(""); setErrors({});
    const i = pages.indexOf(page);
    if (page === "sms") setPage("details");
    else if (i > 0) setPage(pages[i - 1]);
    else navigation.goBack();
  };
  const set = (k) => (v) => { setForm((p) => ({ ...p, [k]: v })); setErrors((p) => ({ ...p, [k]: "" })); setError(""); };
  const fieldError = (k, msg) => { setErrors({ [k]: msg }); return false; };
  const serverError = (e) => {
    if (e.code === "POLICY_CHANGED" || e.code === "POLICY_REQUIRED") { setTerms(false); setPrivacy(false); policies.reload(); setPage("details"); }
    else if (/e-?mail/i.test(e.message || "")) setPage("email");
    else setPage("details");
    setError(e.code === "POLICY_CHANGED" ? "Our policies were just updated. Please review and accept them again." : e.message || "Something went wrong. Please try again.");
  };

  // 1) Email: send the code.
  const sendCode = async (resend = false) => {
    const email = form.email.trim();
    const problem = emailProblem(email);
    if (problem) return fieldError("email", problem);
    // The code for this email is still on its way: go straight to typing it.
    if (!resend && emailSent && emailSent.email === email.toLowerCase() && left > 0) { goNext(); return true; }
    setLoading(true); setError("");
    try {
      const res = await sendEmailCode(email);
      setEmailSent({ email: email.toLowerCase(), delivery: res.data?.delivery });
      setEmailToken("");
      setForm((p) => ({ ...p, code: "" }));
      setLeft(res.data?.resendAfterSeconds || 60);
      if (!resend) goNext();
      return true;
    } catch (e) {
      if (e.retryAfter) setLeft(e.retryAfter);
      if (e.retryAfter && emailSent?.email === email.toLowerCase()) { if (!resend) goNext(); return true; }
      setError(e.message || "The code could not be sent. Please try again.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  // 2) Code from the email.
  const checkCode = async () => {
    const code = form.code.replace(/\D/g, "");
    if (code.length !== 6) return fieldError("code", "Enter the 6-digit code from the email.");
    setLoading(true); setError("");
    try {
      const res = await verifyEmailCode(form.email.trim(), code);
      setEmailToken(res.data.emailToken);
      goNext();
    } catch (e) {
      setError(e.message || "The code is not correct.");
    } finally {
      setLoading(false);
    }
  };

  const create = async (phoneToken) => {
    await register({
      email: form.email.trim(),
      password: form.password,
      emailToken,
      ...(steps.askName ? { name: `${form.firstName.trim()} ${form.lastName.trim()}`.trim() } : {}),
      ...(steps.askPhone ? { phone: smsSent?.phone || fullPhone, country: country.code } : {}),
      ...(phoneToken ? { phoneToken } : {}),
      ...(steps.askTerms ? { acceptedPolicies: policies.acceptedIds } : {}),
    });
    // Signed in: the app opens the passenger home screen.
  };

  // The "SIGN UP" page: check everything, then create the account (or send the SMS code first).
  const finish = async () => {
    setError("");
    const e = {};
    if (steps.askName) {
      if (form.firstName.trim().length < 2) e.firstName = "Enter your first name.";
      if (form.lastName.trim().length < 1) e.lastName = "Enter your last name.";
    }
    if (steps.askPhone) {
      const digits = fullPhone.replace(/\D/g, "");
      if (digits.length - dial.length < 6 || digits.length > 15) e.phone = "Enter a valid phone number.";
    }
    e.password = passwordProblem(form.password);
    Object.keys(e).forEach((k) => !e[k] && delete e[k]);
    setErrors(e);
    if (Object.keys(e).length) return;
    if (steps.askTerms) {
      if (!policies.loaded || policies.error) { setError(policies.error || "The terms and privacy policy are still loading. Try again in a moment."); policies.reload(); return; }
      if (!terms || !privacy) { setError("Please tick both boxes to accept the terms and the privacy policy."); return; }
    }
    setLoading(true);
    try {
      if (smsStep) {
        const res = await sendPhoneCode(fullPhone);
        setSmsSent(res.data);
        setPage("sms");
        return;
      }
      await create(null);
    } catch (err) {
      const samePhone = smsSent && fullPhone.replace(/\D/g, "").slice(-9) === String(smsSent.phone).replace(/\D/g, "").slice(-9);
      if (err.retryAfter && samePhone) setPage("sms"); // a code was already sent to this number a moment ago
      else serverError(err);
    } finally {
      setLoading(false);
    }
  };

  // "terms and conditions" and "found here" open the published policies.
  const policyOf = (type) => policies.policies.find((p) => p.type === type);
  const showPolicy = (type) => {
    const p = policyOf(type) || (type === "terms" ? policyOf("rules") : null);
    if (p) setOpenPolicy(p); else terms_();
  };

  const phoneVerified = async (phoneToken) => {
    try { await create(phoneToken); } catch (e) { setPage("details"); serverError(e); }
  };

  const terms_ = () => showAlert(
    "Terms and privacy",
    "DIRECT RIDE uses your email (and phone number if you add it) to create your account, arrange rides and keep trips safe. We never share your password, and you can delete your account at any time from your profile."
  );

  if (page === "sms") {
    return (
      <AuthScreen title="Sign up" subtitle="We sent you a code by SMS. Please type it below to finish." onBack={goBack}>
        <PhoneVerification
          phone={smsSent?.phone || form.phone}
          delivery={smsSent?.delivery}
          resendAfter={smsSent?.resendAfterSeconds || 60}
          onVerified={phoneVerified}
          onChangeNumber={() => setPage("details")}
          verifyLabel="Finish"
        />
      </AuthScreen>
    );
  }

  const login = <Text style={s.link} onPress={() => navigation.navigate("Login")} accessibilityRole="link" suppressHighlighting>Login</Text>;

  return (
    <AuthScreen title={page === "details" ? "SIGN UP" : "Sign up"} onBack={goBack}>
      <Notice tone="error">{error}</Notice>

      {page === "email" ? (
        <>
          <Field key="email" label="Email" placeholder="example@domain.rw" value={form.email} onChangeText={set("email")}
            error={errors.email} autoCapitalize="none" keyboardType="email-address" textContentType="emailAddress" autoComplete="email"
            autoFocus returnKeyType="next" onSubmitEditing={() => sendCode()} />
          <Button title="Next" onPress={() => sendCode()} loading={loading} style={s.cta} testID="register-next" />
          {login}
        </>
      ) : null}

      {page === "code" ? (
        <>
          <Text style={s.lead}>We sent you a verification code to your Email. Please type it below to continue.</Text>
          {deliveryNote(emailSent?.delivery) ? <Text style={s.note}>{deliveryNote(emailSent?.delivery).replace("SMS service", "email service")}</Text> : null}
          <Field key="code" placeholder="Code here" value={form.code} onChangeText={(v) => set("code")(v.replace(/\D/g, "").slice(0, 6))}
            error={errors.code} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6}
            autoFocus returnKeyType="next" onSubmitEditing={checkCode} testID="register-code" />
          <Button title="Next" onPress={checkCode} loading={loading} style={s.cta} testID="register-code-next" />
          {left > 0 ? (
            <Text style={[s.link, s.linkOff]}>Resend in {left}</Text>
          ) : (
            <Text style={s.link} onPress={() => sendCode(true)} accessibilityRole="link" suppressHighlighting>Resend code</Text>
          )}
        </>
      ) : null}

      {page === "details" ? (
        <>
          {steps.askName ? (
            <>
              <Field key="first" label="First name" placeholder="Enter your first name" value={form.firstName}
                onChangeText={set("firstName")} error={errors.firstName} autoCapitalize="words" textContentType="givenName" autoComplete="name-given"
                returnKeyType="next" onSubmitEditing={() => lastNameRef.current?.focus()} testID="signup-first" />
              <Field key="last" label="Last name" placeholder="Enter your last name" value={form.lastName} inputRef={lastNameRef}
                onChangeText={set("lastName")} error={errors.lastName} autoCapitalize="words" textContentType="familyName" autoComplete="name-family"
                returnKeyType="next" onSubmitEditing={() => (steps.askPhone ? phoneRef.current?.focus() : passwordRef.current?.focus())} testID="signup-last" />
            </>
          ) : null}
          {steps.askPhone ? (
            <>
              <CountryField country={country} onChange={(c) => { setCountry(c); setDial(c.dial); }} />
              <PhoneField dial={dial} onDialChange={(c) => setDial(c.dial)} value={form.phone} onChangeText={set("phone")}
                error={errors.phone} inputRef={phoneRef} returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} testID="signup-phone" />
            </>
          ) : null}
          <Field key="pw" label="Password" placeholder="8+ characters, letters and numbers" value={form.password} inputRef={passwordRef}
            onChangeText={set("password")} error={errors.password} secureTextEntry togglePassword textContentType="newPassword" autoComplete="new-password"
            returnKeyType="go" onSubmitEditing={finish} testID="signup-password" />

          {steps.askTerms ? (
            <View style={s.consents}>
              <Check checked={terms} onToggle={() => { setTerms((v) => !v); setError(""); }}>
                <Text style={s.consentStrong}>I've read and agree to the <LinkText onPress={() => showPolicy("terms")}>terms and conditions</LinkText>.</Text>
              </Check>
              <Check checked={privacy} onToggle={() => { setPrivacy((v) => !v); setError(""); }}>
                <Text style={s.consentStrong}>I confirm that I have access to the Privacy Policy of DIRECT RIDE <LinkText onPress={() => showPolicy("privacy")}>found here</LinkText>.{"\n"}</Text>
                <Text style={s.consentText}>
                  I confirm that I have read and agreed to the Privacy Policy, I also confirm that I am 16 years old and above.{"\n"}
                  I consent to DIRECT RIDE using my personal data submitted, including but not limited to name, email, payment data and location data processed in accordance with the policy.
                </Text>
              </Check>
            </View>
          ) : null}

          <Button title={smsStep ? "NEXT" : "FINISH"} onPress={finish} loading={loading} style={s.cta} testID="register-finish" />
          <PolicyViewer policy={openPolicy} onClose={() => setOpenPolicy(null)} />
        </>
      ) : null}
    </AuthScreen>
  );
}

const s = StyleSheet.create({
  cta: { marginTop: 14 },
  lead: { fontSize: 15, color: "#1F2A30", lineHeight: 21, marginBottom: 22 },
  note: { fontSize: 12, color: Colors.textSecondary, marginTop: -12, marginBottom: 14 },
  link: { textAlign: "center", marginTop: 24, marginBottom: 10, fontSize: 17, fontWeight: "800", color: "#1F2A30" },
  linkOff: { color: "#CBD3D8" },
  consents: { marginTop: 18, gap: 14 },
  consentStrong: { fontSize: 13.5, fontWeight: "700", color: "#1F2A30", lineHeight: 19 },
  consentText: { fontSize: 13, fontWeight: "600", color: "#1F2A30", lineHeight: 19 },
});
