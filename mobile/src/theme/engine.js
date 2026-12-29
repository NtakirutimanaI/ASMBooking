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

// Driver accounts use only the passenger yellow (fills, buttons, icons), orange (warnings, "in
// review") and black (text); green and red stay for status. Set from RootNavigator by the
// signed-in role; it works in light and dark mode (the dark mapping runs after it).
let palette = "default";
export const isDriverPalette = () => palette === "driver";
export const setPalette = (p) => { palette = p === "driver" ? "driver" : "default"; };
const DRIVER = { yellow: "#EBBD3D", tint: "#FBF1D6", tintLine: "#F1DFA6", black: "#111111", orange: "#C2410C" };
const restyled = (hex, a) => (a < 1 ? fromHsl(...Object.values(toHsl(parse(hex))), a) : hex);
// A fill the driver palette treats as yellow (text and icons on it become black).
export function isYellowFill(value) {
  const c = parse(value);
  if (!c || c.a < 0.5) return false;
  const { h, s, l } = toHsl(c);
  return h >= 36 && h <= 58 && s > 0.4 && l > 0.45 && l < 0.97;
}
function driverColor(kind, c, onYellow) {
  const { h, s, l } = toHsl(c);
  const teal = h >= 165 && h <= 215 && s > 0.25;
  const cool = h > 215 && h <= 300 && s > 0.3; // blue, indigo, purple
  const gold = h >= 36 && h <= 56 && s > 0.4 && l < 0.52; // the darker gold
  const neutral = s < 0.2 || (l < 0.3 && !(h >= 0 && h < 30 && s > 0.5)); // greys and near-black slates
  const light = l > 0.9;
  if (kind === "bg") {
    if ((teal || cool) && l < 0.75 && l > 0.15) return restyled(DRIVER.yellow, c.a); // not near-black panels
    if ((teal || cool) && l < 0.995) return restyled(DRIVER.tint, c.a);
    if (gold) return restyled(DRIVER.yellow, c.a);
    return null;
  }
  if (kind === "line") {
    if (((teal || cool) && l < 0.8) || gold) return restyled(DRIVER.yellow, c.a);
    if (teal || cool) return restyled(DRIVER.tintLine, c.a);
    return null;
  }
  // Yellow text or icons on a yellow fill (e.g. the account name on a header band) would vanish.
  const yellowish = h >= 36 && h <= 60 && s > 0.4 && l >= 0.45;
  if ((kind === "ink" || kind === "icon") && onYellow && yellowish) return DRIVER.black;
  if (kind === "ink") {
    if (light) return onYellow && (neutral || teal || cool) ? DRIVER.black : null;
    if (teal || cool) return restyled(DRIVER.black, c.a);
    if (gold) return restyled(DRIVER.orange, c.a);
    if (neutral && l < 0.75) return restyled(DRIVER.black, c.a);
    return null;
  }
  if (kind === "icon") {
    if (onYellow && (light || teal || cool || gold || neutral)) return DRIVER.black;
    if (teal || cool || gold) return restyled(DRIVER.yellow, c.a);
    if (neutral && l < 0.75) return restyled(DRIVER.black, c.a);
    return null;
  }
  return null;
}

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
// kind: "bg" | "ink" (text) | "icon" | "line". keep: no dark-mode change (`keepColor`).
// onYellow: the colour sits on a yellow fill (driver palette: text and icons there go black).
// keep === "always": no change at all (an exact colour from a design, e.g. grey "Skip").
export function themeColor(kind, value, keep = false, onYellow = false) {
  if (typeof value !== "string" || keep === "always") return value;
  const dark = mode === "dark" && !keep;
  const driver = palette === "driver";
  if (!dark && !driver) return value;
  const key = `${dark ? 1 : 0}${driver ? 1 : 0}${onYellow ? 1 : 0}${kind}${value}`;
  if (memo.has(key)) return memo.get(key);
  let out = value;
  const c = parse(value);
  if (c && c.a > 0) {
    if (driver) { const d = driverColor(kind, c, onYellow); if (d) out = d; }
    if (dark) {
      const c2 = parse(out);
      const k = kind === "icon" ? "ink" : kind;
      const mapped = c2 && (k === "bg" ? darkSurface(c2) : k === "ink" ? lightInk(c2) : darkLine(c2));
      if (mapped) out = mapped;
    }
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

const styleCaches = new Map(); // one cache per (mode, palette, keep, onYellow)
function mapObject(o, keep, onYellow) {
  const ck = `${mode}${palette}${keep ? 1 : 0}${onYellow ? 1 : 0}`;
  let cache = styleCaches.get(ck);
  if (!cache) { cache = new WeakMap(); styleCaches.set(ck, cache); }
  if (cache.has(o)) return cache.get(o);
  let changed = null;
  for (const k in o) {
    const kind = KIND[k];
    if (!kind) continue;
    const v = themeColor(kind, o[k], keep, onYellow);
    if (v !== o[k]) { changed = changed || { ...o }; changed[k] = v; }
  }
  const out = changed || o;
  cache.set(o, out);
  return out;
}

// Maps a style (object, array, registered number or function) for the current mode and palette.
// keep: `keepColor` (no dark-mode change; the driver palette still applies).
export function mapStyle(style, keep = false, onYellow = false) {
  if (!style || keep === "always") return style;
  if ((mode !== "dark" || keep) && palette !== "driver") return style;
  if (typeof style === "function") return (state) => mapStyle(style(state), keep, onYellow);
  if (Array.isArray(style)) return style.map((x) => mapStyle(x, keep, onYellow));
  if (typeof style === "object") return mapObject(style, keep, onYellow);
  return style;
}
export const paletteActive = () => mode === "dark" || palette === "driver";

// Navigation colours and the page behind everything.
export const darkPalette = () => ({
  page: fromHsl(SURFACE_HUE, 0.18, PAGE.l, 1),
  card: fromHsl(SURFACE_HUE, 0.18, CARD.l, 1),
  text: "#E6EEF1",
  border: fromHsl(SURFACE_HUE, 0.15, 0.22, 1),
  primary: "#4FB3C8",
});
