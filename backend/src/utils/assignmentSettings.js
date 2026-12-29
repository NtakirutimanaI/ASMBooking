// How new bookings get a driver, chosen by administrators in Settings:
//   auto   - the system picks a driver (free online driver, the passenger's favourite, or one
//            finishing a trip nearby), retries waiting bookings and passes on unanswered ones;
//   manual - the system never picks a driver: every booking waits for an administrator to assign one.
const mongoose = require("mongoose");
const Setting = require("../models/Setting");
const { state } = require("./fallbackStore");

const KEY = "assignment";
const MODES = ["auto", "manual"];
const DEFAULTS = Object.freeze({ mode: "auto" });
const dbReady = () => mongoose.connection.readyState === 1;

const clean = (v = {}) => ({ mode: MODES.includes(v.mode) ? v.mode : DEFAULTS.mode });

async function getAssignmentSettings() {
  if (!dbReady()) return clean({ ...DEFAULTS, ...(state.settings?.[KEY] || {}) });
  const doc = await Setting.findOne({ key: KEY }).lean();
  return clean({ ...DEFAULTS, ...(doc?.value || {}) });
}

const isAutoAssignOn = async () => (await getAssignmentSettings()).mode === "auto";

// Throws an Error with status 400 for an unknown mode.
async function saveAssignmentSettings(input = {}) {
  if (!MODES.includes(input?.mode)) { const e = new Error(`Choose how drivers are assigned: ${MODES.join(" or ")}.`); e.statusCode = 400; throw e; }
  const value = clean(input);
  if (!dbReady()) state.settings = { ...(state.settings || {}), [KEY]: value };
  else await Setting.findOneAndUpdate({ key: KEY }, { value }, { upsert: true, new: true });
  try { require("../sockets").getIO().emit("settings:assignment", value); } catch { /* no live apps (tests) */ }
  return value;
}

module.exports = { getAssignmentSettings, saveAssignmentSettings, isAutoAssignOn, MODES, DEFAULTS };
