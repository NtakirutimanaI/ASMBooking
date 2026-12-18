const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

const DATA_FILE = path.join(__dirname, "..", "..", ".fallback-state.json");
const DB_FILE = path.join(__dirname, "..", "..", "asmbooking-local.db");

const db = new Database(DB_FILE);

console.log("Creating local SQLite database at:", DB_FILE);

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT,
    email TEXT UNIQUE,
    phone TEXT,
    password TEXT,
    role TEXT,
    isOnline INTEGER DEFAULT 0,
    availabilityFrom TEXT DEFAULT '08:00',
    availabilityTo TEXT DEFAULT '18:00',
    plateNumber TEXT,
    vehicleModel TEXT,
    vehicleType TEXT,
    serviceCategories TEXT,
    driverCode TEXT,
    verificationStatus TEXT DEFAULT 'pending',
    isVerified INTEGER DEFAULT 0,
    rejectionReason TEXT,
    rating REAL DEFAULT 0,
    totalRides INTEGER DEFAULT 0,
    earnings REAL DEFAULT 0,
    documents TEXT,
    lastLocation TEXT,
    profileImage TEXT,
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE TABLE IF NOT EXISTS rides (
    id TEXT PRIMARY KEY,
    passengerId TEXT,
    driverId TEXT,
    pickupAddress TEXT,
    pickupCoordinates TEXT,
    pickupProvince TEXT,
    pickupDistrict TEXT,
    pickupVillage TEXT,
    dropoffAddress TEXT,
    dropoffCoordinates TEXT,
    dropoffProvince TEXT,
    dropoffDistrict TEXT,
    dropoffVillage TEXT,
    fare REAL,
    priceOnConfirmation INTEGER DEFAULT 0,
    distance REAL,
    duration REAL,
    requestedTime TEXT,
    scheduledTime TEXT,
    proposedTime TEXT,
    driverNote TEXT,
    assignedPlateNumber TEXT,
    assignedByAdmin INTEGER DEFAULT 0,
    status TEXT DEFAULT 'requested',
    paymentMethod TEXT DEFAULT 'cash',
    paymentStatus TEXT DEFAULT 'pending',
    cancelledBy TEXT,
    cancellationReason TEXT,
    ratedByPassenger INTEGER DEFAULT 0,
    ratedByDriver INTEGER DEFAULT 0,
    statusHistory TEXT,
    rideStartTime TEXT,
    rideEndTime TEXT,
    createdAt TEXT,
    updatedAt TEXT
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    userId TEXT,
    title TEXT,
    message TEXT,
    rideId TEXT,
    read INTEGER DEFAULT 0,
    createdAt TEXT
  );

  CREATE TABLE IF NOT EXISTS ratings (
    id TEXT PRIMARY KEY,
    rideId TEXT,
    fromUserId TEXT,
    toUserId TEXT,
    fromRole TEXT,
    stars INTEGER,
    comment TEXT,
    createdAt TEXT
  );
`);

if (!fs.existsSync(DATA_FILE)) {
  console.log("No fallback state file found:", DATA_FILE);
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));

const userCols = ["id","name","email","phone","password","role","isOnline","availabilityFrom","availabilityTo",
  "plateNumber","vehicleModel","vehicleType","serviceCategories","driverCode","verificationStatus",
  "isVerified","rejectionReason","rating","totalRides","earnings","documents","lastLocation",
  "profileImage","createdAt","updatedAt"];
const insertUsers = db.prepare(`INSERT OR REPLACE INTO users (${userCols.join(",")}) VALUES (${userCols.map(()=>"?").join(",")})`);

const rideCols = ["id","passengerId","driverId","pickupAddress","pickupCoordinates","pickupProvince","pickupDistrict","pickupVillage",
  "dropoffAddress","dropoffCoordinates","dropoffProvince","dropoffDistrict","dropoffVillage",
  "fare","priceOnConfirmation","distance","duration","requestedTime","scheduledTime","proposedTime",
  "driverNote","assignedPlateNumber","assignedByAdmin","status","paymentMethod","paymentStatus",
  "cancelledBy","cancellationReason","ratedByPassenger","ratedByDriver","statusHistory",
  "rideStartTime","rideEndTime","createdAt","updatedAt"];
const insertRides = db.prepare(`INSERT OR REPLACE INTO rides (${rideCols.join(",")}) VALUES (${rideCols.map(()=>"?").join(",")})`);

const notifCols = ["id","userId","title","message","rideId","read","createdAt"];
const insertNotifications = db.prepare(`INSERT OR REPLACE INTO notifications (${notifCols.join(",")}) VALUES (${notifCols.map(()=>"?").join(",")})`);

const ratingCols = ["id","rideId","fromUserId","toUserId","fromRole","stars","comment","createdAt"];
const insertRatings = db.prepare(`INSERT OR REPLACE INTO ratings (${ratingCols.join(",")}) VALUES (${ratingCols.map(()=>"?").join(",")})`);

let userCount = 0, rideCount = 0, notifCount = 0, ratingCount = 0;

if (data.users) {
  for (const u of data.users) {
    const vals = userCols.map(c => {
      // Map _id to id for the primary key
      const key = c === "id" ? "_id" : c;
      const v = u[key];
      if (c === "isOnline" || c === "isVerified" || c === "assignedByAdmin" || c === "read" || c === "ratedByPassenger" || c === "ratedByDriver") return v ? 1 : 0;
      if (c === "serviceCategories" || c === "documents" || c === "lastLocation") return v ? JSON.stringify(v) : null;
      return v ?? null;
    });
    insertUsers.run(...vals);
    userCount++;
  }
}

if (data.rides) {
  for (const r of data.rides) {
    const passengerId = r.passenger?._id || r.passenger || null;
    const driverId = r.driver?._id || r.driver || null;
    const vals = rideCols.map(c => {
      switch(c) {
        case "id": return r._id;
        case "passengerId": return passengerId;
        case "driverId": return driverId;
        case "pickupAddress": return r.pickup?.address || null;
        case "pickupCoordinates": return r.pickup?.coordinates ? JSON.stringify(r.pickup.coordinates) : null;
        case "pickupProvince": return r.pickup?.province || null;
        case "pickupDistrict": return r.pickup?.district || null;
        case "pickupVillage": return r.pickup?.village || null;
        case "dropoffAddress": return r.dropoff?.address || null;
        case "dropoffCoordinates": return r.dropoff?.coordinates ? JSON.stringify(r.dropoff.coordinates) : null;
        case "dropoffProvince": return r.dropoff?.province || null;
        case "dropoffDistrict": return r.dropoff?.district || null;
        case "dropoffVillage": return r.dropoff?.village || null;
        case "fare": return r.fare || 0;
        case "priceOnConfirmation": return r.priceOnConfirmation ? 1 : 0;
        case "distance": return r.distance || null;
        case "duration": return r.duration || null;
        case "requestedTime": return r.requestedTime || null;
        case "scheduledTime": return r.scheduledTime || null;
        case "proposedTime": return r.proposedTime || null;
        case "driverNote": return r.driverNote || null;
        case "assignedPlateNumber": return r.assignedPlateNumber || null;
        case "assignedByAdmin": return r.assignedByAdmin ? 1 : 0;
        case "status": return r.status || "requested";
        case "paymentMethod": return r.paymentMethod || "cash";
        case "paymentStatus": return r.paymentStatus || "pending";
        case "cancelledBy": return r.cancelledBy || null;
        case "cancellationReason": return r.cancellationReason || null;
        case "ratedByPassenger": return r.ratedByPassenger ? 1 : 0;
        case "ratedByDriver": return r.ratedByDriver ? 1 : 0;
        case "statusHistory": return r.statusHistory ? JSON.stringify(r.statusHistory) : null;
        case "rideStartTime": return r.rideStartTime || null;
        case "rideEndTime": return r.rideEndTime || null;
        case "createdAt": return r.createdAt || new Date().toISOString();
        case "updatedAt": return r.updatedAt || new Date().toISOString();
        default: return null;
      }
    });
    insertRides.run(...vals);
    rideCount++;
  }
}

if (data.notifications) {
  for (const n of data.notifications) {
    insertNotifications.run(n._id, n.userId, n.title, n.message, n.rideId || null, n.read ? 1 : 0, n.createdAt);
    notifCount++;
  }
}

if (data.ratings) {
  for (const r of data.ratings) {
    insertRatings.run(r._id, r.rideId, r.fromUser, r.toUser, r.fromRole, r.stars, r.comment || null, r.createdAt);
    ratingCount++;
  }
}

console.log(`Imported: ${userCount} users, ${rideCount} rides, ${notifCount} notifications, ${ratingCount} ratings`);

const users = db.prepare("SELECT id, name, email, role, isVerified, verificationStatus, rating, totalRides, earnings FROM users").all();
console.log("\n--- USERS ---");
console.table(users);

const rides = db.prepare("SELECT id, passengerId, driverId, status, fare, paymentStatus, distance FROM rides").all();
console.log("\n--- RIDES ---");
console.table(rides);

const ratings = db.prepare("SELECT id, rideId, fromUserId, toUserId, fromRole, stars FROM ratings").all();
console.log("\n--- RATINGS ---");
console.table(ratings);

console.log("\nDatabase ready at:", DB_FILE);
console.log("You can query it with: sqlite3", DB_FILE);
console.log("Or use any SQLite viewer (DB Browser for SQLite, etc.)");