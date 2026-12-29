require("dotenv").config();
const { validateEnv } = require("./config/env");
validateEnv();

const express = require("express");
const { helmet, cors, corsOptions, rateLimitMiddleware, xssSanitize } = require("./middleware/security");
const cookieParser = require("cookie-parser");
const morgan = require("morgan");
const connectDB = require("./config/db");
const { initSocket } = require("./sockets");
const errorHandler = require("./middleware/errorHandler");
const mongoose = require("mongoose");
const { persistState } = require("./utils/fallbackStore");
const { storageMode, UPLOAD_DIR } = require("./utils/uploads");

const authRoutes = require("./routes/auth");
const rideRoutes = require("./routes/rides");
const driverRoutes = require("./routes/drivers");
const adminRoutes = require("./routes/admin");
const mapsRoutes = require("./routes/maps");
const ratingRoutes = require("./routes/ratings");
const safetyRoutes = require("./routes/safety");
const chatRoutes = require("./routes/chat");
const earningsRoutes = require("./routes/earnings");

// Once the database (or the offline data) is ready, load the fare split so the commission
// rate in reports, bills and earnings matches what administrators set.
Promise.resolve(connectDB()).catch(() => {}).finally(() => require("./utils/settlement").getSplit().catch(() => {}));

const app = express();

app.disable("x-powered-by");
if (process.env.TRUST_PROXY) app.set("trust proxy", process.env.TRUST_PROXY === "true" ? true : process.env.TRUST_PROXY);
app.use(helmet());
app.use(cors(corsOptions()));
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true, limit: "10kb" }));
app.use(cookieParser());
if (process.env.NODE_ENV !== "test") app.use(morgan("dev"));
app.use(rateLimitMiddleware);
app.use(xssSanitize);
app.use(require("./middleware/idempotency"));

app.use((req, res, next) => {
  if (req.method === "GET") return next();
  res.on("finish", () => {
    if (mongoose.connection.readyState !== 1) { try { persistState(); } catch (e) {} }
  });
  next();
});

// Locally stored uploads (development without Cloudinary). File names are random.
if (storageMode() === "local") {
  app.use("/uploads", (req, res, next) => { res.set("Cross-Origin-Resource-Policy", "cross-origin"); next(); },
    express.static(UPLOAD_DIR, { index: false, dotfiles: "deny", maxAge: "1d" }));
}

// Private documents (driver licences, IDs...): only through signed, expiring links made by the API.
app.get("/api/files/:token", require("./utils/privateFiles").serveFile);

app.use("/api/auth", authRoutes);
app.use("/api/rides", rideRoutes);
app.use("/api/drivers", driverRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/maps", mapsRoutes);
app.use("/api/ratings", ratingRoutes);
app.use("/api/safety", safetyRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/earnings", earningsRoutes);
app.use("/api/payments", require("./routes/payments"));
app.use("/api/policies", require("./routes/policies"));
app.use("/api/documents", require("./routes/documents"));
app.use("/api/vehicle-categories", require("./routes/vehicleCategories"));
app.use("/api/pricing", require("./routes/pricing"));

app.get("/api/health", (req, res) => res.json({ success: true, message: "DIRECT RIDE API is running" }));

app.use((req, res) => res.status(404).json({ success: false, error: "Not found" }));
app.use(errorHandler);

const startServer = (port = process.env.PORT || 5000) => {
  const server = require("http").createServer(app);
  initSocket(server);
  return new Promise((resolve) => {
    server.listen(port, "0.0.0.0", () => {
      if (process.env.NODE_ENV !== "test") {
        console.log(`Server running on port ${server.address().port}`);
        require("./utils/rideSweeper").startRideSweeper(); // driver timeouts, waiting bookings, reminders
      }
      resolve(server);
    });
  });
};

// Start listening only when run directly (npm start / npm run dev).
// Vercel (api/index.js) and tests import the app without listening.
if (require.main === module && process.env.VERCEL !== "1") startServer();

module.exports = app;
module.exports.startServer = startServer;
