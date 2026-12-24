// Background art for the opening screens: faint map lines (roads and hills) and a city skyline.
// Drawn with SVG so it stays sharp on every screen size and needs no image files.
import React from "react";
import { View, StyleSheet } from "../ui/native";
import Svg, { Path, Circle, Rect } from "react-native-svg";

// Hill contours and roads, drawn on a 400 x 800 grid and stretched to the screen.
const LINES = [
  "M-20 120 C 60 90, 120 160, 200 130 S 330 60, 420 110",
  "M-20 170 C 70 140, 130 210, 210 180 S 340 110, 420 160",
  "M30 260 C 90 220, 170 250, 210 300 S 300 380, 260 440 S 120 470, 80 400 S 0 300, 30 260 Z",
  "M70 290 C 110 265, 160 285, 185 315 S 240 380, 215 415 S 130 430, 105 385 S 50 320, 70 290 Z",
  "M250 520 C 300 480, 380 500, 400 560 S 370 680, 300 670 S 210 600, 250 520 Z",
  "M280 545 C 315 520, 365 535, 375 575 S 350 645, 305 640 S 250 590, 280 545 Z",
  "M-20 620 C 60 600, 110 650, 170 640 S 260 580, 330 610 S 400 650, 420 640",
  "M-20 700 C 80 680, 140 730, 220 715 S 340 670, 420 700",
  "M120 -20 C 140 80, 100 160, 150 240 S 260 360, 230 480 S 150 640, 190 820",
  "M330 -20 C 310 60, 360 120, 340 200 S 280 300, 320 380",
  "M-20 470 C 40 480, 90 520, 120 560 S 160 640, 140 720",
  "M210 40 C 250 60, 300 40, 330 70 S 380 120, 420 100",
];

export function MapLines({ color = "#FFFFFF", opacity = 0.07 }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice">
        {LINES.map((d, i) => (
          <Path key={i} d={d} stroke={color} strokeOpacity={opacity} strokeWidth={i % 3 === 0 ? 2.2 : 1.4} fill="none" />
        ))}
      </Svg>
    </View>
  );
}

// A city skyline: a domed hall, towers and low buildings, filling the full width.
export function Skyline({ color = "#000000", height = 90, style }) {
  return (
    <View style={[{ height, width: "100%" }, style]} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 400 90" preserveAspectRatio="none">
        {/* domed hall */}
        <Path d="M10 90 L10 72 C 10 52, 70 52, 70 72 L70 90 Z" fill={color} />
        <Rect x="36" y="48" width="6" height="8" fill={color} />
        {/* low blocks and towers */}
        <Rect x="72" y="76" width="22" height="14" fill={color} />
        <Rect x="96" y="58" width="18" height="32" fill={color} />
        <Rect x="116" y="40" width="26" height="50" fill={color} />
        <Path d="M120 40 L129 26 L138 40 Z" fill={color} />
        <Rect x="144" y="66" width="20" height="24" fill={color} />
        <Rect x="166" y="52" width="16" height="38" fill={color} />
        <Rect x="184" y="70" width="18" height="20" fill={color} />
        <Path d="M204 90 L204 30 L214 18 L224 30 L224 90 Z" fill={color} />
        <Rect x="212" y="6" width="3" height="14" fill={color} />
        <Rect x="226" y="60" width="24" height="30" fill={color} />
        <Rect x="252" y="46" width="20" height="44" fill={color} />
        <Rect x="274" y="72" width="16" height="18" fill={color} />
        <Rect x="292" y="56" width="30" height="34" fill={color} />
        <Rect x="300" y="48" width="14" height="10" fill={color} />
        <Rect x="324" y="66" width="18" height="24" fill={color} />
        <Rect x="344" y="50" width="22" height="40" fill={color} />
        <Rect x="368" y="62" width="32" height="28" fill={color} />
        <Circle cx="386" cy="60" r="6" fill={color} />
        <Rect x="0" y="86" width="400" height="4" fill={color} />
      </Svg>
    </View>
  );
}

