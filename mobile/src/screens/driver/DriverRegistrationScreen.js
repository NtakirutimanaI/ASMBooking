// Driver application wizard.
// - Signed out (from the sign-in screen): account details -> verify phone -> personal -> vehicle -> documents -> review.
// - Signed in (a passenger becoming a driver, or a driver fixing a rejected application):
//   personal -> vehicle -> documents -> review. Documents already on file can be kept.
// After submitting, the account becomes a driver account "pending" until an administrator
// approves it; the app then shows the application status screen.
import React, { useEffect, useMemo, useState } from "react";
import { Image, Platform, Pressable, StyleSheet, Text, View } from "../../ui/native";
import * as ImagePicker from "expo-image-picker";
import MaterialCommunityIcons from "../../ui/icons";
import { useAuth } from "../../context/AuthContext";
import { showAlert } from "../../utils/dialog";
import { getAuthConfig, getVerificationStatus, registerDriver, sendPhoneCode } from "../../services/api";
import { Colors } from "../../theme/colors";
import {
  AuthScreen, BRAND_GREEN, Button, Check, Field, LinkText, Notice, PasswordStrength, Row,
  emailProblem, passwordProblem, phoneProblem,
} from "../../components/auth/AuthUI";
import { PhoneVerification } from "../../components/auth/PhoneVerification";
import { PolicyConsent, usePublishedPolicies } from "../../components/policies/PolicyUI";

const CATEGORIES = [
  { key: "car", label: "Car", icon: "car-side" },
  { key: "bike", label: "Moto", icon: "motorbike" },
  { key: "auto", label: "Tuk-tuk", icon: "rickshaw" },
  { key: "van", label: "Van", icon: "van-passenger" },
];

const DOCUMENTS = [
  { key: "licenseImage", label: "Driving licence", hint: "Front side, all text readable", icon: "card-account-details-outline" },
  { key: "nationalIdImage", label: "National ID", hint: "Front side of your ID card", icon: "card-account-details-star-outline" },
  { key: "vehicleRegistration", label: "Vehicle registration", hint: "Registration certificate (carte jaune)", icon: "file-certificate-outline" },
  { key: "insurance", label: "Vehicle insurance", hint: "Valid insurance certificate", icon: "shield-car" },
  { key: "inspectionCertificate", label: "Inspection certificate", hint: "Latest technical inspection", icon: "clipboard-check-outline" },
];

const STEP_LABELS = {
  account: "Account details",
  verify: "Verify phone",
  personal: "Personal details",
  vehicle: "Vehicle",
  documents: "Documents",
  review: "Review and submit",
};

const choosePhoto = (key, setDocs) => {
  const run = async (camera) => {
    try {
      if (Platform.OS !== "web") {
        const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          showAlert("Permission needed", camera ? "Allow camera access to take the photo." : "Allow photo access to choose the photo.");
          return;
        }
      }
      const opts = { mediaTypes: ["images"], quality: 0.7, allowsEditing: key === "profileImage", ...(key === "profileImage" ? { aspect: [1, 1] } : {}) };
      const result = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      const a = result.canceled ? null : result.assets?.[0];
      if (a) setDocs((p) => ({ ...p, [key]: { uri: a.uri, name: a.fileName || `${key}.jpg`, type: a.mimeType || "image/jpeg" } }));
    } catch (e) {
      showAlert("Could not add the photo", e.message || "Please try again.");
    }
  };
  if (Platform.OS === "web") { run(false); return; }
  showAlert("Add photo", "Use a clear, well-lit photo.", [
    { text: "Take photo", onPress: () => run(true) },
    { text: "Choose from gallery", onPress: () => run(false) },
    { text: "Cancel", style: "cancel" },
  ]);
};

export function DriverRegistrationScreen({ navigation }) {
  const { user, register, refreshUser, logout } = useAuth();
  const [accountCreated, setAccountCreated] = useState(false);
  const signup = !user;
  const steps = useMemo(
    () => (signup || accountCreated ? ["account", "verify", "personal", "vehicle", "documents", "review"] : ["personal", "vehicle", "documents", "review"]),
    [signup, accountCreated]
  );
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[stepIndex];

  const [nameParts] = useState(() => {
    const parts = String(user?.name || "").trim().split(/\s+/);
    return { first: parts[0] || "", last: parts.slice(1).join(" ") };
  });
  const [form, setForm] = useState({
    firstName: nameParts.first, lastName: nameParts.last, email: "", phone: "", password: "", confirm: "",
    licenseNumber: "", nationalId: "", vehicleType: "car", vehicleModel: "", vehicleNumber: "", vehicleColor: "",
    serviceCategories: ["car"],
  });
  const [docs, setDocs] = useState({});
  const [onFile, setOnFile] = useState({});
  const [previous, setPrevious] = useState(null);
  const [accountTerms, setAccountTerms] = useState(false);
  const policies = usePublishedPolicies("passenger");
  const [policy, setPolicy] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(null);
  const [verifyRequired, setVerifyRequired] = useState(true);

  useEffect(() => {
    getAuthConfig().then((r) => setVerifyRequired(r.data?.phoneVerificationRequired !== false)).catch(() => {});
  }, []);

  // Signed in: start from the earlier application (rejected or pending), if any.
  useEffect(() => {
    if (!user) return;
    getVerificationStatus().then((res) => {
      const d = res.data || {};
      if (!d.verificationStatus || d.verificationStatus === "not_applied") return;
      setPrevious(d);
      setOnFile(Object.fromEntries(Object.entries(d.documents || {}).filter(([, v]) => !!v)));
      setForm((p) => ({
        ...p,
        vehicleType: d.vehicle?.type || p.vehicleType,
        vehicleModel: d.vehicle?.model || p.vehicleModel,
        vehicleNumber: d.vehicle?.number || p.vehicleNumber,
        serviceCategories: d.vehicle?.type ? [d.vehicle.type] : p.serviceCategories,
      }));
    }).catch(() => {});
  }, [user]);

  const set = (k) => (v) => { setForm((p) => ({ ...p, [k]: v })); setErrors((p) => ({ ...p, [k]: "" })); };
  const goTo = (i) => { setError(""); setErrors({}); setStepIndex(i); };
  const has = (key) => !!docs[key] || !!onFile[key];
  // Adding a photo also clears that photo's "required" message.
  const pick = (key) => choosePhoto(key, (update) => { setDocs(update); setErrors((p) => ({ ...p, [key]: "" })); });

  const selectType = (key) => setForm((p) => ({
    ...p,
    vehicleType: key,
    serviceCategories: p.serviceCategories.includes(key) ? p.serviceCategories : [key, ...p.serviceCategories],
  }));
  const toggleService = (key) => setForm((p) => {
    if (key === p.vehicleType) return p; // the vehicle's own category is always included
    const on = p.serviceCategories.includes(key);
    return { ...p, serviceCategories: on ? p.serviceCategories.filter((c) => c !== key) : [...p.serviceCategories, key] };
  });

  const check = (which) => {
    const e = {};
    if (which === "account") {
      if (form.firstName.trim().length < 2) e.firstName = "Enter your first name.";
      if (!form.lastName.trim()) e.lastName = "Enter your last name.";
      e.email = emailProblem(form.email);
      e.phone = phoneProblem(form.phone);
      e.password = passwordProblem(form.password);
      if (!e.password && form.password !== form.confirm) e.confirm = "Passwords do not match.";
    }
    if (which === "personal") {
      if (form.firstName.trim().length < 2) e.firstName = "Enter your first name.";
      if (!form.lastName.trim()) e.lastName = "Enter your last name.";
      if (form.licenseNumber.trim().length < 4) e.licenseNumber = "Enter your driving licence number.";
      if (form.nationalId.trim().length < 6) e.nationalId = "Enter your national ID number.";
      if (!has("profileImage")) e.profileImage = "Add a clear photo of your face.";
    }
    if (which === "vehicle") {
      if (form.vehicleModel.trim().length < 2) e.vehicleModel = "Enter the make and model.";
      if (form.vehicleNumber.trim().length < 4) e.vehicleNumber = "Enter the plate number.";
      if (!form.vehicleColor.trim()) e.vehicleColor = "Enter the colour.";
    }
    if (which === "documents") DOCUMENTS.forEach((d) => { if (!has(d.key)) e[d.key] = "Required"; });
    Object.keys(e).forEach((k) => !e[k] && delete e[k]);
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const fullName = () => `${form.firstName.trim()} ${form.lastName.trim()}`.trim();

  // The policies changed (or were published) while the form was open: show the new ones.
  const policyFailed = (e) => {
    if (e.code === "POLICY_CHANGED" || e.code === "POLICY_REQUIRED") { setAccountTerms(false); policies.reload(); }
    setError(e.code === "POLICY_CHANGED" ? "Our policies were just updated. Please review and accept them again." : e.message);
  };

  const createAccount = async (phoneToken) => {
    await register(
      { name: fullName(), email: form.email.trim(), phone: sent?.phone || form.phone.trim(), password: form.password, ...(phoneToken ? { phoneToken } : {}), acceptedPolicies: policies.acceptedIds },
      { deferUser: true }
    );
    setAccountCreated(true);
    setStepIndex(2);
  };

  const next = async () => {
    setError("");
    if (!check(step)) {
      if (step === "documents") setError("Please upload every document marked as required.");
      return;
    }
    if (step === "account") {
      if (!policies.loaded || policies.error) { setError(policies.error || "The terms and privacy policy are still loading. Try again in a moment."); policies.reload(); return; }
      if (!accountTerms) { setError("Please accept the terms of service and privacy policy."); return; }
      setLoading(true);
      try {
        if (!verifyRequired) { await createAccount(null); return; }
        const res = await sendPhoneCode(form.phone.trim());
        setSent(res.data);
        setStepIndex(1);
      } catch (e) {
        policyFailed(e);
      } finally {
        setLoading(false);
      }
      return;
    }
    setStepIndex((i) => Math.min(i + 1, steps.length - 1));
  };

  const back = () => {
    const first = accountCreated ? steps.indexOf("personal") : 0;
    if (stepIndex > first) { goTo(stepIndex - 1); return; }
    if (accountCreated) {
      showAlert(
        "Finish later?",
        "Your account is created. You can finish the driver application later from your profile (Become a driver).",
        [{ text: "Keep going", style: "cancel" }, { text: "Finish later", onPress: () => refreshUser().catch(() => logout()) }]
      );
      return;
    }
    navigation.goBack();
  };

  const submit = async () => {
    setError("");
    if (!policy) { setError("Please confirm the information is true and accept the verification policy."); return; }
    for (const k of ["personal", "vehicle", "documents"]) {
      if (!check(k)) { goTo(steps.indexOf(k)); setError("Some information is missing. Please check this step."); return; }
    }
    setLoading(true);
    try {
      await registerDriver(
        {
          name: fullName(),
          licenseNumber: form.licenseNumber.trim(),
          nationalId: form.nationalId.trim(),
          vehicleType: form.vehicleType,
          vehicleModel: form.vehicleModel.trim(),
          vehicleNumber: form.vehicleNumber.trim().toUpperCase(),
          vehicleColor: form.vehicleColor.trim(),
          serviceCategories: form.serviceCategories,
        },
        docs
      );
      // Reload the account: it is now a driver account waiting for approval,
      // and the app opens the application status screen. A driver who resubmitted
      // came from that screen, so go back to it.
      const wasDriver = user?.role === "driver";
      await refreshUser();
      if (wasDriver && navigation.canGoBack()) navigation.goBack();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  if (user && previous?.verificationStatus === "approved") {
    return (
      <AuthScreen title="You're verified" subtitle="Your driver account is approved. You can go online and receive bookings." onBack={() => navigation.goBack()}>
        <ReviewRow label="Driver code" value={previous.driverCode} />
        <ReviewRow label="Vehicle" value={`${previous.vehicle?.model || ""} · ${previous.vehicle?.number || ""}`} />
        <Button title="Back to dashboard" onPress={() => navigation.goBack()} style={s.cta} />
      </AuthScreen>
    );
  }

  const stepBar = { index: stepIndex, total: steps.length, label: STEP_LABELS[step] };

  if (step === "verify") {
    return (
      <AuthScreen title="Verify your phone" subtitle="Passengers and our team will reach you on this number." steps={stepBar} onBack={() => goTo(0)}>
        <PhoneVerification
          phone={sent?.phone || form.phone}
          delivery={sent?.delivery}
          resendAfter={sent?.resendAfterSeconds || 60}
          onChangeNumber={() => goTo(0)}
          onVerified={async (token) => {
            try { await createAccount(token); } catch (e) { goTo(0); policyFailed(e); }
          }}
        />
      </AuthScreen>
    );
  }

  const titles = {
    account: ["Drive with DIRECT RIDE", "Create your driver account. Your application is reviewed before you can take bookings."],
    personal: [previous?.verificationStatus === "rejected" ? "Update your application" : "About you", "Your photo and IDs are checked by our verification team."],
    vehicle: ["Your vehicle", "Tell us what you drive and which ride types you can serve."],
    documents: ["Upload documents", "Clear photos of the originals. Every document is required."],
    review: ["Review and submit", "Check your details before sending the application."],
  };

  return (
    <AuthScreen
      title={titles[step][0]}
      subtitle={titles[step][1]}
      steps={stepBar}
      onBack={back}
      footer={signup && step === "account" ? (
        <Text style={s.footer}>
          Already registered? <LinkText style={s.footerLink} onPress={() => navigation.navigate("Login")}>Sign in</LinkText>
        </Text>
      ) : null}
    >
      {previous?.verificationStatus === "rejected" && step === "personal" ? (
        <Notice tone="warning">Your previous application was not approved{previous.rejectionReason ? `: ${previous.rejectionReason.replace(/[.!]?\s*$/, ".")}` : "."} Fix the details below and submit again.</Notice>
      ) : null}
      <Notice tone="error">{error}</Notice>

      {step === "account" ? (
        <>
          <Row>
            <Field style={s.half} label="First name" icon="account-outline" placeholder="e.g. Jean" value={form.firstName} onChangeText={set("firstName")} error={errors.firstName} autoCapitalize="words" />
            <Field style={s.half} label="Last name" placeholder="e.g. Habimana" value={form.lastName} onChangeText={set("lastName")} error={errors.lastName} autoCapitalize="words" />
          </Row>
          <Field label="Email" icon="email-outline" placeholder="you@example.com" value={form.email} onChangeText={set("email")} error={errors.email} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          <Field label="Phone number" icon="phone-outline" placeholder="0788 123 456" value={form.phone} onChangeText={set("phone")} error={errors.phone} keyboardType="phone-pad" autoComplete="tel"
            hint={verifyRequired ? "We'll text a 6-digit code to confirm it." : undefined} />
          <Field label="Password" icon="lock-outline" placeholder="8+ characters, letters and numbers" value={form.password} onChangeText={set("password")} error={errors.password} secureTextEntry togglePassword autoComplete="new-password" />
          <PasswordStrength password={form.password} />
          <Field label="Confirm password" icon="lock-check-outline" placeholder="Repeat your password" value={form.confirm} onChangeText={set("confirm")} error={errors.confirm} secureTextEntry togglePassword autoComplete="new-password" />
          {policies.required.length ? (
            <PolicyConsent state={policies} checked={accountTerms} onToggle={() => { setAccountTerms((v) => !v); setError(""); }} />
          ) : (
            <Check checked={accountTerms} onToggle={() => { setAccountTerms((v) => !v); setError(""); }}>
              I agree to the <LinkText onPress={() => showAlert("Terms and privacy", "DIRECT RIDE uses your details and documents only to verify you as a driver, arrange rides and keep trips safe.")}>terms of service and privacy policy</LinkText>.
            </Check>
          )}
        </>
      ) : null}

      {step === "personal" ? (
        <>
          <Pressable style={s.photoRow} onPress={() => pick("profileImage")} accessibilityRole="button" accessibilityLabel="Add profile photo">
            <View style={[s.avatar, !!errors.profileImage && s.avatarError]}>
              {docs.profileImage || onFile.profileImage ? (
                <Image source={{ uri: docs.profileImage?.uri || onFile.profileImage }} style={s.avatarImg} />
              ) : <MaterialCommunityIcons name="camera-plus-outline" size={24} color={Colors.primary} />}
            </View>
            <View style={s.flex}>
              <Text style={s.photoTitle}>Profile photograph</Text>
              <Text style={[s.photoHint, !!errors.profileImage && s.errText]}>{errors.profileImage || "Face clearly visible, no sunglasses or hat."}</Text>
            </View>
            <Text style={s.photoAction}>{has("profileImage") ? "Change" : "Add"}</Text>
          </Pressable>
          <Row>
            <Field style={s.half} label="First name" placeholder="First name" value={form.firstName} onChangeText={set("firstName")} error={errors.firstName} autoCapitalize="words" />
            <Field style={s.half} label="Last name" placeholder="Last name" value={form.lastName} onChangeText={set("lastName")} error={errors.lastName} autoCapitalize="words" />
          </Row>
          <Field label="Driving licence number" icon="card-account-details-outline" placeholder="As shown on your licence" value={form.licenseNumber} onChangeText={set("licenseNumber")} error={errors.licenseNumber} autoCapitalize="characters" />
          <Field label="National ID number" icon="identifier" placeholder="16-digit ID number" value={form.nationalId} onChangeText={set("nationalId")} error={errors.nationalId} keyboardType="number-pad" />
          {user ? <Text style={s.contact}>Contact: {user.phone || "—"} · {user.email || "—"}</Text> : null}
        </>
      ) : null}

      {step === "vehicle" ? (
        <>
          <Text style={s.label}>Vehicle category</Text>
          <View style={s.catRow}>
            {CATEGORIES.map((c) => {
              const active = form.vehicleType === c.key;
              return (
                <Pressable key={c.key} onPress={() => selectType(c.key)} style={[s.cat, active && s.catActive]} accessibilityRole="radio" accessibilityState={{ selected: active }}>
                  <MaterialCommunityIcons name={c.icon} size={22} color={active ? Colors.white : Colors.primary} />
                  <Text style={[s.catText, active && s.catTextActive]}>{c.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Field label="Make and model" icon="car-info" placeholder="e.g. Toyota Corolla 2018" value={form.vehicleModel} onChangeText={set("vehicleModel")} error={errors.vehicleModel} />
          <Row>
            <Field style={s.half} label="Plate number" placeholder="RAB 123A" value={form.vehicleNumber} onChangeText={(v) => set("vehicleNumber")(v.toUpperCase())} error={errors.vehicleNumber} autoCapitalize="characters" />
            <Field style={s.half} label="Colour" placeholder="e.g. White" value={form.vehicleColor} onChangeText={set("vehicleColor")} error={errors.vehicleColor} autoCapitalize="words" />
          </Row>
          <Text style={s.label}>Ride types you can also serve <Text style={s.optional}>(optional)</Text></Text>
          <View style={s.chips}>
            {CATEGORIES.filter((c) => c.key !== form.vehicleType).map((c) => {
              const on = form.serviceCategories.includes(c.key);
              return (
                <Pressable key={c.key} onPress={() => toggleService(c.key)} style={[s.chip, on && s.chipOn]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                  <MaterialCommunityIcons name={on ? "check" : "plus"} size={14} color={on ? Colors.white : Colors.primary} />
                  <Text style={[s.chipText, on && s.chipTextOn]}>{c.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      {step === "documents" ? (
        <View style={s.docs}>
          {DOCUMENTS.map((d) => {
            const picked = docs[d.key];
            const kept = !picked && onFile[d.key];
            const done = !!picked || !!kept;
            return (
              <Pressable key={d.key} onPress={() => pick(d.key)} style={[s.doc, done && s.docDone, !!errors[d.key] && s.docError]} accessibilityRole="button" accessibilityLabel={`Upload ${d.label}`}>
                <View style={s.docThumb}>
                  {picked || kept ? <Image source={{ uri: picked?.uri || kept }} style={s.docImg} /> : <MaterialCommunityIcons name={d.icon} size={20} color={Colors.primary} />}
                </View>
                <View style={s.flex}>
                  <Text style={s.docTitle}>{d.label}</Text>
                  <Text style={[s.docHint, !!errors[d.key] && s.errText]} numberOfLines={1}>
                    {picked ? "Ready to upload · tap to replace" : kept ? "On file · tap to replace" : errors[d.key] ? "Required" : d.hint}
                  </Text>
                </View>
                <MaterialCommunityIcons name={done ? "check-circle" : "upload"} size={20} color={done ? BRAND_GREEN : Colors.textSecondary} />
              </Pressable>
            );
          })}
          <Text style={s.small}>Photos must be real pictures (JPG, PNG or WebP, up to 5 MB).</Text>
        </View>
      ) : null}

      {step === "review" ? (
        <>
          <ReviewRow label="Name" value={fullName()} onEdit={() => goTo(steps.indexOf("personal"))} />
          <ReviewRow label="Licence / ID" value={`${form.licenseNumber} · ${form.nationalId}`} onEdit={() => goTo(steps.indexOf("personal"))} />
          <ReviewRow label="Vehicle" value={`${CATEGORIES.find((c) => c.key === form.vehicleType)?.label} · ${form.vehicleModel} · ${form.vehicleNumber.toUpperCase()} · ${form.vehicleColor}`} onEdit={() => goTo(steps.indexOf("vehicle"))} />
          <ReviewRow label="Ride types" value={form.serviceCategories.map((k) => CATEGORIES.find((c) => c.key === k)?.label).join(", ")} onEdit={() => goTo(steps.indexOf("vehicle"))} />
          <ReviewRow label="Documents" value={`${[{ key: "profileImage" }, ...DOCUMENTS].filter((d) => has(d.key)).length} of 6 added`} onEdit={() => goTo(steps.indexOf("documents"))} />
          <ReviewRow label="Driver code" value={previous?.driverCode || "Assigned when you submit"} />
          <Notice tone="info">An administrator checks your documents. You'll get a notification (and an SMS when available) once you're approved or if something needs fixing. You can't receive bookings until then.</Notice>
          <Check checked={policy} onToggle={() => { setPolicy((v) => !v); setError(""); }}>
            I confirm this information is true and I accept the driver verification policy.
          </Check>
          <Button title="Submit application" icon="send-outline" onPress={submit} loading={loading} style={s.cta} />
        </>
      ) : (
        <Button title={step === "account" ? "Continue" : step === "documents" ? "Review application" : "Continue"} onPress={next} loading={loading} style={s.cta} />
      )}
    </AuthScreen>
  );
}

function ReviewRow({ label, value, onEdit }) {
  return (
    <View style={s.review}>
      <View style={s.flex}>
        <Text style={s.reviewLabel}>{label}</Text>
        <Text style={s.reviewValue}>{value || "—"}</Text>
      </View>
      {onEdit ? <LinkText style={s.small} onPress={onEdit}>Edit</LinkText> : null}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  half: { flex: 1 },
  cta: { marginTop: 12 },
  footer: { color: "rgba(255,255,255,0.85)", fontSize: 13 },
  footerLink: { color: Colors.accent },
  label: { fontSize: 12, fontWeight: "700", color: Colors.textPrimary, marginBottom: 6 },
  optional: { fontWeight: "400", color: Colors.textSecondary },
  small: { fontSize: 12, color: Colors.textSecondary },
  errText: { color: Colors.danger },
  contact: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },

  photoRow: { flexDirection: "row", alignItems: "center", padding: 10, borderRadius: 12, backgroundColor: "#F6F8F9", borderWidth: 1, borderColor: "#DFE6EA", marginBottom: 12 },
  avatar: { width: 54, height: 54, borderRadius: 27, backgroundColor: "#E6F1F4", alignItems: "center", justifyContent: "center", overflow: "hidden", marginRight: 12 },
  avatarError: { borderWidth: 1.5, borderColor: Colors.danger },
  avatarImg: { width: 54, height: 54 },
  photoTitle: { fontSize: 13.5, fontWeight: "700", color: Colors.textPrimary },
  photoHint: { fontSize: 11.5, color: Colors.textSecondary, marginTop: 2 },
  photoAction: { fontSize: 12.5, fontWeight: "700", color: Colors.primary, marginLeft: 8 },

  catRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  cat: { flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 12, borderWidth: 1, borderColor: "#DFE6EA", backgroundColor: "#F6F8F9" },
  catActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  catText: { fontSize: 11.5, fontWeight: "700", color: Colors.textPrimary, marginTop: 3 },
  catTextActive: { color: Colors.white },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, height: 30, borderRadius: 15, borderWidth: 1, borderColor: "#C6E3EA", backgroundColor: "#EFF8FA" },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: 12, fontWeight: "700", color: Colors.primary, marginLeft: 4 },
  chipTextOn: { color: Colors.white },

  docs: { gap: 8 },
  doc: { flexDirection: "row", alignItems: "center", padding: 9, borderRadius: 12, borderWidth: 1, borderColor: "#DFE6EA", backgroundColor: "#F6F8F9" },
  docDone: { borderColor: "#BBF7D0", backgroundColor: "#F3FCF6" },
  docError: { borderColor: Colors.danger },
  docThumb: { width: 38, height: 38, borderRadius: 9, backgroundColor: "#E6F1F4", alignItems: "center", justifyContent: "center", overflow: "hidden", marginRight: 10 },
  docImg: { width: 38, height: 38 },
  docTitle: { fontSize: 13, fontWeight: "700", color: Colors.textPrimary },
  docHint: { fontSize: 11.5, color: Colors.textSecondary, marginTop: 1 },

  review: { flexDirection: "row", alignItems: "center", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#EEF2F4" },
  reviewLabel: { fontSize: 11, fontWeight: "700", color: Colors.textSecondary, textTransform: "uppercase", letterSpacing: 0.4 },
  reviewValue: { fontSize: 13.5, color: Colors.textPrimary, marginTop: 2 },
});
