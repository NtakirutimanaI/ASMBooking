// The only payment methods DIRECT RIDE offers passengers (Rwanda).
// Discount vouchers are not a payment method: they lower the amount of any of these.
export const PAYMENT_METHODS = [
  { key: "mtn_momo", label: "MTN MoMo", short: "MoMo", icon: "cellphone", color: "#FFCB05", ink: "#1F2937", mobile: true, hint: "078 / 079 numbers" },
  { key: "airtel_money", label: "Airtel Money", short: "Airtel", icon: "cellphone", color: "#E40000", ink: "#FFFFFF", mobile: true, hint: "072 / 073 numbers" },
  { key: "cash", label: "Cash", short: "Cash", icon: "cash", color: "#16A34A", ink: "#FFFFFF", mobile: false, hint: "Pay the driver" },
  { key: "wallet", label: "Wallet", short: "Wallet", icon: "wallet", color: "#00566C", ink: "#FFFFFF", mobile: false, hint: "DIRECT RIDE balance" },
];

// Older rides may carry earlier names; show them as today's methods.
const LEGACY = { mtn: "mtn_momo", momo: "mtn_momo", mobile_money: "mtn_momo", airtel: "airtel_money" };
export const methodKey = (key) => LEGACY[String(key || "").toLowerCase()] || String(key || "cash").toLowerCase();
export const methodInfo = (key) => PAYMENT_METHODS.find((m) => m.key === methodKey(key));
export const methodLabel = (key) => methodInfo(key)?.label || String(key || "").replace(/_/g, " ");

export const rwf = (n) => `${Math.round(Number(n) || 0).toLocaleString("en-US")} RWF`;

export const PAYMENT_STATUS_LABEL = { pending: "Not paid", processing: "Waiting for approval", paid: "Paid", failed: "Failed" };

// Same network rule as the server: MTN 078/079, Airtel 072/073.
export const networkProblem = (method, phone) => {
  const d = String(phone || "").replace(/\D/g, "");
  const local = d.startsWith("250") ? d.slice(3) : d.startsWith("0") ? d.slice(1) : d;
  if (!/^7\d{8}$/.test(local)) return "Enter a valid Rwandan mobile number, e.g. 0788 123 456.";
  const prefix = local.slice(0, 2);
  if (method === "mtn_momo" && !["78", "79"].includes(prefix)) return "MTN MoMo numbers start with 078 or 079.";
  if (method === "airtel_money" && !["72", "73"].includes(prefix)) return "Airtel Money numbers start with 072 or 073.";
  return "";
};

// Shows a voucher as "20% off" or "1,000 RWF off".
export const voucherText = (v) => (v?.discountType === "amount" ? `${rwf(v.discountValue)} off` : `${Number(v?.discountValue) || 0}% off`);

// Same rule as the server (backend/src/utils/vouchers.js discountFor).
export const discountFor = (v, fare) => {
  const amount = Math.max(0, Math.round(Number(fare) || 0));
  if (!v || !amount) return 0;
  const raw = v.discountType === "amount" ? Number(v.discountValue) : (amount * Math.min(100, Number(v.discountValue))) / 100;
  return Math.max(0, Math.min(amount, Math.round(raw)));
};
