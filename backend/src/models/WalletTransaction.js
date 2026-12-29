const mongoose = require("mongoose");

// Money movements: passenger top-ups and ride payments; driver trip shares, cash debt
// and debt payments (utils/settlement.js).
// amount is always positive; type tells the direction.
const walletTransactionSchema = new mongoose.Schema(
  {
    // The account; none only for the cash payment of a street ride (a passenger without the app).
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: function () { return !this.streetRide; }, index: true },
    streetRide: { type: Boolean, default: undefined },
    type: { type: String, enum: ["topup", "ride_payment", "ride_share", "cash_debt", "debt_payment", "withdrawal"], required: true },
    method: { type: String, enum: ["mtn_momo", "airtel_money", "cash", "wallet", "manual"], required: true },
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
    debtAfter: { type: Number },
    note: { type: String, maxlength: 200 },
    confirmedBy: { type: String },
  },
  { timestamps: true }
);

module.exports = mongoose.model("WalletTransaction", walletTransactionSchema);
