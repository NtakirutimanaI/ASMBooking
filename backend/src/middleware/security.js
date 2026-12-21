const helmet = require("helmet");
const cors = require("cors");
const { RateLimiterMemory } = require("rate-limiter-flexible");
const xss = require("xss");

// General API limiter. RATE_LIMIT_WINDOW_MS is in milliseconds; the limiter
// expects seconds.
const windowSeconds = Math.max(1, Math.round((parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 900000) / 1000));
const rateLimiter = new RateLimiterMemory({
  points: parseInt(process.env.RATE_LIMIT_MAX, 10) || 1000,
  duration: windowSeconds,
});

const rateLimitMiddleware = (req, res, next) => {
  if (process.env.DISABLE_RATE_LIMIT === "1" || process.env.NODE_ENV !== "production") return next();
  rateLimiter
    .consume(req.ip)
    .then(() => next())
    .catch(() => {
      res.status(429).json({ success: false, error: "Too many requests, please try again later" });
    });
};

// Brute-force protection for login: counts failed attempts per IP+email and
// per IP. Active in every environment unless DISABLE_RATE_LIMIT=1.
const LOGIN_MAX_PER_ACCOUNT = parseInt(process.env.LOGIN_MAX_ATTEMPTS, 10) || 10;
const loginAccountLimiter = new RateLimiterMemory({ points: LOGIN_MAX_PER_ACCOUNT, duration: 15 * 60, blockDuration: 15 * 60 });
const loginIpLimiter = new RateLimiterMemory({ points: LOGIN_MAX_PER_ACCOUNT * 5, duration: 15 * 60, blockDuration: 15 * 60 });

const loginKey = (req) => `${req.ip}_${String(req.body?.identifier || req.body?.email || "").trim().toLowerCase()}`;
const limiterOff = () => process.env.DISABLE_RATE_LIMIT === "1";

const loginGuard = async (req, res, next) => {
  if (limiterOff()) return next();
  try {
    const [acct, ip] = await Promise.all([loginAccountLimiter.get(loginKey(req)), loginIpLimiter.get(req.ip)]);
    if ((acct && acct.consumedPoints >= LOGIN_MAX_PER_ACCOUNT) || (ip && ip.consumedPoints >= LOGIN_MAX_PER_ACCOUNT * 5)) {
      return res.status(429).json({ success: false, error: "Too many failed login attempts. Please try again in 15 minutes." });
    }
  } catch (e) { /* limiter errors must not block login */ }
  return next();
};

const recordLoginFailure = async (req) => {
  if (limiterOff()) return;
  await Promise.all([
    loginAccountLimiter.penalty(loginKey(req), 1).catch(() => {}),
    loginIpLimiter.penalty(req.ip, 1).catch(() => {}),
  ]);
};

const recordLoginSuccess = async (req) => {
  if (limiterOff()) return;
  await loginAccountLimiter.delete(loginKey(req)).catch(() => {});
};

// SMS code requests and code checks per IP address per hour (default 30).
const codeIpLimiter = new RateLimiterMemory({ points: parseInt(process.env.CODE_REQUESTS_PER_HOUR, 10) || 30, duration: 60 * 60 });
const codeRequestGuard = async (req, res, next) => {
  if (limiterOff()) return next();
  try {
    await codeIpLimiter.consume(req.ip);
    return next();
  } catch (e) {
    if (e && typeof e.msBeforeNext === "number") {
      return res.status(429).json({ success: false, error: "Too many attempts from this device. Please try again later." });
    }
    return next();
  }
};

// Passwords, codes and tokens are never HTML-escaped (that would change them).
const SKIP_XSS_KEYS = new Set(["password", "currentPassword", "newPassword", "token", "otp", "code", "idToken", "phoneToken"]);

const sanitizeValue = (value, key, depth = 0) => {
  if (depth > 8) return value;
  if (typeof value === "string") return SKIP_XSS_KEYS.has(key) ? value : xss(value);
  if (Array.isArray(value)) return value.map((v) => sanitizeValue(v, key, depth + 1));
  if (value && typeof value === "object") {
    for (const k of Object.keys(value)) {
      // Drop MongoDB operator / dotted keys from user input (NoSQL injection).
      if (k.startsWith("$") || k.includes(".")) { delete value[k]; continue; }
      value[k] = sanitizeValue(value[k], k, depth + 1);
    }
  }
  return value;
};

const xssSanitize = (req, res, next) => {
  if (req.body && typeof req.body === "object") sanitizeValue(req.body, "");
  if (req.query && typeof req.query === "object") sanitizeValue(req.query, "");
  if (req.params && typeof req.params === "object") sanitizeValue(req.params, "");
  next();
};

// CLIENT_URL may be "*" (development) or a comma-separated list of origins.
const corsOptions = () => {
  const raw = process.env.CLIENT_URL || "*";
  if (raw === "*") return { origin: true, credentials: true };
  const allowed = raw.split(",").map((s) => s.trim()).filter(Boolean);
  return {
    credentials: true,
    origin: (origin, cb) => {
      // Native mobile apps send no Origin header.
      if (!origin || allowed.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
  };
};

module.exports = { helmet, cors, corsOptions, rateLimitMiddleware, xssSanitize, loginGuard, recordLoginFailure, recordLoginSuccess, codeRequestGuard };
