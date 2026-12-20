const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const asyncHandler = require("express-async-handler");
const User = require("../models/User");
const { state } = require("../utils/fallbackStore");

const dbReady = () => mongoose.connection.readyState === 1;

// Loads the current account for a verified token. The role always comes from
// the stored account, never from the token, so role changes and deletions
// take effect immediately.
const loadAccount = async (id) => {
  if (!id) return null;
  if (!dbReady()) {
    const u = state.users.find((x) => String(x._id) === String(id));
    return u ? { id: String(u._id), role: u.role, name: u.name || "" } : null;
  }
  if (!mongoose.isValidObjectId(id)) return null;
  const u = await User.findById(id).select("role name");
  return u ? { id: String(u._id), role: u.role, name: u.name || "" } : null;
};

const verifyToken = (token) => jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });

const protect = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    res.status(401);
    throw new Error("Not authorized, no token");
  }
  let decoded;
  try {
    decoded = verifyToken(header.slice(7).trim());
  } catch (error) {
    res.status(401);
    throw new Error("Not authorized, token failed");
  }
  const account = await loadAccount(decoded.id);
  if (!account) {
    res.status(401);
    throw new Error("Session invalid. Please login again.");
  }
  req.user = account;
  return next();
});

const authorize = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    res.status(403);
    throw new Error("Not authorized to access this route");
  }
  next();
};

module.exports = { protect, authorize, verifyToken, loadAccount };
