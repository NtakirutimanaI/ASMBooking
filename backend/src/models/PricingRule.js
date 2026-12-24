const mongoose = require("mongoose");

const surcharge = { percent: { type: Number, default: 0 }, fixed: { type: Number, default: 0 } };
const window = { enabled: { type: Boolean, default: false }, start: { type: String }, end: { type: String }, ...surcharge };
const road = { percent: { type: Number, default: 0 }, fixed: { type: Number, default: 0 }, perKm: { type: Number, default: 0 }, minKm: { type: Number, default: 0 } };

// Prices for one zone and one vehicle category ("*" = every category in the zone).
// Published rules are never edited: a change is a new draft that replaces the published one
// when it is published (same lineage, next version). History is kept.
const pricingRuleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    zone: { type: String, required: true },
    category: { type: String, required: true, default: "*" },
    status: { type: String, enum: ["draft", "published", "inactive"], default: "draft", index: true },
    lineage: { type: String },
    version: { type: Number, default: 0 },
    replaces: { type: String },
    prices: {
      baseFare: { type: Number, default: 0 },
      pricePerKm: { type: Number, default: 0 },
      pricePerMinute: { type: Number, default: 0 },
      minimumFare: { type: Number, default: 0 },
      waitingFeePerMinute: { type: Number, default: 0 },
      freeWaitingMinutes: { type: Number, default: 0 },
      extraPassengerFee: { type: Number, default: 0 },
      includedPassengers: { type: Number, default: 0 },
      luggageFee: { type: Number, default: 0 },
      longDistanceAfterKm: { type: Number, default: 0 },
      longDistancePerKm: { type: Number, default: 0 },
    },
    time: {
      night: window,
      lateNight: window,
      weekend: { enabled: { type: Boolean, default: false }, ...surcharge },
      holiday: { enabled: { type: Boolean, default: false }, ...surcharge, dates: { type: [String], default: [] } },
    },
    road: { paved: road, gravel_good: road, dirt_poor: road, rough: road, very_difficult: road },
    effectiveFrom: { type: Date },
    effectiveTo: { type: Date },
    createdBy: { type: String },
    updatedBy: { type: String },
    publishedBy: { type: String },
    publishedAt: { type: Date },
    deactivatedBy: { type: String },
    deactivatedAt: { type: Date },
  },
  { timestamps: true }
);

pricingRuleSchema.index({ zone: 1, category: 1, status: 1 });

module.exports = mongoose.model("PricingRule", pricingRuleSchema);
