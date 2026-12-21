// Creates the initial accounts in MongoDB from environment variables.
//
//   SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD [/ SEED_ADMIN_NAME / SEED_ADMIN_PHONE]
//   SEED_PASSENGER_EMAIL / SEED_PASSENGER_PASSWORD [...]   (optional, development)
//   SEED_DRIVER_EMAIL / SEED_DRIVER_PASSWORD [...]         (optional, development)
//
// Only accounts that do not exist yet are created. Existing accounts are never
// modified, so this is safe to run against a database that already has users.
// Passwords are hashed by the User model and are never printed.
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const Driver = require("../models/Driver");

const fromEnv = (prefix, role, defaults = {}) => {
  const email = process.env[`SEED_${prefix}_EMAIL`];
  const password = process.env[`SEED_${prefix}_PASSWORD`];
  if (!email || !password) return null;
  return {
    name: process.env[`SEED_${prefix}_NAME`] || defaults.name,
    email: String(email).toLowerCase().trim(),
    phone: process.env[`SEED_${prefix}_PHONE`] || defaults.phone,
    password,
    role,
  };
};

const generateDriverCode = () => `DRV${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

async function seed() {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is not set.");
  const users = [
    fromEnv("ADMIN", "admin", { name: "DIRECT RIDE Admin", phone: "+250700000000" }),
    fromEnv("PASSENGER", "passenger", { name: "Demo Passenger", phone: "+250700000001" }),
    fromEnv("DRIVER", "driver", { name: "Demo Driver", phone: "+250700000002" }),
  ].filter(Boolean);
  if (!users.length) {
    console.log("No SEED_*_EMAIL / SEED_*_PASSWORD variables set. Nothing to seed.");
    return;
  }

  await connectDB();
  if (mongoose.connection.readyState !== 1) throw new Error("Could not connect to MongoDB.");

  for (const u of users) {
    let user = await User.findOne({ email: u.email });
    if (user) {
      console.log(`Exists, left unchanged: ${u.role} ${u.email}`);
    } else {
      user = await User.create(u);
      console.log(`Created ${u.role}: ${u.email}`);
    }

    if (u.role === "driver" && user.role === "driver") {
      const existing = await Driver.findOne({ user: user._id });
      if (!existing) {
        await Driver.create({
          user: user._id,
          driverCode: generateDriverCode(),
          licenseNumber: process.env.SEED_DRIVER_LICENSE || "PENDING",
          vehicleType: "car",
          vehicleModel: process.env.SEED_DRIVER_VEHICLE_MODEL || "Unspecified",
          vehicleNumber: process.env.SEED_DRIVER_PLATE || "Unspecified",
          vehicleColor: process.env.SEED_DRIVER_VEHICLE_COLOR || "Unspecified",
          isVerified: true,
          verificationStatus: "approved",
        });
        await User.updateOne({ _id: user._id }, { isVerified: true, verificationStatus: "approved" });
        console.log(`Created driver profile for ${u.email}`);
      }
    }
  }
  console.log("Seed complete.");
}

seed()
  .catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect().catch(() => {}));
