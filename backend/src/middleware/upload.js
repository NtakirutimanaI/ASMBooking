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

module.exports = { upload, uploadMany };
