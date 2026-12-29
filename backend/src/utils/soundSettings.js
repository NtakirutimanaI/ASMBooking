// Notification sounds, chosen by administrators (Settings in the admin app): one tone for each
// kind of account. The apps read them from /api/auth/config and play the chosen tone when a
// notification or a chat message arrives. Saving tells every open app straight away.
const mongoose = require("mongoose");
const Setting = require("../models/Setting");
const { state } = require("./fallbackStore");

const KEY = "sounds";
// The tones shipped with the app (mobile/assets/sounds); "off" plays nothing.
const TONES = ["classic", "chime", "bell", "dingdong", "pulse", "off"];
const ROLES = ["passenger", "driver", "admin"];
const DEFAULTS = Object.freeze({ passenger: "classic", driver: "classic", admin: "classic" });
const dbReady = () => mongoose.connection.readyState === 1;

const clean = (v = {}) => Object.fromEntries(ROLES.map((r) => [r, TONES.includes(v[r]) ? v[r] : DEFAULTS[r]]));

async function getSoundSettings() {
  if (!dbReady()) return clean({ ...DEFAULTS, ...(state.settings?.[KEY] || {}) });
  const doc = await Setting.findOne({ key: KEY }).lean();
  return clean({ ...DEFAULTS, ...(doc?.value || {}) });
}

// Throws an Error with status 400 for an unknown tone or account type.
async function saveSoundSettings(input = {}) {
  for (const [k, v] of Object.entries(input || {})) {
    if (!ROLES.includes(k)) { const e = new Error(`Unknown account type: ${k}`); e.statusCode = 400; throw e; }
    if (!TONES.includes(v)) { const e = new Error(`Unknown tone: ${v}. Choose one of ${TONES.join(", ")}.`); e.statusCode = 400; throw e; }
  }
  const value = clean({ ...(await getSoundSettings()), ...(input || {}) });
  if (!dbReady()) state.settings = { ...(state.settings || {}), [KEY]: value };
  else await Setting.findOneAndUpdate({ key: KEY }, { value }, { upsert: true, new: true });
  try { require("../sockets").getIO().emit("settings:sounds", value); } catch { /* no live apps (tests) */ }
  return value;
}

module.exports = { getSoundSettings, saveSoundSettings, TONES, ROLES, DEFAULTS };
