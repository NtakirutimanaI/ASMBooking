const helmet = require("helmet");
const cors = require("cors");
const { RateLimiterMemory } = require("rate-limiter-flexible");
const xss = require("xss");

const rateLimiter = new RateLimiterMemory({
  points: parseInt(process.env.RATE_LIMIT_MAX) || 1000,
  duration: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 60,
});

const rateLimitMiddleware = (req, res, next) => {
  if (process.env.DISABLE_RATE_LIMIT === "1" || process.env.NODE_ENV !== "production") return next();
  rateLimiter
    .consume(req.ip)
    .then(() => next())
    .catch(() => {
      res.status(429).json({ success: false, error: "Too many requests, please try again later" });
    });
};

const xssSanitize = (req, res, next) => {
  if (req.body) {
    for (const key of Object.keys(req.body)) {
      if (typeof req.body[key] === "string") {
        req.body[key] = xss(req.body[key]);
      }
    }
  }
  if (req.query) {
    for (const key of Object.keys(req.query)) {
      if (typeof req.query[key] === "string") {
        req.query[key] = xss(req.query[key]);
      }
    }
  }
  next();
};

module.exports = { helmet, cors, rateLimitMiddleware, xssSanitize };
