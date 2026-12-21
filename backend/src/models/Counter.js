const mongoose = require("mongoose");

// Sequential numbers (invoice and report numbers).
const counterSchema = new mongoose.Schema({ _id: { type: String }, seq: { type: Number, default: 0 } });

module.exports = mongoose.model("Counter", counterSchema);
