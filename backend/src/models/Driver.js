const mongoose = require("mongoose");

const driverSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    licenseNumber: {
      type: String,
      required: [true, "License number is required"],
      trim: true,
    },
    vehicleType: {
      type: String,
      enum: ["bike", "car", "auto", "van"],
      required: [true, "Vehicle type is required"],
    },
    vehicleModel: { type: String, required: [true, "Vehicle model is required"] },
    vehicleNumber: { type: String, required: [true, "Vehicle number is required"] },
    vehicleColor: { type: String, required: [true, "Vehicle color is required"] },
    isAvailable: { type: Boolean, default: false },
    isOnline: { type: Boolean, default: false },
    isVerified: { type: Boolean, default: false },
    currentLocation: {
      type: { type: String, enum: ["Point"], default: "Point" },
      coordinates: { type: [Number], default: [0, 0] },
    },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    totalRides: { type: Number, default: 0 },
    earnings: { type: Number, default: 0 },
    documents: {
      licenseImage: { type: String },
      vehicleRegistration: { type: String },
      insurance: { type: String },
    },
  },
  { timestamps: true }
);

driverSchema.index({ currentLocation: "2dsphere" });

module.exports = mongoose.model("Driver", driverSchema);
