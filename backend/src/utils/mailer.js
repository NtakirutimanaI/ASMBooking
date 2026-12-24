// Sends emails (sign-up verification codes).
//
// Configure one provider in backend/.env (no extra packages needed):
//   EMAIL_PROVIDER=resend    + RESEND_API_KEY,   EMAIL_FROM="DIRECT RIDE <no-reply@your-domain>"
//   EMAIL_PROVIDER=sendgrid  + SENDGRID_API_KEY, EMAIL_FROM=no-reply@your-domain
//
// Without a provider:
//   - development: the email is printed in the backend terminal ("console" delivery),
//   - test: the email is kept in `outbox` for the automated tests,
//   - production: sending fails with 503, so nothing pretends to have been sent.
const outbox = [];

const provider = () => String(process.env.EMAIL_PROVIDER || "").trim().toLowerCase();

const emailDeliveryMode = () => {
  if (provider() === "resend" && process.env.RESEND_API_KEY && process.env.EMAIL_FROM) return "email";
  if (provider() === "sendgrid" && process.env.SENDGRID_API_KEY && process.env.EMAIL_FROM) return "email";
  if (process.env.NODE_ENV === "test") return "test";
  if (process.env.NODE_ENV !== "production") return "console";
  return "none";
};

const serviceError = (message, status = 503) => Object.assign(new Error(message), { statusCode: status });

// "aline@example.com" -> "al***@example.com"
const maskEmail = (email) => {
  const [user, domain] = String(email || "").split("@");
  if (!domain) return "***";
  return `${user.slice(0, 2)}***@${domain}`;
};

const sendViaResend = async (to, subject, text) => {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text }),
  });
  if (!res.ok) throw serviceError("The email could not be sent. Please try again later.", 502);
};

const sendViaSendgrid = async (to, subject, text) => {
  const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: to }] }],
      from: { email: process.env.EMAIL_FROM.replace(/^.*<([^>]+)>.*$/, "$1"), name: "DIRECT RIDE" },
      subject,
      content: [{ type: "text/plain", value: text }],
    }),
  });
  if (!res.ok) throw serviceError("The email could not be sent. Please try again later.", 502);
};

// Returns the delivery mode used ("email", "console" or "test").
const sendEmail = async (to, subject, text) => {
  const mode = emailDeliveryMode();
  if (mode === "email") {
    if (provider() === "sendgrid") await sendViaSendgrid(to, subject, text);
    else await sendViaResend(to, subject, text);
    return mode;
  }
  if (mode === "test") {
    outbox.push({ to, subject, message: text, at: Date.now() });
    if (outbox.length > 200) outbox.shift();
    return mode;
  }
  if (mode === "console") {
    console.log(`[DEV EMAIL -> ${maskEmail(to)}] ${subject}: ${text}`);
    return mode;
  }
  throw serviceError("Email delivery is not configured on the server.");
};

module.exports = { sendEmail, emailDeliveryMode, maskEmail, outbox };
