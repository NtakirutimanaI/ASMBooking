const errorHandler = (err, req, res, next) => {
  let error = { ...err };
  error.message = err.message;

  if (err.name === "CastError") {
    error = { message: "Resource not found", statusCode: 404 };
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || "field";
    error = { message: `Duplicate ${field} entered`, statusCode: 400 };
  }

  if (err.name === "ValidationError") {
    const message = Object.values(err.errors || {}).map((val) => val.message);
    error = { message: message.length ? message : "Validation failed", statusCode: 400 };
  }

  if (err.name === "JsonWebTokenError") {
    error = { message: "Invalid token", statusCode: 401 };
  }

  if (err.name === "TokenExpiredError") {
    error = { message: "Token expired", statusCode: 401 };
  }

  if (err.name === "MulterError") {
    const message = err.code === "LIMIT_FILE_SIZE" ? "File too large (max 8 MB)" : err.message;
    error = { message, statusCode: 400 };
  }

  let statusCode = error.statusCode || err.statusCode || (res.statusCode >= 400 ? res.statusCode : 500);
  if (!Number.isInteger(statusCode) || statusCode < 400) statusCode = 500;
  let message = error.message || "Server Error";
  // Never leak internal error details (DB errors, stack info) in production.
  // Errors raised on purpose carry a string code (e.g. ROUTE_SERVICE_UNAVAILABLE): their message is safe to show.
  const publicCode = typeof err.code === "string" && /^[A-Z][A-Z0-9_]+$/.test(err.code) && (err.statusCode || statusCode < 500) ? err.code : null;
  if (statusCode >= 500 && !publicCode) {
    console.error(err);
    if (process.env.NODE_ENV === "production") message = "Server Error";
  }
  res.status(statusCode).json({
    success: false,
    error: message,
    ...(publicCode && { code: publicCode }),
    // Details for errors raised on purpose with a public code (e.g. the list of missing fields).
    ...(publicCode && err.data && typeof err.data === "object" && { data: err.data }),
    ...(typeof err.retryAfter === "number" && { retryAfter: err.retryAfter }),
    ...(process.env.NODE_ENV === "development" && { stack: err.stack }),
  });
};

module.exports = errorHandler;
