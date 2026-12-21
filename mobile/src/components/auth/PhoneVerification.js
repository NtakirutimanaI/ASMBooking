// Second step of sign-up: enter the 6-digit SMS code sent to the phone.
// The parent sends the first code; this step verifies it and can resend.
import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "../../ui/native";
import { sendPhoneCode, verifyPhoneCode } from "../../services/api";
import { Colors } from "../../theme/colors";
import { Button, LinkText, Notice, OtpInput, deliveryNote, useCountdown } from "./AuthUI";

export function PhoneVerification({ phone, delivery, resendAfter = 60, onVerified, onChangeNumber, verifyLabel = "Verify and continue" }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [mode, setMode] = useState(delivery);
  const [left, setLeft] = useCountdown();

  useEffect(() => { setLeft(resendAfter); }, [resendAfter, setLeft]);

  const verify = async (value = code) => {
    if (value.length !== 6) { setError("Enter the 6-digit code."); return; }
    setBusy(true); setError(""); setInfo("");
    try {
      const res = await verifyPhoneCode(phone, value);
      await onVerified(res.data.phoneToken, res.data.phone);
    } catch (e) {
      setError(e.message);
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError(""); setInfo("");
    try {
      const res = await sendPhoneCode(phone);
      setMode(res.data?.delivery);
      setLeft(res.data?.resendAfterSeconds || 60);
      setInfo("A new code was sent.");
    } catch (e) {
      if (e.retryAfter) setLeft(e.retryAfter);
      setError(e.message);
    }
  };

  return (
    <View>
      <Text style={s.lead}>
        Enter the 6-digit code sent by SMS to <Text style={s.phone}>{phone}</Text>.{" "}
        <LinkText onPress={onChangeNumber}>Change</LinkText>
      </Text>
      <Notice tone="info">{deliveryNote(mode)}</Notice>
      <OtpInput value={code} error={!!error} onChange={(v) => { setCode(v); setError(""); if (v.length === 6 && !busy) verify(v); }} />
      <Notice tone="error">{error}</Notice>
      <Notice tone="success">{info}</Notice>
      <Button title={verifyLabel} onPress={() => verify()} loading={busy} disabled={code.length !== 6} style={s.btn} />
      <Text style={s.resend}>
        {left > 0 ? `Didn't get it? Resend in ${left}s` : <>Didn't get it? <LinkText onPress={resend}>Resend code</LinkText></>}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  lead: { fontSize: 13, color: Colors.textSecondary, lineHeight: 19, marginBottom: 10 },
  phone: { fontWeight: "800", color: Colors.textPrimary },
  btn: { marginTop: 8 },
  resend: { textAlign: "center", fontSize: 12.5, color: Colors.textSecondary, marginTop: 12 },
});
