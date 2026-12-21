// Passenger account: profile photo, personal details (verified phone changes),
// emergency contacts, language, notification preferences, password,
// becoming a driver, sign out, deactivate and delete.
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "../../ui/native";
import { StatusBar } from "../../ui/statusBar";
import * as ImagePicker from "expo-image-picker";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import {
  addTrustedContact, deactivateAccount, deleteAccount, deleteTrustedContact,
  getTrustedContacts, sendPhoneCode, updateProfile,
} from "../../services/api";
import { BRAND_GREEN, Button, Field, Notice, PasswordStrength, Row, passwordProblem, phoneProblem } from "../../components/auth/AuthUI";
import { PhoneVerification } from "../../components/auth/PhoneVerification";
import { showAlert } from "../../utils/dialog";

const PREFS = [
  { key: "rideUpdates", label: "Ride updates", hint: "Driver assigned, arriving, trip status" },
  { key: "promotions", label: "Promotions", hint: "Offers and discounts" },
  { key: "sms", label: "SMS messages", hint: "Important updates by text message" },
  { key: "email", label: "Email", hint: "Receipts and account news" },
];
const DEFAULT_PREFS = { rideUpdates: true, promotions: true, sms: true, email: true };

export function ClientProfileScreen({ navigation }) {
  const { user, setUser, logout } = useAuth();
  const [open, setOpen] = useState(""); // which panel is expanded
  const toggle = (key) => setOpen((v) => (v === key ? "" : key));

  return (
    <View style={s.page}>
      <StatusBar style="dark" backgroundColor={Colors.white} />
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <View style={s.column}>
          <Text style={s.pageTitle}>Profile</Text>
          <Text style={s.pageSub}>Manage your account, safety and preferences</Text>
          <ProfileHeader user={user} setUser={setUser} />

          <Section title="Personal information">
            <PersonalInfo user={user} setUser={setUser} />
          </Section>

          <Section title="Safety">
            <Item icon="account-heart-outline" label="Emergency contacts" hint="People we alert when you use SOS" open={open === "contacts"} onPress={() => toggle("contacts")} />
            {open === "contacts" ? <EmergencyContacts /> : null}
          </Section>

          <Section title="Preferences">
            <Item icon="bell-outline" label="Notifications" hint="Choose what we send you" open={open === "prefs"} onPress={() => toggle("prefs")} />
            {open === "prefs" ? <NotificationPrefs user={user} setUser={setUser} /> : null}
          </Section>

          <Section title="Security">
            <Item icon="lock-reset" label={user?.hasPassword === false ? "Set a password" : "Change password"} open={open === "password"} onPress={() => toggle("password")} />
            {open === "password" ? <ChangePassword user={user} setUser={setUser} done={() => setOpen("")} /> : null}
          </Section>

          <Section title="Earn with DIRECT RIDE">
            <Item icon="steering" label="Become a driver" hint="Apply with your vehicle and documents" onPress={() => navigation?.navigate("DriverRegistration")} chevron />
          </Section>

          <Section title="Account">
            <Item icon="logout" label="Log out" onPress={logout} chevron />
            <Item icon="account-off-outline" label="Deactivate account" hint="Hide your account; sign in again to reactivate" open={open === "deactivate"} onPress={() => toggle("deactivate")} />
            {open === "deactivate" ? <CloseAccount mode="deactivate" user={user} logout={logout} /> : null}
            <Item icon="delete-outline" label="Delete account" hint="Permanently remove your personal data" danger open={open === "delete"} onPress={() => toggle("delete")} />
            {open === "delete" ? <CloseAccount mode="delete" user={user} logout={logout} /> : null}
          </Section>
        </View>
      </ScrollView>
    </View>
  );
}

// ---------- layout pieces ----------
function Section({ title, children }) {
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>{title}</Text>
      <View style={s.card}>{children}</View>
    </View>
  );
}

function Item({ icon, label, hint, value, onPress, open, chevron, danger }) {
  const tint = danger ? Colors.danger : Colors.primary;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.item, pressed && s.pressed]} accessibilityRole="button" accessibilityState={open !== undefined ? { expanded: !!open } : undefined}>
      <View style={[s.itemIcon, danger && s.itemIconDanger]}><MaterialCommunityIcons name={icon} size={19} color={tint} /></View>
      <View style={s.flex}>
        <Text style={[s.itemLabel, danger && { color: Colors.danger }]}>{label}</Text>
        {hint ? <Text style={s.itemHint}>{hint}</Text> : null}
      </View>
      {value ? <Text style={s.itemValue}>{value}</Text> : null}
      <MaterialCommunityIcons name={chevron ? "chevron-right" : open ? "chevron-up" : "chevron-down"} size={20} color={Colors.textLight} />
    </Pressable>
  );
}

function Panel({ children }) {
  return <View style={s.panel}>{children}</View>;
}

// ---------- header with photo ----------
function ProfileHeader({ user, setUser }) {
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState(null);
  const initials = String(user?.name || "P").split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "P";

  const pick = async () => {
    setMsg(null);
    try {
      if (Platform.OS !== "web") {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) { showAlert("Permission needed", "Allow photo access to change your profile picture."); return; }
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
      const a = result.canceled ? null : result.assets?.[0];
      if (!a) return;
      setUploading(true);
      const res = await updateProfile({ profileImage: { uri: a.uri, name: a.fileName || "profile.jpg", type: a.mimeType || "image/jpeg" } });
      setUser(res.data);
      setMsg({ tone: "success", text: "Profile picture updated." });
    } catch (e) {
      setMsg({ tone: "error", text: e.message || "Could not update the picture." });
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={s.hero}>
      <Pressable onPress={pick} style={s.avatarWrap} accessibilityRole="button" accessibilityLabel="Change profile picture">
        {user?.profileImage ? <Image source={{ uri: user.profileImage }} style={s.avatarImg} /> : <View style={s.avatar}><Text style={s.avatarText}>{initials}</Text></View>}
        <View style={s.cameraBadge}>
          {uploading ? <ActivityIndicator size="small" color={Colors.white} /> : <MaterialCommunityIcons name="camera" size={13} color={Colors.white} />}
        </View>
      </Pressable>
      <View style={s.flex}>
        <Text style={s.heroName} numberOfLines={1}>{user?.name || "Passenger"}</Text>
        <Text style={s.heroSub} numberOfLines={1}>{user?.email || ""}</Text>
        <View style={s.badges}>
          <Badge icon={user?.phoneVerified ? "check-decagram" : "alert-circle-outline"} text={user?.phoneVerified ? "Phone verified" : "Phone not verified"} ok={!!user?.phoneVerified} />
        </View>
      </View>
      {msg ? <View style={s.heroMsg}><Notice tone={msg.tone}>{msg.text}</Notice></View> : null}
    </View>
  );
}

function Badge({ icon, text, ok }) {
  return (
    <View style={[s.badge, ok ? s.badgeOk : s.badgeWarn]}>
      <MaterialCommunityIcons name={icon} size={12} color={ok ? BRAND_GREEN : "#B45309"} />
      <Text style={[s.badgeText, { color: ok ? BRAND_GREEN : "#B45309" }]}>{text}</Text>
    </View>
  );
}

// ---------- personal information ----------
function PersonalInfo({ user, setUser }) {
  const [name, setName] = useState(user?.name || "");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [phoneStep, setPhoneStep] = useState(0); // 0 closed, 1 new number, 2 code
  const [newPhone, setNewPhone] = useState("");
  const [phoneErr, setPhoneErr] = useState("");
  const [sent, setSent] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { setName(user?.name || ""); }, [user?.name]);

  const saveName = async () => {
    setMsg(null);
    if (name.trim().length < 2) { setMsg({ tone: "error", text: "Enter your full name (at least 2 characters)." }); return; }
    setSaving(true);
    try {
      const res = await updateProfile({ name: name.trim() });
      setUser(res.data);
      setMsg({ tone: "success", text: "Your details were saved." });
    } catch (e) {
      setMsg({ tone: "error", text: e.message });
    } finally {
      setSaving(false);
    }
  };

  // number: the account's own number (to verify it) or the new number typed in.
  const sendCode = async (number = newPhone) => {
    setPhoneErr(""); setMsg(null);
    const problem = phoneProblem(number);
    if (problem) { setPhoneErr(problem); return; }
    setBusy(true);
    try {
      const res = await sendPhoneCode(String(number).trim());
      setSent(res.data);
      setPhoneStep(2);
    } catch (e) {
      if (phoneStep === 1) setPhoneErr(e.message); else setMsg({ tone: "error", text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const verified = async (phoneToken, phone) => {
    const res = await updateProfile({ phone, phoneToken });
    setUser(res.data);
    setPhoneStep(0); setNewPhone(""); setSent(null);
    setMsg({ tone: "success", text: phone === user?.phone ? "Your phone number is verified." : "Your phone number was changed." });
  };

  return (
    <Panel>
      <Notice tone={msg?.tone}>{msg?.text}</Notice>
      <Field label="Full name" icon="account-outline" placeholder="Your full name" value={name} onChangeText={setName} autoCapitalize="words" />
      <Field label="Email" icon="email-outline" value={user?.email || ""} editable={false} hint="Contact support to change your email address." />
      <Text style={s.fieldLabel}>Phone number</Text>
      <View style={s.phoneRow}>
        <MaterialCommunityIcons name="phone-outline" size={18} color={Colors.textSecondary} />
        <Text style={s.phoneText}>{user?.phone || "No phone number"}</Text>
        {phoneStep === 0 && user?.phone && !user?.phoneVerified ? <Text style={[s.link, s.linkGap]} onPress={() => sendCode(user.phone)}>Verify</Text> : null}
        {phoneStep === 0 ? <Text style={s.link} onPress={() => setPhoneStep(1)}>Change</Text> : null}
      </View>

      {phoneStep === 1 ? (
        <View style={s.subPanel}>
          <Field label="New phone number" icon="phone-plus-outline" placeholder="0788 123 456" value={newPhone} onChangeText={(v) => { setNewPhone(v); setPhoneErr(""); }} error={phoneErr} keyboardType="phone-pad" />
          <Row>
            <Button title="Cancel" variant="outline" onPress={() => { setPhoneStep(0); setPhoneErr(""); }} style={s.flex} />
            <Button title="Send code" onPress={() => sendCode()} loading={busy} style={s.flex} />
          </Row>
        </View>
      ) : null}
      {phoneStep === 2 ? (
        <View style={s.subPanel}>
          <PhoneVerification
            phone={sent?.phone || newPhone}
            delivery={sent?.delivery}
            resendAfter={sent?.resendAfterSeconds || 60}
            onVerified={verified}
            onChangeNumber={() => setPhoneStep(1)}
            verifyLabel="Verify and save number"
          />
        </View>
      ) : null}

      <Button title="Save changes" onPress={saveName} loading={saving} disabled={name.trim() === (user?.name || "")} style={s.mt} />
    </Panel>
  );
}

// ---------- emergency contacts ----------
function EmergencyContacts() {
  const [list, setList] = useState(null);
  const [form, setForm] = useState({ name: "", phone: "", relation: "" });
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { const res = await getTrustedContacts(); setList(res.data || []); } catch (e) { setList([]); setMsg({ tone: "error", text: e.message }); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const add = async () => {
    setMsg(null);
    const e = {};
    if (form.name.trim().length < 2) e.name = "Enter the contact's name.";
    const p = phoneProblem(form.phone); if (p) e.phone = p;
    setErrors(e);
    if (Object.keys(e).length) return;
    if ((list || []).length >= 5) { setMsg({ tone: "error", text: "You can save up to 5 emergency contacts." }); return; }
    setBusy(true);
    try {
      await addTrustedContact({ name: form.name.trim(), phone: form.phone.trim(), relation: form.relation.trim() });
      setForm({ name: "", phone: "", relation: "" });
      setMsg({ tone: "success", text: "Emergency contact added." });
      await load();
    } catch (err) {
      setMsg({ tone: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const remove = (c) => showAlert("Remove contact", `Remove ${c.name} from your emergency contacts?`, [
    { text: "Cancel", style: "cancel" },
    { text: "Remove", style: "destructive", onPress: async () => {
      try { await deleteTrustedContact(c._id); await load(); } catch (e) { setMsg({ tone: "error", text: e.message }); }
    } },
  ]);

  return (
    <Panel>
      <Notice tone={msg?.tone}>{msg?.text}</Notice>
      {list === null ? <ActivityIndicator color={Colors.primary} style={s.mt} /> : list.length === 0 ? (
        <Text style={s.empty}>No emergency contacts yet. Add someone you trust.</Text>
      ) : list.map((c) => (
        <View key={c._id} style={s.contact}>
          <View style={s.contactAvatar}><Text style={s.contactInitial}>{String(c.name || "?")[0].toUpperCase()}</Text></View>
          <View style={s.flex}>
            <Text style={s.contactName}>{c.name}{c.relation ? <Text style={s.contactRel}>  · {c.relation}</Text> : null}</Text>
            <Text style={s.contactPhone}>{c.phone}</Text>
          </View>
          <Pressable onPress={() => remove(c)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove ${c.name}`}>
            <MaterialCommunityIcons name="trash-can-outline" size={20} color={Colors.danger} />
          </Pressable>
        </View>
      ))}
      <Text style={[s.fieldLabel, s.mt]}>Add a contact</Text>
      <Row>
        <Field style={s.flex} placeholder="Name" value={form.name} onChangeText={(v) => { setForm((f) => ({ ...f, name: v })); setErrors((x) => ({ ...x, name: "" })); }} error={errors.name} autoCapitalize="words" />
        <Field style={s.flex} placeholder="Relation (optional)" value={form.relation} onChangeText={(v) => setForm((f) => ({ ...f, relation: v }))} autoCapitalize="words" />
      </Row>
      <Field icon="phone-outline" placeholder="0788 123 456" value={form.phone} onChangeText={(v) => { setForm((f) => ({ ...f, phone: v })); setErrors((x) => ({ ...x, phone: "" })); }} error={errors.phone} keyboardType="phone-pad" />
      <Button title="Add contact" icon="plus" variant="outline" onPress={add} loading={busy} />
    </Panel>
  );
}

// ---------- notifications ----------
function NotificationPrefs({ user, setUser }) {
  const prefs = { ...DEFAULT_PREFS, ...(user?.notificationPrefs || {}) };
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const flip = async (key, value) => {
    setSaving(key); setError("");
    try {
      const res = await updateProfile({ notificationPrefs: { ...prefs, [key]: value } });
      setUser(res.data);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving("");
    }
  };
  return (
    <Panel>
      <Notice tone="error">{error}</Notice>
      {PREFS.map((p) => (
        <View key={p.key} style={s.pref}>
          <View style={s.flex}>
            <Text style={s.prefLabel}>{p.label}</Text>
            <Text style={s.itemHint}>{p.hint}</Text>
          </View>
          {saving === p.key ? <ActivityIndicator size="small" color={Colors.primary} style={s.prefSpin} /> : null}
          <Switch
            value={!!prefs[p.key]}
            onValueChange={(v) => flip(p.key, v)}
            disabled={!!saving}
            trackColor={{ false: "#D5DEE3", true: Colors.primaryLight }}
            thumbColor={prefs[p.key] ? Colors.primary : "#f4f4f5"}
            accessibilityLabel={p.label}
          />
        </View>
      ))}
    </Panel>
  );
}

// ---------- password ----------
function ChangePassword({ user, setUser, done }) {
  const needsCurrent = user?.hasPassword !== false;
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setMsg(null);
    const e = {};
    if (needsCurrent && !current) e.current = "Enter your current password.";
    e.next = passwordProblem(next);
    if (!e.next && next === current) e.next = "Choose a password different from the current one.";
    if (!e.next && next !== confirm) e.confirm = "Passwords do not match.";
    Object.keys(e).forEach((k) => !e[k] && delete e[k]);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const res = await updateProfile({ password: next, ...(needsCurrent ? { currentPassword: current } : {}) });
      setUser(res.data);
      setCurrent(""); setNext(""); setConfirm("");
      showAlert("Password changed", "Use your new password next time you sign in.");
      done();
    } catch (err) {
      setMsg({ tone: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel>
      <Notice tone={msg?.tone}>{msg?.text}</Notice>
      {needsCurrent ? (
        <Field label="Current password" icon="lock-outline" placeholder="Your current password" value={current} onChangeText={(v) => { setCurrent(v); setErrors((x) => ({ ...x, current: "" })); }} error={errors.current} secureTextEntry togglePassword autoComplete="current-password" />
      ) : null}
      <Field label="New password" icon="lock-plus-outline" placeholder="8+ characters, letters and numbers" value={next} onChangeText={(v) => { setNext(v); setErrors((x) => ({ ...x, next: "" })); }} error={errors.next} secureTextEntry togglePassword autoComplete="new-password" />
      <PasswordStrength password={next} />
      <Field label="Confirm new password" icon="lock-check-outline" placeholder="Repeat the new password" value={confirm} onChangeText={(v) => { setConfirm(v); setErrors((x) => ({ ...x, confirm: "" })); }} error={errors.confirm} secureTextEntry togglePassword autoComplete="new-password" />
      <Button title="Update password" onPress={save} loading={busy} />
    </Panel>
  );
}

// ---------- deactivate / delete ----------
function CloseAccount({ mode, user, logout }) {
  const del = mode === "delete";
  const needsPassword = user?.hasPassword !== false;
  const word = del ? "DELETE" : "DEACTIVATE";
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setError("");
    if (needsPassword && !password) { setError("Enter your password to confirm."); return; }
    if ((del || !needsPassword) && typed.trim().toUpperCase() !== word) { setError(`Type ${word} to confirm.`); return; }
    setBusy(true);
    try {
      const payload = { ...(needsPassword ? { password } : {}), ...(del || !needsPassword ? { confirm: word } : {}) };
      const res = del ? await deleteAccount(payload) : await deactivateAccount(payload);
      showAlert(del ? "Account deleted" : "Account deactivated", res.message);
      await logout();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Panel>
      <Notice tone={del ? "error" : "warning"}>
        {del
          ? "This permanently removes your name, phone number, email, photo and emergency contacts. Your past trips stay anonymous for safety and accounting. This cannot be undone."
          : "Your account will be hidden and you'll be signed out. Sign in again any time and choose Reactivate to use it again. You can't deactivate during an active ride."}
      </Notice>
      {needsPassword ? (
        <Field label="Password" icon="lock-outline" placeholder="Enter your password" value={password} onChangeText={(v) => { setPassword(v); setError(""); }} secureTextEntry togglePassword autoComplete="current-password" />
      ) : null}
      {del || !needsPassword ? (
        <Field label={`Type ${word} to confirm`} placeholder={word} value={typed} onChangeText={(v) => { setTyped(v); setError(""); }} autoCapitalize="characters" />
      ) : null}
      <Notice tone="error">{error}</Notice>
      <Button title={del ? "Delete my account" : "Deactivate account"} onPress={go} loading={busy} style={del ? s.dangerBtn : s.warnBtn} />
    </Panel>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  mt: { marginTop: 8 },
  page: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: 14, paddingBottom: 32 },
  column: { width: "100%", maxWidth: 560, alignSelf: "center" },

  pageTitle: { fontSize: 22, fontWeight: "800", color: Colors.textPrimary },
  pageSub: { fontSize: 12.5, color: Colors.textSecondary, marginTop: 2, marginBottom: 12 },
  hero: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", backgroundColor: Colors.primary, borderRadius: 18, padding: 14, marginBottom: 6 },
  avatarWrap: { marginRight: 12 },
  avatar: { width: 62, height: 62, borderRadius: 31, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  avatarImg: { width: 62, height: 62, borderRadius: 31, backgroundColor: "#E6F1F4" },
  avatarText: { fontSize: 22, fontWeight: "800", color: Colors.white },
  cameraBadge: { position: "absolute", right: -2, bottom: -2, width: 24, height: 24, borderRadius: 12, backgroundColor: Colors.accent, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: Colors.primary },
  heroName: { fontSize: 17, fontWeight: "800", color: Colors.white },
  heroSub: { fontSize: 12.5, color: "rgba(255,255,255,0.8)", marginTop: 1 },
  heroMsg: { width: "100%", marginTop: 10, marginBottom: -12 },
  badges: { flexDirection: "row", marginTop: 6 },
  badge: { flexDirection: "row", alignItems: "center", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10 },
  badgeOk: { backgroundColor: "#F0FDF4" },
  badgeWarn: { backgroundColor: "#FFFBEB" },
  badgeText: { fontSize: 10.5, fontWeight: "700", marginLeft: 3 },

  section: { marginTop: 12 },
  sectionTitle: { fontSize: 11.5, fontWeight: "800", color: Colors.textSecondary, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 6, marginLeft: 4 },
  card: { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: "#E6ECEF", overflow: "hidden" },
  item: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: "#F0F3F5" },
  pressed: { backgroundColor: "#F6F8F9" },
  itemIcon: { width: 32, height: 32, borderRadius: 9, backgroundColor: "#EFF8FA", alignItems: "center", justifyContent: "center", marginRight: 10 },
  itemIconDanger: { backgroundColor: "#FEF2F2" },
  itemLabel: { fontSize: 14, fontWeight: "700", color: Colors.textPrimary },
  itemHint: { fontSize: 11.5, color: Colors.textSecondary, marginTop: 1 },
  itemValue: { fontSize: 12.5, color: Colors.textSecondary, marginRight: 4 },
  panel: { padding: 12, backgroundColor: "#FBFCFD", borderBottomWidth: 1, borderBottomColor: "#F0F3F5" },
  subPanel: { padding: 10, borderRadius: 12, backgroundColor: "#F6F8F9", marginBottom: 8 },

  fieldLabel: { fontSize: 12, fontWeight: "700", color: Colors.textPrimary, marginBottom: 5 },
  phoneRow: { flexDirection: "row", alignItems: "center", height: 44, borderRadius: 11, borderWidth: 1, borderColor: "#DFE6EA", backgroundColor: "#F6F8F9", paddingHorizontal: 11, marginBottom: 10 },
  phoneText: { flex: 1, marginLeft: 8, fontSize: 14, color: Colors.textPrimary },
  link: { color: Colors.primary, fontWeight: "700", fontSize: 13 },
  linkGap: { marginRight: 14, color: "#B45309" },

  empty: { fontSize: 12.5, color: Colors.textSecondary, marginBottom: 4 },
  contact: { flexDirection: "row", alignItems: "center", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#F0F3F5" },
  contactAvatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#EFF8FA", alignItems: "center", justifyContent: "center", marginRight: 10 },
  contactInitial: { fontWeight: "800", color: Colors.primary },
  contactName: { fontSize: 13.5, fontWeight: "700", color: Colors.textPrimary },
  contactRel: { fontWeight: "400", color: Colors.textSecondary },
  contactPhone: { fontSize: 12, color: Colors.textSecondary, marginTop: 1 },


  pref: { flexDirection: "row", alignItems: "center", paddingVertical: 7 },
  prefLabel: { fontSize: 13.5, fontWeight: "700", color: Colors.textPrimary },
  prefSpin: { marginRight: 8 },

  warnBtn: { backgroundColor: "#B45309" },
  dangerBtn: { backgroundColor: Colors.danger },
});
