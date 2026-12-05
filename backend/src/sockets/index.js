const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const User = require("../models/User");

let io;

const initSocket = (server) => {
  io = new Server(server, {
    cors: {
      origin: process.env.CLIENT_URL || "*",
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token;
      if (!token) return next(new Error("Authentication error"));
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.userId = decoded.id;
      socket.userRole = decoded.role;
      await User.findByIdAndUpdate(decoded.id, { socketId: socket.id });
      next();
    } catch (err) {
      next(new Error("Authentication error"));
    }
  });

  io.on("connection", (socket) => {
    console.log(`User connected: ${socket.userId} (${socket.userRole})`);

    socket.on("join-ride-room", (rideId) => {
      socket.join(`ride:${rideId}`);
    });

    socket.on("leave-ride-room", (rideId) => {
      socket.leave(`ride:${rideId}`);
    });

    socket.on("driver-location-update", ({ rideId, location }) => {
      io.to(`ride:${rideId}`).emit("driver-location", location);
    });

    socket.on("ride-status-update", ({ rideId, status }) => {
      io.to(`ride:${rideId}`).emit("ride-status", status);
    });

    socket.on("disconnect", () => {
      console.log(`User disconnected: ${socket.userId}`);
    });
  });

  return io;
};

const getIO = () => {
  if (!io) throw new Error("Socket.io not initialized");
  return io;
};

module.exports = { initSocket, getIO };
