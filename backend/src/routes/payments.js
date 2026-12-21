const express = require("express");
const { body, param } = require("express-validator");
const { protect, authorize } = require("../middleware/auth");
const validate = require("../middleware/validate");
const { codeRequestGuard } = require("../middleware/security");
const c = require("../controllers/paymentController");

const router = express.Router();
// Which payment methods are switched on (no keys or secrets): passengers and admins.
router.get("/config", protect, authorize("passenger", "admin"), c.getPaymentConfig);
router.use(protect, authorize("passenger"));
router.get("/wallet", c.getWallet);
router.post(
  "/wallet/topup",
  codeRequestGuard, // limits how many payment prompts one device can trigger
  [
    body("amount").isInt({ min: 1 }).withMessage("Enter the amount in RWF").toInt(),
    body("method").isString().notEmpty().withMessage("Choose MTN MoMo or Airtel Money"),
    body("phone").optional().isString().isLength({ max: 20 }),
  ],
  validate,
  c.topUpWallet
);
router.get("/transactions/:id", [param("id").isString().isLength({ min: 1, max: 64 })], validate, c.getTransaction);
router.get("/vouchers", c.listVouchers);
router.post(
  "/vouchers/check",
  [body("code").isString().trim().isLength({ min: 1, max: 30 }).withMessage("Enter a voucher code"), body("fare").optional().isNumeric()],
  validate,
  c.checkVoucher
);

module.exports = router;
