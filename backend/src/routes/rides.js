const express = require("express");
const router = express.Router();
const { body, param } = require("express-validator");
const { requestRide, getMyRides, getRideById, cancelRide, getNotifications, markNotificationsRead, confirmPayment, rebookRide, rescheduleRide, getNearbyDrivers } = require("../controllers/rideController");
const { protect, authorize } = require("../middleware/auth");
const passengerOnly = authorize("passenger");
const validate = require("../middleware/validate");

router.post(
  "/",
  protect,
  passengerOnly,
  [
    body("pickup.address").notEmpty().withMessage("Pickup address is required"),
    body("pickup.coordinates").isArray().withMessage("Pickup coordinates required"),
    body("dropoff.address").notEmpty().withMessage("Dropoff address is required"),
    body("dropoff.coordinates").isArray().withMessage("Dropoff coordinates required"),
    body("fare").optional().isNumeric().withMessage("Valid fare is required"),
    body("priceOnConfirmation").optional().isBoolean(),
    body("paymentMethod").optional().isString(),
    body("requestedTime").optional().isString(),
    body("pickup.province").optional().isString(),
    body("pickup.district").optional().isString(),
    body("pickup.village").optional().isString(),
    body("dropoff.province").optional().isString(),
    body("dropoff.district").optional().isString(),
    body("dropoff.village").optional().isString(),
  ],
  validate,
  requestRide
);
router.get("/my", protect, passengerOnly, getMyRides);
router.get("/notifications", protect, getNotifications);
router.put("/notifications/read", protect, markNotificationsRead);
router.get("/nearby-drivers", protect, getNearbyDrivers);
router.get("/:id", protect, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, getRideById);
router.put("/:id/cancel", protect, passengerOnly, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, cancelRide);
router.put("/:id/pay", protect, passengerOnly, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, confirmPayment);
router.post("/:id/rebook", protect, passengerOnly, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, rebookRide);
router.put("/:id/reschedule", protect, passengerOnly, [param("id").notEmpty().withMessage("Invalid ride ID"), body("requestedTime").notEmpty().withMessage("Requested time is required")], validate, rescheduleRide);

module.exports = router;
