const express = require("express");
const router = express.Router();
const { body } = require("express-validator");
const { protect, authorize } = require("../middleware/auth");
const { getMyEarnings, requestWithdrawal, getWithdrawals } = require("../controllers/earningsController");
const validate = require("../middleware/validate");

router.use(protect, authorize("driver"));
router.get("/me", getMyEarnings);
router.post("/withdraw", body("amount").isNumeric().withMessage("Valid amount required"), validate, requestWithdrawal);
router.get("/withdrawals", getWithdrawals);

module.exports = router;
