// Animations in the web console: on or off (Settings > Display & animations), kept in this browser.
// When on, <html> has the class "dr-motion" and every animation in index.css runs; when off,
// nothing moves. The first time, it follows the computer's "reduce motion" setting.
const KEY = "dr_admin_motion";

export function savedMotion() {
  const v = localStorage.getItem(KEY);
  if (v === "on") return true;
  if (v === "off") return false;
  return !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

export function applyMotion(on) {
  document.documentElement.classList.toggle("dr-motion", !!on);
}

export function setMotion(on) {
  localStorage.setItem(KEY, on ? "on" : "off");
  applyMotion(on);
  window.dispatchEvent(new CustomEvent("dr-motion", { detail: !!on }));
}

export const motionOn = () => document.documentElement.classList.contains("dr-motion");
