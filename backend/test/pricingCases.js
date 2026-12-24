// Location-based pricing: zones for Kigali City and the four provinces, versioned rules,
// day / night, road conditions, real routes (local OSRM stand-in), cross-zone trips, quotes,
// booking snapshots, the admin simulator, permissions and failures of the route service.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");

// Kigali (Kigali Heights) -> Huye, through Kamonyi / Muhanga / Ruhango / Nyanza.
const KIGALI = { address: "Kigali Heights", latitude: -1.9536, longitude: 30.0927 };
const KIMIRONKO = { address: "Kimironko Market", latitude: -1.9355, longitude: 30.1263 };
const HUYE = { address: "Huye town", latitude: -2.5967, longitude: 29.7394 };
const MUSANZE = { address: "Musanze", latitude: -1.4998, longitude: 29.634 };
const RUBAVU = { address: "Rubavu", latitude: -1.6792, longitude: 29.2567 };
const RWAMAGANA = { address: "Rwamagana", latitude: -1.9487, longitude: 30.4347 };
const NAIROBI = { address: "Nairobi", latitude: -1.2864, longitude: 36.8172 };
const DAY = "2027-01-05T10:00:00Z"; // Tuesday 12:00 in Kigali
const NIGHT = "2027-01-05T20:30:00Z"; // Tuesday 22:30 in Kigali
const LATE = "2027-01-06T00:30:00Z"; // Wednesday 02:30 in Kigali
const SATURDAY = "2027-01-09T10:00:00Z";

function registerPricingTests(ctx) {
  const X = {};
  let osrm; let mode = "ok";
  const hav = (a, b) => {
    const R = 6371; const r = (v) => (v * Math.PI) / 180;
    const dLat = r(b[1] - a[1]); const dLng = r(b[0] - a[0]);
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[1])) * Math.cos(r(b[1])) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
  };

  before(async () => {
    // A local OSRM-compatible route server: the route line goes straight with 40 points,
    // road distance = 1.25 x straight line, average speed 40 km/h.
    osrm = http.createServer((req, res) => {
      if (mode === "down") { res.writeHead(500); return res.end("error"); }
      const m = /\/route\/v1\/driving\/([-\d.]+),([-\d.]+);([-\d.]+),([-\d.]+)/.exec(req.url);
      res.setHeader("Content-Type", "application/json");
      if (!m || mode === "noroute") return res.end(JSON.stringify({ code: "NoRoute", routes: [] }));
      const a = [Number(m[1]), Number(m[2])]; const b = [Number(m[3]), Number(m[4])];
      const coordinates = Array.from({ length: 41 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / 40, a[1] + ((b[1] - a[1]) * i) / 40]);
      const distance = hav(a, b) * 1250;
      res.end(JSON.stringify({ code: "Ok", routes: [{ distance, duration: (distance / 1000 / 40) * 3600, geometry: { type: "LineString", coordinates } }] }));
    });
    await new Promise((r) => osrm.listen(0, "127.0.0.1", r));
    X.prevOsrm = process.env.OSRM_URL;
    process.env.OSRM_URL = `http://127.0.0.1:${osrm.address().port}`;
  });
  after(async () => {
    if (X.prevOsrm === undefined) delete process.env.OSRM_URL; else process.env.OSRM_URL = X.prevOsrm;
    await new Promise((r) => osrm.close(r));
  });

  const rule = (over = {}) => ({
    name: "Rule", category: "*",
    prices: { baseFare: 1000, pricePerKm: 500, pricePerMinute: 0, minimumFare: 2000, waitingFeePerMinute: 50, freeWaitingMinutes: 5 },
    time: { night: { enabled: true, start: "21:00", end: "05:00", percent: 20, fixed: 0 }, lateNight: { enabled: false }, weekend: { enabled: false }, holiday: { enabled: false } },
    road: {},
    ...over,
  });
  const quote = (body, token = X.pax) => ctx.api.post("/pricing/quote", body, { token });
  const sum = (f) => f.breakdown.reduce((s, l) => s + l.amount, 0);

  test("pricing: only administrators manage prices; Kigali City and the four provinces exist", async () => {
    X.admin = (await ctx.api.post("/auth/login", ctx.creds.admin)).body.data.token;
    X.pax = ctx.completedTrip.passenger.token;
    X.drv = ctx.completedTrip.driver.token;
    for (const [m, u] of [["get", "/pricing/admin/overview"], ["get", "/pricing/admin/rules"], ["post", "/pricing/admin/rules"], ["post", "/pricing/admin/zones"], ["post", "/pricing/admin/simulate"], ["post", "/pricing/admin/roads"], ["put", "/pricing/admin/settings"]]) {
      assert.equal((await ctx.api[m](u, m === "get" ? { token: X.pax } : {}, { token: X.pax })).status, 403, `${m} ${u} passenger`);
      assert.equal((await ctx.api[m](u, m === "get" ? { token: X.drv } : {}, { token: X.drv })).status, 403, `${m} ${u} driver`);
      assert.equal((await ctx.api[m](u, m === "get" ? {} : {}, {})).status, 401, `${m} ${u} signed out`);
    }
    assert.equal((await quote({ pickup: KIGALI, dropoff: KIMIRONKO }, X.drv)).status, 403, "drivers do not request quotes");
    const ov = await ctx.api.get("/pricing/admin/overview", { token: X.admin });
    assert.equal(ov.status, 200, JSON.stringify(ov.body));
    assert.deepEqual(ov.body.data.regions.map((r) => r.key), ["kigali", "south", "east", "north", "west"]);
    assert.ok(ov.body.data.regions.every((r) => r.zoneId));
    assert.equal(ov.body.data.routing.provider, "osrm");
    X.zone = Object.fromEntries(ov.body.data.regions.map((r) => [r.key, r.zoneId]));
    assert.equal(ov.body.data.roadClasses.find((r) => r.key === "dirt_poor").labelRw, "Umuhanda w'igitaka mubi");
  });

  test("pricing: without published rules the vehicle category prices apply", async () => {
    const q = await quote({ pickup: KIGALI, dropoff: KIMIRONKO, category: "4seats", at: DAY });
    assert.equal(q.status, 200, JSON.stringify(q.body));
    const f = q.body.data.fares[0];
    assert.equal(f.rules[0].ruleId, "category-default");
    assert.equal(q.body.data.route.provider, "osrm");
    assert.equal(q.body.data.route.approximate, false);
    assert.ok(q.body.data.route.distanceKm > 4 && q.body.data.route.distanceKm < 6, `road distance ${q.body.data.route.distanceKm}`);
    assert.ok(Math.abs(sum(f) - f.total) <= 10, "breakdown adds up to the total");
    assert.ok(q.body.data.quoteId);
  });

  test("pricing: validation of rules and zones", async () => {
    const bad = [
      rule({ zone: "nope" }),
      rule({ zone: X.zone.kigali, prices: { pricePerKm: 0 } }),
      rule({ zone: X.zone.kigali, prices: { pricePerKm: -5 } }),
      rule({ zone: X.zone.kigali, category: "no-such-category" }),
      rule({ zone: X.zone.kigali, time: { night: { enabled: true, start: "25:00", end: "05:00" } } }),
      rule({ zone: X.zone.kigali, effectiveFrom: "2027-02-01", effectiveTo: "2027-01-01" }),
      rule({ zone: X.zone.kigali, time: { holiday: { enabled: true, dates: ["July 4"] } } }),
      rule({ zone: X.zone.kigali, name: "" }),
    ];
    for (const b of bad) assert.equal((await ctx.api.post("/pricing/admin/rules", b, { token: X.admin })).status, 400, JSON.stringify(b).slice(0, 120));
    assert.equal((await ctx.api.post("/pricing/admin/zones", { name: "Nowhere", level: "custom", region: "kigali", shape: { type: "circle", center: NAIROBI && [NAIROBI.longitude, NAIROBI.latitude], radiusKm: 3 } }, { token: X.admin })).status, 400, "zone outside Rwanda");
    assert.equal((await ctx.api.post("/pricing/admin/zones", { name: "Wrong province", level: "district", region: "kigali", district: "Huye" }, { token: X.admin })).status, 400);
    assert.equal((await ctx.api.put(`/pricing/admin/zones/${X.zone.kigali}`, { active: false }, { token: X.admin })).status, 400, "regions stay on");
  });

  test("pricing: rules for Kigali City and each province, published with versions", async () => {
    const specs = {
      kigali: rule({ name: "Kigali City – Ride 4 Seats", category: "4seats", prices: { baseFare: 1500, pricePerKm: 800, minimumFare: 2500, pricePerMinute: 0, waitingFeePerMinute: 50, freeWaitingMinutes: 5 } }),
      south: rule({ name: "Southern Province – all", prices: { baseFare: 1200, pricePerKm: 600, minimumFare: 2000 } }),
      east: rule({ name: "Eastern Province – all", prices: { baseFare: 1200, pricePerKm: 650, minimumFare: 2000 } }),
      north: rule({ name: "Northern Province – all", prices: { baseFare: 1300, pricePerKm: 700, minimumFare: 2000 } }),
      west: rule({ name: "Western Province – all", prices: { baseFare: 1300, pricePerKm: 750, minimumFare: 2000 } }),
    };
    X.rules = {};
    for (const [k, body] of Object.entries(specs)) {
      const c = await ctx.api.post("/pricing/admin/rules", { ...body, zone: X.zone[k] }, { token: X.admin });
      assert.equal(c.status, 201, JSON.stringify(c.body));
      assert.equal(c.body.data.status, "draft");
      // Drafts are not used for passengers.
      const p = await ctx.api.post(`/pricing/admin/rules/${c.body.data._id}/publish`, {}, { token: X.admin });
      assert.equal(p.status, 200, JSON.stringify(p.body));
      assert.equal(p.body.data.status, "published");
      assert.equal(p.body.data.version, 1);
      X.rules[k] = p.body.data;
    }
    // Moto taxi in Kigali has its own price.
    const moto = await ctx.api.post("/pricing/admin/rules", rule({ name: "Kigali City – Moto", zone: X.zone.kigali, category: "moto", prices: { baseFare: 500, pricePerKm: 300, minimumFare: 800 } }), { token: X.admin });
    assert.equal((await ctx.api.post(`/pricing/admin/rules/${moto.body.data._id}/publish`, {}, { token: X.admin })).status, 200);
    // A second published rule for the same zone and category is refused.
    const dup = await ctx.api.post("/pricing/admin/rules", rule({ name: "Duplicate", zone: X.zone.kigali, category: "4seats" }), { token: X.admin });
    const clash = await ctx.api.post(`/pricing/admin/rules/${dup.body.data._id}/publish`, {}, { token: X.admin });
    assert.equal(clash.status, 409);
    assert.equal(clash.body.code, "PRICING_CONFLICT");
    assert.equal((await ctx.api.del(`/pricing/admin/rules/${dup.body.data._id}`, { token: X.admin })).status, 200, "drafts can be deleted");
    assert.equal((await ctx.api.del(`/pricing/admin/rules/${X.rules.kigali._id}`, { token: X.admin })).status, 409, "published prices are kept");
    assert.equal((await ctx.api.put(`/pricing/admin/rules/${X.rules.kigali._id}`, { name: "x" }, { token: X.admin })).status, 409, "published prices are not edited in place");
    const ov = (await ctx.api.get("/pricing/admin/overview", { token: X.admin })).body.data;
    assert.ok(ov.activeRules >= 6);
    assert.equal(ov.status, "live");
  });

  test("pricing: Kigali trip uses Kigali prices; categories differ; breakdown is complete", async () => {
    const q = await quote({ pickup: KIGALI, dropoff: KIMIRONKO, at: DAY });
    assert.equal(q.status, 200, JSON.stringify(q.body));
    const d = q.body.data;
    assert.equal(d.pickup.region, "Kigali City");
    assert.equal(d.dropoff.region, "Kigali City");
    const car = d.fares.find((f) => f.category.key === "4seats");
    const moto = d.fares.find((f) => f.category.key === "moto");
    assert.equal(car.rules[0].name, "Kigali City – Ride 4 Seats");
    assert.equal(car.rules[0].version, 1);
    assert.equal(car.breakdown.find((l) => l.key === "base").amount, 1500);
    const dist = car.breakdown.find((l) => l.key === "distance");
    assert.ok(Math.abs(dist.amount - d.route.distanceKm * 800) < 60, "distance x Kigali price per km");
    assert.equal(car.period, "day");
    assert.ok(!car.breakdown.some((l) => l.key === "night"));
    assert.ok(moto.total < car.total, "moto is cheaper");
    assert.equal(moto.rules[0].name, "Kigali City – Moto");
    assert.deepEqual(car.waiting, { feePerMinute: 50, freeMinutes: 5 }, "possible waiting fee disclosed");
    const lux = d.fares.find((f) => f.category.key === "luxury");
    assert.equal(lux.rules[0].ruleId, "category-default", "no Kigali rule for luxury: its category prices apply");
  });

  test("pricing: night, late-night and weekend charges use Kigali time and apply once", async () => {
    const day = (await quote({ pickup: KIGALI, dropoff: KIMIRONKO, category: "4seats", at: DAY })).body.data.fares[0];
    const night = (await quote({ pickup: KIGALI, dropoff: KIMIRONKO, category: "4seats", at: NIGHT })).body.data.fares[0];
    assert.equal(night.period, "night");
    const n = night.breakdown.filter((l) => l.key === "night");
    assert.equal(n.length, 1);
    assert.ok(night.total > day.total);
    const late = (await quote({ pickup: KIGALI, dropoff: KIMIRONKO, category: "4seats", at: LATE })).body.data.fares[0];
    assert.equal(late.period, "night", "02:30 is inside 21:00–05:00");
    const sat = (await quote({ pickup: KIGALI, dropoff: KIMIRONKO, category: "4seats", at: SATURDAY })).body.data.fares[0];
    assert.ok(!sat.breakdown.some((l) => l.key === "weekend"), "weekend charge is off in this rule");
    assert.equal((await quote({ pickup: KIGALI, dropoff: KIMIRONKO, at: "2020-01-01T10:00:00Z" })).status, 400, "past travel time");
  });

  test("pricing: trips in each province use that province's prices", async () => {
    const north = (await quote({ pickup: MUSANZE, dropoff: { address: "Musanze market", latitude: -1.51, longitude: 29.65 }, category: "4seats", at: DAY })).body.data;
    assert.equal(north.pickup.region, "Northern Province");
    assert.equal(north.fares[0].rules[0].name, "Northern Province – all");
    const west = (await quote({ pickup: RUBAVU, dropoff: { address: "Gisenyi beach", latitude: -1.70, longitude: 29.26 }, category: "4seats", at: DAY })).body.data;
    assert.equal(west.fares[0].rules[0].name, "Western Province – all");
    const east = (await quote({ pickup: RWAMAGANA, dropoff: { address: "Rwamagana hospital", latitude: -1.955, longitude: 30.44 }, category: "4seats", at: DAY })).body.data;
    assert.equal(east.fares[0].rules[0].name, "Eastern Province – all");
    const south = (await quote({ pickup: HUYE, dropoff: { address: "University", latitude: -2.61, longitude: 29.74 }, category: "4seats", at: DAY })).body.data;
    assert.equal(south.fares[0].rules[0].name, "Southern Province – all");
  });

  test("pricing: a trip crossing zones is charged per zone, surcharges once", async () => {
    const q = await quote({ pickup: KIGALI, dropoff: HUYE, category: "4seats", at: NIGHT });
    assert.equal(q.status, 200, JSON.stringify(q.body));
    const d = q.body.data; const f = d.fares[0];
    assert.equal(d.pickup.region, "Kigali City");
    assert.equal(d.dropoff.region, "Southern Province");
    assert.ok(d.zones.length >= 2, JSON.stringify(d.zones));
    const lines = f.breakdown.filter((l) => l.key === "distance");
    assert.ok(lines.length >= 2, "a distance line per zone");
    assert.ok(lines.some((l) => /Kigali City/.test(l.label)) && lines.some((l) => /Southern Province/.test(l.label)));
    const km = d.zones.reduce((s, z) => s + z.km, 0);
    assert.ok(Math.abs(km - d.route.distanceKm) < 0.5, "zone distances add up to the road distance");
    assert.equal(f.breakdown.filter((l) => l.key === "night").length, 1, "night charge once");
    assert.equal(f.breakdown.filter((l) => l.key === "base").length, 1, "base fare once");
    assert.ok(f.rules.length >= 2);
  });

  test("pricing: district zone overrides its province", async () => {
    const z = await ctx.api.post("/pricing/admin/zones", { name: "Huye District", level: "district", region: "south", district: "Huye" }, { token: X.admin });
    assert.equal(z.status, 201, JSON.stringify(z.body));
    assert.equal((await ctx.api.post("/pricing/admin/zones", { name: "Huye again", level: "district", region: "south", district: "Huye" }, { token: X.admin })).status, 409);
    const r = await ctx.api.post("/pricing/admin/rules", rule({ name: "Huye town", zone: z.body.data._id, prices: { baseFare: 900, pricePerKm: 450, minimumFare: 1500 } }), { token: X.admin });
    assert.equal((await ctx.api.post(`/pricing/admin/rules/${r.body.data._id}/publish`, {}, { token: X.admin })).status, 200);
    const q = (await quote({ pickup: HUYE, dropoff: { address: "University", latitude: -2.61, longitude: 29.74 }, category: "4seats", at: DAY })).body.data;
    assert.equal(q.fares[0].rules[0].name, "Huye town");
    // A custom area (circle) around Kigali airport has the highest priority.
    const airport = await ctx.api.post("/pricing/admin/zones", { name: "Kigali Airport area", level: "custom", region: "kigali", shape: { type: "circle", center: [30.1395, -1.9686], radiusKm: 1.5 } }, { token: X.admin });
    assert.equal(airport.status, 201, JSON.stringify(airport.body));
    const ar = await ctx.api.post("/pricing/admin/rules", rule({ name: "Airport pickups", zone: airport.body.data._id, prices: { baseFare: 3000, pricePerKm: 800, minimumFare: 5000 } }), { token: X.admin });
    assert.equal((await ctx.api.post(`/pricing/admin/rules/${ar.body.data._id}/publish`, {}, { token: X.admin })).status, 200);
    const fromAirport = (await quote({ pickup: { address: "Kigali International Airport", latitude: -1.9686, longitude: 30.1395 }, dropoff: KIGALI, category: "4seats", at: DAY })).body.data;
    assert.equal(fromAirport.fares[0].rules[0].name, "Airport pickups");
    assert.equal(fromAirport.pickup.zone, "Kigali Airport area");
  });

  test("pricing: road surcharges only on verified road sections", async () => {
    const before = (await quote({ pickup: RWAMAGANA, dropoff: { address: "East village", latitude: -1.99, longitude: 30.48 }, category: "4seats", at: DAY })).body.data;
    assert.ok(before.roads.every((r) => r.classification === "unverified"), "no road is assumed poor");
    assert.ok(!before.fares[0].breakdown.some((l) => l.key.startsWith("road_")));
    // A gravel road in good condition is not a "poor road".
    const g = await ctx.api.post("/pricing/admin/roads", { name: "Gravel road", surface: "unpaved", condition: "good", points: [[30.4347, -1.9487], [30.48, -1.99]] }, { token: X.admin });
    assert.equal(g.status, 201, JSON.stringify(g.body));
    assert.equal(g.body.data.classification, "gravel_good");
    assert.ok(g.body.data.verifiedAt);
    assert.equal((await ctx.api.post("/pricing/admin/roads", { name: "Bad", surface: "sand", condition: "good", points: [[30.4, -1.9], [30.5, -1.9]] }, { token: X.admin })).status, 400);
    const ruleEast = await ctx.api.post(`/pricing/admin/rules/${X.rules.east._id}/edit`, {}, { token: X.admin });
    assert.equal(ruleEast.status, 201);
    const upd = await ctx.api.put(`/pricing/admin/rules/${ruleEast.body.data._id}`, { road: { gravel_good: { percent: 0, perKm: 0, fixed: 0 }, dirt_poor: { percent: 30, perKm: 100, fixed: 500 } } }, { token: X.admin });
    assert.equal(upd.status, 200, JSON.stringify(upd.body));
    assert.equal((await ctx.api.post(`/pricing/admin/rules/${ruleEast.body.data._id}/publish`, {}, { token: X.admin })).body.data.version, 2);
    const gravel = (await quote({ pickup: RWAMAGANA, dropoff: { address: "East village", latitude: -1.99, longitude: 30.48 }, category: "4seats", at: DAY })).body.data;
    assert.ok(gravel.roads.some((r) => r.classification === "gravel_good" && r.km > 0));
    assert.ok(!gravel.fares[0].breakdown.some((l) => l.key.startsWith("road_")), "good gravel has no surcharge here");
    // The same road recorded as poor dirt road.
    await ctx.api.put(`/pricing/admin/roads/${g.body.data._id}`, { name: "Gravel road", surface: "unpaved", condition: "poor", points: [[30.4347, -1.9487], [30.48, -1.99]] }, { token: X.admin });
    const poor = (await quote({ pickup: RWAMAGANA, dropoff: { address: "East village", latitude: -1.99, longitude: 30.48 }, category: "4seats", at: DAY })).body.data;
    const line = poor.fares[0].breakdown.filter((l) => l.key === "road_dirt_poor");
    assert.equal(line.length, 1, "one road line for the whole route");
    assert.ok(line[0].amount >= 500);
    assert.ok(poor.fares[0].total > gravel.fares[0].total);
    assert.equal(poor.fares[0].rules[0].version, 2);
  });

  test("pricing: booking keeps the quoted price; later changes do not touch it", async () => {
    const q = (await quote({ pickup: KIGALI, dropoff: KIMIRONKO, at: DAY })).body.data;
    const car = q.fares.find((f) => f.category.key === "4seats");
    const trip = { pickup: { address: KIGALI.address, coordinates: [KIGALI.longitude, KIGALI.latitude] }, dropoff: { address: KIMIRONKO.address, coordinates: [KIMIRONKO.longitude, KIMIRONKO.latitude] } };
    const moved = await ctx.api.post("/rides", { ...trip, dropoff: { address: "Elsewhere", coordinates: [30.2, -1.99] }, vehicleCategory: "4seats", quoteId: q.quoteId }, { token: X.pax });
    assert.equal(moved.status, 409, "the destination changed after the price was shown");
    assert.equal((await ctx.api.post("/rides", { ...trip, vehicleCategory: "4seats", quoteId: "q_unknown" }, { token: X.pax })).status, 400);
    const r = await ctx.api.post("/rides", { ...trip, vehicleCategory: "4seats", quoteId: q.quoteId, fare: 1, distance: 0.1 }, { token: X.pax });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    X.ride = r.body.data;
    assert.equal(X.ride.fare, car.total, "the price shown is the price booked");
    assert.equal(X.ride.pricing.confirmedFare, car.total);
    assert.equal(X.ride.pricing.estimatedFare, car.total);
    assert.equal(X.ride.pricing.pricingVersion, car.pricingVersion);
    assert.equal(X.ride.pricing.rules[0].name, "Kigali City – Ride 4 Seats");
    assert.equal(X.ride.pricing.route.provider, "osrm");
    assert.equal(X.ride.distance, q.route.distanceKm, "distance from the route, not from the app");
    assert.equal(X.ride.pricing.pickup.latitude, KIGALI.latitude);

    // Edit and republish Kigali prices.
    const draft = (await ctx.api.post(`/pricing/admin/rules/${X.rules.kigali._id}/edit`, {}, { token: X.admin })).body.data;
    assert.equal(draft.status, "draft");
    assert.equal(draft.replaces, X.rules.kigali._id);
    await ctx.api.put(`/pricing/admin/rules/${draft._id}`, { prices: { ...X.rules.kigali.prices, pricePerKm: 1200 } }, { token: X.admin });
    // Preview the draft in the simulator before publishing: passengers still get version 1.
    const sim = await ctx.api.post("/pricing/admin/simulate", { pickup: KIGALI, dropoff: KIMIRONKO, category: "4seats", at: DAY, previewRuleId: draft._id }, { token: X.admin });
    assert.equal(sim.status, 200, JSON.stringify(sim.body));
    assert.equal(sim.body.data[0].fares[0].rules[0].version, "preview");
    assert.ok(sim.body.data[0].fares[0].total > car.total);
    assert.equal((await quote({ pickup: KIGALI, dropoff: KIMIRONKO, category: "4seats", at: DAY })).body.data.fares[0].total, car.total, "drafts do not reach passengers");
    const pub = await ctx.api.post(`/pricing/admin/rules/${draft._id}/publish`, {}, { token: X.admin });
    assert.equal(pub.body.data.version, 2);
    const old = (await ctx.api.get(`/pricing/admin/rules/${X.rules.kigali._id}`, { token: X.admin })).body.data;
    assert.equal(old.status, "inactive", "the replaced version is kept, inactive");
    assert.ok(old.history.length >= 2);
    const now = (await quote({ pickup: KIGALI, dropoff: KIMIRONKO, category: "4seats", at: DAY })).body.data.fares[0];
    assert.ok(now.total > car.total, "new bookings use the new prices");
    assert.equal(now.rules[0].version, 2);
    const again = await ctx.api.get(`/rides/${X.ride._id}`, { token: X.pax });
    assert.equal(again.body.data.fare, car.total, "the earlier booking keeps its price");
    assert.equal(again.body.data.pricing.rules[0].version, 1);
    // The old quote still books at the old price until it expires (it was shown to the passenger).
    const second = await ctx.api.post("/rides", { ...trip, vehicleCategory: "4seats", quoteId: q.quoteId }, { token: X.pax });
    assert.equal(second.body.data.fare, car.total);
    await ctx.api.put(`/admin/rides/${second.body.data._id}/cancel`, { reason: "test" }, { token: X.admin });
  });

  test("pricing: the driver receives the same fare information", async () => {
    const mine = await ctx.api.get("/drivers/my-rides", { token: X.drv });
    const ride = mine.body.data.find((x) => String(x._id) === String(X.ride._id));
    if (ride) {
      assert.equal(ride.fare, X.ride.fare);
      assert.equal(ride.pricing.confirmedFare, X.ride.fare);
    }
    const adminRide = (await ctx.api.get("/admin/rides", { token: X.admin })).body.data.find((x) => String(x._id) === String(X.ride._id));
    assert.equal(adminRide.pricing.confirmedFare, X.ride.fare);
    await ctx.api.put(`/admin/rides/${X.ride._id}/cancel`, { reason: "test" }, { token: X.admin });
  });

  test("pricing: simulator compares day / night, categories and road classes with the same engine", async () => {
    const sim = await ctx.api.post("/pricing/admin/simulate", {
      pickup: RWAMAGANA, dropoff: { address: "East village", latitude: -1.99, longitude: 30.48 }, category: "4seats", at: DAY,
      variants: [{ label: "Day" }, { label: "Night", at: NIGHT }, { label: "Tarmac", road: "paved" }, { label: "Poor road", road: "dirt_poor" }],
    }, { token: X.admin });
    assert.equal(sim.status, 200, JSON.stringify(sim.body));
    const [day, night, paved, poor] = sim.body.data.map((v) => v.fares[0].total);
    assert.ok(night > day);
    assert.ok(poor > paved);
    const realQuote = (await quote({ pickup: RWAMAGANA, dropoff: { address: "East village", latitude: -1.99, longitude: 30.48 }, category: "4seats", at: DAY })).body.data.fares[0].total;
    assert.equal(day, realQuote, "simulator = passenger price");
  });

  test("pricing: invalid places, no route and route-service failures", async () => {
    assert.equal((await quote({ pickup: KIGALI, dropoff: NAIROBI })).status, 400, "outside Rwanda");
    assert.equal((await quote({ pickup: KIGALI })).status, 400, "no destination");
    assert.equal((await quote({ pickup: KIGALI, dropoff: KIGALI })).status, 400, "same place");
    assert.equal((await quote({ pickup: KIGALI, dropoff: KIMIRONKO, category: "no-such" })).status, 400);
    mode = "noroute";
    const nr = await quote({ pickup: KIGALI, dropoff: KIMIRONKO });
    assert.equal(nr.status, 422);
    assert.equal(nr.body.code, "NO_ROUTE");
    mode = "down";
    assert.equal((await ctx.api.put("/pricing/admin/settings", { allowApproximateRoutes: false }, { token: X.admin })).status, 200);
    const down = await quote({ pickup: KIGALI, dropoff: KIMIRONKO });
    assert.equal(down.status, 503, "no invented distance when approximate routes are not allowed");
    const book = await ctx.api.post("/rides", { pickup: { address: "A", coordinates: [KIGALI.longitude, KIGALI.latitude] }, dropoff: { address: "B", coordinates: [KIMIRONKO.longitude, KIMIRONKO.latitude] }, vehicleCategory: "4seats" }, { token: X.pax });
    assert.equal(book.status, 503, "no booking without a real route");
    await ctx.api.put("/pricing/admin/settings", { allowApproximateRoutes: true }, { token: X.admin });
    const approx = await quote({ pickup: KIGALI, dropoff: KIMIRONKO });
    assert.equal(approx.status, 200);
    assert.equal(approx.body.data.route.approximate, true, "approximate distance is labelled");
    mode = "ok";
  });

  test("pricing: deactivate, history and audit log", async () => {
    const r = (await ctx.api.get(`/pricing/admin/rules?zone=${X.zone.west}&status=published`, { token: X.admin })).body.data[0];
    assert.equal((await ctx.api.post(`/pricing/admin/rules/${r._id}/deactivate`, {}, { token: X.admin })).status, 200);
    const west = (await quote({ pickup: RUBAVU, dropoff: { address: "Gisenyi beach", latitude: -1.70, longitude: 29.26 }, category: "4seats", at: DAY })).body.data;
    assert.equal(west.fares[0].rules[0].ruleId, "category-default", "deactivated prices are no longer used");
    const h = await ctx.api.get("/pricing/admin/history", { token: X.admin });
    for (const a of ["pricing.rule.create", "pricing.rule.publish", "pricing.rule.deactivate", "pricing.zone.create", "pricing.road.create", "pricing.settings"]) {
      assert.ok(h.body.data.some((x) => x.action === a), a);
    }
    assert.ok(h.body.data.every((x) => x.actor), "who changed it is recorded");
  });
}

module.exports = { registerPricingTests };
