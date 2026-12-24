// Changes queued on a phone while offline are sent with an Idempotency-Key header.
// If the same change arrives again (the first answer was lost on a weak connection),
// the first answer is replayed and nothing is saved twice. Kept for 24 hours.
const crypto = require("crypto");

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX = 20000;
const seen = new Map(); // key -> { at, status, body } (body null while the first request runs)

const prune = () => {
  const now = Date.now();
  for (const [k, v] of seen) {
    if (now - v.at > TTL_MS || seen.size > MAX) seen.delete(k);
    else break; // Map keeps insertion order: the rest are newer
  }
};

module.exports = function idempotency(req, res, next) {
  const raw = req.get("Idempotency-Key");
  if (!raw || req.method === "GET" || !/^[\w.-]{8,80}$/.test(raw)) return next();
  // Scoped to the caller so one account can never replay another's answer.
  const key = crypto.createHash("sha256").update(`${req.get("Authorization") || ""}|${req.method}|${req.originalUrl}|${raw}`).digest("hex");
  prune();
  const hit = seen.get(key);
  if (hit) {
    if (!hit.body) return res.status(409).json({ success: false, error: "This change is already being saved." });
    return res.status(hit.status).set("Idempotent-Replay", "true").json(hit.body);
  }
  const entry = { at: Date.now(), status: 0, body: null };
  seen.set(key, entry);
  const json = res.json.bind(res);
  res.json = (body) => {
    // Only successful saves are remembered; a failed attempt may be retried.
    if (res.statusCode < 400) { entry.status = res.statusCode; entry.body = body; } else seen.delete(key);
    return json(body);
  };
  res.on("close", () => { if (!entry.body) seen.delete(key); });
  next();
};
