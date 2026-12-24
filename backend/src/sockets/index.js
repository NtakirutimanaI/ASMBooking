const { Server } = require("socket.io");
const mongoose = require("mongoose");
const User = require("../models/User");
const Ride = require("../models/Ride");
const { verifyToken, loadAccount } = require("../middleware/auth");
const { state } = require("../utils/fallbackStore");
const { canViewRide, isRideDriver } = require("../utils/rideOps");
const chatEvents = require("./chatEvents");

let io;

const dbReady = () => mongoose.connection.readyState === 1;

const findRide = async (rideId) => {
  if (!rideId) return null;
  if (!dbReady()) return state.rides.find((r) => String(r._id) === String(rideId)) || null;
  if (!mongoose.isValidObjectId(rideId)) return null;
  return Ride.findById(rideId).select("passenger driver status");
};

const socketCorsOrigin = () => {
  const raw = process.env.CLIENT_URL || "*";
  if (raw === "*") return true;
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
};

const initSocket = (server) => {
  io = new Server(server, {
    cors: { origin: socketCorsOrigin(), methods: ["GET", "POST"], credentials: true },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error("Authentication error"));
      const decoded = verifyToken(token);
      const account = await loadAccount(decoded.id);
      if (!account) return next(new Error("Authentication error"));
      socket.user = account;
      socket.userId = account.id;
      socket.userRole = account.role;
      if (dbReady()) await User.findByIdAndUpdate(account.id, { socketId: socket.id });
      next();
    } catch (err) {
      next(new Error("Authentication error"));
    }
  });

  chatEvents.setIO(io);

  io.on("connection", (socket) => {
    chatEvents.registerChat(socket);
    // Administrators receive every driver's position live (admin live map).
    if (socket.userRole === "admin") socket.join("admins");

    // Only the ride's passenger, its driver, or an admin may join a ride room.
    socket.on("join-ride-room", async (rideId) => {
      try {
        const ride = await findRide(rideId);
        if (ride && canViewRide(socket.user, ride)) socket.join(`ride:${rideId}`);
      } catch (e) { /* ignore */ }
    });

    socket.on("leave-ride-room", (rideId) => {
      socket.leave(`ride:${rideId}`);
    });

    // Only the assigned driver may broadcast their location for a ride.
    socket.on("driver-location-update", async ({ rideId, location } = {}) => {
      try {
        const ride = await findRide(rideId);
        if (ride && isRideDriver(socket.user, ride)) io.to(`ride:${rideId}`).emit("driver-location", location);
      } catch (e) { /* ignore */ }
    });

    // Only the assigned driver or an admin may broadcast status changes.
    socket.on("ride-status-update", async ({ rideId, status } = {}) => {
      try {
        const ride = await findRide(rideId);
        if (ride && (isRideDriver(socket.user, ride) || socket.user.role === "admin")) io.to(`ride:${rideId}`).emit("ride-status", status);
      } catch (e) { /* ignore */ }
    });
  });

  return io;
};

const getIO = () => {
  if (!io) throw new Error("Socket.io not initialized");
  return io;
};

// Sends to every connected administrator; does nothing before the socket server starts.
const toAdmins = (event, payload) => { try { if (io) io.to("admins").emit(event, payload); } catch { /* ignore */ } };

module.exports = { initSocket, getIO, toAdmins };
