const mongoose = require("mongoose");

const rideSchema = new mongoose.Schema(
  {
    passenger: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    pickup: {
      address: { type: String, required: true, trim: true },
      coordinates: { type: [Number], required: true },
      province: { type: String, trim: true },
      district: { type: String, trim: true },
      village: { type: String, trim: true },
    },
    dropoff: {
      address: { type: String, required: true, trim: true },
      coordinates: { type: [Number], required: true },
      province: { type: String, trim: true },
      district: { type: String, trim: true },
      village: { type: String, trim: true },
    },
    fare: { type: Number, required: [true, "Fare is required"], min: [0, "Fare cannot be negative"] },
    priceOnConfirmation: { type: Boolean, default: false },
    distance: { type: Number },
    duration: { type: Number },
    requestedTime: { type: String, trim: true },
    scheduledTime: { type: String, trim: true },
    proposedTime: { type: String, trim: true },
    driverNote: { type: String, trim: true, maxlength: 200 },
    assignedPlateNumber: { type: String, trim: true },
    assignedByAdmin: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["requested", "assigned", "time_proposed", "accepted", "arrived", "picked_up", "in_progress", "completed", "cancelled"],
      default: "requested",
    },
    paymentMethod: { type: String, enum: ["cash", "card", "wallet", "mobile_money"], default: "cash" },
    paymentStatus: { type: String, enum: ["pending", "paid", "failed"], default: "pending" },
    cancelledBy: { type: String, enum: ["passenger", "driver", "admin"] },
    cancellationReason: { type: String, trim: true, maxlength: [200, "Cancellation reason too long"] },
    // Trip start code: shown only to the passenger, verified when the driver starts the trip.
    // Excluded from queries by default; load explicitly with .select("+otp").
    otp: { type: String, select: false },
    pickupConfirmed: { type: Boolean, default: false },
    ratedByPassenger: { type: Boolean, default: false },
    ratedByDriver: { type: Boolean, default: false },
    statusHistory: [
      {
        status: { type: String },
        at: { type: Date, default: Date.now },
        by: { type: String },
        note: { type: String, trim: true, maxlength: 300 },
      },
    ],
    rideStartTime: { type: Date },
    rideEndTime: { type: Date },
  },
  { timestamps: true }
);

rideSchema.index({ status: 1 });
rideSchema.index({ passenger: 1 });
rideSchema.index({ driver: 1 });

module.exports = mongoose.model("Ride", rideSchema);
