// First-time tips: a dark layer with a round window over what is being explained, a title,
// a sentence and GOT IT. Positions are in the coordinates of the page that draws it.
import React from "react";
import { View, Text, TouchableOpacity, StyleSheet, Pressable } from "../ui/native";
import Svg, { Path } from "react-native-svg";
import { Colors } from "../theme/colors";
import { useLanguage } from "./LanguageContext";

// spot: { x, y, r } circle centre and radius; page: { width, height };
// textTop: where the title goes (defaults to below the circle, or above it near the bottom).
export function CoachMark({ spot, page, title, body, onNext, textTop }) {
  const { t } = useLanguage();
  if (!spot || !page) return null;
  const { width: w, height: h } = page;
  const { x, y, r } = spot;
  const hole = `M0 0H${w}V${h}H0Z M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
  const below = y + r + 40;
  const top = textTop != null ? textTop : below + 140 < h - 90 ? below : Math.max(90, y - r - 190);
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        <Path d={hole} fill="rgba(30,47,56,0.9)" fillRule="evenodd" />
      </Svg>
      <View style={[styles.text, { top }]}>
        <Text style={styles.title} keepColor>{t(title)}</Text>
        <Text style={styles.body} keepColor>{t(body)}</Text>
      </View>
      <TouchableOpacity onPress={onNext} style={styles.gotIt} accessibilityRole="button" testID="coach-ok">
        <Text style={styles.gotItText} keepColor>{t("GOT IT")}</Text>
      </TouchableOpacity>
    </View>
  );
}

// RIDE NOW: a rounded window over the row of vehicle models. Taps inside the window reach
// the models underneath (tapping one books it); a tap anywhere else, or GOT IT, closes it.
export function ChooseModelMark({ page, rect, textTop, onClose, title }) {
  const { t } = useLanguage();
  const { width: w, height: h } = page;
  const { x, y, width: rw, height: rh } = rect;
  const r = rh / 2;
  const hole = `M0 0H${w}V${h}H0Z M${x + r} ${y}H${x + rw - r}A${r} ${r} 0 0 1 ${x + rw - r} ${y + rh}H${x + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
  const block = (style) => <Pressable style={[styles.block, style]} onPress={onClose} accessibilityLabel={t("Close")} />;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Svg width={w} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Path d={hole} fill="rgba(30,47,56,0.9)" fillRule="evenodd" />
      </Svg>
      {block({ top: 0, left: 0, right: 0, height: y })}
      {block({ top: y + rh, left: 0, right: 0, bottom: 0 })}
      {block({ top: y, left: 0, width: x, height: rh })}
      {block({ top: y, left: x + rw, right: 0, height: rh })}
      <View style={[styles.text, { top: textTop }]} pointerEvents="none">
        <Text style={styles.title} keepColor>{title || t("Choose a Car Model")}</Text>
        <Text style={styles.body} keepColor>{t("Tap on any vehicle model to continue booking.")}</Text>
      </View>
      <TouchableOpacity onPress={onClose} style={styles.gotIt} accessibilityRole="button" testID="choose-model-ok">
        <Text style={styles.gotItText} keepColor>{t("GOT IT")}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { position: "absolute" },
  text: { position: "absolute", left: 30, right: 30 },
  title: { color: Colors.accent, fontSize: 25, fontWeight: "800", marginBottom: 6 },
  body: { color: Colors.white, fontSize: 16, lineHeight: 26 },
  gotIt: { position: "absolute", right: 16, bottom: 22, height: 58, paddingHorizontal: 32, backgroundColor: Colors.accent, alignItems: "center", justifyContent: "center", elevation: 4 },
  gotItText: { color: Colors.primaryDark, fontSize: 16, fontWeight: "800" },
});
