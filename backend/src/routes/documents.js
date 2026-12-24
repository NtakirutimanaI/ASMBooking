const express = require("express");
const { protect, authorize } = require("../middleware/auth");
const c = require("../controllers/documentController");

const router = express.Router();

// Public: an expiring share link opens one document.
router.get("/shared/:token", c.openShared);

router.use(protect);
// Passengers and drivers: bills issued to them.
router.get("/mine", c.mine);
router.get("/mine/:id/file", c.mineFile);
// Passengers: a payment receipt (PDF) for one of their paid rides, made when asked for.
router.get("/mine/receipts/:rideId/file", authorize("passenger"), c.myReceiptFile);

// Administrators only.
router.use(authorize("admin"));
router.get("/options", c.options);
router.get("/", c.list);
router.post("/reports/preview", c.previewReport);
router.post("/reports", c.generateReport);
router.post("/invoices", c.createInvoice);
router.delete("/shares/:shareId", c.revokeShare);
router.get("/:id", c.get);
router.get("/:id/file", c.file);
router.get("/:id/shares", c.shares);
router.post("/:id/share", c.share);
router.post("/:id/void", c.voidInvoice);

module.exports = router;
