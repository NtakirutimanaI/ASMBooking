const mongoose = require("mongoose");

const rideSchema = new mongoose.Schema(
  {
    passenger: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    pickup: {
      address: { type: String, required: true, trim: true },
      coordinates: { type: [Number], required: true },
    },
    dropoff: {
      address: { type: String, required: true, trim: true },
      coordinates: { type: [Number], required: true },
    },
    fare: { type: Number, required: [true, "Fare is required"], min: [0, "Fare cannot be negative"] },
    distance: { type: Number },
    duration: { type: Number },
    status: {
      type: String,
      enum: ["requested", "accepted", "arrived", "picked_up", "in_progress", "completed", "cancelled"],
      default: "requested",
    },
    paymentMethod: { type: String, enum: ["cash", "card", "wallet"], default: "cash" },
    paymentStatus: { type: String, enum: ["pending", "paid", "failed"], default: "pending" },
    cancelledBy: { type: String, enum: ["passenger", "driver", "admin"] },
    cancellationReason: { type: String, trim: true, maxlength: [200, "Cancellation reason too long"] },
    ratedByPassenger: { type: Boolean, default: false },
    ratedByDriver: { type: Boolean, default: false },
    rideStartTime: { type: Date },
    rideEndTime: { type: Date },
  },
  { timestamps: true }
);

rideSchema.index({ status: 1 });
rideSchema.index({ passenger: 1 });
rideSchema.index({ driver: 1 });

module.exports = mongoose.model("Ride", rideSchema);
