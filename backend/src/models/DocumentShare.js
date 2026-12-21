const mongoose = require("mongoose");

// An expiring download link for one document. Only a hash of the token is stored,
// so a database leak does not reveal working links.
const documentShareSchema = new mongoose.Schema(
  {
    document: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date },
    createdBy: { type: String },
    createdByName: { type: String },
    note: { type: String, maxlength: 120 },
    accessCount: { type: Number, default: 0 },
    lastAccessAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model("DocumentShare", documentShareSchema);
