// Shared building blocks for the sign-in and registration screens (login, sign up, password
// reset, driver sign-up). Fields and buttons are also used elsewhere: inside AuthScreen they
// take the underlined sign-in style, everywhere else they keep the boxed style.
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from "../../ui/native";
import { StatusBar } from "../../ui/statusBar";
import { SafeAreaView } from "../../ui/safeArea";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { MapLines, Skyline } from "../BrandBackdrop";

export const BRAND_GREEN = "#16a34a";
const FIELD_BG = "#F6F8F9";
const FIELD_BORDER = "#DFE6EA";

// ---------- page layout ----------
// Dark header band (map lines, page title on the left, round logo on the right), a white page
// with underlined fields, and a light city skyline along the bottom.
const AuthLayout = React.createContext(false);

export function AuthScreen({ title, subtitle, onBack, steps, children, footer }) {
  return (
    <AuthLayout.Provider value>
      <View style={s.page}>
        <StatusBar style="light" backgroundColor={Colors.primaryDark} />
        <Skyline color="#E7EBEE" height={78} style={s.skyline} />
        <View style={s.header}>
          <MapLines opacity={0.09} />
          <SafeAreaView edges={["top"]}>
            <View style={s.headerRow}>
              {onBack ? (
                <TouchableOpacity onPress={onBack} style={s.backBtn} accessibilityRole="button" accessibilityLabel="Go back" hitSlop={10}>
                  <MaterialCommunityIcons name="arrow-left" size={22} color={Colors.white} />
                </TouchableOpacity>
              ) : null}
              <Text style={s.headerTitle} accessibilityRole="header" numberOfLines={2}>{title}</Text>
              <View style={s.headerBadge}>
                <Image source={require("../../../assets/direct_ride.png")} style={s.headerLogo} resizeMode="contain" />
              </View>
            </View>
          </SafeAreaView>
        </View>
        <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView
            contentContainerStyle={s.scroll}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
          >
            <SafeAreaView edges={["bottom"]} style={s.column}>
              {steps ? <StepBar {...steps} /> : null}
              {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
              {children}
              {footer ? <View style={s.footer}>{footer}</View> : null}
            </SafeAreaView>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </AuthLayout.Provider>
  );
}

// "Step 2 of 6 · Verify phone" with a thin progress bar.
export function StepBar({ index, total, label }) {
  return (
    <View style={s.stepWrap} accessibilityLabel={`Step ${index + 1} of ${total}: ${label}`}>
      <View style={s.stepTextRow}>
        <Text style={s.stepCount}>Step {index + 1} of {total}</Text>
        <Text style={s.stepLabel} numberOfLines={1}>{label}</Text>
      </View>
      <View style={s.stepTrack}>
        <View style={[s.stepFill, { width: `${((index + 1) / total) * 100}%` }]} />
      </View>
    </View>
  );
}

// ---------- form pieces ----------
export function Field({ label, icon, error, hint, togglePassword, secureTextEntry, right, style, inputRef, ...props }) {
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const line = React.useContext(AuthLayout);
  return (
    <View style={[s.field, line && s.fieldLine, style]}>
      {label ? <Text style={[s.label, line && s.labelLine]}>{label}</Text> : null}
      <View style={line
        ? [s.lineBox, focused && s.lineFocused, !!error && s.lineError]
        : [s.inputBox, focused && s.inputFocused, !!error && s.inputError]}>
        {icon && !line ? <MaterialCommunityIcons name={icon} size={18} color={focused ? Colors.primary : Colors.textSecondary} style={s.inputIcon} /> : null}
        <TextInput
          ref={inputRef}
          style={s.input}
          placeholderTextColor={Colors.textLight}
          autoCorrect={false}
          secureTextEntry={!!secureTextEntry && !visible}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityLabel={label}
          {...props}
        />
        {togglePassword ? (
          <TouchableOpacity onPress={() => setVisible((v) => !v)} hitSlop={8} accessibilityRole="button" accessibilityLabel={visible ? "Hide password" : "Show password"}>
            <MaterialCommunityIcons name={visible ? "eye-off" : "eye"} size={line ? 22 : 19} color={Colors.textSecondary} />
          </TouchableOpacity>
        ) : null}
        {right}
      </View>
      {error ? <Text style={s.fieldError}>{error}</Text> : hint ? <Text style={s.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

export function Row({ children, style }) {
  return <View style={[s.row, style]}>{children}</View>;
}

export function Button({ title, onPress, loading, disabled, variant = "primary", icon, style, color, testID }) {
  const off = loading || disabled;
  const outline = variant === "outline";
  const ghost = variant === "ghost";
  const tint = color || (outline || ghost ? Colors.primary : Colors.white);
  const big = React.useContext(AuthLayout);
  return (
    <TouchableOpacity
      testID={testID}
      onPress={onPress}
      disabled={off}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={[s.btn, big && s.btnBig, outline && s.btnOutline, ghost && s.btnGhost, off && s.btnOff, style]}
    >
      {loading ? <ActivityIndicator size="small" color={tint} /> : (
        <>
          {icon ? <MaterialCommunityIcons name={icon} size={18} color={tint} style={s.btnIcon} /> : null}
          <Text style={[s.btnText, big && s.btnTextBig, { color: tint }]}>{title}</Text>
        </>
      )}
    </TouchableOpacity>
  );
}

export function Check({ checked, onToggle, children, top = false }) {
  const big = React.useContext(AuthLayout);
  return (
    <Pressable onPress={onToggle} style={[s.check, (top || big) && s.checkTop]} accessibilityRole="checkbox" accessibilityState={{ checked: !!checked }} hitSlop={6}>
      <MaterialCommunityIcons name={checked ? "checkbox-marked" : "checkbox-blank-outline"} size={big ? 26 : 19} color={checked ? Colors.primary : big ? "#1F2A30" : Colors.textSecondary} />
      <Text style={s.checkText}>{children}</Text>
    </Pressable>
  );
}

// tone: error | success | info | warning
export function Notice({ tone = "error", children, action }) {
  if (!children) return null;
  const t = TONES[tone] || TONES.error;
  return (
    <View style={[s.notice, { backgroundColor: t.bg, borderColor: t.border }]} accessibilityLiveRegion="polite">
      <MaterialCommunityIcons name={t.icon} size={17} color={t.fg} style={s.noticeIcon} />
      <View style={s.flex}>
        <Text style={[s.noticeText, { color: t.fg }]}>{children}</Text>
        {action}
      </View>
    </View>
  );
}
const TONES = {
  error: { bg: "#FEF2F2", border: "#FECACA", fg: "#B91C1C", icon: "alert-circle-outline" },
  success: { bg: "#F0FDF4", border: "#BBF7D0", fg: "#15803D", icon: "check-circle-outline" },
  info: { bg: "#EFF8FA", border: "#C6E3EA", fg: Colors.primaryDark, icon: "information-outline" },
  warning: { bg: "#FFFBEB", border: "#FDE68A", fg: "#92400E", icon: "clock-outline" },
};

export function Divider({ text }) {
  return (
    <View style={s.divider}>
      <View style={s.dividerLine} />
      {text ? <Text style={s.dividerText}>{text}</Text> : null}
      <View style={s.dividerLine} />
    </View>
  );
}

export function LinkText({ children, onPress, style }) {
  return (
    <Text onPress={onPress} style={[s.link, style]} accessibilityRole="link" suppressHighlighting>
      {children}
    </Text>
  );
}

// ---------- password strength ----------
export const passwordProblem = (pw) => {
  if (!pw || pw.length < 8) return "Use at least 8 characters.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Use letters and at least one number.";
  return "";
};

export function PasswordStrength({ password }) {
  if (!password) return null;
  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  const level = passwordProblem(password) ? 0 : score >= 4 ? 2 : 1;
  const meta = [
    { label: "Weak", color: Colors.danger },
    { label: "Good", color: Colors.warning },
    { label: "Strong", color: BRAND_GREEN },
  ][level];
  return (
    <View style={s.strength}>
      <View style={s.strengthBars}>
        {[0, 1, 2].map((i) => <View key={i} style={[s.strengthBar, i <= level && { backgroundColor: meta.color }]} />)}
      </View>
      <Text style={[s.strengthText, { color: meta.color }]}>{meta.label}</Text>
    </View>
  );
}

// ---------- 6-digit code ----------
export function OtpInput({ value, onChange, error, autoFocus = true }) {
  const ref = useRef(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (autoFocus) {
      const t = setTimeout(() => ref.current?.focus(), 250);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [autoFocus]);
  const digits = (value || "").split("");
  return (
    <Pressable onPress={() => ref.current?.focus()} style={s.otpRow} accessibilityLabel="Verification code">
      {Array.from({ length: 6 }).map((_, i) => {
        const active = focused && i === Math.min(digits.length, 5);
        return (
          <View key={i} style={[s.otpBox, active && s.otpActive, !!error && s.inputError]}>
            <Text style={s.otpDigit}>{digits[i] || ""}</Text>
          </View>
        );
      })}
      <TextInput
        ref={ref}
        value={value}
        onChangeText={(t) => onChange(t.replace(/\D/g, "").slice(0, 6))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"}
        maxLength={6}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={s.otpHidden}
        caretHidden
      />
    </Pressable>
  );
}

// Countdown for "Resend code in 45s".
export function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return undefined;
    const t = setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return [left, setLeft];
}

export const phoneProblem = (phone) => {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 9 || digits.length > 15) return "Enter a valid phone number, e.g. 0788 123 456.";
  return "";
};
export const emailProblem = (email) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim()) ? "" : "Enter a valid email address.");

// Where the verification code is going (honest about development mode).
export const deliveryNote = (delivery) => {
  if (delivery === "console") return "Development mode: no SMS service is set up, so the code is printed in the backend console.";
  if (delivery === "test") return "Test mode: the code is kept by the test server.";
  return "";
};

const s = StyleSheet.create({
  flex: { flex: 1 },
  page: { flex: 1, backgroundColor: Colors.white },
  header: { backgroundColor: Colors.primary, overflow: "hidden" },
  headerRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingTop: 22, paddingBottom: 26, minHeight: 110 },
  backBtn: { marginRight: 12, width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  headerTitle: { flex: 1, fontSize: 27, fontWeight: "800", color: Colors.white, paddingRight: 12 },
  headerBadge: { width: 60, height: 60, borderRadius: 30, backgroundColor: Colors.white, alignItems: "center", justifyContent: "center", padding: 9 },
  headerLogo: { width: "100%", height: "100%" },
  skyline: { position: "absolute", left: 0, right: 0, bottom: 0 },
  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 24, paddingBottom: 100 },
  column: { width: "100%", maxWidth: 460, alignSelf: "center" },
  subtitle: { fontSize: 13.5, color: Colors.textSecondary, marginBottom: 18, lineHeight: 19 },
  footer: { marginTop: 18, alignItems: "center" },

  stepWrap: { marginBottom: 12 },
  stepTextRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  stepCount: { fontSize: 11, fontWeight: "700", color: Colors.primary, textTransform: "uppercase", letterSpacing: 0.5 },
  stepLabel: { fontSize: 11, color: Colors.textSecondary, flexShrink: 1, marginLeft: 8 },
  stepTrack: { height: 4, borderRadius: 2, backgroundColor: "#E6EEF1", overflow: "hidden" },
  stepFill: { height: 4, borderRadius: 2, backgroundColor: Colors.primary },

  field: { marginBottom: 10 },
  fieldLine: { marginBottom: 18 },
  labelLine: { fontSize: 13.5, fontWeight: "700", color: "#1F2A30", marginBottom: 2 },
  lineBox: { flexDirection: "row", alignItems: "center", height: 46, borderBottomWidth: 1, borderBottomColor: "#DDE3E7" },
  lineFocused: { borderBottomColor: Colors.primary, borderBottomWidth: 2 },
  lineError: { borderBottomColor: Colors.danger },
  label: { fontSize: 12, fontWeight: "700", color: Colors.textPrimary, marginBottom: 5 },
  inputBox: {
    flexDirection: "row", alignItems: "center", height: 44, borderRadius: 11,
    borderWidth: 1, borderColor: FIELD_BORDER, backgroundColor: FIELD_BG, paddingHorizontal: 11,
  },
  inputFocused: { borderColor: Colors.primary, backgroundColor: Colors.white },
  inputError: { borderColor: Colors.danger },
  inputIcon: { marginRight: 8 },
  input: { flex: 1, fontSize: 14, color: Colors.textPrimary, paddingVertical: 0, height: 42, ...(Platform.OS === "web" ? { outlineStyle: "none" } : null) },
  fieldError: { fontSize: 11.5, color: Colors.danger, marginTop: 4 },
  fieldHint: { fontSize: 11.5, color: Colors.textSecondary, marginTop: 4 },
  row: { flexDirection: "row", gap: 10 },

  btn: {
    height: 46, borderRadius: 12, backgroundColor: Colors.primary, flexDirection: "row",
    alignItems: "center", justifyContent: "center", paddingHorizontal: 16, marginTop: 4,
  },
  btnBig: { height: 54, borderRadius: 6, marginTop: 8 },
  btnTextBig: { fontSize: 16.5, fontWeight: "800", letterSpacing: 0.4 },
  btnOutline: { backgroundColor: "transparent", borderWidth: 1.2, borderColor: FIELD_BORDER },
  btnGhost: { backgroundColor: "transparent", height: 38 },
  btnOff: { opacity: 0.55 },
  btnIcon: { marginRight: 7 },
  btnText: { fontSize: 14.5, fontWeight: "700" },

  check: { flexDirection: "row", alignItems: "center", paddingVertical: 2 },
  checkTop: { alignItems: "flex-start" },
  checkText: { marginLeft: 6, fontSize: 12.5, color: Colors.textSecondary, flexShrink: 1, lineHeight: 17 },

  notice: { flexDirection: "row", alignItems: "flex-start", borderWidth: 1, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, marginBottom: 12 },
  noticeIcon: { marginRight: 7, marginTop: 1 },
  noticeText: { fontSize: 12.5, lineHeight: 17 },

  divider: { flexDirection: "row", alignItems: "center", marginVertical: 12 },
  dividerLine: { flex: 1, height: 1, backgroundColor: "#E6ECEF" },
  dividerText: { marginHorizontal: 10, fontSize: 11, fontWeight: "700", color: Colors.textLight },
  link: { color: Colors.primary, fontWeight: "700" },

  strength: { flexDirection: "row", alignItems: "center", marginTop: -4, marginBottom: 10 },
  strengthBars: { flexDirection: "row", gap: 4, flex: 1 },
  strengthBar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: "#E6ECEF" },
  strengthText: { fontSize: 11, fontWeight: "700", marginLeft: 8, width: 44, textAlign: "right" },

  otpRow: { flexDirection: "row", justifyContent: "space-between", marginVertical: 6 },
  otpBox: {
    width: "14.5%", aspectRatio: 0.88, maxHeight: 54, borderRadius: 11, borderWidth: 1, borderColor: FIELD_BORDER,
    backgroundColor: FIELD_BG, alignItems: "center", justifyContent: "center",
  },
  otpActive: { borderColor: Colors.primary, borderWidth: 1.6, backgroundColor: Colors.white },
  otpDigit: { fontSize: 20, fontWeight: "800", color: Colors.textPrimary },
  otpHidden: { position: "absolute", width: "100%", height: "100%", opacity: 0.011, color: "transparent" },
});
