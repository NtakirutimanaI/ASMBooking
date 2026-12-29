// The notification sound: a short tone played when a notification (or a chat message) arrives
// while the app is open. Administrators choose the tone for each kind of account (passengers,
// drivers, administrators) in Settings; the apps get it from the server (/auth/config, and live
// through the "settings:sounds" socket event). Uses the phone's media volume and stays quiet in
// silent mode.
import { createAudioPlayer, setAudioModeAsync } from "expo-audio";

// The tones shipped with the app; "off" plays nothing. Keep in step with backend/src/utils/soundSettings.js.
export const TONES = [
  { key: "classic", label: "Classic", file: require("../../assets/sounds/notify.wav") },
  { key: "chime", label: "Chime", file: require("../../assets/sounds/chime.wav") },
  { key: "bell", label: "Bell", file: require("../../assets/sounds/bell.wav") },
  { key: "dingdong", label: "Ding-dong", file: require("../../assets/sounds/dingdong.wav") },
  { key: "pulse", label: "Pulse", file: require("../../assets/sounds/pulse.wav") },
  { key: "off", label: "Off (silent)", file: null },
];
const byKey = Object.fromEntries(TONES.map((t) => [t.key, t]));

let settings = { passenger: "classic", driver: "classic", admin: "classic" };
let role = "passenger";
const players = {}; // one player per tone, made on first use
let modeSet = false;
let lastAt = 0;

// From the server: { passenger, driver, admin } tone keys.
export function setSoundSettings(v) {
  if (v && typeof v === "object") settings = { ...settings, ...v };
}
// The signed-in account's kind: decides which tone plays.
export function setSoundRole(r) {
  if (r) role = r;
}
export const currentTone = () => settings[role] || "classic";

function play(key) {
  const tone = byKey[key] || byKey.classic;
  if (!tone.file) return; // "off"
  try {
    if (!modeSet) { modeSet = true; setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers" }).catch(() => {}); }
    if (!players[tone.key]) players[tone.key] = createAudioPlayer(tone.file);
    const p = players[tone.key];
    p.seekTo(0).catch(() => {}).finally(() => { try { p.play(); } catch { /* no sound */ } });
  } catch {
    // Sound is a nice-to-have: never break the app over it.
  }
}

export function playNotificationSound() {
  const now = Date.now();
  if (now - lastAt < 1200) return; // several notifications at once: one tone
  lastAt = now;
  play(currentTone());
}

// Settings: let the administrator hear a tone before saving it.
export function previewTone(key) {
  play(key);
}
