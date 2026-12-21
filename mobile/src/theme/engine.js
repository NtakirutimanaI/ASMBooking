// DIRECT RIDE light / dark appearance.
// Screens keep their normal (light) styles. In dark mode the shared building blocks
// (src/ui/native.js: View, Text, TextInput, icons, lists...) pass every style through
// mapStyle(), which turns light surfaces dark and dark text light while keeping the
// brand colours (teal, amber, MTN yellow, Airtel red, success / danger) as they are.
let mode = "light";
export const getMode = () => mode;
export const isDark = () => mode === "dark";
export const setMode = (m) => {
  mode = m === "dark" ? "dark" : "light";
};

// ---------- colour helpers ----------
const NAMED = { white: "#ffffff", black: "#000000" };
function parse(value) {
  if (typeof value !== "string") return null;
  let v = value.trim().toLowerCase();
  if (NAMED[v]) v = NAMED[v];
  let m = /^#([0-9a-f]{3,8})$/.exec(v);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
    const n = parseInt(h.slice(0, 6), 16);
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a };
  }
  m = /^rgba?\(([^)]+)\)$/.exec(v);
  if (m) {
    const p = m[1].split(",").map((x) => parseFloat(x));
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  return null;
}
function toHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}
function fromHsl(h, s, l, a) {
  const k = (n) => (n + h / 30) % 12;
  const f = (n) => l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const [r, g, b] = [f(0), f(8), f(4)].map((x) => Math.round(x * 255));
  return a < 1 ? `rgba(${r},${g},${b},${+a.toFixed(3)})` : `#${[r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

// Neutral surfaces get DIRECT RIDE's dark teal-grey tint.
const SURFACE_HUE = 200;
const PAGE = { l: 0.075 };
const CARD = { l: 0.125 };

// Surfaces (backgroundColor): light → dark; brand / saturated colours stay.
function darkSurface(c) {
  const { h, s, l } = toHsl(c);
  if (l < 0.6) return null; // already dark or a brand colour
  if (s > 0.55 && l < 0.85) return null; // strong colour (e.g. MTN yellow): keep
  const neutral = s < 0.2;
  // the near-white page backgrounds become the darkest layer, cards a little lighter
  const isPage = neutral && l > 0.955 && l < 0.995;
  const nl = isPage ? PAGE.l : CARD.l + (1 - l) * 0.9;
  return fromHsl(neutral ? SURFACE_HUE : h, neutral ? 0.18 : Math.min(s, 0.45), Math.min(nl, 0.32), c.a);
}
// Text and icons (color): dark → light, same hue.
function lightInk(c) {
  const { h, s, l } = toHsl(c);
  if (l >= 0.5) return null;
  return fromHsl(h, Math.min(s, 0.6), 0.93 - l * 0.45, c.a);
}
// Borders and dividers: light → subtle dark line.
function darkLine(c) {
  const { h, s, l } = toHsl(c);
  if (l < 0.6) return null;
  return fromHsl(s < 0.2 ? SURFACE_HUE : h, s < 0.2 ? 0.15 : Math.min(s, 0.4), 0.2 + (1 - l) * 0.5, c.a);
}

const memo = new Map();
// kind: "bg" | "ink" | "line"
export function themeColor(kind, value) {
  if (mode !== "dark" || typeof value !== "string") return value;
  const key = kind + value;
  if (memo.has(key)) return memo.get(key);
  const c = parse(value);
  let out = value;
  if (c && c.a > 0) {
    const mapped = kind === "bg" ? darkSurface(c) : kind === "ink" ? lightInk(c) : darkLine(c);
    if (mapped) out = mapped;
  }
  memo.set(key, out);
  return out;
}

const KIND = {
  backgroundColor: "bg",
  color: "ink",
  tintColor: "ink",
  textDecorationColor: "ink",
  borderColor: "line",
  borderTopColor: "line",
  borderBottomColor: "line",
  borderLeftColor: "line",
  borderRightColor: "line",
  borderStartColor: "line",
  borderEndColor: "line",
  outlineColor: "line",
};

const styleCache = new WeakMap();
function mapObject(o) {
  if (styleCache.has(o)) return styleCache.get(o);
  let changed = null;
  for (const k in o) {
    const kind = KIND[k];
    if (!kind) continue;
    const v = themeColor(kind, o[k]);
    if (v !== o[k]) { changed = changed || { ...o }; changed[k] = v; }
  }
  const out = changed || o;
  styleCache.set(o, out);
  return out;
}

// Maps a style (object, array, registered number or function) for the current mode.
export function mapStyle(style) {
  if (mode !== "dark" || !style) return style;
  if (typeof style === "function") return (state) => mapStyle(style(state));
  if (Array.isArray(style)) return style.map(mapStyle);
  if (typeof style === "object") return mapObject(style);
  return style;
}

// Navigation colours and the page behind everything.
export const darkPalette = () => ({
  page: fromHsl(SURFACE_HUE, 0.18, PAGE.l, 1),
  card: fromHsl(SURFACE_HUE, 0.18, CARD.l, 1),
  text: "#E6EEF1",
  border: fromHsl(SURFACE_HUE, 0.15, 0.22, 1),
  primary: "#4FB3C8",
});
