const mongoose = require("mongoose");

// A fare shown to a passenger. Booking with its id keeps exactly this price.
const fareQuoteSchema = new mongoose.Schema(
  {
    quoteId: { type: String, required: true, unique: true },
    user: { type: String, required: true },
    category: { type: String },
    data: { type: mongoose.Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

fareQuoteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("FareQuote", fareQuoteSchema);
