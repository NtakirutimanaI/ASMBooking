const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const validator = require("validator");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must be at least 2 characters"],
      maxlength: [50, "Name cannot exceed 50 characters"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      validate: {
        validator: validator.isEmail,
        message: "Please provide a valid email",
      },
    },
    phone: {
      type: String,
      // Google accounts add their phone number after signing in.
      required: [function () { return this.authProvider !== "google"; }, "Phone number is required"],
      trim: true,
      validate: {
        validator: function (v) {
          if (!v && this.authProvider === "google") return true;
          return /^\+?[\d\s\-\(\)]{7,20}$/.test(v);
        },
        message: "Please provide a valid phone number",
      },
    },
    password: {
      type: String,
      required: [function () { return this.authProvider !== "google"; }, "Password is required"],
      minlength: [6, "Password must be at least 6 characters"],
      select: false,
    },
    role: {
      type: String,
      enum: ["passenger", "driver", "admin"],
      default: "passenger",
    },
    profileImage: { type: String },
    phoneVerified: { type: Boolean, default: false },
    authProvider: { type: String, enum: ["password", "google"], default: "password" },
    googleId: { type: String, index: true, sparse: true },
    language: { type: String, enum: ["en", "rw", "fr"], default: "en" },
    notificationPrefs: {
      rideUpdates: { type: Boolean, default: true },
      promotions: { type: Boolean, default: true },
      sms: { type: Boolean, default: true },
      email: { type: Boolean, default: true },
    },
    accountStatus: { type: String, enum: ["active", "deactivated", "deleted"], default: "active" },
    // In-app wallet (RWF). Changed only through the wallet helpers, which keep a transaction log.
    walletBalance: { type: Number, default: 0, min: 0 },
    deactivatedAt: { type: Date },
    deletedAt: { type: Date },
    plateNumber: { type: String, trim: true, maxlength: 30 },
    vehicleModel: { type: String, trim: true, maxlength: 60 },
    driverCode: { type: String, trim: true, uppercase: true, unique: true, sparse: true },
    isVerified: { type: Boolean, default: false },
    verificationStatus: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    isOnline: { type: Boolean, default: false },
    availabilityFrom: { type: String, default: "08:00" },
    availabilityTo: { type: String, default: "18:00" },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    totalRides: { type: Number, default: 0 },
    fcmToken: { type: String },
    socketId: { type: String },
    lastLocation: {
      type: { type: String, enum: ["Point"], default: "Point" },
      coordinates: { type: [Number], default: [0, 0] },
    },
  },
  { timestamps: true }
);

userSchema.index({ lastLocation: "2dsphere" });

userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  this.password = await bcrypt.hash(this.password, parseInt(process.env.BCRYPT_SALT_ROUNDS) || 12);
  next();
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model("User", userSchema);
