// Rate your trip: the passenger gives the driver 1-5 stars, quick tags and an optional comment.
// Shown on Ride details as soon as a trip is completed, and in My rides (Rate). The driver is told
// (notification + Performance) and administrators see it on the dashboard.
import React, { useRef, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Animated, ActivityIndicator, Modal, ScrollView, KeyboardAvoidingView, Platform } from "../ui/native";
import MaterialCommunityIcons from "../ui/icons";
import { Colors } from "../theme/colors";
import { useLanguage } from "./LanguageContext";
import { createRating } from "../services/api";
import { CheckDraw, useReduceMotion } from "./Motion";

// Same list as the backend (backend/src/utils/ratingStats.js RATING_TAGS).
export const RATING_TAGS = {
  good: ["Safe driving", "Polite", "On time", "Clean car", "Knows the way", "Smooth ride"],
  bad: ["Late", "Unsafe driving", "Rude", "Dirty car", "Wrong route", "Asked for extra money"],
};
const STAR_WORDS = ["", "Very bad", "Bad", "Okay", "Good", "Excellent"];
const firstName = (name) => String(name || "").trim().split(/\s+/)[0] || "";

// A star that pops when chosen.
function Star({ on, onPress, index, label }) {
  const scale = useRef(new Animated.Value(1)).current;
  const still = useReduceMotion();
  const press = () => {
    if (!still) Animated.sequence([
      Animated.timing(scale, { toValue: 1.3, duration: 110, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, friction: 4, useNativeDriver: true }),
    ]).start();
    onPress(index);
  };
  return (
    <TouchableOpacity onPress={press} style={s.starBtn} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={label} testID={`rate-star-${index}`}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <MaterialCommunityIcons name={on ? "star" : "star-outline"} size={40} color={on ? Colors.accent : "#C5CCD0"} keepColor />
      </Animated.View>
    </TouchableOpacity>
  );
}

// ride: needs _id and driver ({ _id, name }). onDone(rating) after it is sent; onClose optional (shows "Later").
export function RateTripForm({ ride, onDone, onClose, compact }) {
  const { t } = useLanguage();
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState([]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const driver = ride?.driver || {};
  const name = firstName(driver.name) || t("your driver");
  const choose = (n) => { setStars(n); setError(""); setTags((list) => list.filter((x) => (n >= 4 ? RATING_TAGS.good : n <= 2 ? RATING_TAGS.bad : [...RATING_TAGS.good, ...RATING_TAGS.bad]).includes(x))); };
  const toggle = (tag) => setTags((list) => (list.includes(tag) ? list.filter((x) => x !== tag) : [...list, tag].slice(0, 6)));
  const offered = !stars ? [] : stars >= 4 ? RATING_TAGS.good : stars <= 2 ? RATING_TAGS.bad : [...RATING_TAGS.good.slice(0, 3), ...RATING_TAGS.bad.slice(0, 3)];

  const send = async () => {
    if (!stars) { setError(t("Tap the stars to rate your trip.")); return; }
    setBusy(true); setError("");
    try {
      const res = await createRating({ rideId: ride._id, toUserId: String(driver._id || driver), stars, tags, comment: comment.trim() });
      onDone?.(res?.data || { stars, tags, comment });
    } catch (e) { setError(e.message || t("Could not send your rating.")); } finally { setBusy(false); }
  };

  return (
    <View>
      <Text style={s.title}>{t("How was your trip with {0}?", { 0: name })}</Text>
      {!compact ? <Text style={s.sub}>{t("Your rating helps drivers improve and helps us keep rides safe.")}</Text> : null}
      <View style={s.stars} accessibilityRole="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => <Star key={n} index={n} on={n <= stars} onPress={choose} label={t("{0} stars", { 0: n })} />)}
      </View>
      <Text style={[s.word, !stars && s.wordMuted]}>{stars ? t(STAR_WORDS[stars]) : t("Tap a star")}</Text>
      {offered.length ? (
        <>
          <Text style={s.label}>{stars >= 4 ? t("What went well?") : stars <= 2 ? t("What went wrong?") : t("Anything to mention?")}</Text>
          <View style={s.tags}>
            {offered.map((tag) => {
              const on = tags.includes(tag);
              const bad = RATING_TAGS.bad.includes(tag);
              return (
                <TouchableOpacity key={tag} onPress={() => toggle(tag)} style={[s.tag, on && (bad ? s.tagBadOn : s.tagOn)]} accessibilityRole="checkbox" accessibilityState={{ checked: on }} testID={`rate-tag-${tag}`}>
                  {on ? <MaterialCommunityIcons name="check" size={14} color={Colors.white} keepColor /> : null}
                  <Text style={[s.tagText, on && s.tagTextOn]} keepColor>{t(tag)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      ) : null}
      {stars ? (
        <TextInput value={comment} onChangeText={setComment} maxLength={500} multiline textAlignVertical="top" style={s.input}
          placeholder={stars >= 4 ? t("e.g. Very friendly and drove carefully (optional)") : t("e.g. The driver arrived 20 minutes late (optional)")} placeholderTextColor="#9AA5AB" testID="rate-comment" />
      ) : null}
      {error ? <Text style={s.error}>{error}</Text> : null}
      <View style={s.actions}>
        {onClose ? <TouchableOpacity onPress={onClose} style={[s.btn, s.btnLine]} accessibilityRole="button"><Text style={s.btnLineText} keepColor>{t("Later")}</Text></TouchableOpacity> : null}
        <TouchableOpacity onPress={send} disabled={busy} style={[s.btn, s.btnMain, (!stars || busy) && s.btnDim]} accessibilityRole="button" testID="rate-send">
          {busy ? <ActivityIndicator color={Colors.white} /> : <Text style={s.btnMainText} keepColor>{t("Send rating")}</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

// The card on Ride details: the form, then a thank-you with the stars given.
export function RateTripCard({ ride, onRated }) {
  const { t } = useLanguage();
  const [given, setGiven] = useState(null);
  if (given) {
    return (
      <View style={[s.card, s.thanks]}>
        <CheckDraw size={40} />
        <View style={{ flex: 1 }}>
          <Text style={s.thanksTitle}>{t("Thank you for your rating")}</Text>
          <Text style={s.thanksStars} keepColor>{"★".repeat(given.stars)}{"☆".repeat(5 - given.stars)}</Text>
          {given.tags?.length ? <Text style={[s.sub, { textAlign: "left" }]}>{given.tags.map((x) => t(x)).join(" · ")}</Text> : null}
          <Text style={[s.sub, { textAlign: "left" }]}>{t("Your rating is saved and cannot be changed.")}</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={s.card} testID="rate-trip-card">
      <RateTripForm ride={ride} onDone={(r) => { setGiven(r); onRated?.(r); }} />
    </View>
  );
}

// Opens over any screen when the driver taps End trip (see context/ChatContext). The rating is saved
// when the passenger taps Send rating and cannot be changed afterwards. "Later" closes it; the trip
// can still be rated from Home (reminder), Ride details or My rides.
export function RateTripModal({ ride, onClose, onRated }) {
  const { t } = useLanguage();
  const [given, setGiven] = useState(null);
  React.useEffect(() => { setGiven(null); }, [ride?._id]);
  React.useEffect(() => {
    if (!given) return undefined;
    const timer = setTimeout(onClose, 2200); // the thank-you stays a moment, then closes
    return () => clearTimeout(timer);
  }, [given, onClose]);
  return (
    <Modal visible={!!ride} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.modalBg}>
        <View style={s.sheet} accessibilityViewIsModal testID="rate-trip-modal">
          {given ? (
            <View style={s.done}>
              <CheckDraw size={64} />
              <Text style={s.title}>{t("Thank you for your rating")}</Text>
              <Text style={s.thanksStars} keepColor>{"★".repeat(given.stars)}{"☆".repeat(5 - given.stars)}</Text>
              <Text style={s.sub}>{t("Your rating is saved and cannot be changed.")}</Text>
            </View>
          ) : ride ? (
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={s.trip}>
                <MaterialCommunityIcons name="flag-checkered" size={18} color={Colors.primary} />
                <Text style={s.tripText} numberOfLines={1}>{t("Trip completed")}{ride.dropoff?.address ? ` · ${ride.dropoff.address}` : ""}</Text>
              </View>
              <RateTripForm ride={ride} onClose={onClose} onDone={(r) => { setGiven(r); onRated?.(ride, r); }} />
            </ScrollView>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  modalBg: { flex: 1, backgroundColor: "rgba(10,20,25,0.55)", justifyContent: "flex-end" },
  sheet: { backgroundColor: Colors.white, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, paddingBottom: 28, maxHeight: "92%" },
  trip: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "center", backgroundColor: "#E6F2F5", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, marginBottom: 12, maxWidth: "100%" },
  tripText: { fontSize: 13, fontWeight: "700", color: Colors.primary, flexShrink: 1 },
  done: { alignItems: "center", gap: 8, paddingVertical: 18 },
  card: { backgroundColor: Colors.white, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: "#F2D48A", marginBottom: 12 },
  title: { fontSize: 17, fontWeight: "800", color: Colors.textPrimary, textAlign: "center" },
  sub: { fontSize: 13, color: "#6B767C", textAlign: "center", marginTop: 4 },
  stars: { flexDirection: "row", justifyContent: "center", marginTop: 12 },
  starBtn: { padding: 4 },
  word: { textAlign: "center", fontSize: 14, fontWeight: "800", color: "#B7791F", marginTop: 2 },
  wordMuted: { color: "#9AA5AB", fontWeight: "600" },
  label: { fontSize: 13, fontWeight: "800", color: Colors.textPrimary, marginTop: 14, marginBottom: 8 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: "#EEF1F2" },
  tagOn: { backgroundColor: Colors.primary },
  tagBadOn: { backgroundColor: "#B42318" },
  tagText: { fontSize: 13, fontWeight: "700", color: "#3D484E" },
  tagTextOn: { color: Colors.white },
  input: { marginTop: 12, minHeight: 70, borderWidth: 1, borderColor: "#DCE1E3", borderRadius: 10, padding: 10, fontSize: 14, color: Colors.textPrimary },
  error: { color: "#B42318", fontSize: 13, marginTop: 8, textAlign: "center" },
  actions: { flexDirection: "row", gap: 10, marginTop: 14 },
  btn: { flex: 1, height: 46, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  btnMain: { backgroundColor: Colors.primary },
  btnDim: { opacity: 0.55 },
  btnMainText: { color: Colors.white, fontWeight: "800", fontSize: 15 },
  btnLine: { borderWidth: 1, borderColor: Colors.primary },
  btnLineText: { color: Colors.primary, fontWeight: "800", fontSize: 15 },
  thanks: { flexDirection: "row", alignItems: "center", gap: 12, borderColor: "#BBE5C8" },
  thanksTitle: { fontSize: 15, fontWeight: "800", color: Colors.textPrimary },
  thanksStars: { fontSize: 18, color: Colors.accent, marginTop: 2, letterSpacing: 1 },
});
