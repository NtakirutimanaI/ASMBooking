const express = require("express");
const { protect } = require("../middleware/auth");
const c = require("../controllers/policyController");

const router = express.Router();
// Public: shown on the registration screen before an account exists.
router.get("/", c.listPublished);
// Signed-in users: what still needs accepting, and accepting it.
router.get("/me/pending", protect, c.myPending);
router.post("/accept", protect, c.accept);
router.get("/:type", c.getPublished);

module.exports = router;
