// Notification tones, the same as the mobile app (public/sounds, copied from mobile/assets/sounds).
// Administrators choose one tone per kind of account in Settings; the web console plays the
// administrators' tone. Browsers play sounds only after the page has been clicked once.
export const TONES = [
  { key: "classic", label: "Classic", file: "/sounds/notify.wav" },
  { key: "chime", label: "Chime", file: "/sounds/chime.wav" },
  { key: "bell", label: "Bell", file: "/sounds/bell.wav" },
  { key: "dingdong", label: "Ding-dong", file: "/sounds/dingdong.wav" },
  { key: "pulse", label: "Pulse", file: "/sounds/pulse.wav" },
  { key: "off", label: "Off (silent)", file: null },
];
const byKey = Object.fromEntries(TONES.map((t) => [t.key, t]));

let current = "classic";
let lastAt = 0;
const players = {};

const play = (key) => {
  const tone = byKey[key];
  if (!tone?.file) return;
  try {
    players[key] = players[key] || new Audio(tone.file);
    players[key].currentTime = 0;
    players[key].play().catch(() => {});
  } catch { /* no sound */ }
};

// The tone for this console (the administrators' choice).
export const setAdminTone = (key) => { if (byKey[key]) current = key; };
export const currentTone = () => current;

// A notification or a message arrived (at most once every 1.2 s).
export const playNotificationSound = () => {
  const now = Date.now();
  if (now - lastAt < 1200) return;
  lastAt = now;
  play(current);
};

// Settings: tap a tone to hear it.
export const previewTone = (key) => play(key);
