const mongoose = require("mongoose");

const safetyReportSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    ride: { type: mongoose.Schema.Types.ObjectId, ref: "Ride" },
    type: { type: String, enum: ["sos", "share_trip", "incident"], default: "sos" },
    message: { type: String, trim: true, maxlength: 500, default: "" },
    location: {
      type: { type: String, enum: ["Point"], default: "Point" },
      coordinates: { type: [Number], default: [0, 0] },
    },
    meta: { type: Object, default: {} },
  },
  { timestamps: true }
);

module.exports = mongoose.model("SafetyReport", safetyReportSchema);
