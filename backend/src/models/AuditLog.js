const mongoose = require("mongoose");

// Who did what to which record. Written by admin actions; never edited or deleted from the app.
const auditLogSchema = new mongoose.Schema(
  {
    actor: { type: String, required: true, index: true },
    actorName: { type: String },
    actorRole: { type: String },
    action: { type: String, required: true, index: true },
    targetType: { type: String, index: true },
    targetId: { type: String, index: true },
    summary: { type: String, maxlength: 500 },
    details: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

module.exports = mongoose.model("AuditLog", auditLogSchema);
