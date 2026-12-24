const express = require("express");
const router = express.Router();
const { body } = require("express-validator");
const {
  register, login, getProfile, updateProfile, getAuthConfig, sendPhoneCode, verifyPhoneCode, sendEmailCode, verifyEmailCode,
  googleSignIn, forgotPassword, resetPassword, deactivateAccount, deleteAccount,
} = require("../controllers/authController");
const { protect } = require("../middleware/auth");
const { loginGuard, codeRequestGuard } = require("../middleware/security");
const validate = require("../middleware/validate");
const { upload } = require("../middleware/upload");

const newPassword = (field) =>
  body(field).isString().isLength({ min: 8, max: 128 }).withMessage("Password must be at least 8 characters")
    .matches(/[A-Za-z]/).withMessage("Password must contain a letter")
    .matches(/\d/).withMessage("Password must contain a number");
const identifier = body("identifier").isString().trim().notEmpty().withMessage("Enter your email or phone number").isLength({ max: 120 });
const code = body("code").isString().trim().matches(/^\d{6}$/).withMessage("Enter the 6-digit code");

router.get("/config", getAuthConfig);

// Phone verification by SMS code (sign-up and phone changes).
router.post("/phone/send-code", codeRequestGuard, [body("phone").isString().trim().notEmpty().withMessage("Phone number is required")], validate, sendPhoneCode);
router.post("/phone/verify", codeRequestGuard, [body("phone").isString().trim().notEmpty().withMessage("Phone number is required"), code], validate, verifyPhoneCode);

// Email verification by code (passenger sign-up: email -> code -> password).
const emailField = body("email").isString().trim().isEmail().withMessage("Enter a valid email address").isLength({ max: 120 });
router.post("/email/send-code", codeRequestGuard, [emailField], validate, sendEmailCode);
router.post("/email/verify", codeRequestGuard, [emailField, code], validate, verifyEmailCode);

router.post(
  "/register",
  [
    // Name and phone are asked only when an administrator switches those steps on.
    body("name").optional({ values: "falsy" }).isString().trim().isLength({ min: 2, max: 50 }).withMessage("Enter your full name (2-50 characters)"),
    body("email").isEmail().normalizeEmail().withMessage("Enter a valid email address"),
    body("phone").optional({ values: "falsy" }).isString().trim(),
    newPassword("password"),
    body("phoneToken").optional().isString(),
    body("emailToken").optional().isString(),
    body("country").optional({ values: "falsy" }).isString().matches(/^[A-Za-z]{2}$/).withMessage("Choose a country"),
    body("language").optional().isIn(["en", "rw", "fr"]),
  ],
  validate,
  register
);

// Sign in with email or phone number (the web admin still sends `email`).
router.post(
  "/login",
  [
    body("identifier").customSanitizer((v, { req }) => v || req.body.email),
    identifier,
    body("password").isString().notEmpty().withMessage("Password is required"),
    body("reactivate").optional().isBoolean(),
  ],
  validate,
  loginGuard,
  login
);
router.post("/google", [body("idToken").isString().notEmpty().withMessage("Google sign-in token is required"), body("reactivate").optional().isBoolean()], validate, googleSignIn);

router.post("/password/forgot", codeRequestGuard, [identifier], validate, forgotPassword);
router.post("/password/reset", codeRequestGuard, [identifier, code, newPassword("newPassword")], validate, resetPassword);

router.get("/profile", protect, getProfile);
router.put(
  "/profile",
  protect,
  upload.single("profileImage"),
  [
    body("name").optional().isString().trim().isLength({ min: 2, max: 50 }).withMessage("Enter your full name (2-50 characters)"),
    body("phone").optional().isString().trim().notEmpty(),
    body("phoneToken").optional().isString(),
    body("password").optional().isString().isLength({ min: 8, max: 128 }).withMessage("Password must be at least 8 characters")
      .matches(/[A-Za-z]/).withMessage("Password must contain a letter").matches(/\d/).withMessage("Password must contain a number"),
    body("currentPassword").optional().isString(),
    body("language").optional().isIn(["en", "rw", "fr"]).withMessage("Unsupported language"),
  ],
  validate,
  updateProfile
);

router.post("/account/deactivate", protect, [body("password").optional().isString(), body("confirm").optional().isString()], validate, deactivateAccount);
router.delete("/account", protect, [body("password").optional().isString(), body("confirm").isString().withMessage("Type DELETE to confirm")], validate, deleteAccount);

module.exports = router;
