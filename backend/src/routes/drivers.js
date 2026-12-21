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
const { uploadMany } = require("../middleware/upload");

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
], validate, toggleAvailability);
router.put("/location", requireApprovedDriver, [
  body("longitude").isFloat().withMessage("Valid longitude required"),
  body("latitude").isFloat().withMessage("Valid latitude required"),
], validate, updateLocation);
router.get("/my-rides", getDriverRides);
router.put("/rides/:id/propose-time", requireApprovedDriver, [param("id").notEmpty().withMessage("Invalid ride ID"), body("proposedTime").notEmpty().withMessage("proposedTime is required")], validate, proposeTime);
router.put("/rides/:id/arrive", requireApprovedDriver, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, arriveRide);
router.put("/rides/:id/start", requireApprovedDriver, [param("id").notEmpty().withMessage("Invalid ride ID"), body("otp").notEmpty().withMessage("OTP is required")], validate, startTrip);
router.put("/rides/:id/complete", requireApprovedDriver, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, completeRide);

module.exports = router;
