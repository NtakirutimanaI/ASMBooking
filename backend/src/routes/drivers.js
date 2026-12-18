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

router.post("/register", uploadMany, registerDriver);
router.get("/verification-status", protect, getVerificationStatus);
router.put("/rides/:id/reject", protect, [param("id").notEmpty().withMessage("Invalid ride ID"), body("reason").notEmpty().withMessage("Rejection reason is required")], validate, rejectRide);
router.put("/rides/:id/confirm-pickup", protect, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, confirmPickup);
router.put("/rides/:id/accept", protect, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, acceptRide);
router.get("/availability", protect, getAvailability);
router.put("/availability", protect, [
  body("isOnline").optional().isBoolean().withMessage("isOnline must be boolean"),
  body("availabilityFrom").optional().isString(),
  body("availabilityTo").optional().isString(),
], validate, toggleAvailability);
router.put("/location", protect, [
  body("longitude").isFloat().withMessage("Valid longitude required"),
  body("latitude").isFloat().withMessage("Valid latitude required"),
], validate, updateLocation);
router.get("/my-rides", protect, getDriverRides);
router.put("/rides/:id/propose-time", protect, [param("id").notEmpty().withMessage("Invalid ride ID"), body("proposedTime").notEmpty().withMessage("proposedTime is required")], validate, proposeTime);
router.put("/rides/:id/arrive", protect, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, arriveRide);
router.put("/rides/:id/start", protect, [param("id").notEmpty().withMessage("Invalid ride ID"), body("otp").notEmpty().withMessage("OTP is required")], validate, startTrip);
router.put("/rides/:id/complete", protect, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, completeRide);

module.exports = router;
