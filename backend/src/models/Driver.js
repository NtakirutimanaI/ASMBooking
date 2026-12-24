const mongoose = require("mongoose");

const driverSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    driverCode: { type: String, required: true, unique: true, trim: true, uppercase: true },
    // Required when the application is submitted (checked by the driver records service),
    // so an administrator can save an incomplete record as a draft.
    licenseNumber: { type: String, trim: true, maxlength: 40 },
    licenseExpiry: { type: Date },
    nationalId: { type: String, trim: true, maxlength: 30 },
    address: { type: String, trim: true, maxlength: 200 },
    emergencyContactName: { type: String, trim: true, maxlength: 60 },
    emergencyContactPhone: { type: String, trim: true, maxlength: 20 },
    vehicleType: { type: String, enum: ["bike", "car", "auto", "van"] },
    vehicleCategory: { type: mongoose.Schema.Types.ObjectId, ref: "VehicleCategory" },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: "Vehicle" }, // the fleet record for this driver's vehicle
    vehicleMake: { type: String, trim: true, maxlength: 40 },
    vehicleModel: { type: String, trim: true, maxlength: 60 },
    vehicleNumber: { type: String, trim: true, maxlength: 20 },
    vehicleColor: { type: String, trim: true, maxlength: 30 },
    vehicleYear: { type: Number, min: 1950, max: 2100 },
    vehicleCapacity: { type: Number, min: 1, max: 60 },
    insuranceExpiry: { type: Date },
    inspectionExpiry: { type: Date },
    serviceCategories: { type: [String], default: ["car"] },
    isAvailable: { type: Boolean, default: false },
    isOnline: { type: Boolean, default: false },
    isVerified: { type: Boolean, default: false },
    verificationStatus: {
      type: String,
      enum: ["draft", "pending", "approved", "rejected", "corrections_requested"],
      default: "pending",
    },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    correctionNote: { type: String, trim: true, maxlength: 1000 },
    // Account standing, separate from verification: a suspended driver cannot go online.
    driverStatus: { type: String, enum: ["active", "suspended"], default: "active" },
    statusReason: { type: String, trim: true, maxlength: 500 },
    submittedAt: { type: Date },
    decidedAt: { type: Date },
    createdBy: { type: String },
    otp: { type: String },
    pickupConfirmed: { type: Boolean, default: false },
    currentLocation: {
      type: { type: String, enum: ["Point"], default: "Point" },
      coordinates: { type: [Number], default: [0, 0] },
    },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    totalRides: { type: Number, default: 0 },
    earnings: { type: Number, default: 0 },
    documents: {
      licenseImage: { type: String },
      nationalIdImage: { type: String },
      vehicleRegistration: { type: String },
      insurance: { type: String },
      inspectionCertificate: { type: String },
      profileImage: { type: String },
    },
    // Per document: { type, uploadedAt, uploadedBy, status: pending|approved|rejected, note, reviewedAt, reviewedByName }
    documentMeta: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Verification and account history, newest last. Never edited.
    history: [
      {
        _id: false,
        action: { type: String, required: true },
        status: { type: String },
        note: { type: String, maxlength: 1000 },
        changes: [String],
        by: { type: String },
        byName: { type: String },
        byRole: { type: String },
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

driverSchema.index({ currentLocation: "2dsphere" });
driverSchema.index({ user: 1 });

module.exports = mongoose.model("Driver", driverSchema);
