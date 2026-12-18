const express = require("express");
const router = express.Router();
const { body, param } = require("express-validator");
const { protect } = require("../middleware/auth");
const validate = require("../middleware/validate");
const { listMessages, sendMessage } = require("../controllers/chatController");

router.get("/ride/:rideId", protect, [param("rideId").notEmpty()], validate, listMessages);
router.post(
  "/ride/:rideId",
  protect,
  [param("rideId").notEmpty(), body("text").notEmpty().withMessage("text is required").isLength({ max: 1000 })],
  validate,
  sendMessage
);

module.exports = router;
