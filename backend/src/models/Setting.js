const mongoose = require("mongoose");

const settingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    value: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

settingSchema.statics.PRICING_DEFAULT = {
  commissionRate: 0.2,
  categories: [
    { category: "car", baseFare: 2300, pricePerKm: 2100, pricePerMinute: 0, minimumFare: 1000, waitingFeePerMinute: 0, airportSurcharge: 0 },
    { category: "van", baseFare: 3500, pricePerKm: 2600, pricePerMinute: 0, minimumFare: 1500, waitingFeePerMinute: 0, airportSurcharge: 0 },
    { category: "bike", baseFare: 1200, pricePerKm: 1200, pricePerMinute: 0, minimumFare: 800, waitingFeePerMinute: 0, airportSurcharge: 0 },
  ],
};

module.exports = mongoose.model("Setting", settingSchema);
