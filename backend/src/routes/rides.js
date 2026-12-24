const express = require("express");
const router = express.Router();
const { body, param } = require("express-validator");
const { requestRide, getMyRides, getRideById, cancelRide, getNotifications, markNotificationsRead, confirmPayment, rebookRide, rescheduleRide, getNearbyDrivers } = require("../controllers/rideController");
const { protect, authorize } = require("../middleware/auth");
const passengerOnly = authorize("passenger");
const validate = require("../middleware/validate");
const { codeRequestGuard } = require("../middleware/security");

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
    body("paymentMethod").optional().isString().isLength({ max: 30 }),
    body("voucherCode").optional({ values: "falsy" }).isString().isLength({ max: 30 }).withMessage("Invalid voucher code"),
    body("flightDetails").optional({ values: "falsy" }).isString().isLength({ max: 250 }).withMessage("Flight details can be at most 250 characters"),
    body("requestedTime").optional().isString(),
    body("rentalUntil").optional({ values: "falsy" }).matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/).withMessage("Return time must look like YYYY-MM-DD HH:MM"),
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
router.get("/charge-policy", protect, require("../controllers/tripChargesController").getPolicy);
router.get("/:id/charges", protect, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, require("../controllers/tripChargesController").getRideCharges);
router.get("/:id", protect, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, getRideById);
router.put("/:id/cancel", protect, passengerOnly, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, cancelRide);
router.put(
  "/:id/pay",
  protect,
  passengerOnly,
  codeRequestGuard, // limits how many payment prompts one device can trigger
  [
    param("id").notEmpty().withMessage("Invalid ride ID"),
    body("paymentMethod").isString().notEmpty().withMessage("Choose a payment method").isLength({ max: 30 }),
    body("voucherCode").optional({ values: "falsy" }).isString().isLength({ max: 30 }),
    body("phone").optional({ values: "falsy" }).isString().isLength({ max: 20 }),
  ],
  validate,
  confirmPayment
);
router.post("/:id/rebook", protect, passengerOnly, [param("id").notEmpty().withMessage("Invalid ride ID")], validate, rebookRide);
router.put("/:id/reschedule", protect, passengerOnly, [param("id").notEmpty().withMessage("Invalid ride ID"), body("requestedTime").notEmpty().withMessage("Requested time is required")], validate, rescheduleRide);

module.exports = router;
