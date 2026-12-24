// Six-digit one-time codes sent by SMS (phone) or email (sign-up).
// - valid for 10 minutes, at most 5 wrong guesses per code,
// - a new code can be requested after 60 seconds, at most 5 per phone per hour,
// - only an HMAC of the code is stored (MongoDB, or memory in offline mode).
const crypto = require("crypto");
const mongoose = require("mongoose");
const OtpCode = require("../models/OtpCode");
const { sendSms } = require("./sms");
const { sendEmail } = require("./mailer");

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_AFTER_MS = 60 * 1000;
const MAX_PER_HOUR = 5;
const MAX_ATTEMPTS = 5;

const dbReady = () => mongoose.connection.readyState === 1;
const memory = []; // offline mode: { phone, purpose, codeHash, attempts, expiresAt, createdAt }
const sentLog = new Map(); // `${phone}|${purpose}` -> [timestamps]

const hashCode = (phone, purpose, code) =>
  crypto.createHmac("sha256", process.env.JWT_SECRET).update(`${phone}|${purpose}|${code}`).digest("hex");

const httpError = (message, status, extra = {}) => Object.assign(new Error(message), { statusCode: status, ...extra });

const MESSAGES = {
  verify_phone: (code) => `DIRECT RIDE: your verification code is ${code}. It expires in 10 minutes. Never share this code.`,
  verify_email: (code) => `Your DIRECT RIDE verification code is ${code}. Type it in the app to continue. It expires in 10 minutes. Never share this code.`,
  reset_password: (code) => `DIRECT RIDE: your password reset code is ${code}. It expires in 10 minutes. If you did not ask for it, ignore this message.`,
};

const checkSendLimits = (phone, purpose) => {
  const key = `${phone}|${purpose}`;
  const now = Date.now();
  const recent = (sentLog.get(key) || []).filter((t) => now - t < 60 * 60 * 1000);
  if (recent.length && now - recent[recent.length - 1] < RESEND_AFTER_MS) {
    const wait = Math.ceil((RESEND_AFTER_MS - (now - recent[recent.length - 1])) / 1000);
    throw httpError(`Please wait ${wait} seconds before requesting a new code.`, 429, { retryAfter: wait });
  }
  if (recent.length >= MAX_PER_HOUR) throw httpError(`Too many codes requested for this ${purpose === "verify_email" ? "email" : "number"}. Try again in an hour.`, 429);
  recent.push(now);
  sentLog.set(key, recent);
};

// Creates a code, replaces any earlier one for the same phone/purpose, and sends it.
const issueOtp = async (phone, purpose) => {
  checkSendLimits(phone, purpose);
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  const codeHash = hashCode(phone, purpose, code);
  const expiresAt = new Date(Date.now() + CODE_TTL_MS);
  if (dbReady()) {
    await OtpCode.deleteMany({ phone, purpose });
    await OtpCode.create({ phone, purpose, codeHash, expiresAt });
  } else {
    for (let i = memory.length - 1; i >= 0; i--) if (memory[i].phone === phone && memory[i].purpose === purpose) memory.splice(i, 1);
    memory.push({ phone, purpose, codeHash, attempts: 0, expiresAt });
  }
  // `phone` is the address: a phone number, or an email for "verify_email".
  const delivery = purpose === "verify_email"
    ? await sendEmail(phone, "Your DIRECT RIDE verification code", MESSAGES[purpose](code))
    : await sendSms(phone, MESSAGES[purpose](code));
  return { delivery, expiresInSeconds: CODE_TTL_MS / 1000, resendAfterSeconds: RESEND_AFTER_MS / 1000 };
};

// Checks a code. On success the code is used up and cannot be used again.
const verifyOtp = async (phone, purpose, code) => {
  const clean = String(code || "").replace(/\D/g, "");
  if (clean.length !== 6) throw httpError("Enter the 6-digit code.", 400);
  const candidate = hashCode(phone, purpose, clean);
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

  if (dbReady()) {
    const rec = await OtpCode.findOne({ phone, purpose }).sort({ createdAt: -1 });
    if (!rec || rec.expiresAt < new Date()) throw httpError("This code has expired. Request a new one.", 400);
    if (rec.attempts >= MAX_ATTEMPTS) throw httpError("Too many wrong attempts. Request a new code.", 429);
    if (!same(rec.codeHash, candidate)) {
      rec.attempts += 1; await rec.save();
      throw httpError("Incorrect code. Please check and try again.", 400);
    }
    await OtpCode.deleteMany({ phone, purpose });
    return true;
  }
  const rec = [...memory].reverse().find((r) => r.phone === phone && r.purpose === purpose);
  if (!rec || rec.expiresAt < new Date()) throw httpError("This code has expired. Request a new one.", 400);
  if (rec.attempts >= MAX_ATTEMPTS) throw httpError("Too many wrong attempts. Request a new code.", 429);
  if (!same(rec.codeHash, candidate)) { rec.attempts += 1; throw httpError("Incorrect code. Please check and try again.", 400); }
  for (let i = memory.length - 1; i >= 0; i--) if (memory[i].phone === phone && memory[i].purpose === purpose) memory.splice(i, 1);
  return true;
};

module.exports = { issueOtp, verifyOtp };
