const express = require("express");
const router = express.Router();
const { body, param } = require("express-validator");
const {
  toggleAvailability,
  updateLocation,
  getDriverRides,
  acceptRide,
  completeRide,
} = require("../controllers/driverController");
const { protect } = require("../middleware/auth");
const validate = require("../middleware/validate");

router.get("/availability", protect, toggleAvailability);
router.put(
  "/availability",
  protect,
  [body("isOnline").optional().isBoolean().withMessage("isOnline must be boolean")],
  validate,
  toggleAvailability
);
router.put(
  "/location",
  protect,
  [
    body("longitude").isFloat().withMessage("Valid longitude required"),
    body("latitude").isFloat().withMessage("Valid latitude required"),
  ],
  validate,
  updateLocation
);
router.get("/my-rides", protect, getDriverRides);
router.put(
  "/rides/:id/accept",
  protect,
  [param("id").isMongoId().withMessage("Invalid ride ID")],
  validate,
  acceptRide
);
router.put(
  "/rides/:id/complete",
  protect,
  [param("id").isMongoId().withMessage("Invalid ride ID")],
  validate,
  completeRide
);

module.exports = router;
