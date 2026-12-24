const multer = require("multer");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\/(jpeg|png|webp|jpg|gif)$/i.test(file.mimetype)) return cb(null, true);
    const err = new Error("Only image files (jpg, png, webp, gif) are allowed");
    err.statusCode = 400;
    cb(err);
  },
});

const uploadMany = upload.fields([
  { name: "profileImage", maxCount: 1 },
  { name: "licenseImage", maxCount: 1 },
  { name: "nationalIdImage", maxCount: 1 },
  { name: "vehicleRegistration", maxCount: 1 },
  { name: "insurance", maxCount: 1 },
  { name: "inspectionCertificate", maxCount: 1 },
]);

// Driver documents (admin): photos, or PDFs for scanned papers. The content is checked again when stored.
const DRIVER_DOC_KEYS = ["profileImage", "licenseImage", "nationalIdImage", "vehicleRegistration", "insurance", "inspectionCertificate"];
const docUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: DRIVER_DOC_KEYS.length, fields: 60 },
  fileFilter: (req, file, cb) => {
    if (/^image\/(jpeg|png|webp|jpg|gif)$/i.test(file.mimetype) || /^application\/pdf$/i.test(file.mimetype)) return cb(null, true);
    const err = new Error("Documents must be photos (JPG, PNG, WebP) or PDF files");
    err.statusCode = 400;
    cb(err);
  },
});
const uploadDriverDocs = docUpload.fields(DRIVER_DOC_KEYS.map((name) => ({ name, maxCount: 1 })));
const uploadDriverDoc = docUpload.single("file");
// One optional photo of a parking receipt.
const uploadReceipt = upload.single("receipt");

module.exports = { upload, uploadMany, uploadDriverDocs, uploadDriverDoc, uploadReceipt };
