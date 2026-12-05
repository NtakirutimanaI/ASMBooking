require("dotenv").config();
const express = require("express");
const { helmet, cors, rateLimitMiddleware, xssSanitize } = require("./middleware/security");
const cookieParser = require("cookie-parser");
const morgan = require("morgan");
const connectDB = require("./config/db");
const { initSocket } = require("./sockets");
const errorHandler = require("./middleware/errorHandler");

const authRoutes = require("./routes/auth");
const rideRoutes = require("./routes/rides");
const driverRoutes = require("./routes/drivers");
const adminRoutes = require("./routes/admin");

connectDB();

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL || "*", credentials: true }));
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true, limit: "10kb" }));
app.use(cookieParser());
app.use(morgan("dev"));
app.use(rateLimitMiddleware);
app.use(xssSanitize);

app.use("/api/auth", authRoutes);
app.use("/api/rides", rideRoutes);
app.use("/api/drivers", driverRoutes);
app.use("/api/admin", adminRoutes);

app.get("/api/health", (req, res) => res.json({ success: true, message: "ASMBooking API is running" }));

app.use(errorHandler);

// Only listen when running locally (not on Vercel serverless)
if (process.env.VERCEL !== "1") {
  const server = require("http").createServer(app);
  initSocket(server);
  const PORT = process.env.PORT || 5000;
  server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

module.exports = app;
