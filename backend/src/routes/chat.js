const express = require("express");
const router = express.Router();
const { body, param, query } = require("express-validator");
const { protect, authorize } = require("../middleware/auth");
const validate = require("../middleware/validate");
const { upload } = require("../middleware/upload");
const c = require("../controllers/chatController");

const id = param("id").isString().isLength({ min: 1, max: 64 });

router.use(protect);

router.get("/conversations", [query("search").optional().isString().isLength({ max: 80 })], validate, c.listConversations);
router.get("/unread-count", c.unreadCount);
router.post("/conversations/ride/:rideId", [param("rideId").isString().isLength({ min: 1, max: 64 })], validate, c.openRideConversation);
router.post("/conversations/support", authorize("passenger", "driver"), c.openSupportConversation);
router.post("/conversations/support/:userId", authorize("admin"), [param("userId").isString().isLength({ min: 1, max: 64 })], validate, c.openSupportConversation);
router.get("/conversations/:id", [id], validate, c.getConversation);
router.get("/conversations/:id/messages", [id, query("limit").optional().isInt({ min: 1, max: 100 }), query("before").optional().isISO8601()], validate, c.listMessages);
router.post(
  "/conversations/:id/messages",
  [
    id,
    body("text").optional({ values: "null" }).isString().isLength({ max: 2000 }).withMessage("Messages can be up to 2000 characters"),
    body("clientId").optional({ values: "null" }).isString().isLength({ min: 1, max: 64 }),
    body("attachment").optional({ values: "null" }).isObject(),
  ],
  validate,
  c.sendMessage
);
router.post("/conversations/:id/read", [id], validate, c.markRead);
router.post(
  "/email",
  [
    body("subject").isString().trim().isLength({ min: 1, max: 120 }).withMessage("Write a subject (at most 120 characters)."),
    body("message").isString().trim().isLength({ min: 1, max: 3000 }).withMessage("Write your message (at most 3000 characters)."),
    body("userId").optional().isString().isLength({ min: 1, max: 64 }),
  ],
  validate,
  c.sendEmailMessage
);
router.post("/delivered", [body("messageIds").isArray({ max: 500 })], validate, c.markDelivered);
router.post("/conversations/:id/attachments", [id], validate, upload.single("photo"), c.uploadAttachment);

// Earlier ride chat endpoints.
router.get("/ride/:rideId", [param("rideId").notEmpty()], validate, c.legacyList);
router.post(
  "/ride/:rideId",
  [param("rideId").notEmpty(), body("text").notEmpty().withMessage("text is required").isLength({ max: 2000 })],
  validate,
  c.legacySend
);

module.exports = router;
