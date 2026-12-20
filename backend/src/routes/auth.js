const express = require("express");
const router = express.Router();
const { body } = require("express-validator");
const { register, login, getProfile, updateProfile } = require("../controllers/authController");
const { protect } = require("../middleware/auth");
const { loginGuard } = require("../middleware/security");
const validate = require("../middleware/validate");
const { upload } = require("../middleware/upload");

router.post(
  "/register",
  [
    body("name").trim().notEmpty().withMessage("Name is required").isLength({ min: 2 }).withMessage("Name must be at least 2 chars"),
    body("email").isEmail().normalizeEmail().withMessage("Valid email is required"),
    body("phone").notEmpty().withMessage("Phone is required"),
    body("password").isString().isLength({ min: 6, max: 128 }).withMessage("Password must be 6-128 characters"),
    body("role").optional().isIn(["passenger", "driver", "admin"]).withMessage("Invalid role"),
  ],
  validate,
  register
);
router.post(
  "/login",
  [
    body("email").isEmail().normalizeEmail().withMessage("Valid email is required"),
    body("password").isString().notEmpty().withMessage("Password is required"),
  ],
  validate,
  loginGuard,
  login
);
router.get("/profile", protect, getProfile);
router.put(
  "/profile",
  protect,
  upload.single("profileImage"),
  [
    body("name").optional().trim().notEmpty(),
    body("phone").optional().trim().notEmpty(),
    body("password").optional().isString().isLength({ min: 6, max: 128 }),
    body("currentPassword").optional().isString(),
  ],
  validate,
  updateProfile
);

module.exports = router;
