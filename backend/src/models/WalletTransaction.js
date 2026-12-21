const mongoose = require("mongoose");

// Money movements of a passenger: wallet top-ups and ride payments.
// amount is always positive; type tells the direction.
const walletTransactionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, enum: ["topup", "ride_payment"], required: true },
    method: { type: String, enum: ["mtn_momo", "airtel_money", "cash", "wallet"], required: true },
    amount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ["pending", "completed", "failed"], default: "pending" },
    ride: { type: mongoose.Schema.Types.ObjectId, ref: "Ride" },
    phone: { type: String },
    providerRef: { type: String, index: true },
    balanceAfter: { type: Number },
    discount: { type: Number, default: 0 },
    voucherCode: { type: String },
    failureReason: { type: String, maxlength: 200 },
    completedAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model("WalletTransaction", walletTransactionSchema);
