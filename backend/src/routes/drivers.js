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
const { protect, authorize } = require("../middleware/auth");
const validate = require("../middleware/validate");
const { uploadMany } = require("../middleware/upload");

// Applying to drive requires a logged-in passenger or driver account.
router.post("/register", protect, authorize("passenger", "driver"), uploadMany, registerDriver);
router.get("/verification-status", protect, authorize("passenger", "driver"), getVerificationStatus);

// Every route below is for drivers only.
router.use(protect, authorize("driver"));
router.put("/rides/:id/reject", [param("id").notEmpty().withMessage("Invalid ride ID"), body("reason").notEmpty().withMessage("Rejection reason is required")], validate, rejectRide);
router.put("/rides/:id/confirm-pickup", [param("id").notEmpty().withMessage("Invalid ride ID")], validate, confirmPickup);
router.put("/rides/:id/accept", [param("id").notEmpty().withMessage("Invalid ride ID")], validate, acceptRide);
router.get("/availability", getAvailability);
router.put("/availability", [
  body("isOnline").optional().isBoolean().withMessage("isOnline must be boolean"),
  body("availabilityFrom").optional().isString(),
  body("availabilityTo").optional().isString(),
], validate, toggleAvailability);
router.put("/location", [
  body("longitude").isFloat().withMessage("Valid longitude required"),
  body("latitude").isFloat().withMessage("Valid latitude required"),
], validate, updateLocation);
router.get("/my-rides", getDriverRides);
router.put("/rides/:id/propose-time", [param("id").notEmpty().withMessage("Invalid ride ID"), body("proposedTime").notEmpty().withMessage("proposedTime is required")], validate, proposeTime);
router.put("/rides/:id/arrive", [param("id").notEmpty().withMessage("Invalid ride ID")], validate, arriveRide);
router.put("/rides/:id/start", [param("id").notEmpty().withMessage("Invalid ride ID"), body("otp").notEmpty().withMessage("OTP is required")], validate, startTrip);
router.put("/rides/:id/complete", [param("id").notEmpty().withMessage("Invalid ride ID")], validate, completeRide);

module.exports = router;
