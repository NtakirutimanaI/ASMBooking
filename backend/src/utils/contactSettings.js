// How passengers reach DIRECT RIDE ("Reach us" in the app's Settings). Administrators set it
// in the web console (Settings & Security). Each item is optional; an empty one is hidden.
const mongoose = require("mongoose");
const Setting = require("../models/Setting");
const { state } = require("./fallbackStore");

const KEY = "contact";
// DIRECT RIDE support line, shown until an administrator changes it (an empty value hides it).
const DEFAULTS = Object.freeze({ website: "", email: "", phone: "+250796290938" });
const dbReady = () => mongoose.connection.readyState === 1;

const problem = (v) => {
  if (v.website && !/^https?:\/\/[^\s/$.?#][^\s]*$/i.test(v.website)) return "The website must start with http:// or https://";
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return "Enter a valid contact email.";
  if (v.phone && !/^\+?[0-9]{3,15}$/.test(v.phone)) return "Enter a valid contact phone number, e.g. +250788000000.";
  return "";
};
const clean = (v = {}) => ({
  website: String(v.website || "").trim().slice(0, 200),
  email: String(v.email || "").trim().toLowerCase().slice(0, 120),
  phone: String(v.phone || "").replace(/[\s()-]/g, "").slice(0, 16),
});

async function getContactSettings() {
  if (!dbReady()) return clean({ ...DEFAULTS, ...(state.settings?.[KEY] || {}) });
  const doc = await Setting.findOne({ key: KEY }).lean();
  return clean({ ...DEFAULTS, ...(doc?.value || {}) });
}

// Throws an Error with status 400 when a value is not valid.
async function saveContactSettings(input) {
  const value = clean({ ...(await getContactSettings()), ...(input || {}) });
  const bad = problem(value);
  if (bad) { const e = new Error(bad); e.statusCode = 400; throw e; }
  if (!dbReady()) { state.settings = { ...(state.settings || {}), [KEY]: value }; return value; }
  await Setting.findOneAndUpdate({ key: KEY }, { value }, { upsert: true, new: true });
  return value;
}

module.exports = { getContactSettings, saveContactSettings, DEFAULTS };
