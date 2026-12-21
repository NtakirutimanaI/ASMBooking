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
    // Vehicle category chosen by the passenger. The snapshot keeps the name and prices used for this
    // booking, so later category edits never change past or ongoing rides.
    vehicleCategory: { type: String, trim: true, lowercase: true, maxlength: 40 },
    vehicleCategoryId: { type: String },
    categorySnapshot: {
      name: { type: String },
      capacity: { type: Number },
      baseFare: { type: Number },
      pricePerKm: { type: Number },
      pricePerMinute: { type: Number },
      minimumFare: { type: Number },
      currency: { type: String },
    },
    passengers: { type: Number, min: 1, max: 60 },
    vehicle: { type: String },
    assignedByAdmin: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["requested", "assigned", "time_proposed", "accepted", "arrived", "picked_up", "in_progress", "completed", "cancelled"],
      default: "requested",
    },
    // New rides use mtn_momo, airtel_money, cash or wallet. "card" and "mobile_money"
    // are kept only so older rides stored with them remain valid.
    paymentMethod: { type: String, enum: ["mtn_momo", "airtel_money", "cash", "wallet", "card", "mobile_money"], default: "cash" },
    // processing: a mobile money request is waiting for the passenger's approval on their phone.
    paymentStatus: { type: String, enum: ["pending", "processing", "paid", "failed"], default: "pending" },
    voucherCode: { type: String, trim: true, uppercase: true },
    discount: { type: Number, default: 0, min: 0 },
    amountPaid: { type: Number, min: 0 },
    paymentReference: { type: String },
    paymentError: { type: String, trim: true, maxlength: 200 },
    paidAt: { type: Date },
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
rideSchema.index({ vehicleCategory: 1 });

module.exports = mongoose.model("Ride", rideSchema);
