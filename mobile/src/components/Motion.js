// Small animations used across the app. Each one is short, never blocks a tap, and stays still
// when the phone's "Reduce motion" (iOS) / "Remove animations" (Android) setting is on.
//   PulseRings      - radar rings behind an icon ("Finding your driver")
//   CountdownRing   - a ring that empties until a deadline (driver's time to accept a ride)
//   SlideUpIn       - a card that slides up and fades in when it appears
//   CheckDraw       - a check mark that pops in and draws itself (payment confirmed, code sent)
//   Shake           - a short wiggle each time `trigger` changes (the bell on a new notification)
//   Skeleton        - grey placeholder rows that gently pulse while a list loads
//   TripStepper     - the steps of a trip, filling in up to the current one
//   useGlide        - a map position that glides to each new GPS fix instead of jumping
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Easing } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { Animated, View, Text, StyleSheet } from "../ui/native";
import { Colors } from "../theme/colors";

const native = true; // transforms and opacity run on the UI thread

// ---------------------------------------------------------------- reduce motion
let reduced = false;
const listeners = new Set();
AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { reduced = !!v; listeners.forEach((f) => f(reduced)); }).catch(() => {});
AccessibilityInfo.addEventListener?.("reduceMotionChanged", (v) => { reduced = !!v; listeners.forEach((f) => f(reduced)); });
export function useReduceMotion() {
  const [v, setV] = useState(reduced);
  useEffect(() => { listeners.add(setV); return () => listeners.delete(setV); }, []);
  return v;
}

// ---------------------------------------------------------------- PulseRings
export function PulseRings({ size = 44, color = Colors.primary, rings = 2, children, style }) {
  const still = useReduceMotion();
  const values = useRef([...Array(rings)].map(() => new Animated.Value(0))).current;
  useEffect(() => {
    if (still) return undefined;
    const loops = values.map((v, i) => Animated.loop(Animated.sequence([
      Animated.delay(i * 900),
      Animated.timing(v, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: native }),
      Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: native }),
    ])));
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [still, values]);
  return (
    <View style={[{ width: size, height: size, alignItems: "center", justifyContent: "center" }, style]}>
      {still ? null : values.map((v, i) => (
        <Animated.View key={i} pointerEvents="none" style={{
          position: "absolute", width: size, height: size, borderRadius: size / 2, backgroundColor: color,
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 2.2] }) }],
        }} />
      ))}
      {children}
    </View>
  );
}

// ---------------------------------------------------------------- CountdownRing
// deadline: ISO time; total: the full time in ms (the ring is full at deadline - total).
export function CountdownRing({ deadline, total = 3 * 60000, size = 46, stroke = 4, color = "#B45309", track = "#FDE68A", style }) {
  const end = new Date(deadline || 0).getTime();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!end) return undefined;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [end]);
  if (!end) return null;
  const left = Math.max(0, end - now);
  const frac = Math.min(1, left / total);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const secs = Math.ceil(left / 1000);
  const label = secs >= 60 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : `${secs}s`;
  const urgent = left < 30000;
  return (
    <View style={[{ width: size, height: size, alignItems: "center", justifyContent: "center" }, style]} accessibilityLabel={`${label} left to accept`}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={urgent ? "#DC2626" : color} strokeWidth={stroke} fill="none"
          strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - frac)} strokeLinecap="round" rotation={-90} origin={`${size / 2}, ${size / 2}`} />
      </Svg>
      <Text style={[m.ringText, urgent && { color: "#DC2626" }]} keepColor>{left > 0 ? label : "0s"}</Text>
    </View>
  );
}

// ---------------------------------------------------------------- SlideUpIn
export function SlideUpIn({ children, style, delay = 0, distance = 24 }) {
  const still = useReduceMotion();
  const v = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    if (still) { v.setValue(1); return; }
    Animated.timing(v, { toValue: 1, duration: 280, delay, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [still, v, delay]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

// ---------------------------------------------------------------- CheckDraw
export function CheckDraw({ size = 56, color = "#16A34A", style }) {
  const still = useReduceMotion();
  const pop = useRef(new Animated.Value(still ? 1 : 0)).current;
  const LEN = 40; // length of the check stroke in the 52x52 box
  const [dash, setDash] = useState(still ? 0 : LEN);
  useEffect(() => {
    if (still) { pop.setValue(1); setDash(0); return undefined; }
    const draw = new Animated.Value(0);
    const id = draw.addListener(({ value }) => setDash(LEN * (1 - value)));
    Animated.sequence([
      Animated.spring(pop, { toValue: 1, friction: 5, tension: 120, useNativeDriver: native }),
      Animated.timing(draw, { toValue: 1, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: false }),
    ]).start();
    return () => draw.removeListener(id);
  }, [still, pop]);
  return (
    <Animated.View style={[{ width: size, height: size, transform: [{ scale: pop }] }, style]} accessibilityRole="image" accessibilityLabel="Done">
      <Svg width={size} height={size} viewBox="0 0 52 52">
        <Circle cx="26" cy="26" r="25" fill={color} />
        <Path d="M15 27 l7 7 l15 -16" stroke="#FFFFFF" strokeWidth="4.5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${LEN} ${LEN}`} strokeDashoffset={dash} />
      </Svg>
    </Animated.View>
  );
}

// ---------------------------------------------------------------- Shake
export function Shake({ trigger, children, style }) {
  const still = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (still || !trigger) return;
    v.setValue(0);
    Animated.sequence([-1, 1, -0.7, 0.7, -0.3, 0].map((to) => Animated.timing(v, { toValue: to, duration: 70, useNativeDriver: native }))).start();
  }, [trigger, still, v]);
  return (
    <Animated.View style={[style, { transform: [{ rotate: v.interpolate({ inputRange: [-1, 1], outputRange: ["-18deg", "18deg"] }) }] }]}>
      {children}
    </Animated.View>
  );
}

// ---------------------------------------------------------------- Skeleton
export function Skeleton({ rows = 4, style }) {
  const still = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (still) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
      Animated.timing(v, { toValue: 0, duration: 750, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [still, v]);
  const opacity = still ? 0.6 : v.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0.9] });
  return (
    <View style={style} accessibilityLabel="Loading" accessibilityRole="progressbar">
      {[...Array(rows)].map((_, i) => (
        <Animated.View key={i} style={[m.skCard, { opacity }]}>
          <View style={m.skDot} />
          <View style={m.flex}>
            <View style={[m.skLine, { width: "55%" }]} />
            <View style={[m.skLine, { width: "85%" }]} />
            <View style={[m.skLine, { width: "40%", marginBottom: 0 }]} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- TripStepper
const STEPS = [
  ["assigned", "Driver assigned"],
  ["accepted", "On the way"],
  ["arrived", "Arrived"],
  ["in_progress", "On the trip"],
  ["completed", "Completed"],
];
const STEP_OF = { requested: -1, time_proposed: 0, assigned: 0, accepted: 1, arrived: 2, picked_up: 2, in_progress: 3, completed: 4 };
export function TripStepper({ status, t = (x) => x, style }) {
  const still = useReduceMotion();
  const at = STEP_OF[status] ?? -1;
  const fill = useRef(new Animated.Value(still ? Math.max(0, at) : 0)).current;
  useEffect(() => {
    if (still) { fill.setValue(Math.max(0, at)); return; }
    Animated.timing(fill, { toValue: Math.max(0, at), duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [at, still, fill]);
  if (status === "cancelled") return null;
  const last = STEPS.length - 1;
  return (
    <View style={[m.stepper, style]} accessibilityLabel={`${t("Trip progress")}: ${at >= 0 ? t(STEPS[at][1]) : t("Finding your driver")}`}>
      <View style={m.trackWrap}>
        <View style={m.track} />
        <Animated.View style={[m.trackFill, { width: fill.interpolate({ inputRange: [0, last], outputRange: ["0%", "100%"] }) }]} />
        <View style={m.dots}>
          {STEPS.map(([key], i) => <View key={key} style={[m.dot, i <= at && m.dotOn, i === at && m.dotNow]} />)}
        </View>
      </View>
      <View style={m.labels}>
        {STEPS.map(([key, label], i) => (
          <Text key={key} style={[m.stepLabel, i <= at && m.stepLabelOn, i === 0 && { textAlign: "left" }, i === last && { textAlign: "right" }]} numberOfLines={2}>{t(label)}</Text>
        ))}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- useGlide
// Returns a position that moves smoothly (over `ms`) to each new { latitude, longitude }.
export function useGlide(coord, ms = 1500) {
  const still = useReduceMotion();
  const [pos, setPos] = useState(coord);
  const from = useRef(coord);
  useEffect(() => {
    if (!coord) { setPos(null); from.current = null; return undefined; }
    const start = from.current;
    if (still || !start || (start.latitude === coord.latitude && start.longitude === coord.longitude)) {
      from.current = coord; setPos(coord); return undefined;
    }
    let raf;
    const t0 = Date.now();
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / ms);
      const e = 1 - (1 - k) * (1 - k); // ease out
      const p = { latitude: start.latitude + (coord.latitude - start.latitude) * e, longitude: start.longitude + (coord.longitude - start.longitude) * e };
      from.current = p;
      setPos(p);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [coord?.latitude, coord?.longitude, still, ms]);
  return pos;
}

const m = StyleSheet.create({
  flex: { flex: 1 },
  ringText: { fontSize: 11, fontWeight: "900", color: "#B45309" },
  skCard: { flexDirection: "row", gap: 12, backgroundColor: Colors.white, borderRadius: 12, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: "#E9EDEF" },
  skDot: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#E3E8EB" },
  skLine: { height: 10, borderRadius: 5, backgroundColor: "#E3E8EB", marginBottom: 9 },
  stepper: { paddingVertical: 4 },
  trackWrap: { height: 16, justifyContent: "center", marginHorizontal: 6 },
  track: { position: "absolute", left: 0, right: 0, height: 4, borderRadius: 2, backgroundColor: "#E3E8EB" },
  trackFill: { position: "absolute", left: 0, height: 4, borderRadius: 2, backgroundColor: Colors.primary },
  dots: { flexDirection: "row", justifyContent: "space-between" },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: "#E3E8EB", borderWidth: 2, borderColor: Colors.white },
  dotOn: { backgroundColor: Colors.primary },
  dotNow: { width: 16, height: 16, borderRadius: 8, backgroundColor: Colors.accent, borderColor: Colors.primary },
  labels: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  stepLabel: { flex: 1, fontSize: 10.5, color: Colors.textSecondary, textAlign: "center" },
  stepLabelOn: { color: Colors.textPrimary, fontWeight: "700" },
});
