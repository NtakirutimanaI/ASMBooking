const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const asyncHandler = require("express-async-handler");
const User = require("../models/User");
const { state } = require("../utils/fallbackStore");

const dbReady = () => mongoose.connection.readyState === 1;

// Loads the current account for a verified token. The role always comes from
// the stored account, never from the token, so role changes and deletions
// take effect immediately.
// Deactivated and deleted accounts are treated as signed out.
const isApproved = (u) => u.isVerified === true || u.verificationStatus === "approved";
const toAccount = (u) => {
  if (!u || (u.accountStatus && u.accountStatus !== "active")) return null;
  const suspended = u.role === "driver" && u.driverStatus === "suspended";
  return { id: String(u._id), role: u.role, name: u.name || "", approvedDriver: u.role === "driver" && isApproved(u) && !suspended, suspended };
};
const loadAccount = async (id) => {
  if (!id) return null;
  if (!dbReady()) return toAccount(state.users.find((x) => String(x._id) === String(id)));
  if (!mongoose.isValidObjectId(id)) return null;
  return toAccount(await User.findById(id).select("role name accountStatus isVerified verificationStatus driverStatus"));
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

// Drivers can only go online and handle rides after an administrator approved them.
const requireApprovedDriver = (req, res, next) => {
  if (req.user?.role === "driver" && !req.user.approvedDriver) {
    res.status(403);
    if (req.user.suspended) throw new Error("Your driver account is suspended. Please contact DIRECT RIDE support.");
    throw new Error("Your driver application is still waiting for approval.");
  }
  next();
};

module.exports = { protect, authorize, verifyToken, loadAccount, requireApprovedDriver };
