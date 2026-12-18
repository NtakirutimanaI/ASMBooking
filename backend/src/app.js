require("dotenv").config();
const express = require("express");
const { helmet, cors, rateLimitMiddleware, xssSanitize } = require("./middleware/security");
const cookieParser = require("cookie-parser");
const morgan = require("morgan");
const connectDB = require("./config/db");
const { initSocket } = require("./sockets");
const errorHandler = require("./middleware/errorHandler");
const mongoose = require("mongoose");
const { persistState } = require("./utils/fallbackStore");

const authRoutes = require("./routes/auth");
const rideRoutes = require("./routes/rides");
const driverRoutes = require("./routes/drivers");
const adminRoutes = require("./routes/admin");
const mapsRoutes = require("./routes/maps");
const ratingRoutes = require("./routes/ratings");
const safetyRoutes = require("./routes/safety");
const chatRoutes = require("./routes/chat");
const earningsRoutes = require("./routes/earnings");

connectDB();

const app = express();

app.use(helmet());
const clientUrl = process.env.CLIENT_URL || "*";
app.use(cors({ origin: clientUrl === "*" ? true : clientUrl, credentials: true }));
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true, limit: "10kb" }));
app.use(cookieParser());
app.use(morgan("dev"));
app.use(rateLimitMiddleware);
app.use(xssSanitize);

app.use((req, res, next) => {
  if (req.method === "GET") return next();
  res.on("finish", () => {
    if (mongoose.connection.readyState !== 1) { try { persistState(); } catch (e) {} }
  });
  next();
});

app.use("/api/auth", authRoutes);
app.use("/api/rides", rideRoutes);
app.use("/api/drivers", driverRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/maps", mapsRoutes);
app.use("/api/ratings", ratingRoutes);
app.use("/api/safety", safetyRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/earnings", earningsRoutes);

app.get("/api/health", (req, res) => res.json({ success: true, message: "ASMBooking API is running" }));

app.use(errorHandler);

if (process.env.VERCEL !== "1") {
  const server = require("http").createServer(app);
  initSocket(server);
  const PORT = process.env.PORT || 5000;
  server.listen(PORT, "0.0.0.0", () => console.log(`Server running on port ${PORT}`));
}

module.exports = app;
