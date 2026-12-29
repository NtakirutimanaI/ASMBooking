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
      // Optional: email sign-ups and Google accounts add their number later (profile or admin).
      trim: true,
      validate: {
        validator: function (v) {
          if (!v) return true;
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
    emailVerified: { type: Boolean, default: false },
    country: { type: String, trim: true, uppercase: true, maxlength: 2 }, // ISO code, e.g. RW
    // Saved way to pay, prefilled when paying (mobile money number only for MoMo / Airtel).
    paymentPrefs: { method: { type: String, default: "" }, phone: { type: String, default: "" } },
    allowDriverCalls: { type: Boolean, default: true }, // off: drivers don't get the phone number
    favoritePlaces: { type: mongoose.Schema.Types.Mixed, default: () => ({}) }, // { home, work, school }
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
    // Drivers: money owed to DIRECT RIDE from cash trips ("debt"), cleared by debt payments.
    cashDebt: { type: Number, default: 0, min: 0 },
    deactivatedAt: { type: Date },
    deletedAt: { type: Date },
    plateNumber: { type: String, trim: true, maxlength: 30 },
    vehicleModel: { type: String, trim: true, maxlength: 60 },
    driverCode: { type: String, trim: true, uppercase: true, unique: true, sparse: true },
    isVerified: { type: Boolean, default: false },
    verificationStatus: { type: String, enum: ["draft", "pending", "approved", "rejected", "corrections_requested"], default: "pending" },
    driverStatus: { type: String, enum: ["active", "suspended"], default: "active" },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    isOnline: { type: Boolean, default: false },
    availabilityFrom: { type: String, default: "08:00" },
    // Driver > Availability: the kinds of service the driver takes (car, van, bike, auto).
    preferredServices: { type: [String], enum: ["car", "van", "bike", "auto"], default: undefined },
    availabilityTo: { type: String, default: "18:00" },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    totalRides: { type: Number, default: 0 },
    fcmToken: { type: String },
    socketId: { type: String },
    lastSeen: { type: Date },
    lastLocation: {
      type: { type: String, enum: ["Point"], default: "Point" },
      coordinates: { type: [Number], default: [0, 0] },
      heading: { type: Number, min: 0, max: 360 }, // the way the car faces, for the passenger map
      updatedAt: { type: Date },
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
