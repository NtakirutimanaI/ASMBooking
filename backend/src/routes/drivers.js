const express = require("express");
const router = express.Router();
const { body, param } = require("express-validator");
const {
  toggleAvailability,
  getAvailability,
  updateLocation,
  getDriverRides,
  acceptRide,
  proposeTime,
  arriveRide,
  startTrip,
  completeRide,
  registerDriver,
  getVerificationStatus,
  rejectRide,
  confirmPickup,
} = require("../controllers/driverController");
const { protect, authorize, requireApprovedDriver } = require("../middleware/auth");
const validate = require("../middleware/validate");
const { uploadMany, uploadReceipt } = require("../middleware/upload");
const TCC = require("../controllers/tripChargesController");

// Applying to drive requires a logged-in passenger or driver account.
router.post("/register", protect, authorize("passenger", "driver"), uploadMany, registerDriver);
router.get("/verification-status", protect, authorize("passenger", "driver"), getVerificationStatus);

// Every route below is for drivers only; changes need an approved driver.
router.use(protect, authorize("driver"));
router.put("/rides/:id/reject", requireApprovedDriver, [param("id").notEmpty().withMessage("Invalid ride ID"), body("reason").notEmpty().withMessage("Rejection reason is required")], validate, rejectRide);
router.put("/rides/:id/confirm-pickup", requireApprovedDriver, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, confirmPickup);
router.put("/rides/:id/accept", requireApprovedDriver, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, acceptRide);
router.get("/availability", getAvailability);
router.put("/availability", requireApprovedDriver, [
  body("isOnline").optional().isBoolean().withMessage("isOnline must be boolean"),
  body("availabilityFrom").optional().isString(),
  body("availabilityTo").optional().isString(),
  body("categories").optional().isArray({ min: 1, max: 4 }).withMessage("Choose at least one service category"),
  body("categories.*").optional().isIn(["car", "van", "bike", "auto"]).withMessage("Unknown service category"),
], validate, toggleAvailability);
router.put("/location", requireApprovedDriver, [
  body("longitude").isFloat().withMessage("Valid longitude required"),
  body("latitude").isFloat().withMessage("Valid latitude required"),
  body("heading").optional({ nullable: true }).isFloat({ min: 0, max: 360 }).withMessage("Heading must be 0-360"),
], validate, updateLocation);
router.get("/my-rides", getDriverRides);
router.put("/rides/:id/propose-time", requireApprovedDriver, [param("id").notEmpty().withMessage("Invalid ride ID"), body("proposedTime").notEmpty().withMessage("proposedTime is required")], validate, proposeTime);
router.put("/rides/:id/arrive", requireApprovedDriver, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, arriveRide);
router.put("/rides/:id/start", requireApprovedDriver, [param("id").notEmpty().withMessage("Invalid ride ID"), body("otp").notEmpty().withMessage("OTP is required")], validate, startTrip);
router.put("/rides/:id/complete", requireApprovedDriver, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, completeRide);
// Waiting at stops and parking paid during a trip (rules set by admins: Pricing > Waiting & parking).
router.put("/rides/:id/wait", requireApprovedDriver, [param("id").notEmpty().withMessage("Invalid ride ID"), body("action").isIn(["start", "end"]).withMessage("Action must be start or end")], validate, TCC.waitStop);
router.post("/rides/:id/parking", requireApprovedDriver, uploadReceipt, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, TCC.addParking);
router.delete("/rides/:id/parking/:entryId", requireApprovedDriver, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, TCC.removeParking);

module.exports = router;
