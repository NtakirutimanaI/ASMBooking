const mongoose = require("mongoose");

// Proof that a user accepted one published policy version.
const policyAcceptanceSchema = new mongoose.Schema(
  {
    user: { type: String, required: true, index: true },
    policy: { type: String, required: true, index: true },
    type: { type: String, required: true },
    version: { type: Number, required: true },
    channel: { type: String, enum: ["mobile", "web", "registration"], default: "mobile" },
    acceptedAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);
policyAcceptanceSchema.index({ user: 1, policy: 1 }, { unique: true });

module.exports = mongoose.model("PolicyAcceptance", policyAcceptanceSchema);
