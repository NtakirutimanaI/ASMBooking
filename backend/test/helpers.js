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

module.exports = { baseTestEnv, makeClient, randomPassword };
