// MongoDB mode against a throwaway in-memory MongoDB (never Atlas).
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { execFileSync } = require("child_process");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { baseTestEnv, makeClient, randomPassword } = require("./helpers");
const { registerSecurityTests } = require("./securityCases");
const { registerAccountTests } = require("./accountCases");
const { registerPaymentTests } = require("./paymentCases");
const { registerAdminTests } = require("./adminCases");
const { registerPolicyTests } = require("./policyCases");
const { registerDocumentTests } = require("./documentCases");
const { registerVehicleCategoryTests } = require("./vehicleCategoryCases");
const { registerChatTests } = require("./chatCases");
const { registerPricingTests } = require("./pricingCases");
const { registerDriverManagementTests } = require("./driverManagementCases");
const { registerTripChargesTests } = require("./tripChargesCases");
const { registerSignupTests } = require("./signupCases");
const { registerSettingsTests } = require("./settingsCases");
const { registerSettlementTests } = require("./settlementCases");

const { creds } = baseTestEnv();
const ctx = { creds, mode: "mongo" };
let server;
let mongod;
let mongoose;

before(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongod.getUri("directride_test");
  process.env.FIXED_FARES = "off"; // the fixed-prices test turns them on for itself
  mongoose = require("mongoose");
  const app = require("../src/app");
  for (let i = 0; i < 100 && mongoose.connection.readyState !== 1; i += 1) await new Promise((r) => setTimeout(r, 100));
  assert.equal(mongoose.connection.readyState, 1, "connected to in-memory MongoDB");

  const User = require("../src/models/User");
  const Driver = require("../src/models/Driver");
  await User.create({ name: "Test Admin", email: creds.admin.email, phone: "+250700000001", password: creds.admin.password, role: "admin" });
  await User.create({ name: "Test Passenger", email: creds.passenger.email, phone: "+250700000002", password: creds.passenger.password, role: "passenger" });
  const d = await User.create({ name: "Test Driver", email: creds.driver.email, phone: "+250700000003", password: creds.driver.password, role: "driver", isVerified: true, verificationStatus: "approved" });
  await Driver.create({ user: d._id, driverCode: "DRVTEST1", licenseNumber: "L-1", vehicleType: "car", vehicleModel: "Test Car", vehicleNumber: "RAA 000A", vehicleColor: "White", isVerified: true, verificationStatus: "approved" });

  server = await app.startServer(0);
  ctx.baseUrl = `http://127.0.0.1:${server.address().port}`;
  ctx.api = makeClient(ctx.baseUrl);
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

registerSecurityTests(ctx);
registerAccountTests(ctx);
registerPaymentTests(ctx);
registerAdminTests(ctx);
registerPolicyTests(ctx);
registerDocumentTests(ctx);
registerVehicleCategoryTests(ctx);
registerChatTests(ctx);
registerPricingTests(ctx);
registerDriverManagementTests(ctx);
registerTripChargesTests(ctx);
registerSignupTests(ctx);
registerSettingsTests(ctx);
registerSettlementTests(ctx);

test("MongoDB: passwords are stored as bcrypt hashes and never selected by default", async () => {
  const User = require("../src/models/User");
  const users = await User.find().select("+password");
  assert.ok(users.length >= 5);
  for (const u of users) assert.match(u.password, /^\$2[aby]\$/, u.email);
  const plain = await User.findOne({ email: creds.admin.email });
  assert.equal(plain.password, undefined);
});

test("MongoDB: trip code is not returned by default queries", async () => {
  const Ride = require("../src/models/Ride");
  const r = await Ride.findOne({ status: "completed" });
  assert.ok(r);
  assert.equal(r.otp, undefined);
  const withOtp = await Ride.findById(r._id).select("+otp");
  assert.match(String(withOtp.otp), /^\d{6}$/);
});

test("seed script creates only missing accounts, never changes existing ones, never prints passwords", async () => {
  const newAdminPw = randomPassword();
  const changedPw = randomPassword();
  const env = {
    ...process.env,
    MONGO_URI: mongod.getUri("directride_test"),
    SEED_ADMIN_EMAIL: creds.admin.email, SEED_ADMIN_PASSWORD: changedPw, // exists: must stay unchanged
    SEED_PASSENGER_EMAIL: "seeded@test.local", SEED_PASSENGER_PASSWORD: newAdminPw,
    SEED_DRIVER_EMAIL: "", SEED_DRIVER_PASSWORD: "",
  };
  const out = execFileSync(process.execPath, [path.join(__dirname, "..", "src", "scripts", "seedUsers.js")], { env, encoding: "utf8" });
  assert.ok(!out.includes(changedPw) && !out.includes(newAdminPw), "seed output must not contain passwords");
  assert.match(out, /Exists, left unchanged: admin/);
  assert.match(out, /Created passenger: seeded@test.local/);
  assert.equal((await ctx.api.post("/auth/login", { email: creds.admin.email, password: creds.admin.password })).status, 200);
  assert.equal((await ctx.api.post("/auth/login", { email: "seeded@test.local", password: newAdminPw })).status, 200);
});
