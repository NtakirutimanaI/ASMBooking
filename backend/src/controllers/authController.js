const User = require("../models/User");
const jwt = require("jsonwebtoken");
const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const { state, makeId } = require("../utils/fallbackStore");
const { hashPassword, verifyPassword } = require("../utils/passwords");
const { recordLoginFailure, recordLoginSuccess } = require("../middleware/security");

const generateToken = (id, role, name) =>
  jwt.sign({ id: String(id), role, name }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRE || "7d", algorithm: "HS256" });
const dbReady = () => mongoose.connection.readyState === 1;

const publicUser = (u) => ({ _id: u._id, name: u.name, email: u.email, phone: u.phone, role: u.role, profileImage: u.profileImage || "" });
const withToken = (u) => ({ ...publicUser(u), token: generateToken(u._id, u.role, u.name) });

exports.register = asyncHandler(async (req, res) => {
  const { name, email, phone, password } = req.body;
  const emailLower = String(email).toLowerCase();
  if (!dbReady()) {
    const exists = state.users.find((u) => String(u.email).toLowerCase() === emailLower);
    if (exists) { res.status(400); throw new Error("User already exists with this email"); }
    // Self-registration always creates a passenger account.
    const user = { _id: makeId("user"), name, email: emailLower, phone, password: await hashPassword(password), role: "passenger", isOnline: false, profileImage: "", createdAt: new Date().toISOString() };
    state.users.push(user);
    return res.status(201).json({ success: true, data: withToken(user) });
  }
  const exists = await User.findOne({ email: emailLower });
  if (exists) { res.status(400); throw new Error("User already exists with this email"); }
  const user = await User.create({ name, email: emailLower, phone, password, role: "passenger" });
  res.status(201).json({ success: true, data: withToken(user) });
});

exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const emailLower = String(email).toLowerCase();
  const fail = async () => { await recordLoginFailure(req); res.status(401); throw new Error("Invalid email or password"); };

  if (!dbReady()) {
    const u = state.users.find((x) => String(x.email).toLowerCase() === emailLower);
    const { ok, needsRehash } = await verifyPassword(String(password), u?.password);
    if (!u || !ok) return fail();
    if (needsRehash) u.password = await hashPassword(password);
    await recordLoginSuccess(req);
    return res.json({ success: true, data: withToken(u) });
  }
  const user = await User.findOne({ email: emailLower }).select("+password");
  if (!user || !user.password || !(await user.comparePassword(String(password)))) return fail();
  await recordLoginSuccess(req);
  res.json({ success: true, data: withToken(user) });
});

exports.getProfile = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const u = state.users.find((x) => String(x._id) === String(req.user.id));
    if (!u) { res.status(401); throw new Error("Session invalid. Please login again."); }
    return res.json({ success: true, data: publicUser(u) });
  }
  const user = await User.findById(req.user.id).select("-password");
  if (!user) { res.status(404); throw new Error("User not found"); }
  res.json({ success: true, data: user });
});

const uploadProfileImage = async (file) => {
  if (!file) return undefined;
  const cloudinary = require("../config/cloudinary");
  const dataUri = `data:${file.mimetype};base64,${file.buffer.toString("base64")}`;
  const uploaded = await cloudinary.uploader.upload(dataUri, {
    folder: "asmbooking/profiles",
    resource_type: "image",
    transformation: [{ width: 512, height: 512, crop: "fill", gravity: "face" }, { quality: "auto", fetch_format: "auto" }],
  });
  return uploaded.secure_url;
};

const requireCurrentPassword = async (req, res, storedHash, compare) => {
  if (!req.body.password) return;
  if (!req.body.currentPassword) { res.status(400); throw new Error("Current password is required to set a new password"); }
  const ok = await compare(String(req.body.currentPassword), storedHash);
  if (!ok) { res.status(401); throw new Error("Current password is incorrect"); }
};

exports.updateProfile = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const u = state.users.find((x) => String(x._id) === String(req.user.id));
    if (!u) { res.status(404); throw new Error("User not found"); }
    await requireCurrentPassword(req, res, u.password, async (c, s) => (await verifyPassword(c, s)).ok);
    const uploadedImage = await uploadProfileImage(req.file);
    ["name", "phone"].forEach((f) => { if (req.body[f] !== undefined) u[f] = req.body[f]; });
    if (uploadedImage) u.profileImage = uploadedImage;
    if (req.body.password) u.password = await hashPassword(req.body.password);
    return res.json({ success: true, data: publicUser(u) });
  }
  const user = await User.findById(req.user.id).select("+password");
  if (!user) { res.status(404); throw new Error("User not found"); }
  await requireCurrentPassword(req, res, user.password, (c) => user.comparePassword(c));
  const uploadedImage = await uploadProfileImage(req.file);
  ["name", "phone", "profileImage"].forEach((field) => { if (req.body[field] !== undefined) user[field] = req.body[field]; });
  if (uploadedImage) user.profileImage = uploadedImage;
  if (req.body.password) user.password = req.body.password; // hashed by the User pre-save hook
  await user.save();
  res.json({ success: true, data: publicUser(user) });
});
