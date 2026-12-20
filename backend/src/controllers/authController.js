const User = require("../models/User");
const jwt = require("jsonwebtoken");
const asyncHandler = require("express-async-handler");
const mongoose = require("mongoose");
const { state, makeId } = require("../utils/fallbackStore");

const generateToken = (id, role, name) => jwt.sign({ id, role, name }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRE });
const dbReady = () => mongoose.connection.readyState === 1;

exports.register = asyncHandler(async (req, res) => {
  const { name, email, phone, password } = req.body;
  if (!dbReady()) {
    const exists = state.users.find((u) => u.email.toLowerCase() === String(email).toLowerCase());
    if (exists) { res.status(400); throw new Error("User already exists with this email"); }
    const user = { _id: makeId("user"), name, email: String(email).toLowerCase(), phone, password, role: "passenger", isOnline: false, profileImage: "" };
    state.users.push(user);
    return res.status(201).json({ success: true, data: { _id: user._id, name: user.name, email: user.email, phone: user.phone, role: user.role, profileImage: "", token: generateToken(user._id, user.role, user.name) } });
  }
  const exists = await User.findOne({ email });
  if (exists) { res.status(400); throw new Error("User already exists with this email"); }
  const user = await User.create({ name, email, phone, password, role: "passenger" });
  res.status(201).json({ success: true, data: { _id: user._id, name: user.name, email: user.email, phone: user.phone, role: user.role, profileImage: user.profileImage || "", token: generateToken(user._id, user.role, user.name) } });
});

exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!dbReady()) {
    const u = state.users.find((x) => x.email.toLowerCase() === String(email).toLowerCase() && x.password === String(password));
    if (!u) { res.status(401); throw new Error("Invalid email or password"); }
    return res.json({ success: true, data: { _id: u._id, name: u.name, email: u.email, phone: u.phone, role: u.role, profileImage: u.profileImage || "", token: generateToken(u._id, u.role, u.name) } });
  }
  const user = await User.findOne({ email }).select("+password");
  if (!user || !(await user.comparePassword(password))) { res.status(401); throw new Error("Invalid email or password"); }
  res.json({ success: true, data: { _id: user._id, name: user.name, email: user.email, phone: user.phone, role: user.role, profileImage: user.profileImage || "", token: generateToken(user._id, user.role, user.name) } });
});

exports.getProfile = asyncHandler(async (req, res) => {
  if (!dbReady()) {
    const u = state.users.find((x) => x._id === req.user.id);
    if (!u) { res.status(401); throw new Error("Session invalid. Please login again."); }
    return res.json({ success: true, data: { _id: u._id, name: u.name, email: u.email, phone: u.phone, role: u.role, profileImage: u.profileImage || "" } });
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

exports.updateProfile = asyncHandler(async (req, res) => {
  const uploadedImage = await uploadProfileImage(req.file);
  if (!dbReady()) {
    const u = state.users.find((x) => x._id === req.user.id);
    if (!u) { res.status(404); throw new Error("User not found"); }
    ["name", "phone"].forEach((f) => { if (req.body[f] !== undefined) u[f] = req.body[f]; });
    if (uploadedImage) u.profileImage = uploadedImage;
    if (req.body.password) u.password = req.body.password;
    return res.json({ success: true, data: { _id: u._id, name: u.name, email: u.email, phone: u.phone, role: u.role, profileImage: u.profileImage || "" } });
  }
  const user = await User.findById(req.user.id);
  if (!user) { res.status(404); throw new Error("User not found"); }
  ["name", "phone", "profileImage"].forEach((field) => { if (req.body[field] !== undefined) user[field] = req.body[field]; });
  if (uploadedImage) user.profileImage = uploadedImage;
  if (req.body.password) user.password = req.body.password;
  await user.save();
  res.json({ success: true, data: { _id: user._id, name: user.name, email: user.email, phone: user.phone, role: user.role, profileImage: user.profileImage || "" } });
});
