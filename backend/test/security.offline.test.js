// Offline development mode (no MongoDB): isolated temp data file.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const { baseTestEnv, makeClient } = require("./helpers");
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
const { registerDriverMatchingTests } = require("./driverMatchingCases");
const { registerRatingTests } = require("./ratingCases");

const { creds } = baseTestEnv();
// Fixed category prices are tested on their own (settlement "fixed prices"); the other
// pricing tests check the distance prices.
process.env.FIXED_FARES = "off";
Object.assign(process.env, {
  SEED_ADMIN_EMAIL: creds.admin.email, SEED_ADMIN_PASSWORD: creds.admin.password,
  SEED_PASSENGER_EMAIL: creds.passenger.email, SEED_PASSENGER_PASSWORD: creds.passenger.password,
  SEED_DRIVER_EMAIL: creds.driver.email, SEED_DRIVER_PASSWORD: creds.driver.password,
});

// Simulate old offline data that still has a plaintext password.
const LEGACY = { email: "legacy@test.local", password: "LegacyPlain#123" };
fs.writeFileSync(process.env.FALLBACK_STATE_FILE, JSON.stringify({
  users: [{ _id: "legacy-user-1", name: "Legacy User", email: LEGACY.email, phone: "+250700000050", password: LEGACY.password, role: "passenger" }],
  rides: [],
}));

const ctx = { creds, mode: "offline" };
let server;

before(async () => {
  const app = require("../src/app");
  server = await app.startServer(0);
  ctx.baseUrl = `http://127.0.0.1:${server.address().port}`;
  ctx.api = makeClient(ctx.baseUrl);
});

after(() => new Promise((resolve) => server.close(resolve)));

test("offline store: no plaintext passwords are kept, legacy accounts still log in", async () => {
  const onDisk = JSON.parse(fs.readFileSync(process.env.FALLBACK_STATE_FILE, "utf8"));
  for (const u of onDisk.users) {
    assert.match(u.password, /^\$2[aby]\$/, `${u.email} password must be a bcrypt hash`);
  }
  assert.ok(!fs.readFileSync(process.env.FALLBACK_STATE_FILE, "utf8").includes(LEGACY.password));
  assert.ok(!fs.readFileSync(process.env.FALLBACK_STATE_FILE, "utf8").includes(creds.admin.password));
  const r = await ctx.api.post("/auth/login", LEGACY);
  assert.equal(r.status, 200, JSON.stringify(r.body));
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
registerRatingTests(ctx);
registerDriverMatchingTests();

test("offline store: new registrations are written hashed", async () => {
  const onDisk = JSON.parse(fs.readFileSync(process.env.FALLBACK_STATE_FILE, "utf8"));
  assert.ok(onDisk.users.length >= 5);
  for (const u of onDisk.users) assert.match(u.password, /^\$2[aby]\$/, u.email);
});
