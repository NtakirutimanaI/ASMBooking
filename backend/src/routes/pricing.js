const express = require("express");
const { param } = require("express-validator");
const { protect, authorize } = require("../middleware/auth");
const validate = require("../middleware/validate");
const c = require("../controllers/pricingController");

const router = express.Router();
const id = [param("id").isString().isLength({ min: 1, max: 64 })];

router.get("/road-classes", c.roadClasses);
router.post("/quote", protect, authorize("passenger", "admin"), c.quote);

const admin = express.Router();
admin.use(protect, authorize("admin"));
admin.get("/overview", c.overview);
admin.get("/zones", c.listZones);
admin.post("/zones", c.createZone);
admin.put("/zones/:id", id, validate, c.updateZone);
admin.get("/rules", c.listRules);
admin.post("/rules", c.createRule);
admin.get("/rules/:id", id, validate, c.getRule);
admin.put("/rules/:id", id, validate, c.updateRule);
admin.post("/rules/:id/edit", id, validate, c.editRule);
admin.post("/rules/:id/publish", id, validate, c.publishRule);
admin.post("/rules/:id/deactivate", id, validate, c.deactivateRule);
admin.delete("/rules/:id", id, validate, c.deleteRule);
admin.get("/roads", c.listRoads);
admin.post("/roads", c.createRoad);
admin.put("/roads/:id", id, validate, c.updateRoad);
admin.post("/roads/:id/verify", id, validate, c.verifyRoad);
admin.get("/settings", c.getSettings);
admin.put("/settings", c.updateSettings);
admin.post("/simulate", c.simulate);
admin.get("/history", c.history);
router.use("/admin", admin);

module.exports = router;
