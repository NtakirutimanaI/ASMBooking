const mongoose = require("mongoose");

// In-app notifications (ride updates, driver application decisions, admin messages).
const notificationSchema = new mongoose.Schema(
  {
    user: { type: String, required: true, index: true },
    title: { type: String, required: true, maxlength: 160 },
    message: { type: String, required: true, maxlength: 2000 },
    ride: { type: String, default: null },
    type: { type: String, default: "", maxlength: 40 },
    read: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

notificationSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model("Notification", notificationSchema);
