const express = require("express");
const router = express.Router();
const { body, param } = require("express-validator");
const { requestRide, getMyRides, getRideById, cancelRide } = require("../controllers/rideController");
const { protect } = require("../middleware/auth");
const validate = require("../middleware/validate");

router.post(
  "/",
  protect,
  [
    body("pickup.address").notEmpty().withMessage("Pickup address is required"),
    body("pickup.coordinates").isArray().withMessage("Pickup coordinates required"),
    body("dropoff.address").notEmpty().withMessage("Dropoff address is required"),
    body("dropoff.coordinates").isArray().withMessage("Dropoff coordinates required"),
    body("fare").isNumeric().withMessage("Valid fare is required"),
    body("paymentMethod").optional().isIn(["cash", "card", "wallet"]),
  ],
  validate,
  requestRide
);
router.get("/my", protect, getMyRides);
router.get(
  "/:id",
  protect,
  [param("id").isMongoId().withMessage("Invalid ride ID")],
  validate,
  getRideById
);
router.put(
  "/:id/cancel",
  protect,
  [param("id").isMongoId().withMessage("Invalid ride ID")],
  validate,
  cancelRide
);

module.exports = router;
