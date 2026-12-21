const mongoose = require("mongoose");

// Bytes of an issued document, kept apart so listing documents never loads files.
const documentFileSchema = new mongoose.Schema({
  document: { type: String, required: true, unique: true },
  data: { type: Buffer, required: true },
});

module.exports = mongoose.model("DocumentFile", documentFileSchema);
