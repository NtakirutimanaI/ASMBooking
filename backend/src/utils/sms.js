// Sends text messages (verification codes, account notices).
//
// Configure one provider in backend/.env:
//   SMS_PROVIDER=africastalking  + AT_USERNAME, AT_API_KEY, optional AT_SENDER_ID
//   SMS_PROVIDER=twilio          + TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM
//
// Without a provider:
//   - development: the message is printed in the backend terminal ("console" delivery),
//   - test: the message is kept in `outbox` for the automated tests,
//   - production: sending fails with 503, so nothing pretends to have been sent.
const { maskPhone } = require("./phone");

const outbox = [];

const provider = () => String(process.env.SMS_PROVIDER || "").trim().toLowerCase();

const deliveryMode = () => {
  if (provider() === "africastalking" && process.env.AT_USERNAME && process.env.AT_API_KEY) return "sms";
  if (provider() === "twilio" && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM) return "sms";
  if (process.env.NODE_ENV === "test") return "test";
  if (process.env.NODE_ENV !== "production") return "console";
  return "none";
};

const serviceError = (message, status = 503) => {
  const err = new Error(message);
  err.statusCode = status;
  return err;
};

const sendViaAfricasTalking = async (to, message) => {
  const sandbox = process.env.AT_USERNAME === "sandbox";
  const url = sandbox
    ? "https://api.sandbox.africastalking.com/version1/messaging"
    : "https://api.africastalking.com/version1/messaging";
  const form = new URLSearchParams({ username: process.env.AT_USERNAME, to, message });
  if (process.env.AT_SENDER_ID) form.set("from", process.env.AT_SENDER_ID);
  const res = await fetch(url, {
    method: "POST",
    headers: { apiKey: process.env.AT_API_KEY, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  const json = await res.json().catch(() => ({}));
  const recipient = json?.SMSMessageData?.Recipients?.[0];
  if (!res.ok || !recipient || !/success/i.test(recipient.status || "")) {
    throw serviceError("The SMS could not be sent. Please try again later.", 502);
  }
};

const sendViaTwilio = async (to, message) => {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64");
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: to, From: process.env.TWILIO_FROM, Body: message }).toString(),
  });
  if (!res.ok) throw serviceError("The SMS could not be sent. Please try again later.", 502);
};

// Returns the delivery mode used ("sms", "console" or "test").
const sendSms = async (to, message) => {
  const mode = deliveryMode();
  if (mode === "sms") {
    if (provider() === "twilio") await sendViaTwilio(to, message);
    else await sendViaAfricasTalking(to, message);
    return mode;
  }
  if (mode === "test") {
    outbox.push({ to, message, at: Date.now() });
    if (outbox.length > 200) outbox.shift();
    return mode;
  }
  if (mode === "console") {
    console.log(`[DEV SMS -> ${maskPhone(to)}] ${message}`);
    return mode;
  }
  throw serviceError("SMS delivery is not configured on the server.");
};

// Best effort: used for notices that must never block the main action.
const trySendSms = async (to, message) => {
  if (!to) return null;
  try { return await sendSms(to, message); } catch { return null; }
};

module.exports = { sendSms, trySendSms, deliveryMode, outbox };
