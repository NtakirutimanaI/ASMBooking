// Settings > Edit password: the current password (if the account has one), the new one twice.
import React, { useState } from "react";
import { View, StyleSheet } from "../../ui/native";
import { updateProfile } from "../../services/api";
import { Button, Field, Notice, PasswordStrength, passwordProblem } from "../auth/AuthUI";
import { showAlert } from "../../utils/dialog";

export function ChangePassword({ user, setUser, done }) {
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
    <View style={s.panel}>
      <Notice tone={msg?.tone}>{msg?.text}</Notice>
      {needsCurrent ? (
        <Field label="Current password" icon="lock-outline" placeholder="Your current password" value={current} onChangeText={(v) => { setCurrent(v); setErrors((x) => ({ ...x, current: "" })); }} error={errors.current} secureTextEntry togglePassword autoComplete="current-password" />
      ) : null}
      <Field label="New password" icon="lock-plus-outline" placeholder="8+ characters, letters and numbers" value={next} onChangeText={(v) => { setNext(v); setErrors((x) => ({ ...x, next: "" })); }} error={errors.next} secureTextEntry togglePassword autoComplete="new-password" />
      <PasswordStrength password={next} />
      <Field label="Confirm new password" icon="lock-check-outline" placeholder="Repeat the new password" value={confirm} onChangeText={(v) => { setConfirm(v); setErrors((x) => ({ ...x, confirm: "" })); }} error={errors.confirm} secureTextEntry togglePassword autoComplete="new-password" />
      <Button title="Update password" onPress={save} loading={busy} />
    </View>
  );
}

const s = StyleSheet.create({ panel: { paddingVertical: 4 } });
