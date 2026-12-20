const bcrypt = require("bcryptjs");
const crypto = require("crypto");

const saltRounds = () => parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 12;

// bcrypt hashes look like $2a$12$... / $2b$... / $2y$...
const isHashed = (value) => typeof value === "string" && /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(value);

const hashPassword = (plain) => bcrypt.hash(String(plain), saltRounds());
const hashPasswordSync = (plain) => bcrypt.hashSync(String(plain), saltRounds());

const timingSafeEqualStr = (a, b) => {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) {
    crypto.timingSafeEqual(ba, ba);
    return false;
  }
  return crypto.timingSafeEqual(ba, bb);
};

// Verifies a candidate password. `stored` should be a bcrypt hash; a legacy
// plaintext value (old offline-mode data) is still accepted once so the caller
// can upgrade it to a hash. Returns { ok, needsRehash }.
const verifyPassword = async (candidate, stored) => {
  if (typeof candidate !== "string" || !candidate || typeof stored !== "string" || !stored) {
    return { ok: false, needsRehash: false };
  }
  if (isHashed(stored)) return { ok: await bcrypt.compare(candidate, stored), needsRehash: false };
  const ok = timingSafeEqualStr(candidate, stored);
  return { ok, needsRehash: ok };
};

module.exports = { isHashed, hashPassword, hashPasswordSync, verifyPassword };
