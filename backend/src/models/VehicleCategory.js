const mongoose = require("mongoose");

// A bookable service level (e.g. "Ride – 4 Seats", "Moto Taxi"). Pricing and capacity live here;
// the individual registered vehicles of a category are stored in Vehicle.
const vehicleCategorySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 40 },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 300, default: "" },
    vehicleType: { type: String, trim: true, maxlength: 30, default: "car" },
    // Where it is on the passenger's trip map: the service (REQUEST, OUTSIDE KIGALI, RENT) and,
    // inside it, the level (Ride or VIP). "ride" and "vip" are older service values (= REQUEST).
    service: { type: String, enum: ["request", "outside_kigali", "rent", "ride", "vip"] },
    tier: { type: String, enum: ["ride", "vip"] },
    icon: { type: String, trim: true, maxlength: 40, default: "car" },
    image: { type: String, trim: true, maxlength: 500, default: "" },
    capacity: { type: Number, required: true, min: 1, max: 60 },
    baseFare: { type: Number, required: true, min: 0 },
    pricePerKm: { type: Number, required: true, min: 0 },
    pricePerMinute: { type: Number, default: 0, min: 0 },
    minimumFare: { type: Number, default: 0, min: 0 },
    // A fixed price instead of the distance price (0 = none): per trip, or per day for RENT.
    // A return trip (OUTSIDE KIGALI) is charged twice.
    fixedFare: { type: Number, default: 0, min: 0 },
    currency: { type: String, trim: true, uppercase: true, maxlength: 3, default: "RWF" },
    averageSpeedKmh: { type: Number, default: 25, min: 5, max: 120 },
    // Driver vehicle types (from driver registration) that may serve this category when the driver
    // has no vehicle registered by an administrator. Empty = registered vehicles only.
    eligibleVehicleTypes: { type: [String], default: [] },
    status: { type: String, enum: ["draft", "published", "unpublished", "archived"], default: "draft" },
    isAvailable: { type: Boolean, default: true },
    displayOrder: { type: Number, default: 0 },
    publishedAt: { type: Date },
    archivedAt: { type: Date },
    createdBy: { type: String },
    updatedBy: { type: String },
  },
  { timestamps: true }
);

vehicleCategorySchema.index({ status: 1, displayOrder: 1 });

module.exports = mongoose.model("VehicleCategory", vehicleCategorySchema);
