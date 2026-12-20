// Validates security-sensitive configuration at startup.
// Fails fast instead of running with a missing or weak JWT secret.

const MIN_PROD_SECRET_LENGTH = 32;

const validateEnv = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not set. Add a long random value to backend/.env (see .env.example).");
  }
  if (process.env.NODE_ENV === "production" && secret.length < MIN_PROD_SECRET_LENGTH) {
    throw new Error(`JWT_SECRET must be at least ${MIN_PROD_SECRET_LENGTH} characters in production.`);
  }
  if (!process.env.JWT_EXPIRE) process.env.JWT_EXPIRE = "7d";
  if (process.env.NODE_ENV === "production" && (process.env.CLIENT_URL || "*") === "*") {
    console.warn("[security] CLIENT_URL is '*' in production. Set it to your admin/web origin(s), comma-separated.");
  }
};

module.exports = { validateEnv };
