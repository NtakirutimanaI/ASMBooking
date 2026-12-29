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
// How each paid fare is shared (driver / system owner / payment provider fee) and the system
// number drivers pay their debt (cash debt) to. See utils/settlement.js.
const S = require("../utils/settlement");
router.get("/payment-split", async (req, res, next) => {
  try { res.json({ success: true, data: await S.getSplit() }); } catch (e) { next(e); }
});
router.put("/payment-split", async (req, res, next) => {
  try {
    const v = await S.saveSplit(req.body || {});
    await auditLog(req, "settings.payment_split", "settings", "payment_split", `Fare split set to driver ${v.driverPercent}%, system ${v.systemPercent}%, provider ${v.providerPercent}%`, v);
    res.json({ success: true, data: v });
  } catch (e) { if (e.statusCode) res.status(e.statusCode); next(e); }
});
// Every driver's wallet and debt.
router.get("/driver-balances", async (req, res, next) => {
  try { res.json({ success: true, data: await S.driverBalances() }); } catch (e) { next(e); }
});
// An admin confirms money a driver sent to the system number to pay their debt.
router.post("/drivers/:id/debt-payment", async (req, res, next) => {
  try {
    const out = await S.confirmDebtPayment({ driverId: req.params.id, amount: req.body?.amount, reference: req.body?.reference, adminId: req.user.id });
    await auditLog(req, "driver.debt_payment", "user", req.params.id, `Debt payment of ${out.paid} RWF confirmed`, { reference: String(req.body?.reference || "").slice(0, 60) });
    res.json({ success: true, data: out });
  } catch (e) { if (e.statusCode) res.status(e.statusCode); next(e); }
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
// Notification sounds: one tone per kind of account (utils/soundSettings.js).
const { getSoundSettings, saveSoundSettings } = require("../utils/soundSettings");
router.get("/sound-settings", async (req, res, next) => {
  try { res.json({ success: true, data: await getSoundSettings() }); } catch (e) { next(e); }
});
router.put("/sound-settings", async (req, res, next) => {
  try {
    const v = await saveSoundSettings(req.body || {});
    await auditLog(req, "settings.sounds", "settings", "sounds", `Notification sounds: passengers ${v.passenger}, drivers ${v.driver}, administrators ${v.admin}`, v);
    res.json({ success: true, data: v });
  } catch (e) { if (e.statusCode) res.status(e.statusCode); next(e); }
});
// How bookings get a driver: "auto" (the system picks) or "manual" (administrators assign). utils/assignmentSettings.js
const { getAssignmentSettings, saveAssignmentSettings } = require("../utils/assignmentSettings");
router.get("/assignment-settings", async (req, res, next) => {
  try { res.json({ success: true, data: await getAssignmentSettings() }); } catch (e) { next(e); }
});
router.put("/assignment-settings", async (req, res, next) => {
  try {
    const v = await saveAssignmentSettings(req.body || {});
    await auditLog(req, "settings.assignment", "settings", "assignment", v.mode === "auto" ? "Driver assignment: automatic (the system picks a driver)" : "Driver assignment: manual (administrators assign every booking)", v);
    res.json({ success: true, data: v });
  } catch (e) { if (e.statusCode) res.status(e.statusCode); next(e); }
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
    // The pickup time is the passenger's requested time (see assignRide); one sent here is ignored.
    body("scheduledTime").optional(),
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
router.put("/drivers/:id/documents/:key/review", drivers.reviewDocument);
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
