const express = require("express");
const router = express.Router();
const { param, body } = require("express-validator");
const {
  getDashboardStats,
  getAllUsers,
  getAllRides,
  getAllDrivers,
  updateUserRole,
} = require("../controllers/adminController");
const { protect, authorize } = require("../middleware/auth");
const validate = require("../middleware/validate");

router.use(protect);
router.use(authorize("admin"));

router.get("/stats", getDashboardStats);
router.get("/users", getAllUsers);
router.get("/drivers", getAllDrivers);
router.get("/rides", getAllRides);
router.put(
  "/users/:id/role",
  [param("id").isMongoId().withMessage("Invalid user ID"), body("role").isIn(["passenger", "driver", "admin"]).withMessage("Invalid role")],
  validate,
  updateUserRole
);

module.exports = router;
