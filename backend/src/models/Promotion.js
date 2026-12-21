const mongoose = require("mongoose");

const promotionSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true },
    title: { type: String, trim: true },
    discountType: { type: String, enum: ["percent", "amount"], default: "percent" },
    discountValue: { type: Number, default: 0 },
    expiresAt: { type: Date },
    maxUses: { type: Number },
    uses: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
    campaign: { type: String, trim: true },
    // Passengers who already used this voucher (each passenger can use a voucher once).
    redeemedBy: [{ type: String }],
  },
  { timestamps: true }
);

module.exports = mongoose.model("Promotion", promotionSchema);
