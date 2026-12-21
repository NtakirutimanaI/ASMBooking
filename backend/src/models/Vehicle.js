const mongoose = require("mongoose");

// One registered vehicle (plate) inside a vehicle category, optionally assigned to a driver.
// Its live location and online state come from the assigned driver.
const vehicleSchema = new mongoose.Schema(
  {
    category: { type: mongoose.Schema.Types.ObjectId, ref: "VehicleCategory", required: true },
    plateNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 20 },
    // Plate without spaces or dashes; unique among vehicles that are not archived.
    plateKey: { type: String, required: true },
    make: { type: String, trim: true, maxlength: 40, default: "" },
    model: { type: String, trim: true, maxlength: 60, default: "" },
    color: { type: String, trim: true, maxlength: 30, default: "" },
    year: { type: Number, min: 1950, max: 2100 },
    capacity: { type: Number, min: 1, max: 60 },
    driver: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    status: { type: String, enum: ["active", "inactive", "maintenance", "archived"], default: "active" },
    notes: { type: String, trim: true, maxlength: 300, default: "" },
    archivedAt: { type: Date },
    createdBy: { type: String },
    updatedBy: { type: String },
  },
  { timestamps: true }
);

vehicleSchema.index({ plateKey: 1 }, { unique: true, partialFilterExpression: { status: { $in: ["active", "inactive", "maintenance"] } } });
vehicleSchema.index({ category: 1 });
vehicleSchema.index({ driver: 1 });

module.exports = mongoose.model("Vehicle", vehicleSchema);
