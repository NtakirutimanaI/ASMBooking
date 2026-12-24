const mongoose = require("mongoose");

// One conversation per ride (passenger <-> driver, administrators may take part)
// and one support conversation per user (user <-> the DIRECT RIDE support team).
const conversationSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["ride", "support"], required: true },
    ride: { type: mongoose.Schema.Types.ObjectId, ref: "Ride" },
    // Support conversations: the passenger or driver being helped.
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    // Passengers / drivers taking part (kept in sync with the ride's current passenger and driver).
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    // Administrators who have written in this conversation (it then shows in their inbox).
    staff: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    lastMessage: {
      _id: { type: mongoose.Schema.Types.ObjectId },
      text: { type: String },
      kind: { type: String },
      sender: { type: mongoose.Schema.Types.ObjectId },
      senderRole: { type: String },
      createdAt: { type: Date },
    },
    lastMessageAt: { type: Date, index: true },
  },
  { timestamps: true }
);

conversationSchema.index({ participants: 1, lastMessageAt: -1 });
conversationSchema.index({ staff: 1, lastMessageAt: -1 });
conversationSchema.index({ type: 1, ride: 1 }, { unique: true, partialFilterExpression: { type: "ride" } });
conversationSchema.index({ type: 1, user: 1 }, { unique: true, partialFilterExpression: { type: "support" } });

module.exports = mongoose.model("Conversation", conversationSchema);
