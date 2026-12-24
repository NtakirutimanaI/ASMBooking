// What passenger sign-up asks. Always: email, then a code sent to that email, then one
// "Sign up" page with a password. Administrators choose what else that page has
// (Settings & Security in the web console):
//   askName     - first and last name (otherwise taken from the email, editable in the profile),
//   askPhone    - country and phone number,
//   verifyPhone - confirm that phone number with an SMS code after "Finish",
//   askTerms    - accept the terms and privacy policy (otherwise asked at first sign-in).
const mongoose = require("mongoose");
const Setting = require("../models/Setting");
const { state } = require("./fallbackStore");

const KEY = "signup";
const DEFAULTS = Object.freeze({ askName: true, askPhone: true, verifyPhone: false, askTerms: true });
const dbReady = () => mongoose.connection.readyState === 1;

const clean = (v = {}) => ({
  askName: !!v.askName,
  askPhone: !!v.askPhone,
  verifyPhone: !!v.askPhone && !!v.verifyPhone,
  askTerms: !!v.askTerms,
});

async function getSignupSettings() {
  if (!dbReady()) return clean({ ...DEFAULTS, ...(state.settings?.[KEY] || {}) });
  const doc = await Setting.findOne({ key: KEY }).lean();
  return clean({ ...DEFAULTS, ...(doc?.value || {}) });
}

async function saveSignupSettings(input) {
  const value = clean({ ...(await getSignupSettings()), ...(input || {}) });
  if (!dbReady()) { state.settings = { ...(state.settings || {}), [KEY]: value }; return value; }
  await Setting.findOneAndUpdate({ key: KEY }, { value }, { upsert: true, new: true });
  return value;
}

module.exports = { getSignupSettings, saveSignupSettings, DEFAULTS };
