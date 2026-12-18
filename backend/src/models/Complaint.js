const mongoose = require("mongoose");

const complaintSchema = new mongoose.Schema(
  {
    ride: { type: mongoose.Schema.Types.ObjectId, ref: "Ride" },
    reportedBy: { type: mongoose.Schema.Types.Mixed }, // user id or "admin"
    reportedByName: { type: String },
    type: { type: String, enum: ["complaint", "lost-item", "accident", "payment-dispute", "support"], default: "complaint" },
    against: { type: String, enum: ["passenger", "driver", "system"], default: "passenger" },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    status: { type: String, enum: ["open", "investigating", "resolved", "escalated"], default: "open" },
    assignedTo: { type: String },
    resolution: { type: String, trim: true },
    escalated: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Complaint", complaintSchema);
