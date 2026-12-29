const express = require("express");
const router = express.Router();
const { body, param } = require("express-validator");
const { protect } = require("../middleware/auth");
const validate = require("../middleware/validate");
const { createRating, getRatingsForUser } = require("../controllers/ratingController");

router.post(
  "/",
  protect,
  [
    body("rideId").notEmpty().withMessage("rideId is required"),
    body("toUserId").notEmpty().withMessage("toUserId is required"),
    body("stars").isInt({ min: 1, max: 5 }).withMessage("stars must be 1-5"),
    body("comment").optional().isString().isLength({ max: 500 }),
    body("tags").optional().isArray({ max: 6 }).withMessage("tags must be a list"),
  ],
  validate,
  createRating
);

router.get("/user/:userId", protect, [param("userId").notEmpty()], validate, getRatingsForUser);

module.exports = router;
