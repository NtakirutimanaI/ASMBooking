const express = require("express");
const router = express.Router();
const { param, body } = require("express-validator");
const {
  getDashboardStats,
  getAllUsers,
  getAllRides,
  updateUserRole,
  updateUser,
  deleteUser,
  assignRide,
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

// Waiting time and parking fees
const TCC = require("../controllers/tripChargesController");
router.get("/trip-charges", TCC.getSettings);
router.put("/trip-charges", TCC.saveSettings);
router.post("/rides/:id/parking/:entryId/remove", TCC.adminRemoveParking);

// Passenger sign-up steps (email -> code -> password always; name, phone and terms optional)
const { getSignupSettings, saveSignupSettings } = require("../utils/signupSettings");
const { getContactSettings, saveContactSettings } = require("../utils/contactSettings");
const { audit: auditLog } = require("../utils/audit");
router.get("/signup-settings", async (req, res, next) => {
  try { res.json({ success: true, data: await getSignupSettings() }); } catch (e) { next(e); }
});
// "Reach us" in the passenger app: website, contact email and phone.
router.get("/contact-settings", async (req, res, next) => {
  try { res.json({ success: true, data: await getContactSettings() }); } catch (e) { next(e); }
});
router.put("/contact-settings", async (req, res, next) => {
  try {
    const v = await saveContactSettings(req.body || {});
    await auditLog(req, "settings.contact", "settings", "contact", "Contact details for passengers updated", v);
    res.json({ success: true, data: v });
  } catch (e) { next(e); }
});
router.put("/signup-settings", async (req, res, next) => {
  try {
    const v = await saveSignupSettings(req.body || {});
    const on = Object.entries({ askName: "name", askPhone: "country + phone", verifyPhone: "SMS code", askTerms: "terms" }).filter(([k]) => v[k]).map(([, l]) => l);
    await auditLog(req, "settings.signup_steps", "settings", "signup", `Sign-up steps: email, code, password${on.length ? ` + ${on.join(", ")}` : " only"}`, v);
    res.json({ success: true, data: v });
  } catch (e) { next(e); }
});

router.get("/stats", getDashboardStats);
router.get("/users", getAllUsers);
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

// Driver management: registration, documents, verification and account status.
const drivers = require("../controllers/driverAdminController");
const { uploadDriverDocs, uploadDriverDoc } = require("../middleware/upload");
router.get("/drivers", drivers.list);
router.get("/drivers/options", drivers.options);
router.post("/drivers", uploadDriverDocs, drivers.create);
router.get("/drivers/:id", drivers.get);
router.put("/drivers/:id", uploadDriverDocs, drivers.update);
router.post("/drivers/:id/documents/:key", uploadDriverDoc, drivers.uploadDocument);
router.post("/drivers/:id/submit", drivers.submit);
router.post("/drivers/:id/review", drivers.review);
router.put("/drivers/:id/status", drivers.setStatus);
router.put("/drivers/:id/approve", drivers.approve);
router.put("/drivers/:id/reject", [body("reason").notEmpty().withMessage("Rejection reason is required")], validate, drivers.reject);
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
