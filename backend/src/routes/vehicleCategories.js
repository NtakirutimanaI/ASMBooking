const express = require("express");
const router = express.Router();
const c = require("../controllers/vehicleCategoryController");
const { protect, authorize } = require("../middleware/auth");
const { upload } = require("../middleware/upload");

// Public: published categories only (no drafts, no unpublished or archived ones).
router.get("/", c.listPublished);

// Signed-in users.
router.post("/estimate", protect, c.estimate);
router.get("/mine", protect, authorize("driver"), c.mine);

// Administrators only.
const admin = express.Router();
admin.use(protect, authorize("admin"));
admin.get("/options", c.adminOptions);
admin.get("/vehicles", c.adminListVehicles);
admin.post("/vehicles", c.adminCreateVehicle);
admin.put("/vehicles/:vehicleId", c.adminUpdateVehicle);
admin.delete("/vehicles/:vehicleId", c.adminRemoveVehicle);
admin.get("/", c.adminList);
admin.post("/", c.adminCreate);
admin.get("/:id", c.adminGet);
admin.put("/:id", c.adminUpdate);
admin.post("/:id/status", c.adminSetStatus);
admin.post("/:id/image", upload.single("image"), c.adminUploadImage);
admin.delete("/:id/image", c.adminRemoveImage);
admin.delete("/:id", c.adminDelete);
router.use("/admin", admin);

module.exports = router;
