const User = require("../models/User");
const { checkAccepted, recordAcceptance, TYPE_LABEL } = require("../utils/policies");
const Driver = require("../models/Driver");
const Ride = require("../models/Ride");
const TrustedContact = require("../models/TrustedContact");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const validator = require("validator");
const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const { state, makeId } = require("../utils/fallbackStore");
const { hashPassword, verifyPassword } = require("../utils/passwords");
const { recordLoginFailure, recordLoginSuccess } = require("../middleware/security");
const { normalizePhone, looksLikeEmail } = require("../utils/phone");
const { issueOtp, verifyOtp } = require("../utils/otp");
const { deliveryMode } = require("../utils/sms");
const { emailDeliveryMode } = require("../utils/mailer");
const { getSignupSettings } = require("../utils/signupSettings");
const { getContactSettings } = require("../utils/contactSettings");
const { storeImage, storageMode, requestBaseUrl } = require("../utils/uploads");

const generateToken = (id, role, name) =>
  jwt.sign({ id: String(id), role, name }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRE || "7d", algorithm: "HS256" });
const dbReady = () => mongoose.connection.readyState === 1;

const PHONE_TOKEN_AUDIENCE = "directride-phone-verified";
const EMAIL_TOKEN_AUDIENCE = "directride-email-verified";
const phoneVerificationRequired = () => process.env.REQUIRE_PHONE_VERIFICATION !== "0";
const googleClientIds = () => String(process.env.GOOGLE_CLIENT_IDS || "").split(",").map((s) => s.trim()).filter(Boolean);
const ACTIVE_RIDE_STATUSES = ["requested", "assigned", "time_proposed", "accepted", "arrived", "picked_up", "in_progress"];
const LANGUAGES = ["en", "rw", "fr"];
const PREF_KEYS = ["rideUpdates", "promotions", "sms", "email"];
const PAY_METHODS = ["mtn_momo", "airtel_money", "cash", "wallet"];

const fail = (res, status, message, extra) => {
  const err = new Error(message);
  err.statusCode = status;
  if (extra) Object.assign(err, extra);
  throw err;
};

const statusOf = (u) => u.accountStatus || "active";
const prefsOf = (u) => {
  const p = (u.notificationPrefs && (u.notificationPrefs.toObject ? u.notificationPrefs.toObject() : u.notificationPrefs)) || {};
  return PREF_KEYS.reduce((o, k) => ({ ...o, [k]: p[k] !== false }), {});
};

// Favourite places (Settings > Favorite places): home, work and school.
const FAVORITE_KINDS = ["home", "work", "school"];
const favoritesOf = (u) => {
  const out = {};
  FAVORITE_KINDS.forEach((k) => { const p = u.favoritePlaces?.[k]; out[k] = p && Number.isFinite(Number(p.latitude)) ? p : null; });
  return out;
};
const cleanPlace = (p) => {
  if (p === null || p === "") return null;
  if (!p || typeof p !== "object") return undefined;
  const latitude = Number(p.latitude);
  const longitude = Number(p.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
  const text = (v, n) => String(v || "").trim().slice(0, n);
  const address = text(p.address, 200);
  if (!address) return undefined;
  return { address, latitude, longitude, province: text(p.province, 60), district: text(p.district, 60), village: text(p.village, 80) };
};

const publicUser = (u) => {
  const out = {
    _id: u._id,
    name: u.name,
    email: u.email,
    phone: u.phone || "",
    role: u.role,
    profileImage: u.profileImage || "",
    phoneVerified: !!u.phoneVerified,
    emailVerified: !!u.emailVerified,
    country: u.country || "",
    paymentPrefs: { method: u.paymentPrefs?.method || "", phone: u.paymentPrefs?.phone || "" },
    allowDriverCalls: u.allowDriverCalls !== false,
    favoritePlaces: favoritesOf(u),
    authProvider: u.authProvider || "password",
    hasPassword: !!u.password,
    language: u.language || "en",
    notificationPrefs: prefsOf(u),
    accountStatus: statusOf(u),
  };
  if (u.role === "driver") {
    out.isVerified = !!u.isVerified;
    out.verificationStatus = u.verificationStatus || (u.isVerified ? "approved" : "pending");
    out.rejectionReason = u.rejectionReason || "";
    out.driverCode = u.driverCode || "";
  }
  return out;
};
const withToken = (u) => ({ ...publicUser(u), token: generateToken(u._id, u.role, u.name) });

const issuePhoneToken = (phone) =>
  jwt.sign({ phone, purpose: "phone_verified" }, process.env.JWT_SECRET, { expiresIn: "30m", audience: PHONE_TOKEN_AUDIENCE, algorithm: "HS256" });

// Returns true when `token` proves that `phone` was verified by SMS code.
const phoneTokenMatches = (token, phone) => {
  if (!token || !phone) return false;
  try {
    const p = jwt.verify(String(token), process.env.JWT_SECRET, { audience: PHONE_TOKEN_AUDIENCE, algorithms: ["HS256"] });
    return p.purpose === "phone_verified" && p.phone === phone;
  } catch {
    return false;
  }
};

const issueEmailToken = (email) =>
  jwt.sign({ email, purpose: "email_verified" }, process.env.JWT_SECRET, { expiresIn: "30m", audience: EMAIL_TOKEN_AUDIENCE, algorithm: "HS256" });

// Returns true when `token` proves that `email` was verified with the emailed code.
const emailTokenMatches = (token, email) => {
  if (!token || !email) return false;
  try {
    const p = jwt.verify(String(token), process.env.JWT_SECRET, { audience: EMAIL_TOKEN_AUDIENCE, algorithms: ["HS256"] });
    return p.purpose === "email_verified" && p.email === email;
  } catch {
    return false;
  }
};
// Same form as the register route stores (express-validator normalizeEmail), so codes match.
const emailKey = (email) => {
  const e = String(email || "").trim().toLowerCase();
  return (validator.isEmail(e) && validator.normalizeEmail(e)) || e;
};

// "aline.uwase@x.rw" -> "Aline Uwase" (used when sign-up does not ask for a name).
const nameFromEmail = (email) => {
  const words = String(email).split("@")[0].replace(/[^A-Za-z]+/g, " ").trim().split(/\s+/).filter(Boolean).slice(0, 3);
  const name = words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(" ");
  return name.length >= 2 ? name.slice(0, 50) : "Passenger";
};

// The logged-in user id when a valid Bearer token is sent (optional auth).
const optionalUserId = (req) => {
  const h = req.headers.authorization || "";
  if (!h.startsWith("Bearer ")) return null;
  try { return jwt.verify(h.slice(7), process.env.JWT_SECRET, { algorithms: ["HS256"] }).id || null; } catch { return null; }
};

// ---------- account lookups (MongoDB or offline store) ----------
// Accounts were registered with normalized emails (e.g. Gmail dots removed),
// so both the typed and the normalized form are tried.
const emailForms = (email) => {
  const e = String(email || "").trim().toLowerCase();
  if (!e) return [];
  const n = validator.normalizeEmail(e) || e;
  return n === e ? [e] : [e, n];
};
const findByEmail = async (email, withPassword = false) => {
  const forms = emailForms(email);
  if (!forms.length) return null;
  if (!dbReady()) return forms.map((f) => state.users.find((u) => String(u.email).toLowerCase() === f)).find(Boolean) || null;
  for (const f of forms) {
    const q = User.findOne({ email: f });
    const u = await (withPassword ? q.select("+password") : q);
    if (u) return u;
  }
  return null;
};
const findActiveByPhone = async (phone, withPassword = false) => {
  if (!phone) return [];
  if (!dbReady()) return state.users.filter((u) => u.phone && normalizePhone(u.phone) === phone && statusOf(u) !== "deleted");
  const local = `0${phone.slice(4)}`; // +2507... also matches records saved as 07...
  const q = User.find({ phone: mongoose.trusted({ $in: [phone, phone.slice(1), local] }), accountStatus: mongoose.trusted({ $ne: "deleted" }) });
  return withPassword ? q.select("+password") : q;
};
const findById = async (id, withPassword = false) => {
  if (!dbReady()) return state.users.find((u) => String(u._id) === String(id)) || null;
  if (!mongoose.isValidObjectId(id)) return null;
  const q = User.findById(id);
  return withPassword ? q.select("+password") : q;
};
// Login identifier: email address or phone number.
const findByIdentifier = async (identifier, withPassword = false) => {
  if (looksLikeEmail(identifier)) {
    const u = await findByEmail(identifier, withPassword);
    return u && statusOf(u) !== "deleted" ? u : null;
  }
  const phone = normalizePhone(identifier);
  const matches = await findActiveByPhone(phone, withPassword);
  return matches.length === 1 ? matches[0] : null; // ambiguous numbers must use email
};
const saveUser = async (u) => { if (dbReady()) await u.save(); };
const checkPassword = async (u, candidate) => {
  if (!u?.password) return { ok: false };
  if (dbReady()) return { ok: await u.comparePassword(String(candidate)) };
  return verifyPassword(String(candidate), u.password);
};
const setPassword = async (u, plain) => {
  if (dbReady()) u.password = plain; // hashed by the User pre-save hook
  else u.password = await hashPassword(plain);
};

// ---------- public configuration for the apps ----------
exports.getAuthConfig = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: {
      googleEnabled: googleClientIds().length > 0,
      phoneVerificationRequired: phoneVerificationRequired(),
      signup: await getSignupSettings(), // extra sign-up steps switched on by administrators
      contact: await getContactSettings(), // "Reach us": website, email, phone (empty = hidden)
      sounds: await require("../utils/soundSettings").getSoundSettings(), // notification tone per kind of account
      emailDelivery: emailDeliveryMode(), // "email" | "console" (development) | "test" | "none"
      smsDelivery: deliveryMode(), // "sms" | "console" (development) | "test" | "none"
      uploads: storageMode(),
    },
  });
});

// ---------- phone verification ----------
exports.sendPhoneCode = asyncHandler(async (req, res) => {
  const phone = normalizePhone(req.body.phone);
  if (!phone) fail(res, 400, "Enter a valid phone number, e.g. 0788 123 456.");
  const me = optionalUserId(req);
  const owners = await findActiveByPhone(phone);
  if (owners.some((u) => String(u._id) !== String(me))) {
    fail(res, 409, "This phone number is already registered. Sign in instead, or use another number.");
  }
  const result = await issueOtp(phone, "verify_phone");
  res.json({ success: true, data: { phone, ...result } });
});

exports.verifyPhoneCode = asyncHandler(async (req, res) => {
  const phone = normalizePhone(req.body.phone);
  if (!phone) fail(res, 400, "Enter a valid phone number.");
  await verifyOtp(phone, "verify_phone", req.body.code);
  res.json({ success: true, data: { phone, phoneToken: issuePhoneToken(phone) } });
});

// ---------- email verification (sign-up) ----------
exports.sendEmailCode = asyncHandler(async (req, res) => {
  const email = emailKey(req.body.email);
  if (!validator.isEmail(email)) fail(res, 400, "Enter a valid email address.");
  const existing = await findByEmail(email);
  if (existing && statusOf(existing) !== "deleted") fail(res, 409, "An account with this email already exists. Log in instead.");
  const result = await issueOtp(email, "verify_email");
  res.json({ success: true, data: { email, ...result } });
});

exports.verifyEmailCode = asyncHandler(async (req, res) => {
  const email = emailKey(req.body.email);
  if (!validator.isEmail(email)) fail(res, 400, "Enter a valid email address.");
  await verifyOtp(email, "verify_email", req.body.code);
  res.json({ success: true, data: { email, emailToken: issueEmailToken(email) } });
});

// ---------- registration and login ----------
exports.register = asyncHandler(async (req, res) => {
  const { password, phoneToken, emailToken } = req.body;
  const emailLower = String(req.body.email).toLowerCase();
  const steps = await getSignupSettings();
  const emailVerified = emailTokenMatches(emailToken, emailKey(req.body.email));

  // Phone: asked only when an administrator switched the step on; a number given must be verified.
  const rawPhone = String(req.body.phone || "").trim();
  const phone = rawPhone ? normalizePhone(rawPhone) : "";
  if (rawPhone && !phone) fail(res, 400, "Enter a valid phone number, e.g. 0788 123 456.");
  if (steps.askPhone && !phone) fail(res, 400, "Enter your phone number.");
  const verified = !!phone && phoneTokenMatches(phoneToken, phone);
  // With the email proven, the number may be confirmed later, unless the SMS step is on.
  const smsNeeded = phoneVerificationRequired() && (steps.verifyPhone || !emailVerified);
  if (phone && smsNeeded && !verified) fail(res, 400, "Please verify your phone number with the SMS code first.");
  // Every new account proves it owns its email (code by email) or its phone (code by SMS).
  if (!emailVerified && !verified && phoneVerificationRequired()) fail(res, 400, "Please verify your email with the code we sent first.");

  // Name: asked only when switched on; otherwise taken from the email (editable in the profile).
  const typedName = String(req.body.name || "").trim();
  if (steps.askName && (typedName.length < 2 || typedName.length > 50)) fail(res, 400, "Enter your full name (2-50 characters).");
  const name = typedName.length >= 2 ? typedName.slice(0, 50) : nameFromEmail(emailLower);
  const country = /^[A-Za-z]{2}$/.test(String(req.body.country || "")) ? String(req.body.country).toUpperCase() : undefined;

  if (await findByEmail(emailLower)) fail(res, 400, "An account with this email already exists. Sign in instead.");
  if (phone && (await findActiveByPhone(phone)).length) fail(res, 400, "This phone number is already registered. Sign in instead.");

  // Policies: accepted during sign-up when that step is on (or when sent anyway); otherwise the
  // app asks for them at first sign-in.
  const sentPolicies = Array.isArray(req.body.acceptedPolicies) && req.body.acceptedPolicies.length > 0;
  let policyCheck = { ok: true, policies: [] };
  if (steps.askTerms || sentPolicies) {
    policyCheck = await checkAccepted("passenger", req.body.acceptedPolicies);
    if (!policyCheck.ok) {
      return res.status(sentPolicies ? 409 : 400).json({
        success: false,
        code: sentPolicies ? "POLICY_CHANGED" : "POLICY_REQUIRED",
        error: sentPolicies ? "The policies were updated. Please review them again." : `Please read and accept the ${policyCheck.missing.map((p) => TYPE_LABEL[p.type]).join(" and ")}.`,
      });
    }
  }

  // Self-registration always creates a passenger account (drivers then apply for approval).
  if (!dbReady()) {
    const user = {
      _id: makeId("user"), name, email: emailLower, phone, password: await hashPassword(password), role: "passenger",
      phoneVerified: verified, emailVerified, ...(country ? { country } : {}), authProvider: "password", language: LANGUAGES.includes(req.body.language) ? req.body.language : "en",
      notificationPrefs: prefsOf({}), accountStatus: "active", isOnline: false, profileImage: "", createdAt: new Date().toISOString(),
    };
    state.users.push(user);
    if (policyCheck.policies.length) await recordAcceptance(user._id, policyCheck.policies, "registration");
    return res.status(201).json({ success: true, data: withToken(user) });
  }
  const user = await User.create({
    name, email: emailLower, ...(phone ? { phone } : {}), password, role: "passenger", phoneVerified: verified, emailVerified,
    ...(country ? { country } : {}),
    language: LANGUAGES.includes(req.body.language) ? req.body.language : "en",
  });
  if (policyCheck.policies.length) await recordAcceptance(user._id, policyCheck.policies, "registration");
  res.status(201).json({ success: true, data: withToken(user) });
});

const deactivatedResponse = (res) =>
  res.status(403).json({
    success: false,
    code: "ACCOUNT_DEACTIVATED",
    error: "This account is deactivated. Sign in again and choose Reactivate to use it.",
  });

const reactivate = async (u) => {
  u.accountStatus = "active";
  u.deactivatedAt = undefined;
  await saveUser(u);
};

exports.login = asyncHandler(async (req, res) => {
  const identifier = req.body.identifier || req.body.email;
  const { password } = req.body;
  const user = await findByIdentifier(identifier, true);
  const result = await checkPassword(user, password);
  if (!user || !result.ok) {
    await recordLoginFailure(req);
    fail(res, 401, looksLikeEmail(identifier) ? "Invalid email or password" : "Invalid phone number or password");
  }
  if (result.needsRehash) user.password = await hashPassword(password);
  await recordLoginSuccess(req);
  if (statusOf(user) === "deactivated") {
    if (req.body.reactivate !== true) return deactivatedResponse(res);
    await reactivate(user);
  }
  res.json({ success: true, data: withToken(user) });
});

// ---------- Google sign-in ----------
const verifyGoogleIdToken = async (idToken) => {
  const ids = googleClientIds();
  if (!ids.length) { const e = new Error("Google sign-in is not configured on the server."); e.statusCode = 503; throw e; }
  let info;
  try {
    const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
    info = r.ok ? await r.json() : null;
  } catch {
    const e = new Error("Could not reach Google to confirm the sign-in. Try again."); e.statusCode = 502; throw e;
  }
  const valid = info
    && ids.includes(info.aud)
    && ["accounts.google.com", "https://accounts.google.com"].includes(info.iss)
    && String(info.email_verified) === "true"
    && Number(info.exp) * 1000 > Date.now();
  if (!valid) { const e = new Error("Google sign-in could not be verified."); e.statusCode = 401; throw e; }
  return { googleId: info.sub, email: String(info.email).toLowerCase(), name: info.name || info.email.split("@")[0], picture: info.picture || "" };
};

exports.googleSignIn = asyncHandler(async (req, res) => {
  const g = await verifyGoogleIdToken(req.body.idToken);
  let user = dbReady()
    ? (await User.findOne({ googleId: g.googleId })) || (await User.findOne({ email: g.email }))
    : state.users.find((u) => u.googleId === g.googleId) || state.users.find((u) => String(u.email).toLowerCase() === g.email);
  if (user && statusOf(user) === "deleted") user = null;

  let created = false;
  if (!user) {
    created = true;
    const fields = {
      name: g.name.slice(0, 50), email: g.email, phone: "", role: "passenger", authProvider: "google", googleId: g.googleId,
      profileImage: g.picture, phoneVerified: false,
    };
    if (dbReady()) user = await User.create(fields);
    else {
      user = { _id: makeId("user"), ...fields, language: "en", notificationPrefs: prefsOf({}), accountStatus: "active", isOnline: false, createdAt: new Date().toISOString() };
      state.users.push(user);
    }
  } else if (!user.googleId) {
    user.googleId = g.googleId; // Google confirmed this email address
    await saveUser(user);
  }
  if (statusOf(user) === "deactivated") {
    if (req.body.reactivate !== true) return deactivatedResponse(res);
    await reactivate(user);
  }
  res.status(created ? 201 : 200).json({ success: true, data: { ...withToken(user), needsPhone: !user.phone, created } });
});

// ---------- forgotten password ----------
const GENERIC_RESET_MESSAGE = "If an account matches, a 6-digit code was sent by SMS to its registered phone number.";

exports.forgotPassword = asyncHandler(async (req, res) => {
  const user = await findByIdentifier(req.body.identifier);
  const phone = user ? normalizePhone(user.phone) : null;
  if (user && phone) await issueOtp(phone, "reset_password");
  res.json({ success: true, message: GENERIC_RESET_MESSAGE, data: { delivery: deliveryMode() } });
});

exports.resetPassword = asyncHandler(async (req, res) => {
  const user = await findByIdentifier(req.body.identifier, true);
  const phone = user ? normalizePhone(user.phone) : null;
  if (!user || !phone) fail(res, 400, "Incorrect or expired code. Request a new one.");
  await verifyOtp(phone, "reset_password", req.body.code);
  await setPassword(user, req.body.newPassword);
  user.phoneVerified = true; // the code reached this phone
  if (!dbReady() && !user.authProvider) user.authProvider = "password";
  await saveUser(user);
  await recordLoginSuccess(req);
  res.json({ success: true, message: "Your password was changed. You can now sign in." });
});

// ---------- profile ----------
exports.getProfile = asyncHandler(async (req, res) => {
  const user = await findById(req.user.id, true);
  if (!user) fail(res, 401, "Session invalid. Please login again.");
  res.json({ success: true, data: publicUser(user) });
});

const requireCurrentPassword = async (req, res, user) => {
  if (!req.body.password) return;
  if (!user.password) return; // Google account adding its first password
  if (!req.body.currentPassword) fail(res, 400, "Current password is required to set a new password");
  const { ok } = await checkPassword(user, req.body.currentPassword);
  if (!ok) fail(res, 401, "Current password is incorrect");
};

const parsePrefs = (raw) => {
  if (raw === undefined) return undefined;
  let p = raw;
  if (typeof p === "string") { try { p = JSON.parse(p); } catch { return undefined; } }
  if (!p || typeof p !== "object") return undefined;
  return PREF_KEYS.reduce((o, k) => (typeof p[k] === "boolean" ? { ...o, [k]: p[k] } : o), {});
};

exports.updateProfile = asyncHandler(async (req, res) => {
  const user = await findById(req.user.id, true);
  if (!user) fail(res, 404, "User not found");
  await requireCurrentPassword(req, res, user);

  if (req.body.phone !== undefined) {
    const phone = normalizePhone(req.body.phone);
    if (!phone) fail(res, 400, "Enter a valid phone number.");
    if (phone !== normalizePhone(user.phone)) {
      const verified = phoneTokenMatches(req.body.phoneToken, phone);
      if (phoneVerificationRequired() && !verified) fail(res, 400, "Verify the new phone number with the SMS code first.");
      const owners = await findActiveByPhone(phone);
      if (owners.some((u) => String(u._id) !== String(user._id))) fail(res, 400, "This phone number is already used by another account.");
      user.phone = phone;
      user.phoneVerified = verified;
    } else if (!user.phoneVerified && phoneTokenMatches(req.body.phoneToken, phone)) {
      // Same number, confirmed by SMS now (e.g. an account created before verification existed).
      user.phoneVerified = true;
    }
  }
  if (req.body.name !== undefined) user.name = String(req.body.name).trim();
  if (req.body.language !== undefined) {
    if (!LANGUAGES.includes(req.body.language)) fail(res, 400, "Unsupported language");
    user.language = req.body.language;
  }
  const prefs = parsePrefs(req.body.notificationPrefs);
  if (prefs) user.notificationPrefs = { ...prefsOf(user), ...prefs };
  // Saved way to pay (prefilled when paying): method and, for mobile money, the number.
  if (req.body.paymentPrefs !== undefined) {
    let p = req.body.paymentPrefs;
    if (typeof p === "string") { try { p = JSON.parse(p); } catch { p = null; } }
    if (!p || typeof p !== "object") fail(res, 400, "Invalid payment details.");
    const method = String(p.method || "");
    if (method && !PAY_METHODS.includes(method)) fail(res, 400, "Choose MTN MoMo, Airtel Money, Cash or Wallet.");
    let payPhone = "";
    if (["mtn_momo", "airtel_money"].includes(method)) {
      payPhone = normalizePhone(p.phone);
      if (!payPhone) fail(res, 400, "Enter the mobile money number, e.g. 0788 123 456.");
      // Rwandan networks: MTN numbers start 078/079, Airtel 072/073.
      if (/^\+250/.test(payPhone)) {
        const net = payPhone.slice(4, 6);
        if (method === "mtn_momo" && !["78", "79"].includes(net)) fail(res, 400, "This is not an MTN number (MTN starts with 078 or 079).");
        if (method === "airtel_money" && !["72", "73"].includes(net)) fail(res, 400, "This is not an Airtel number (Airtel starts with 072 or 073).");
      }
    }
    user.paymentPrefs = { method, phone: payPhone };
    if (dbReady()) user.markModified("paymentPrefs");
  }

  // Whether drivers on this passenger's trips get the phone number.
  if (req.body.allowDriverCalls !== undefined) {
    const v = req.body.allowDriverCalls;
    if (![true, false, "true", "false"].includes(v)) fail(res, 400, "allowDriverCalls must be true or false.");
    user.allowDriverCalls = v === true || v === "true";
  }
  if (req.body.favoritePlaces !== undefined) {
    let f = req.body.favoritePlaces;
    if (typeof f === "string") { try { f = JSON.parse(f); } catch { f = null; } }
    if (!f || typeof f !== "object" || Array.isArray(f)) fail(res, 400, "Invalid favourite places.");
    const next = { ...favoritesOf(user) };
    for (const [kind, value] of Object.entries(f)) {
      if (!FAVORITE_KINDS.includes(kind)) fail(res, 400, "Favourite places are home, work and school.");
      const place = cleanPlace(value);
      if (place === undefined) fail(res, 400, `Choose a valid ${kind} address on the map.`);
      next[kind] = place;
    }
    user.favoritePlaces = next;
    if (dbReady()) user.markModified("favoritePlaces");
  }

  const uploadedImage = await storeImage(req.file, "profiles", requestBaseUrl(req), "profile picture");
  if (uploadedImage) user.profileImage = uploadedImage;
  if (req.body.password) {
    await setPassword(user, req.body.password);
    if (user.authProvider === "google" && dbReady()) user.markModified("password");
  }
  await saveUser(user);
  res.json({ success: true, data: publicUser(user) });
});

// ---------- deactivate / delete ----------
const confirmIdentity = async (req, res, user, word) => {
  if (user.password) {
    if (!req.body.password) fail(res, 400, "Enter your password to confirm.");
    const { ok } = await checkPassword(user, req.body.password);
    if (!ok) fail(res, 401, "Password is incorrect");
  } else if (String(req.body.confirm || "").toUpperCase() !== word) {
    fail(res, 400, `Type ${word} to confirm.`);
  }
};

const hasActiveRide = async (userId) => {
  if (!dbReady()) {
    return (state.rides || []).some((r) => ACTIVE_RIDE_STATUSES.includes(r.status)
      && [r.passenger?._id || r.passenger, r.driver?._id || r.driver].map(String).includes(String(userId)));
  }
  const driver = await Driver.findOne({ user: userId }).select("_id");
  const or = [{ passenger: userId }, { driver: userId }];
  if (driver) or.push({ driver: driver._id });
  return !!(await Ride.exists({ status: mongoose.trusted({ $in: ACTIVE_RIDE_STATUSES }), $or: or }));
};

exports.deactivateAccount = asyncHandler(async (req, res) => {
  const user = await findById(req.user.id, true);
  if (!user) fail(res, 404, "User not found");
  if (user.role === "admin") fail(res, 403, "Administrator accounts are managed by another administrator.");
  await confirmIdentity(req, res, user, "DEACTIVATE");
  if (await hasActiveRide(user._id)) fail(res, 409, "Finish or cancel your current ride first.");
  user.accountStatus = "deactivated";
  user.deactivatedAt = new Date();
  user.isOnline = false;
  await saveUser(user);
  if (dbReady() && user.role === "driver") await Driver.updateOne({ user: user._id }, { isOnline: false, isAvailable: false });
  res.json({ success: true, message: "Your account is deactivated. Sign in again any time to reactivate it." });
});

exports.deleteAccount = asyncHandler(async (req, res) => {
  const user = await findById(req.user.id, true);
  if (!user) fail(res, 404, "User not found");
  if (user.role === "admin") fail(res, 403, "Administrator accounts are managed by another administrator.");
  if (String(req.body.confirm || "").toUpperCase() !== "DELETE") fail(res, 400, "Type DELETE to confirm.");
  if (user.password) {
    const { ok } = await checkPassword(user, req.body.password);
    if (!ok) fail(res, 401, "Password is incorrect");
  }
  if (await hasActiveRide(user._id)) fail(res, 409, "Finish or cancel your current ride first.");

  // Personal data is removed; ride records stay for accounting, linked to "Deleted user".
  const anonymous = {
    name: "Deleted user",
    email: `deleted-${user._id}@deleted.directride.invalid`,
    phone: "",
    profileImage: "",
    phoneVerified: false,
    accountStatus: "deleted",
    deletedAt: new Date(),
    isOnline: false,
    password: await hashPassword(crypto.randomBytes(32).toString("hex")),
  };
  if (dbReady()) {
    await User.updateOne({ _id: user._id }, { $set: anonymous, $unset: { googleId: 1, fcmToken: 1, socketId: 1 } });
    await TrustedContact.deleteMany({ user: user._id });
    if (user.role === "driver") await Driver.updateOne({ user: user._id }, { isOnline: false, isAvailable: false });
  } else {
    Object.assign(user, anonymous);
    delete user.googleId;
    state.trustedContacts = (state.trustedContacts || []).filter((c) => String(c.user) !== String(user._id));
  }
  res.json({ success: true, message: "Your account and personal information were deleted." });
});
