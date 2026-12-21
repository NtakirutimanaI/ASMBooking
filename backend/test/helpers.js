// Shared test helpers. Tests never touch backend/.env, Atlas, or the real
// offline data file: each run uses its own temp file or in-memory MongoDB.
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

const randomPassword = () => `T${crypto.randomBytes(9).toString("base64url")}!9`;

// Must run before the app is required.
const baseTestEnv = (extra = {}) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "directride-test-"));
  const creds = {
    admin: { email: "admin@test.local", password: randomPassword() },
    passenger: { email: "passenger@test.local", password: randomPassword() },
    driver: { email: "driver@test.local", password: randomPassword() },
  };
  Object.assign(process.env, {
    NODE_ENV: "test",
    JWT_SECRET: crypto.randomBytes(48).toString("hex"),
    JWT_EXPIRE: "1h",
    BCRYPT_SALT_ROUNDS: "4",
    LOGIN_MAX_ATTEMPTS: "5",
    CLIENT_URL: "*",
    FALLBACK_STATE_FILE: path.join(tmpDir, "fallback-state.json"),
    MONGO_URI: "",
    // Never inherit seed values from a developer's shell.
    SEED_ADMIN_EMAIL: "", SEED_ADMIN_PASSWORD: "",
    SEED_PASSENGER_EMAIL: "", SEED_PASSENGER_PASSWORD: "",
    SEED_DRIVER_EMAIL: "", SEED_DRIVER_PASSWORD: "",
    DISABLE_RATE_LIMIT: "",
    // Never use real external services from tests: uploads go to a temp folder,
    // SMS messages stay in memory, Google sign-in is off unless a test enables it.
    UPLOAD_STORAGE: "local",
    UPLOAD_DIR: path.join(tmpDir, "uploads"),
    CLOUDINARY_CLOUD_NAME: "", CLOUDINARY_API_KEY: "", CLOUDINARY_API_SECRET: "",
    SMS_PROVIDER: "", AT_USERNAME: "", AT_API_KEY: "", TWILIO_ACCOUNT_SID: "", TWILIO_AUTH_TOKEN: "", TWILIO_FROM: "",
    GOOGLE_CLIENT_IDS: "",
    // Mobile money stays off unless a test points it at the local stand-in.
    MTN_MOMO_SUBSCRIPTION_KEY: "", MTN_MOMO_API_USER: "", MTN_MOMO_API_KEY: "", MTN_MOMO_BASE_URL: "",
    AIRTEL_CLIENT_ID: "", AIRTEL_CLIENT_SECRET: "", AIRTEL_BASE_URL: "",
    REQUIRE_PHONE_VERIFICATION: "1",
    CODE_REQUESTS_PER_HOUR: "1000",
    ...extra,
  });
  return { tmpDir, creds };
};

const makeClient = (baseUrl) => {
  const call = async (method, url, { token, body } = {}) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}/api${url}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, body: json };
  };
  return {
    get: (u, o) => call("GET", u, o),
    post: (u, b, o = {}) => call("POST", u, { ...o, body: b }),
    put: (u, b, o = {}) => call("PUT", u, { ...o, body: b }),
    del: (u, o) => call("DELETE", u, o),
  };
};

// The SMS code most recently "sent" to a phone (tests keep messages in memory).
const lastCodeFor = (phone) => {
  const { outbox } = require("../src/utils/sms");
  const msg = [...outbox].reverse().find((m) => m.to === phone);
  return msg ? (/(\d{6})/.exec(msg.message) || [])[1] : undefined;
};

// Registers through the real flow: request SMS code, verify it, then sign up.
const registerVerified = async (api, payload) => {
  const sent = await api.post("/auth/phone/send-code", { phone: payload.phone });
  if (sent.status !== 200) return sent;
  const phone = sent.body.data.phone;
  const verified = await api.post("/auth/phone/verify", { phone, code: lastCodeFor(phone) });
  if (verified.status !== 200) return verified;
  return api.post("/auth/register", { ...payload, phoneToken: verified.body.data.phoneToken });
};

// A real 1x1 PNG image.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const DOC_KEYS = ["profileImage", "licenseImage", "nationalIdImage", "vehicleRegistration", "insurance", "inspectionCertificate"];

// Driver application as the app sends it: multipart form with document photos.
const applyDriver = async (baseUrl, token, fields, { files = DOC_KEYS, fileContent = PNG } = {}) => {
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => form.append(k, typeof v === "string" ? v : JSON.stringify(v)));
  files.forEach((k) => form.append(k, new Blob([fileContent], { type: "image/png" }), `${k}.png`));
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await fetch(`${baseUrl}/api/drivers/register`, { method: "POST", headers, body: form });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

module.exports = { baseTestEnv, makeClient, randomPassword, registerVerified, applyDriver, lastCodeFor, DOC_KEYS, PNG };
