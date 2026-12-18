const mongoose = require("mongoose");

const ratingSchema = new mongoose.Schema(
  {
    ride: { type: mongoose.Schema.Types.ObjectId, ref: "Ride", required: true },
    fromUser: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    toUser: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    fromRole: { type: String, enum: ["passenger", "driver", "admin"], required: true },
    stars: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 500, default: "" },
  },
  { timestamps: true }
);

ratingSchema.index({ ride: 1, fromUser: 1 }, { unique: true });
ratingSchema.index({ toUser: 1 });

module.exports = mongoose.model("Rating", ratingSchema);
