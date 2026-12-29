// Turns any error (network, server, or a bug in the app) into one short, plain sentence for
// people using DIRECT RIDE. Messages written for people (e.g. "Wrong password") pass unchanged;
// technical text (TypeError, stack lines, Java class names, status codes...) never reaches the screen.

const GENERIC = "Something went wrong. Please try again.";
const NETWORK = "No internet connection. Check your connection and try again.";
const SLOW = "The server is taking too long to answer. Please try again.";
const SERVER = "Something went wrong on our side. Please try again in a moment.";

const NETWORK_RE = /network request failed|failed to fetch|networkerror|network error|no connection to the server|no internet|internet connection|needs the internet|econnrefused|econnreset|enotfound|socket hang up|unable to resolve host|connection (refused|reset|closed)/i;
const SLOW_RE = /\btimeout\b|timed out|took too long/i;
const SERVER_RE = /(status|error|code|failed)\W{0,3}5\d\d\b|internal server error|bad gateway|service unavailable|gateway time/i;
const TECH_RE = new RegExp([
  "TypeError", "ReferenceError", "SyntaxError", "RangeError", "EvalError", "URIError",
  "undefined is not", "null is not an object", "cannot read propert", "cannot set propert",
  "is not a function", "is not defined", "is not an object", "unexpected token", "json parse",
  "unexpected end of", "maximum call stack", "invariant violation", "com\\.facebook", "java\\.",
  "kotlin\\.", "exception", "cannot be cast", "nativemodule", "unhandled", "\\[object ",
  "\\.js:\\d+", "\\.kt:\\d+", "\\.java:\\d+", "\\bat \\S+ \\(", "request failed: \\d+",
].join("|"), "i");

export function friendlyErrorMessage(input) {
  const raw = typeof input === "string" ? input : input?.message || (input ? String(input) : "");
  const text = String(raw || "").trim();
  if (!text) return GENERIC;
  if (NETWORK_RE.test(text)) return NETWORK;
  if (SLOW_RE.test(text)) return SLOW;
  if (SERVER_RE.test(text)) return SERVER;
  if (TECH_RE.test(text) || text.length > 300 || /\n\s*at\s/.test(text)) return GENERIC;
  return text;
}

export const FRIENDLY = { GENERIC, NETWORK, SLOW, SERVER };
