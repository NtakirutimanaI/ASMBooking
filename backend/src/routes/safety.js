const express = require("express");
const router = express.Router();
const { body, param } = require("express-validator");
const { protect } = require("../middleware/auth");
const validate = require("../middleware/validate");
const {
  createSos,
  shareTrip,
  listTrustedContacts,
  addTrustedContact,
  deleteTrustedContact,
} = require("../controllers/safetyController");

router.post(
  "/sos",
  protect,
  [
    body("rideId").optional().isString(),
    body("message").optional().isString().isLength({ max: 500 }),
    body("latitude").optional().isFloat(),
    body("longitude").optional().isFloat(),
  ],
  validate,
  createSos
);

router.post(
  "/share",
  protect,
  [
    body("rideId").optional().isString(),
    body("message").optional().isString().isLength({ max: 500 }),
    body("latitude").optional().isFloat(),
    body("longitude").optional().isFloat(),
  ],
  validate,
  shareTrip
);

router.get("/trusted-contacts", protect, listTrustedContacts);
router.post(
  "/trusted-contacts",
  protect,
  [
    body("name").notEmpty().withMessage("name is required"),
    body("phone").notEmpty().withMessage("phone is required"),
    body("relation").optional().isString(),
  ],
  validate,
  addTrustedContact
);
router.delete("/trusted-contacts/:id", protect, [param("id").notEmpty()], validate, deleteTrustedContact);

module.exports = router;
