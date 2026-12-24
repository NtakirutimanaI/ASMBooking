// Countries for sign-up: ISO code, name and international dialling code. Rwanda first, then the
// region, then other common countries. Flags are drawn from the ISO code (emoji).
export const COUNTRIES = [
  { code: "RW", name: "Rwanda", dial: "250" },
  { code: "BI", name: "Burundi", dial: "257" },
  { code: "CD", name: "DR Congo", dial: "243" },
  { code: "KE", name: "Kenya", dial: "254" },
  { code: "TZ", name: "Tanzania", dial: "255" },
  { code: "UG", name: "Uganda", dial: "256" },
  { code: "SS", name: "South Sudan", dial: "211" },
  { code: "ET", name: "Ethiopia", dial: "251" },
  { code: "SO", name: "Somalia", dial: "252" },
  { code: "CG", name: "Congo", dial: "242" },
  { code: "CM", name: "Cameroon", dial: "237" },
  { code: "NG", name: "Nigeria", dial: "234" },
  { code: "GH", name: "Ghana", dial: "233" },
  { code: "SN", name: "Senegal", dial: "221" },
  { code: "CI", name: "Côte d'Ivoire", dial: "225" },
  { code: "ZM", name: "Zambia", dial: "260" },
  { code: "MW", name: "Malawi", dial: "265" },
  { code: "MZ", name: "Mozambique", dial: "258" },
  { code: "ZW", name: "Zimbabwe", dial: "263" },
  { code: "ZA", name: "South Africa", dial: "27" },
  { code: "EG", name: "Egypt", dial: "20" },
  { code: "MA", name: "Morocco", dial: "212" },
  { code: "AE", name: "United Arab Emirates", dial: "971" },
  { code: "SA", name: "Saudi Arabia", dial: "966" },
  { code: "QA", name: "Qatar", dial: "974" },
  { code: "TR", name: "Türkiye", dial: "90" },
  { code: "IN", name: "India", dial: "91" },
  { code: "CN", name: "China", dial: "86" },
  { code: "JP", name: "Japan", dial: "81" },
  { code: "KR", name: "South Korea", dial: "82" },
  { code: "GB", name: "United Kingdom", dial: "44" },
  { code: "IE", name: "Ireland", dial: "353" },
  { code: "FR", name: "France", dial: "33" },
  { code: "BE", name: "Belgium", dial: "32" },
  { code: "NL", name: "Netherlands", dial: "31" },
  { code: "DE", name: "Germany", dial: "49" },
  { code: "CH", name: "Switzerland", dial: "41" },
  { code: "IT", name: "Italy", dial: "39" },
  { code: "ES", name: "Spain", dial: "34" },
  { code: "PT", name: "Portugal", dial: "351" },
  { code: "SE", name: "Sweden", dial: "46" },
  { code: "NO", name: "Norway", dial: "47" },
  { code: "PL", name: "Poland", dial: "48" },
  { code: "US", name: "United States", dial: "1" },
  { code: "CA", name: "Canada", dial: "1" },
  { code: "BR", name: "Brazil", dial: "55" },
  { code: "AU", name: "Australia", dial: "61" },
];

export const DEFAULT_COUNTRY = COUNTRIES[0];

// "RW" -> 🇷🇼
export const flagOf = (code) => String(code || "").toUpperCase().replace(/[A-Z]/g, (c) => String.fromCodePoint(127397 + c.charCodeAt(0)));

// Full international number from the chosen code and what was typed ("0788 123 456" -> +250788123456).
export const internationalPhone = (dial, typed) => {
  const digits = String(typed || "").replace(/\D/g, "");
  if (!digits) return "";
  if (String(typed).trim().startsWith("+")) return `+${digits}`;
  const local = digits.startsWith(dial) && digits.length > dial.length + 6 ? digits.slice(dial.length) : digits.replace(/^0+/, "");
  return `+${dial}${local}`;
};
