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
    const message = err.code === "LIMIT_FILE_SIZE" ? "Image too large (max 5MB)" : err.message;
    error = { message, statusCode: 400 };
  }

  let statusCode = error.statusCode || err.statusCode || (res.statusCode >= 400 ? res.statusCode : 500);
  if (!Number.isInteger(statusCode) || statusCode < 400) statusCode = 500;
  let message = error.message || "Server Error";
  // Never leak internal error details (DB errors, stack info) in production.
  if (statusCode >= 500) {
    console.error(err);
    if (process.env.NODE_ENV === "production") message = "Server Error";
  }
  res.status(statusCode).json({
    success: false,
    error: message,
    ...(typeof err.retryAfter === "number" && { retryAfter: err.retryAfter }),
    ...(process.env.NODE_ENV === "development" && { stack: err.stack }),
  });
};

module.exports = errorHandler;
