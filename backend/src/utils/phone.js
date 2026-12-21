// Phone numbers are stored in international format (+250788123456).
// Rwandan local numbers (07xxxxxxxx / 7xxxxxxxx) are converted automatically.
const DEFAULT_COUNTRY_CODE = (process.env.DEFAULT_COUNTRY_CODE || "250").replace(/\D/g, "");

const normalizePhone = (input) => {
  if (input === undefined || input === null) return null;
  let digits = String(input).trim().replace(/[\s\-().]/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = `+${digits.slice(2)}`;
  if (digits.startsWith("+")) {
    const rest = digits.slice(1);
    return /^\d{8,15}$/.test(rest) ? `+${rest}` : null;
  }
  if (!/^\d+$/.test(digits)) return null;
  if (digits.startsWith(DEFAULT_COUNTRY_CODE) && digits.length >= DEFAULT_COUNTRY_CODE.length + 8) return `+${digits}`;
  if (digits.startsWith("0")) digits = digits.slice(1);
  const full = `${DEFAULT_COUNTRY_CODE}${digits}`;
  return /^\d{10,15}$/.test(full) ? `+${full}` : null;
};

// For messages and logs: +250 7** *** 456
const maskPhone = (phone) => {
  const p = String(phone || "");
  if (p.length < 6) return "***";
  return `${p.slice(0, 5)}${"*".repeat(Math.max(0, p.length - 8))}${p.slice(-3)}`;
};

const looksLikeEmail = (v) => /@/.test(String(v || ""));

module.exports = { normalizePhone, maskPhone, looksLikeEmail };
