// Small chart kit for the admin app: donut (pie), columns (bar), lines (trend), horizontal bars and rings.
// Rules: thin marks, rounded data ends on a zero baseline, recessive grid, a 2px surface gap between
// fills, legends with values (colour never carries meaning alone), and tap-to-read on every mark.
// Multi-series colours are the validated categorical palette, in fixed order; one series uses brand teal.
import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "../../ui/native";
import Svg, { Path, Rect, Line, Circle, G } from "react-native-svg";
import { isDark, darkPalette } from "../../theme/engine";

const LIGHT = { series: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17"], surface: "#FFFFFF", grid: "#E6EAEC", ink: "#1F2A30", muted: "#6B777D", teal: "#00566C", track: "#E6EEF1" };
const DARK = { series: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23"], grid: "#2A3439", ink: "#E6EEF1", muted: "#9AA8AE", teal: "#4FB3C8", track: "#2A3439" };
// Status colours (good / in progress / warning / critical) are reserved for states and always labelled.
export const STATUS_COLORS = { good: "#0aac23", info: "#257de0", warning: "#fbb315", critical: "#dc3c3d" };

export const chartTheme = () => (isDark() ? { ...DARK, surface: darkPalette().card } : LIGHT);
export const seriesColor = (i) => chartTheme().series[i % 6];
export const shortNumber = (n) => {
  const v = Number(n || 0);
  if (Math.abs(v) >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M`;
  if (Math.abs(v) >= 1e4) return `${Math.round(v / 1e3)}k`;
  return v.toLocaleString();
};
const pct = (v, total) => (total ? `${Math.round((v / total) * 100)}%` : "0%");

// A card with a title, an optional readout line (what the tapped mark says) and the chart.
export function ChartCard({ title, sub, readout, children, style }) {
  return (
    <View style={[st.card, style]}>
      <View style={st.head}>
        <Text style={st.title} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={st.sub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {readout ? <Text style={st.readout} numberOfLines={2}>{readout}</Text> : null}
      {children}
    </View>
  );
}

const useWidth = () => {
  const [w, setW] = useState(0);
  return [w, (e) => setW(Math.round(e.nativeEvent.layout.width))];
};

// Bar with rounded top corners only, anchored to the baseline.
const bar = (x, y, w, h, r = 4) => {
  if (h <= 0) return "";
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h} L${x},${y + rr} Q${x},${y} ${x + rr},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} L${x + w},${y + h} Z`;
};

// ---------- donut (pie) ----------
// data: [{ label, value, color }]. Tap a slice or a legend row to read it.
export function Donut({ data, format = (v) => v.toLocaleString(), centerLabel = "Total", size = 140 }) {
  const t = chartTheme();
  const [on, setOn] = useState(-1);
  const total = data.reduce((n, d) => n + d.value, 0);
  const r = size / 2, stroke = 22, inner = r - stroke;
  let angle = -Math.PI / 2;
  const arcs = total ? data.map((d, i) => {
    const sweep = (d.value / total) * Math.PI * 2;
    const a0 = angle, a1 = angle + sweep; angle = a1;
    if (!d.value) return null;
    if (sweep >= Math.PI * 2 - 0.0001) return <Circle key={i} cx={r} cy={r} r={r - stroke / 2} stroke={d.color} strokeWidth={stroke} fill="none" onPress={() => setOn(i)} />;
    const p = (rad, a) => `${r + rad * Math.cos(a)},${r + rad * Math.sin(a)}`;
    const big = sweep > Math.PI ? 1 : 0;
    const dPath = `M${p(r, a0)} A${r},${r} 0 ${big} 1 ${p(r, a1)} L${p(inner, a1)} A${inner},${inner} 0 ${big} 0 ${p(inner, a0)} Z`;
    return <Path key={i} d={dPath} fill={d.color} stroke={t.surface} strokeWidth={2} opacity={on < 0 || on === i ? 1 : 0.35} onPress={() => setOn(on === i ? -1 : i)} />;
  }) : null;
  const sel = data[on];
  return (
    <View style={st.donutRow}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size}>
          {total ? arcs : <Circle cx={r} cy={r} r={r - stroke / 2} stroke={t.track} strokeWidth={stroke} fill="none" />}
        </Svg>
        <View style={[StyleSheet.absoluteFill, st.center]} pointerEvents="none">
          <Text style={st.centerValue} numberOfLines={1} adjustsFontSizeToFit>{sel ? format(sel.value) : format(total)}</Text>
          <Text style={st.centerLabel} numberOfLines={1}>{sel ? pct(sel.value, total) : centerLabel}</Text>
        </View>
      </View>
      <View style={st.legend}>
        {data.map((d, i) => (
          <TouchableOpacity key={d.label} onPress={() => setOn(on === i ? -1 : i)} style={[st.legendRow, on === i && st.legendOn]} accessibilityRole="button" accessibilityLabel={`${d.label} ${format(d.value)} ${pct(d.value, total)}`}>
            <View style={[st.swatch, { backgroundColor: d.color }]} />
            <Text style={st.legendLabel} numberOfLines={1}>{d.label}</Text>
            <Text style={st.legendValue} numberOfLines={1}>{format(d.value)}</Text>
            <Text style={st.legendPct}>{pct(d.value, total)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

// ---------- columns (bar chart) ----------
// data: [{ label, value, detail? }]. One series in brand teal; tap a column to read it.
export function Columns({ data, format = shortNumber, height = 150, labelEvery, onSelect, selected }) {
  const t = chartTheme();
  const [w, onLayout] = useWidth();
  const [own, setOwn] = useState(-1);
  const on = selected ?? own;
  const pick = (i) => { const n = on === i ? -1 : i; setOwn(n); onSelect?.(n); };
  const max = Math.max(...data.map((d) => d.value), 0) || 1;
  const left = 34, bottom = 18, top = 6, plotH = height - bottom - top, plotW = Math.max(w - left, 1);
  const slot = plotW / Math.max(data.length, 1);
  const bw = Math.max(Math.min(slot - 2, 26), 2);
  const every = labelEvery || Math.ceil(data.length / 7);
  return (
    <View onLayout={onLayout} style={{ height }}>
      {w ? (
        <Svg width={w} height={height}>
          {[0, 0.5, 1].map((f) => {
            const y = top + plotH * (1 - f);
            return <G key={f}><Line x1={left} x2={w} y1={y} y2={y} stroke={t.grid} strokeWidth={1} /></G>;
          })}
          {data.map((d, i) => {
            const h = (d.value / max) * plotH;
            const x = left + i * slot + (slot - bw) / 2;
            return (
              <G key={i}>
                <Path d={bar(x, top + plotH - h, bw, h)} fill={t.teal} opacity={on < 0 || on === i ? 1 : 0.35} />
                <Rect x={left + i * slot} y={top} width={slot} height={plotH + bottom} fill="transparent" onPress={() => pick(i)} />
              </G>
            );
          })}
          <Line x1={left} x2={w} y1={top + plotH} y2={top + plotH} stroke={t.muted} strokeWidth={1} />
        </Svg>
      ) : null}
      {w ? <>
        <Text style={[st.axis, { top: top - 6, left: 0, width: left - 4 }]} numberOfLines={1}>{format(max)}</Text>
        <Text style={[st.axis, { top: top + plotH / 2 - 6, left: 0, width: left - 4 }]} numberOfLines={1}>{format(max / 2)}</Text>
        <Text style={[st.axis, { top: top + plotH - 6, left: 0, width: left - 4 }]}>0</Text>
        {data.map((d, i) => (i % every === 0 || i === on ? (
          <Text key={i} style={[st.xLabel, { left: left + i * slot + slot / 2 - 20, top: top + plotH + 3 }, i === on && st.xOn]} numberOfLines={1}>{d.label}</Text>
        ) : null))}
      </> : null}
    </View>
  );
}

// ---------- lines (trend) ----------
// labels: x labels; series: [{ name, values, color }]. Tap anywhere to place the crosshair.
export function Lines({ labels, series, height = 160, format = shortNumber, onSelect }) {
  const t = chartTheme();
  const [w, onLayout] = useWidth();
  const [on, setOn] = useState(-1);
  const n = labels.length;
  const max = Math.max(...series.flatMap((s) => s.values), 0) || 1;
  const left = 30, right = 6, bottom = 18, top = 8, plotH = height - top - bottom, plotW = Math.max(w - left - right, 1);
  const x = (i) => left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v) => top + plotH - (v / max) * plotH;
  const every = Math.ceil(n / 6);
  const pick = (i) => { const k = on === i ? -1 : i; setOn(k); onSelect?.(k); };
  return (
    <View>
      <View onLayout={onLayout} style={{ height }}>
        {w ? (
          <Svg width={w} height={height}>
            {[0, 0.5, 1].map((f) => <Line key={f} x1={left} x2={w - right} y1={top + plotH * (1 - f)} y2={top + plotH * (1 - f)} stroke={t.grid} strokeWidth={1} />)}
            {on >= 0 ? <Line x1={x(on)} x2={x(on)} y1={top} y2={top + plotH} stroke={t.muted} strokeWidth={1} strokeDasharray="3,3" /> : null}
            {series.map((s) => (
              <Path key={s.name} d={s.values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ")} stroke={s.color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {on >= 0 ? series.map((s) => <Circle key={s.name} cx={x(on)} cy={y(s.values[on])} r={4} fill={s.color} stroke={t.surface} strokeWidth={2} />) : null}
            {labels.map((_, i) => (
              <Rect key={i} x={x(i) - plotW / Math.max(n - 1, 1) / 2} y={0} width={plotW / Math.max(n - 1, 1)} height={height} fill="transparent" onPress={() => pick(i)} />
            ))}
          </Svg>
        ) : null}
        {w ? <>
          <Text style={[st.axis, { top: top - 6, left: 0, width: left - 4 }]} numberOfLines={1}>{format(max)}</Text>
          <Text style={[st.axis, { top: top + plotH - 6, left: 0, width: left - 4 }]}>0</Text>
          {labels.map((l, i) => (i % every === 0 || i === n - 1 || i === on ? (
            <Text key={i} style={[st.xLabel, { left: x(i) - 20, top: top + plotH + 3 }, i === on && st.xOn]} numberOfLines={1}>{l}</Text>
          ) : null))}
        </> : null}
      </View>
      <View style={st.keyRow}>
        {series.map((s) => (
          <View key={s.name} style={st.key}>
            <View style={[st.keyLine, { backgroundColor: s.color }]} />
            <Text style={st.keyText}>{s.name}{on >= 0 ? `: ${format(s.values[on])}` : ""}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// ---------- horizontal bars (rankings) ----------
// data: [{ label, value, note? }]; values are written at the end of each bar.
export function HBars({ data, format = shortNumber, color, empty = "No data yet." }) {
  const t = chartTheme();
  const max = Math.max(...data.map((d) => d.value), 0) || 1;
  if (!data.length) return <Text style={st.empty}>{empty}</Text>;
  return (
    <View style={{ gap: 9 }}>
      {data.map((d) => (
        <View key={d.label}>
          <View style={st.hHead}>
            <Text style={st.hLabel} numberOfLines={1}>{d.label}</Text>
            <Text style={st.hValue} numberOfLines={1}>{format(d.value)}{d.note ? `  ·  ${d.note}` : ""}</Text>
          </View>
          <View style={[st.hTrack, { backgroundColor: t.track }]}>
            <View style={[st.hFill, { width: `${Math.max((d.value / max) * 100, d.value ? 2 : 0)}%`, backgroundColor: color || t.teal }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

// ---------- ring (one rate) ----------
export function Ring({ value, label, detail, color, size = 74 }) {
  const t = chartTheme();
  const v = Math.max(0, Math.min(1, Number(value) || 0));
  const r = (size - 10) / 2, c = 2 * Math.PI * r;
  return (
    <View style={st.ring}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.track} strokeWidth={8} fill="none" />
          {v > 0 ? <Circle cx={size / 2} cy={size / 2} r={r} stroke={color || t.teal} strokeWidth={8} fill="none" strokeDasharray={`${c * v},${c}`} strokeLinecap="round" transform={`rotate(-90 ${size / 2} ${size / 2})`} /> : null}
        </Svg>
        <View style={[StyleSheet.absoluteFill, st.center]} pointerEvents="none">
          <Text style={st.ringValue}>{Math.round(v * 100)}%</Text>
        </View>
      </View>
      <Text style={st.ringLabel} numberOfLines={2}>{label}</Text>
      {detail ? <Text style={st.ringDetail} numberOfLines={1}>{detail}</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: 10, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: "#E6EAEC" },
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8, marginBottom: 8 },
  title: { flex: 1, fontSize: 14.5, fontWeight: "800", color: "#1F2A30" },
  sub: { fontSize: 11.5, color: "#6B777D" },
  readout: { fontSize: 12.5, fontWeight: "700", color: "#00566C", marginBottom: 6 },
  donutRow: { flexDirection: "row", alignItems: "center", gap: 14, flexWrap: "wrap" },
  center: { alignItems: "center", justifyContent: "center", paddingHorizontal: 26 },
  centerValue: { fontSize: 17, fontWeight: "900", color: "#1F2A30" },
  centerLabel: { fontSize: 11, color: "#6B777D", marginTop: 1 },
  legend: { flex: 1, minWidth: 150, gap: 2 },
  legendRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5, paddingHorizontal: 6, borderRadius: 6 },
  legendOn: { backgroundColor: "#E0F0F4" },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  legendLabel: { flex: 1, fontSize: 12.5, color: "#1F2A30" },
  legendValue: { fontSize: 12.5, fontWeight: "800", color: "#1F2A30" },
  legendPct: { width: 36, textAlign: "right", fontSize: 11.5, color: "#6B777D" },
  axis: { position: "absolute", fontSize: 9.5, color: "#6B777D", textAlign: "right" },
  xLabel: { position: "absolute", width: 40, fontSize: 9.5, color: "#6B777D", textAlign: "center" },
  xOn: { color: "#00566C", fontWeight: "800" },
  keyRow: { flexDirection: "row", flexWrap: "wrap", gap: 14, marginTop: 8 },
  key: { flexDirection: "row", alignItems: "center", gap: 6 },
  keyLine: { width: 14, height: 3, borderRadius: 2 },
  keyText: { fontSize: 12, color: "#1F2A30" },
  hHead: { flexDirection: "row", justifyContent: "space-between", gap: 8, marginBottom: 4 },
  hLabel: { flex: 1, fontSize: 12.5, color: "#1F2A30" },
  hValue: { fontSize: 12.5, fontWeight: "800", color: "#1F2A30" },
  hTrack: { height: 8, borderRadius: 4, overflow: "hidden" },
  hFill: { height: 8, borderRadius: 4 },
  ring: { alignItems: "center", width: "25%", minWidth: 78, paddingVertical: 4 },
  ringValue: { fontSize: 14, fontWeight: "900", color: "#1F2A30" },
  ringLabel: { fontSize: 11.5, fontWeight: "700", color: "#1F2A30", textAlign: "center", marginTop: 5 },
  ringDetail: { fontSize: 10.5, color: "#6B777D", textAlign: "center", marginTop: 1 },
  empty: { fontSize: 13, color: "#6B777D", paddingVertical: 8 },
});
