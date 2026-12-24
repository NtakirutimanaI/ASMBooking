// Light / dark mode of the admin console. The choice is kept in this browser;
// with no choice yet it follows the computer's setting.
const KEY = "dr_console_theme";

export const savedTheme = () => {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "dark" || v === "light") return v;
  } catch { /* storage blocked */ }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
};

export const applyTheme = (theme) => {
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
  try { localStorage.setItem(KEY, theme); } catch { /* kept for this visit */ }
};
