// Admin driver management (web portal and admin mobile app). Admin role only (see routes/admin.js).
const asyncHandler = require("express-async-handler");
const D = require("../utils/driverRecords");

exports.list = asyncHandler(async (req, res) => res.json({ success: true, data: await D.listDrivers(req) }));
exports.options = asyncHandler(async (req, res) => res.json({ success: true, data: await D.options() }));
exports.get = asyncHandler(async (req, res) => res.json({ success: true, data: await D.getDriver(req, req.params.id) }));

exports.create = asyncHandler(async (req, res) => {
  const { record, temporaryPassword } = await D.createDriver(req, req.body || {}, req.files || {});
  res.status(201).json({ success: true, data: record, temporaryPassword });
});

exports.update = asyncHandler(async (req, res) => {
  const { record, changes } = await D.updateDriver(req, req.params.id, req.body || {}, req.files || {});
  res.json({ success: true, data: record, changes });
});

// One document: multipart field "file".
exports.uploadDocument = asyncHandler(async (req, res) => {
  const key = String(req.params.key || "");
  if (!D.DOC_KEYS.includes(key)) { res.status(400); throw new Error("Unknown document type"); }
  if (!req.file) { res.status(400); throw new Error("Choose a file to upload"); }
  const { record } = await D.updateDriver(req, req.params.id, {}, { [key]: [req.file] });
  res.json({ success: true, data: record });
});

// One document approved or rejected on its own: { status: "approved"|"rejected", note }.
exports.reviewDocument = asyncHandler(async (req, res) => res.json({ success: true, data: await D.reviewDocument(req, req.params.id, String(req.params.key || ""), req.body || {}) }));

exports.submit = asyncHandler(async (req, res) => res.json({ success: true, data: await D.submitDriver(req, req.params.id) }));
exports.review = asyncHandler(async (req, res) => res.json({ success: true, data: await D.reviewDriver(req, req.params.id, req.body || {}) }));
exports.setStatus = asyncHandler(async (req, res) => res.json({ success: true, data: await D.setDriverStatus(req, req.params.id, req.body || {}) }));

// Older app versions call these.
exports.approve = asyncHandler(async (req, res) => {
  const data = await D.reviewDriver(req, req.params.id, { decision: "approve" });
  res.json({ success: true, data: { ...data, verificationStatus: data.verificationStatus } });
});
exports.reject = asyncHandler(async (req, res) => {
  const data = await D.reviewDriver(req, req.params.id, { decision: "reject", reason: req.body?.reason });
  res.json({ success: true, data: { ...data, verificationStatus: data.verificationStatus, rejectionReason: data.rejectionReason } });
});
