const express = require("express");
const router = express.Router();
const { body } = require("express-validator");
const { protect, authorize } = require("../middleware/auth");
const { getMyEarnings, requestWithdrawal, getWithdrawals, getMyMoney, payDebtFromWallet, payDebtByPhone, getDebtPayment } = require("../controllers/earningsController");
const { param } = require("express-validator");
const validate = require("../middleware/validate");

router.use(protect, authorize("driver"));
router.get("/me", getMyEarnings);
router.post("/withdraw", body("amount").isNumeric().withMessage("Valid amount required"), validate, requestWithdrawal);
router.get("/withdrawals", getWithdrawals);
// Wallet and debt (cash debt): see utils/settlement.js
router.get("/wallet", getMyMoney);
router.post("/debt/wallet", payDebtFromWallet);
router.post("/debt/pay", body("method").isString().isLength({ max: 20 }), validate, payDebtByPhone);
router.get("/debt/payments/:id", [param("id").isString().isLength({ min: 1, max: 64 })], validate, getDebtPayment);

module.exports = router;
