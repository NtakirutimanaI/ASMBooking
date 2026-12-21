const mongoose = require("mongoose");

// One-time verification codes (phone verification, password reset).
// Only a hash of the code is stored; documents expire automatically.
const otpCodeSchema = new mongoose.Schema(
  {
    phone: { type: String, required: true, index: true },
    purpose: { type: String, required: true, enum: ["verify_phone", "reset_password"] },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

otpCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
otpCodeSchema.index({ phone: 1, purpose: 1 });

module.exports = mongoose.model("OtpCode", otpCodeSchema);
