// DIRECT RIDE translations: English is the source text, French and Kinyarwanda come from
// ./dict.js. Every on-screen string goes through tr(): the shared Text, TextInput and Alert
// (src/ui/native.js) call it, so screens can keep writing plain English.
//
// Dictionary entries may contain placeholders: "Pay {0}" matches "Pay 6,300 RWF" and the
// captured part is kept (or translated itself when it is a known word, e.g. a ride status).
import DICT from "./dict";

export const LANGUAGES = [
  { code: "en", label: "English", short: "EN" },
  { code: "rw", label: "Kinyarwanda", short: "RW" },
  { code: "fr", label: "Français", short: "FR" },
];
export const LANGUAGE_CODES = LANGUAGES.map((l) => l.code);

let current = "en";
export const getLanguage = () => current;
export const setLanguage = (code) => {
  current = LANGUAGE_CODES.includes(code) ? code : "en";
  cache.clear();
};

// ---- compile the dictionaries once ----
const exact = { fr: new Map(), rw: new Map() };
const targets = { fr: new Set(), rw: new Set() }; // already-translated text, never "missing"
const patterns = { fr: [], rw: [] };
const norm = (s) => s.replace(/\s+/g, " ").trim();
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
Object.keys(exact).forEach((lang) => {
  const table = DICT[lang] || {};
  Object.keys(table).forEach((en) => {
    const value = table[en];
    if (!value) return;
    targets[lang].add(norm(value));
    const key = norm(en);
    if (/\{\d+\}/.test(key)) {
      const parts = key.split(/(\{\d+\})/);
      const order = [];
      const source = parts.map((p) => {
        const m = /^\{(\d+)\}$/.exec(p);
        if (m) { order.push(Number(m[1])); return "(.+?)"; }
        return escape(p);
      }).join("");
      // Literal text decides how specific a pattern is: the most specific is tried first.
      const literal = parts.filter((p) => !/^\{\d+\}$/.test(p)).join("").replace(/[^A-Za-zÀ-ÿ]/g, "").length;
      if (literal >= 2) patterns[lang].push({ re: new RegExp(`^${source}$`, "s"), order, value, literal });
    }
    exact[lang].set(key, value);
    // Case-insensitive fallback for labels shown in capitals or lower case.
    if (!exact[lang].has(key.toLowerCase())) exact[lang].set(key.toLowerCase(), value);
  });
  patterns[lang].sort((a, b) => b.literal - a.literal);
});

const cache = new Map();
const missing = new Set();
const hasLetters = (s) => /[A-Za-z]/.test(s);
// Codes, e-mails and initials are data, not interface text.
const looksLikeData = (s) => /^[A-Z0-9-]{2,}$/.test(s) || /^[A-Z]{1,2}$/.test(s) || /\S+@\S+\.\S+/.test(s);

const lookup = (lang, key) => exact[lang].get(key) ?? exact[lang].get(key.toLowerCase()) ?? exact[lang].get(key.replace(/_/g, " ").toLowerCase());

function translateCore(lang, text, depth = 0) {
  const hit = lookup(lang, text);
  if (hit !== undefined) return hit;
  for (const p of patterns[lang]) {
    const m = p.re.exec(text);
    if (!m) continue;
    let out = p.value;
    p.order.forEach((n, i) => {
      const part = m[i + 1];
      // A captured part may itself be a known phrase ("Used 1" inside "{0} · {1}").
      const known = hasLetters(part) ? (depth < 2 ? translateCore(lang, part.trim(), depth + 1) : lookup(lang, part.trim())) : undefined;
      out = out.split(`{${n}}`).join(known !== undefined ? known : part);
    });
    return out;
  }
  return undefined;
}

// Translates one string; anything unknown (names, addresses, numbers) is returned unchanged.
let quiet = false;
export function tr(text) {
  if (typeof text !== "string" || current === "en" || !hasLetters(text)) return text;
  // Multi-line messages (alerts) are translated line by line to keep their layout.
  if (text.includes("\n")) return text.split("\n").map(tr).join("\n");
  const key = current + "\u0000" + text;
  if (cache.has(key)) return cache.get(key);
  const lead = text.match(/^\s*/)[0];
  const tail = text.match(/\s*$/)[0];
  const core = norm(text);
  const done = translateCore(current, core);
  const result = done === undefined ? text : lead + done + tail;
  if (done === undefined && !quiet && !targets[current].has(core) && !looksLikeData(core)) missing.add(core);
  if (cache.size > 6000) cache.clear();
  cache.set(key, result);
  return result;
}

// Text children: a run of plain strings and numbers ("Pay ", 6300, " RWF") is translated as
// one sentence; otherwise each string piece is translated on its own.
export function trChildren(children) {
  if (current === "en" || children == null) return children;
  if (typeof children === "string") return tr(children);
  if (!Array.isArray(children)) return children;
  if (children.every((c) => typeof c === "string" || typeof c === "number")) {
    const joined = children.join("");
    // Whole sentence first ("Pay {0}"); if unknown, each text piece on its own, which
    // also covers pieces already translated with t() next to literal English.
    quiet = true;
    const done = tr(joined);
    quiet = false;
    if (done !== joined) return done;
    return children.map((c) => (typeof c === "string" ? tr(c) : c));
  }
  return children.map((c) => (typeof c === "string" ? tr(c) : c));
}

// For tests and development: strings shown on screen that have no translation yet.
export const missingTranslations = () => [...missing].filter(hasLetters);
export const clearMissing = () => missing.clear();
if (typeof window !== "undefined") window.__drMissing = missingTranslations;
