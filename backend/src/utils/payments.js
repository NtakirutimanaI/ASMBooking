// Payment methods offered to passengers in Rwanda, and which phone numbers
// belong to which mobile money network.
const { normalizePhone } = require("./phone");

const METHODS = ["mtn_momo", "airtel_money", "cash", "wallet"];
const MOBILE_MONEY = ["mtn_momo", "airtel_money"];
const LABELS = { mtn_momo: "MTN MoMo", airtel_money: "Airtel Money", cash: "Cash", wallet: "DIRECT RIDE Wallet" };

// Older app versions sent other spellings; anything else (e.g. "card") is not accepted.
const ALIASES = {
  mtn_momo: "mtn_momo", mtn: "mtn_momo", momo: "mtn_momo", mtn_mobile_money: "mtn_momo", mobile_money: "mtn_momo",
  airtel_money: "airtel_money", airtel: "airtel_money",
  cash: "cash",
  wallet: "wallet", in_app_wallet: "wallet",
};
const normalizeMethod = (value) => ALIASES[String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_")] || null;

// Rwandan prefixes: MTN 078 / 079, Airtel 072 / 073.
const NETWORK_PREFIX = { mtn_momo: ["78", "79"], airtel_money: ["72", "73"] };
const NETWORK_HINT = { mtn_momo: "MTN numbers start with 078 or 079", airtel_money: "Airtel numbers start with 072 or 073" };

// Returns the normalised +250... number, or throws a readable error.
const mobileMoneyNumber = (method, phone) => {
  const n = normalizePhone(phone);
  if (!n || !/^\+2507\d{8}$/.test(n)) {
    throw Object.assign(new Error("Enter a valid Rwandan mobile number, e.g. 0788 123 456."), { statusCode: 400 });
  }
  if (!NETWORK_PREFIX[method].includes(n.slice(4, 6))) {
    throw Object.assign(new Error(`This is not an ${LABELS[method]} number. ${NETWORK_HINT[method]}.`), { statusCode: 400 });
  }
  return n;
};

const TOPUP_MIN = 500;
const TOPUP_MAX = 500000;

module.exports = { METHODS, MOBILE_MONEY, LABELS, normalizeMethod, mobileMoneyNumber, TOPUP_MIN, TOPUP_MAX };
