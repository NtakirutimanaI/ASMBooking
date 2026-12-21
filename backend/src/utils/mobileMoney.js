// Mobile money collections: ask the passenger to approve a payment on their phone,
// then check whether they approved it.
//
// MTN MoMo  — MoMo Developer "Collection" API (request to pay).
//   MTN_MOMO_SUBSCRIPTION_KEY, MTN_MOMO_API_USER, MTN_MOMO_API_KEY,
//   MTN_MOMO_TARGET_ENV (sandbox | mtnrwanda), optional MTN_MOMO_BASE_URL,
//   MTN_MOMO_CURRENCY (sandbox only accepts EUR), MTN_MOMO_CALLBACK_URL.
// Airtel Money — Airtel Africa Open API "Collection" (USSD push).
//   AIRTEL_CLIENT_ID, AIRTEL_CLIENT_SECRET, AIRTEL_ENV (staging | production),
//   optional AIRTEL_BASE_URL.
//
// A method is offered only when its keys are set. Nothing is ever reported as paid
// unless the provider says the payment succeeded.
const crypto = require("crypto");

const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

const mtnConfig = () => {
  const e = process.env;
  if (!e.MTN_MOMO_SUBSCRIPTION_KEY || !e.MTN_MOMO_API_USER || !e.MTN_MOMO_API_KEY) return null;
  const env = e.MTN_MOMO_TARGET_ENV || "sandbox";
  return {
    base: (e.MTN_MOMO_BASE_URL || (env === "sandbox" ? "https://sandbox.momodeveloper.mtn.com" : "https://proxy.momoapi.mtn.com")).replace(/\/$/, ""),
    key: e.MTN_MOMO_SUBSCRIPTION_KEY,
    user: e.MTN_MOMO_API_USER,
    secret: e.MTN_MOMO_API_KEY,
    env,
    currency: e.MTN_MOMO_CURRENCY || (env === "sandbox" ? "EUR" : "RWF"),
    callback: e.MTN_MOMO_CALLBACK_URL || "",
  };
};

const airtelConfig = () => {
  const e = process.env;
  if (!e.AIRTEL_CLIENT_ID || !e.AIRTEL_CLIENT_SECRET) return null;
  const env = e.AIRTEL_ENV || "staging";
  return {
    base: (e.AIRTEL_BASE_URL || (env === "production" ? "https://openapi.airtel.africa" : "https://openapiuat.airtel.africa")).replace(/\/$/, ""),
    id: e.AIRTEL_CLIENT_ID,
    secret: e.AIRTEL_CLIENT_SECRET,
    country: "RW",
    currency: "RWF",
  };
};

const CONFIG = { mtn_momo: mtnConfig, airtel_money: airtelConfig };
const NAMES = { mtn_momo: "MTN MoMo", airtel_money: "Airtel Money" };
const isConfigured = (method) => !!CONFIG[method]?.();

// Access tokens are cached until shortly before they expire.
const tokens = {};
const cachedToken = async (method, fetchToken) => {
  const t = tokens[method];
  if (t && t.expires > Date.now()) return t.value;
  const { value, ttl } = await fetchToken();
  tokens[method] = { value, expires: Date.now() + Math.max(30, (ttl || 3600) - 60) * 1000 };
  return value;
};

const call = async (method, url, options) => {
  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
  } catch (e) {
    console.error(`[payments] ${NAMES[method]} unreachable: ${e.message}`);
    throw httpError(`${NAMES[method]} is not reachable right now. Please try again in a moment.`, 502);
  }
  const text = await res.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { json = {}; }
  if (!res.ok) {
    console.error(`[payments] ${NAMES[method]} HTTP ${res.status}: ${text.slice(0, 300)}`);
    if (res.status === 401 || res.status === 403) delete tokens[method];
    throw httpError(`${NAMES[method]} could not process the request. Please try again.`, 502);
  }
  return json;
};

// ---------- MTN MoMo ----------
const mtnToken = (c) => cachedToken("mtn_momo", async () => {
  const json = await call("mtn_momo", `${c.base}/collection/token/`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${c.user}:${c.secret}`).toString("base64")}`, "Ocp-Apim-Subscription-Key": c.key },
  });
  return { value: json.access_token, ttl: Number(json.expires_in) };
});

const mtnRequest = async ({ amount, phone, externalId, note }) => {
  const c = mtnConfig();
  const ref = crypto.randomUUID();
  await call("mtn_momo", `${c.base}/collection/v1_0/requesttopay`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${await mtnToken(c)}`,
      "X-Reference-Id": ref,
      "X-Target-Environment": c.env,
      "Ocp-Apim-Subscription-Key": c.key,
      "Content-Type": "application/json",
      ...(c.callback ? { "X-Callback-Url": c.callback } : {}),
    },
    body: JSON.stringify({
      amount: String(amount),
      currency: c.currency,
      externalId: String(externalId),
      payer: { partyIdType: "MSISDN", partyId: phone.replace(/^\+/, "") },
      payerMessage: note.slice(0, 160),
      payeeNote: note.slice(0, 160),
    }),
  });
  return ref;
};

const mtnStatus = async (ref) => {
  const c = mtnConfig();
  const json = await call("mtn_momo", `${c.base}/collection/v1_0/requesttopay/${encodeURIComponent(ref)}`, {
    headers: { Authorization: `Bearer ${await mtnToken(c)}`, "X-Target-Environment": c.env, "Ocp-Apim-Subscription-Key": c.key },
  });
  const s = String(json.status || "").toUpperCase();
  if (s === "SUCCESSFUL") return { status: "successful" };
  if (s === "FAILED" || s === "REJECTED" || s === "TIMEOUT") return { status: "failed", reason: readableReason(json.reason) };
  return { status: "pending" };
};

// ---------- Airtel Money ----------
const airtelToken = (c) => cachedToken("airtel_money", async () => {
  const json = await call("airtel_money", `${c.base}/auth/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "*/*" },
    body: JSON.stringify({ client_id: c.id, client_secret: c.secret, grant_type: "client_credentials" }),
  });
  return { value: json.access_token, ttl: Number(json.expires_in) };
});

const airtelHeaders = async (c) => ({
  Authorization: `Bearer ${await airtelToken(c)}`,
  "Content-Type": "application/json",
  Accept: "*/*",
  "X-Country": c.country,
  "X-Currency": c.currency,
});

const airtelRequest = async ({ amount, phone, externalId }) => {
  const c = airtelConfig();
  const id = `DR${Date.now()}${crypto.randomInt(1000, 9999)}`;
  const json = await call("airtel_money", `${c.base}/merchant/v1/payments/`, {
    method: "POST",
    headers: await airtelHeaders(c),
    body: JSON.stringify({
      reference: String(externalId).slice(0, 64),
      subscriber: { country: c.country, currency: c.currency, msisdn: phone.slice(4) },
      transaction: { amount: Number(amount), country: c.country, currency: c.currency, id },
    }),
  });
  if (json.status && json.status.success === false) {
    console.error(`[payments] Airtel Money refused: ${json.status.code} ${json.status.message}`);
    throw httpError("Airtel Money could not start the payment. Please try again.", 502);
  }
  return id;
};

const airtelStatus = async (id) => {
  const c = airtelConfig();
  const json = await call("airtel_money", `${c.base}/standard/v1/payments/${encodeURIComponent(id)}`, { headers: await airtelHeaders(c) });
  const s = String(json?.data?.transaction?.status || "").toUpperCase();
  if (s === "TS") return { status: "successful" };
  if (s === "TF" || s === "TE") return { status: "failed", reason: readableReason(json?.data?.transaction?.message) };
  return { status: "pending" };
};

const readableReason = (r) => {
  const code = typeof r === "object" && r ? r.code || r.message : r;
  const map = {
    APPROVAL_REJECTED: "The payment was declined on the phone.",
    NOT_ENOUGH_FUNDS: "Not enough money on the mobile money account.",
    PAYER_NOT_FOUND: "This number has no mobile money account.",
    EXPIRED: "The payment request expired before it was approved.",
  };
  return map[String(code || "").toUpperCase()] || "The payment was not completed.";
};

// ---------- public ----------
const ensureConfigured = (method) => {
  if (!isConfigured(method)) throw httpError(`${NAMES[method]} payments are not available yet. Please choose another payment method.`, 503);
};

// Sends the payment prompt to the phone. Returns the provider's reference.
const requestPayment = async (method, { amount, phone, externalId, note }) => {
  ensureConfigured(method);
  return method === "mtn_momo" ? mtnRequest({ amount, phone, externalId, note }) : airtelRequest({ amount, phone, externalId, note });
};

// -> { status: "pending" | "successful" | "failed", reason? }
const paymentStatus = async (method, ref) => {
  ensureConfigured(method);
  return method === "mtn_momo" ? mtnStatus(ref) : airtelStatus(ref);
};

const resetTokens = () => Object.keys(tokens).forEach((k) => delete tokens[k]);

module.exports = { isConfigured, requestPayment, paymentStatus, resetTokens };
