const mongoose = require("mongoose");

// A stretch of road whose surface and condition were checked by staff. Only recorded
// sections add road surcharges; roads with no record are priced as "not verified" (no surcharge).
const roadSectionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    surface: { type: String, enum: ["paved", "unpaved"], required: true },
    condition: { type: String, enum: ["good", "poor", "rough", "very_difficult"], required: true },
    classification: { type: String, enum: ["paved", "gravel_good", "dirt_poor", "rough", "very_difficult"], required: true },
    points: { type: [[Number]], required: true }, // the road as a line: [[lng, lat], ...]
    widthMeters: { type: Number, default: 60 },
    notes: { type: String, trim: true, maxlength: 300 },
    active: { type: Boolean, default: true },
    verifiedBy: { type: String },
    verifiedAt: { type: Date },
    createdBy: { type: String },
    updatedBy: { type: String },
  },
  { timestamps: true }
);

module.exports = mongoose.model("RoadSection", roadSectionSchema);
