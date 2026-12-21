const mongoose = require("mongoose");

// A platform document: Privacy Policy, Terms & Conditions or Rules & Regulations.
// Drafts are edited freely; publishing freezes the text as a numbered version and
// archives the previous version of the same type. Published text never changes.
const policySchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["privacy", "terms", "rules"], required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    body: { type: String, required: true, maxlength: 50000 },
    audience: { type: String, enum: ["all", "passenger", "driver"], default: "all" },
    requiresAcceptance: { type: Boolean, default: true },
    status: { type: String, enum: ["draft", "published", "archived"], default: "draft", index: true },
    version: { type: Number, default: 0 },
    summary: { type: String, trim: true, maxlength: 300 },
    publishedAt: { type: Date },
    publishedBy: { type: String },
    createdBy: { type: String },
    updatedBy: { type: String },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Policy", policySchema);
