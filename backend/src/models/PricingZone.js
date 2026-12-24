const mongoose = require("mongoose");

// A geographical pricing area: Kigali City or a province (level "region"), a district or
// sector (matched by name), or a custom area drawn as a circle or polygon.
const pricingZoneSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 60 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    nameRw: { type: String, trim: true, maxlength: 80 },
    level: { type: String, enum: ["region", "district", "sector", "custom"], required: true },
    region: { type: String, enum: ["kigali", "south", "east", "north", "west"], required: true },
    district: { type: String, trim: true, maxlength: 60 },
    sector: { type: String, trim: true, maxlength: 60 },
    shape: {
      type: { type: String, enum: ["admin", "circle", "polygon"], default: "admin" },
      center: { type: [Number] }, // [lng, lat]
      radiusKm: { type: Number },
      points: { type: [[Number]] }, // [[lng, lat], ...]
    },
    priority: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
    createdBy: { type: String },
    updatedBy: { type: String },
  },
  { timestamps: true }
);

module.exports = mongoose.model("PricingZone", pricingZoneSchema);
