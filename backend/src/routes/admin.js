const express = require("express");
const router = express.Router();
const { param, body } = require("express-validator");
const {
  getDashboardStats,
  getAllUsers,
  getAllRides,
  getAllDrivers,
  updateUserRole,
  updateUser,
  deleteUser,
  assignRide,
  approveDriver,
  rejectDriver,
  cancelRideAdmin,
  getLiveDrivers,
  getAdminWithdrawals,
  approveWithdrawal,
  getSettings,
  updateSettings,
  getPromotions,
  createPromotion,
  getComplaints,
  updateComplaint,
  sendNotification,
  getAuditLogs,
} = require("../controllers/adminController");
const { protect, authorize } = require("../middleware/auth");
const validate = require("../middleware/validate");

const idParam = param("id").isString().trim().notEmpty().withMessage("User ID is required");

router.use(protect);
router.use(authorize("admin"));

router.get("/stats", getDashboardStats);
router.get("/users", getAllUsers);
router.get("/drivers", getAllDrivers);
router.get("/rides", getAllRides);
router.put(
  "/rides/:id/assign",
  [
    param("id").isString().trim().notEmpty().withMessage("Ride ID is required"),
    body("driverId").isString().trim().notEmpty().withMessage("driverId is required"),
    body("scheduledTime").isString().trim().notEmpty().withMessage("scheduledTime is required"),
    body("plateNumber").optional().isString(),
  ],
  validate,
  assignRide
);
router.put(
  "/users/:id/role",
  [idParam, body("role").isIn(["passenger", "driver", "admin"]).withMessage("Invalid role")],
  validate,
  updateUserRole
);
router.put(
  "/users/:id",
  [
    idParam,
    body("name").optional().trim().notEmpty().withMessage("Name cannot be empty"),
    body("email").optional().isEmail().normalizeEmail().withMessage("Valid email is required"),
    body("phone").optional().trim().notEmpty().withMessage("Phone cannot be empty"),
    body("role").optional().isIn(["passenger", "driver", "admin"]).withMessage("Invalid role"),
  ],
  validate,
  updateUser
);
router.delete("/users/:id", [idParam], validate, deleteUser);
router.put("/drivers/:id/approve", approveDriver);
router.put("/drivers/:id/reject", [body("reason").notEmpty().withMessage("Rejection reason is required")], validate, rejectDriver);
router.put("/rides/:id/cancel", cancelRideAdmin);
router.get("/live-drivers", getLiveDrivers);
router.get("/withdrawals", getAdminWithdrawals);
router.put("/withdrawals/:id", approveWithdrawal);
router.get("/settings", getSettings);
router.put("/settings", updateSettings);
router.get("/promotions", getPromotions);
router.post("/promotions", createPromotion);
router.get("/complaints", getComplaints);
router.put("/complaints/:id", updateComplaint);
router.post("/notifications", sendNotification);
router.get("/audit-logs", getAuditLogs);

// Policies (privacy, terms, rules)
const policies = require("../controllers/policyController");
router.get("/policies", policies.adminList);
router.post("/policies", policies.adminCreate);
router.put("/policies/:id", policies.adminUpdate);
router.post("/policies/:id/publish", policies.adminPublish);
router.post("/policies/:id/duplicate", policies.adminDuplicate);
router.delete("/policies/:id", policies.adminDeleteDraft);
router.get("/policies/:id/acceptances", policies.adminAcceptances);

// Admin action log (who changed what)
const { listAudit } = require("../utils/audit");
router.get("/audit", require("express-async-handler")(async (req, res) => {
  res.json({ success: true, data: await listAudit({ limit: req.query.limit, targetType: req.query.targetType, action: req.query.action }) });
}));

module.exports = router;
