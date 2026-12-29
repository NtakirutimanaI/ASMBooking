const mongoose = require("mongoose");

const rideSchema = new mongoose.Schema(
  {
    // Street rides (started by the driver for a passenger without the app) have no passenger
    // account: streetPassenger keeps the name and phone the driver typed.
    passenger: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: function () { return !this.streetRide; } },
    streetRide: { type: Boolean, default: undefined },
    streetPassenger: { name: { type: String, trim: true, maxlength: 80 }, phone: { type: String, trim: true, maxlength: 20 } },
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
    // How the fare was set (pricing engine snapshot): route, zones, rules and versions, breakdown.
    pricing: { type: mongoose.Schema.Types.Mixed },
    // Vehicle category chosen by the passenger. The snapshot keeps the name and prices used for this
    // booking, so later category edits never change past or ongoing rides.
    vehicleCategory: { type: String, trim: true, lowercase: true, maxlength: 40 },
    vehicleCategoryId: { type: String },
    categorySnapshot: {
      name: { type: String },
      fixedFare: { type: Number }, // the category's fixed price at booking (per day for RENT)
      service: { type: String },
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
    // Automatic dispatch (utils/rideSweeper.js): the matched driver must accept by `acceptBy`;
    // drivers who declined or did not answer are not offered this ride again.
    acceptBy: { type: Date },
    skippedDrivers: { type: [String], default: undefined },
    adminAlertedAt: { type: Date }, // administrators told once that the ride needs them
    remindedAt: { type: Date }, // pickup reminder sent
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
    // End Trip by the driver: when, and how the fare was shared (utils/settlement.js).
    settledAt: { type: Date },
    settlement: { type: mongoose.Schema.Types.Mixed },
    pickupConfirmed: { type: Boolean, default: false },
    // Airport shuttle: flight number / arrival info typed by the passenger, for the driver.
    flightDetails: { type: String, trim: true, maxlength: [250, "Flight details can be at most 250 characters"] },
    // RENT: when the passenger gives the car back ("YYYY-MM-DD HH:MM"); the pickup time is requestedTime.
    rentalUntil: { type: String, trim: true, maxlength: 16 },
    rentalDays: { type: Number, min: 1 }, // RENT with a price per day: the days charged
    returnTrip: { type: Boolean, default: false }, // OUTSIDE KIGALI: there and back, charged twice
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
    // Waiting and parking (utils/tripCharges.js). The rules in force when the ride was booked:
    chargePolicy: { type: mongoose.Schema.Types.Mixed },
    // Waiting at stops during the trip, started and ended by the driver.
    waitStops: [{ startedAt: { type: Date, required: true }, endedAt: { type: Date } }],
    // Parking paid by the driver, charged to the passenger at cost (no commission).
    parkingFees: [
      {
        amount: { type: Number, required: true, min: 0 },
        note: { type: String, trim: true, maxlength: 120 },
        receipt: { type: String }, // private file reference
        placeId: { type: String }, // a known place with a fee set by administrators
        airport: { type: Boolean },
        addedAt: { type: Date, default: Date.now },
        addedBy: { type: String },
        status: { type: String, enum: ["added", "removed"], default: "added" },
        removedBy: { type: String },
        removedReason: { type: String, trim: true, maxlength: 200 },
      },
    ],
    // Fare before extra charges, and the charges added when the trip ended.
    baseFare: { type: Number, min: 0 },
    extraCharges: { type: mongoose.Schema.Types.Mixed },
    // Payment made before the extra charges were added; the passenger then pays the difference.
    prepaid: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

rideSchema.index({ status: 1 });
rideSchema.index({ passenger: 1 });
rideSchema.index({ driver: 1 });
rideSchema.index({ vehicleCategory: 1 });

module.exports = mongoose.model("Ride", rideSchema);
