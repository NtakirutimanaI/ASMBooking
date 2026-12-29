// Vehicle categories: admin management, publication rules, registered vehicles, fare and arrival
// estimates, bookings in a category, history protection and permissions.
const { test } = require("node:test");
const assert = require("node:assert/strict");

function registerVehicleCategoryTests(ctx) {
  const V = {};
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
  const upload = async (id, buf, type, token) => {
    const form = new FormData();
    form.append("image", new Blob([buf], { type }), type === "image/png" ? "car.png" : "car.txt");
    const res = await fetch(`${ctx.baseUrl}/api/vehicle-categories/admin/${id}/image`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  const newCategory = (over = {}) => ({ name: "Test Executive", description: "Business travel", vehicleType: "car", capacity: 3, baseFare: 1000, pricePerKm: 500, pricePerMinute: 20, minimumFare: 3000, ...over });

  test("vehicle categories: defaults exist, public list shows only published, admin endpoints are protected", async () => {
    V.admin = (await ctx.api.post("/auth/login", ctx.creds.admin)).body.data.token;
    V.trip = ctx.completedTrip;
    assert.ok(V.trip?.driver?.token, "driver from the security tests");
    const pub = await ctx.api.get("/vehicle-categories");
    assert.equal(pub.status, 200);
    const keys = pub.body.data.map((c) => c.key);
    for (const k of ["4seats", "luxury", "electric", "7seats", "12seats", "moto", "women", "tourist"]) assert.ok(keys.includes(k), `default ${k}`);
    assert.equal(pub.body.data.find((c) => c.key === "moto").capacity, 1);
    assert.equal(pub.body.data[0].eligibleVehicleTypes, undefined, "internal fields are not public");

    for (const [m, u] of [["get", "/vehicle-categories/admin"], ["post", "/vehicle-categories/admin"], ["get", "/vehicle-categories/admin/vehicles"], ["post", "/vehicle-categories/admin/vehicles"], ["get", "/vehicle-categories/admin/options"]]) {
      assert.equal((await ctx.api[m](u, m === "get" ? { token: V.trip.passenger.token } : newCategory(), { token: V.trip.passenger.token })).status, 403, `${m} ${u} passenger`);
      assert.equal((await ctx.api[m](u, m === "get" ? { token: V.trip.driver.token } : newCategory(), { token: V.trip.driver.token })).status, 403, `${m} ${u} driver`);
      assert.equal((await ctx.api[m](u, m === "get" ? {} : newCategory(), {})).status, 401, `${m} ${u} signed out`);
    }
    assert.equal((await ctx.api.post("/vehicle-categories/estimate", {})).status, 401, "estimates need sign-in");
  });

  test("vehicle categories: validation, drafts stay private, publish and unpublish", async () => {
    const bad = [{ name: "" }, { capacity: 0 }, { capacity: 2.5 }, { baseFare: -1 }, { pricePerKm: "abc" }, { currency: "XYZ" }, { vehicleType: "spaceship" }, { eligibleVehicleTypes: ["boat"] }];
    for (const b of bad) assert.equal((await ctx.api.post("/vehicle-categories/admin", newCategory(b), { token: V.admin })).status, 400, JSON.stringify(b));
    const created = await ctx.api.post("/vehicle-categories/admin", newCategory(), { token: V.admin });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    V.cat = created.body.data;
    assert.equal(V.cat.status, "draft");
    assert.equal(V.cat.key, "test-executive");
    assert.equal((await ctx.api.post("/vehicle-categories/admin", newCategory({ name: "test executive" }), { token: V.admin })).status, 409, "duplicate name");
    assert.ok(!(await ctx.api.get("/vehicle-categories")).body.data.some((c) => c._id === V.cat._id), "drafts are not public");

    // Only RWF categories can be published: payments are settled in RWF.
    const usd = await ctx.api.put(`/vehicle-categories/admin/${V.cat._id}`, { currency: "USD" }, { token: V.admin });
    assert.equal(usd.status, 200);
    const cannot = await ctx.api.post(`/vehicle-categories/admin/${V.cat._id}/status`, { status: "published" }, { token: V.admin });
    assert.equal(cannot.status, 400);
    assert.equal(cannot.body.code, "CANNOT_PUBLISH");
    await ctx.api.put(`/vehicle-categories/admin/${V.cat._id}`, { currency: "RWF" }, { token: V.admin });
    const pubd = await ctx.api.post(`/vehicle-categories/admin/${V.cat._id}/status`, { status: "published" }, { token: V.admin });
    assert.equal(pubd.status, 200, JSON.stringify(pubd.body));
    assert.ok((await ctx.api.get("/vehicle-categories")).body.data.some((c) => c._id === V.cat._id), "published is public");
    assert.equal((await ctx.api.post(`/vehicle-categories/admin/${V.cat._id}/status`, { status: "unpublished" }, { token: V.admin })).status, 200);
    assert.ok(!(await ctx.api.get("/vehicle-categories")).body.data.some((c) => c._id === V.cat._id), "unpublished is hidden");
    assert.equal((await ctx.api.post(`/vehicle-categories/admin/${V.cat._id}/status`, { status: "published" }, { token: V.admin })).status, 200);

    const list = await ctx.api.get("/vehicle-categories/admin?q=executive", { token: V.admin });
    assert.equal(list.status, 200);
    assert.equal(list.body.data.length, 1);
    assert.equal(list.body.data[0].stats.bookings, 0);
    const logs = await ctx.api.get("/admin/audit?targetType=vehicle_category", { token: V.admin });
    const actions = (logs.body.data || []).filter((l) => l.targetId === V.cat._id).map((l) => l.action);
    for (const a of ["vehicle_category.create", "vehicle_category.update", "vehicle_category.publish", "vehicle_category.unpublish"]) assert.ok(actions.includes(a), `audit ${a}`);
  });

  test("vehicle categories: each one is under a service (REQUEST, OUTSIDE KIGALI, RENT) and a level (Ride, VIP)", async () => {
    assert.equal((await ctx.api.post("/vehicle-categories/admin", newCategory({ name: "Test Bad Service", service: "boat" }), { token: V.admin })).status, 400);
    assert.equal((await ctx.api.post("/vehicle-categories/admin", newCategory({ name: "Test Bad Level", service: "rent", tier: "gold" }), { token: V.admin })).status, 400);
    const rent = await ctx.api.post("/vehicle-categories/admin", newCategory({ name: "Test Rent Car", service: "rent", tier: "vip", status: "published" }), { token: V.admin });
    assert.equal(rent.status, 201, JSON.stringify(rent.body));
    assert.equal(rent.body.data.service, "rent");
    assert.equal(rent.body.data.tier, "vip");
    // Older apps sent "vip" as the service: REQUEST, VIP level.
    const old = await ctx.api.post("/vehicle-categories/admin", newCategory({ name: "Test Old Vip", service: "vip" }), { token: V.admin });
    assert.equal(old.status, 201, JSON.stringify(old.body));
    assert.deepEqual([old.body.data.service, old.body.data.tier], ["request", "vip"]);
    const pub = (await ctx.api.get("/vehicle-categories")).body.data;
    const mine = pub.find((c) => c.name === "Test Rent Car");
    assert.deepEqual([mine?.service, mine?.tier], ["rent", "vip"]);
    // Older categories without one: REQUEST; VIP when the name says so, otherwise Ride.
    // (The fixed-price categories added for VIP, OUTSIDE KIGALI and RENT say theirs.)
    for (const c of pub.filter((x) => x.name !== "Test Rent Car" && !["vip", "outside-ride", "outside-vip", "rent-sedan", "rent-vip"].includes(x.key))) {
      assert.equal(c.service, "request", c.name);
      assert.equal(c.tier, /\bvip\b/i.test(c.name.replace(/[-_]/g, " ")) || /\bvip\b/i.test(c.key.replace(/[-_]/g, " ")) ? "vip" : "ride", c.name);
    }

    // RENT needs a pickup and a return date and time, the return after the pickup.
    const trip = { pickup: { address: "KN 3 Rd", coordinates: [30.06, -1.94] }, dropoff: { address: "Kigali Heights", coordinates: [30.09, -1.95] }, vehicleCategory: rent.body.data.key, passengers: 1 };
    const day = (n) => { const d = new Date(Date.now() + n * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
    const pass = V.trip.passenger.token;
    assert.equal((await ctx.api.post("/rides", { ...trip, requestedTime: `${day(1)} 09:00` }, { token: pass })).status, 400, "no return time");
    assert.equal((await ctx.api.post("/rides", { ...trip, requestedTime: `${day(2)} 09:00`, rentalUntil: `${day(1)} 09:00` }, { token: pass })).status, 400, "return before pickup");
    assert.equal((await ctx.api.post("/rides", { ...trip, requestedTime: `${day(1)} 09:00`, rentalUntil: "tomorrow" }, { token: pass })).status, 400, "bad format");
    // The app sends the time alone and the time with its date: the date is kept.
    const booked = await ctx.api.post("/rides", { ...trip, requestedTime: "09:00", scheduledTime: `${day(1)} 09:00`, rentalUntil: `${day(3)} 18:30` }, { token: pass });
    assert.equal(booked.status, 201, JSON.stringify(booked.body));
    assert.equal(booked.body.data.rentalUntil, `${day(3)} 18:30`);
    assert.equal(booked.body.data.requestedTime, `${day(1)} 09:00`);
    assert.equal((await ctx.api.put(`/rides/${booked.body.data._id}/reschedule`, { requestedTime: `${day(4)} 09:00` }, { token: pass })).status, 400, "pickup after return");
    await ctx.api.put(`/rides/${booked.body.data._id}/cancel`, {}, { token: pass });

    const moved = await ctx.api.put(`/vehicle-categories/admin/${rent.body.data._id}`, { service: "outside_kigali", tier: "ride" }, { token: V.admin });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    assert.deepEqual([moved.body.data.service, moved.body.data.tier], ["outside_kigali", "ride"]);
    await ctx.api.post(`/vehicle-categories/admin/${rent.body.data._id}/status`, { status: "unpublished" }, { token: V.admin });
  });

  test("vehicle categories: images are checked, stored, replaced and removed", async () => {
    assert.equal((await upload(V.cat._id, Buffer.from("not an image at all"), "text/plain", V.admin)).status, 400);
    assert.equal((await upload(V.cat._id, Buffer.from("plain text but named png"), "image/png", V.admin)).status, 400, "content is checked, not the name");
    assert.equal((await upload(V.cat._id, PNG, "image/png", V.trip.passenger.token)).status, 403);
    const up = await upload(V.cat._id, PNG, "image/png", V.admin);
    assert.equal(up.status, 200, JSON.stringify(up.body));
    assert.match(up.body.data.image, /\/uploads\/vehicle-categories\/[a-f0-9]{32}\.png$/);
    assert.equal((await fetch(up.body.data.image.replace(/^https?:\/\/[^/]+/, ctx.baseUrl))).status, 200);
    const again = await upload(V.cat._id, PNG, "image/png", V.admin);
    assert.notEqual(again.body.data.image, up.body.data.image, "image replaced");
    const pubImg = (await ctx.api.get("/vehicle-categories")).body.data.find((c) => c._id === V.cat._id).image;
    assert.equal(pubImg, again.body.data.image, "passengers get the new image");
    const removed = await ctx.api.del(`/vehicle-categories/admin/${V.cat._id}/image`, { token: V.admin });
    assert.equal(removed.body.data.image, "");
  });

  test("vehicles: registration rules, driver eligibility and live availability", async () => {
    // Make sure the test driver is free, online and located in Kigali.
    for (const r of (await ctx.api.get("/drivers/my-rides", { token: V.trip.driver.token })).body.data || []) {
      if (!["completed", "cancelled"].includes(r.status)) await ctx.api.put(`/admin/rides/${r._id}/cancel`, { reason: "test cleanup" }, { token: V.admin });
    }
    await ctx.api.put("/drivers/availability", { isOnline: true }, { token: V.trip.driver.token });
    await ctx.api.put("/drivers/location", { latitude: -1.95, longitude: 30.06 }, { token: V.trip.driver.token });

    const base = { category: V.cat._id, plateNumber: "rad 777 x", make: "Toyota", model: "Prado", color: "Black", driver: V.trip.driver.id };
    assert.equal((await ctx.api.post("/vehicle-categories/admin/vehicles", { ...base, plateNumber: "!" }, { token: V.admin })).status, 400);
    const small = await ctx.api.post("/vehicle-categories/admin/vehicles", { ...base, capacity: 2 }, { token: V.admin });
    assert.equal(small.status, 400);
    assert.equal(small.body.code, "CAPACITY_TOO_LOW");
    assert.equal((await ctx.api.post("/vehicle-categories/admin/vehicles", { ...base, driver: V.trip.passenger.id }, { token: V.admin })).status, 400, "only drivers");
    const v = await ctx.api.post("/vehicle-categories/admin/vehicles", base, { token: V.admin });
    assert.equal(v.status, 201, JSON.stringify(v.body));
    V.vehicle = v.body.data;
    assert.equal(V.vehicle.plateNumber, "RAD 777 X");
    assert.equal(V.vehicle.capacity, 3, "defaults to the category capacity");
    const dup = await ctx.api.post("/vehicle-categories/admin/vehicles", { ...base, plateNumber: "RAD-777X", driver: "" }, { token: V.admin });
    assert.equal(dup.status, 409, "same plate written differently");
    assert.equal(dup.body.code, "DUPLICATE_PLATE");

    const mine = await ctx.api.get("/vehicle-categories/mine", { token: V.trip.driver.token });
    assert.equal(mine.status, 200);
    assert.ok(mine.body.data.vehicles.some((x) => x.plateNumber === "RAD 777 X"));
    assert.deepEqual(mine.body.data.categories.map((c) => c._id), [V.cat._id], "a driver with a registered vehicle serves that category only");
    assert.equal((await ctx.api.get("/vehicle-categories/mine", { token: V.trip.passenger.token })).status, 403);

    const est = await ctx.api.post("/vehicle-categories/estimate", { pickup: { latitude: -1.944, longitude: 30.062 }, distanceKm: 10, durationMin: 20, passengers: 1 }, { token: V.trip.passenger.token });
    assert.equal(est.status, 200, JSON.stringify(est.body));
    const mineEst = est.body.data.find((c) => c._id === V.cat._id);
    assert.equal(mineEst.estimatedFare, 1000 + 500 * 10 + 20 * 20);
    assert.equal(mineEst.availableVehicles, 1);
    assert.ok(mineEst.etaMinutes >= 1 && mineEst.etaMinutes <= 5, `eta ${mineEst.etaMinutes}`);
    assert.equal(JSON.stringify(est.body).includes("30.06,"), false, "driver positions are not returned");
    assert.equal(est.body.data.find((c) => c.key === "4seats").availableVehicles, 0, "not eligible for other categories any more");
    const short = await ctx.api.post("/vehicle-categories/estimate", { distanceKm: 1, passengers: 1 }, { token: V.trip.passenger.token });
    assert.equal(short.body.data.find((c) => c._id === V.cat._id).estimatedFare, 3000, "minimum fare");
    const big = await ctx.api.post("/vehicle-categories/estimate", { distanceKm: 1, passengers: 4 }, { token: V.trip.passenger.token });
    assert.equal(big.body.data.find((c) => c._id === V.cat._id).bookable, false, "4 passengers do not fit in 3 seats");
  });

  test("bookings: category, server-side fare, capacity, matching and price snapshot", async () => {
    const trip = { pickup: { address: "Kigali Heights", coordinates: [30.062, -1.944] }, dropoff: { address: "Nyamirambo", coordinates: [30.04, -1.98] }, distance: 10, duration: 20 };
    const tooMany = await ctx.api.post("/rides", { ...trip, vehicleCategory: V.cat.key, passengers: 4 }, { token: V.trip.passenger.token });
    assert.equal(tooMany.status, 400);
    assert.equal((await ctx.api.post("/rides", { ...trip, vehicleCategory: "no-such-category" }, { token: V.trip.passenger.token })).status, 400);

    const r = await ctx.api.post("/rides", { ...trip, vehicleCategory: V.cat.key, passengers: 2, fare: 1 }, { token: V.trip.passenger.token });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    V.ride = r.body.data;
    // The server prices the trip from the route (the app's distance and fare are ignored).
    const q = await ctx.api.post("/pricing/quote", { pickup: trip.pickup, dropoff: trip.dropoff, category: V.cat.key, passengers: 2 }, { token: V.trip.passenger.token });
    assert.equal(q.status, 200, JSON.stringify(q.body));
    V.quoted = q.body.data.fares[0].total;
    assert.equal(V.ride.fare, V.quoted, "fare comes from the server, not from the app");
    assert.notEqual(V.ride.fare, 1);
    assert.equal(V.ride.distance, q.body.data.route.distanceKm, "distance from the route, not the app's 10 km");
    assert.equal(V.ride.pricing.category.key, V.cat.key);
    assert.equal(V.ride.vehicleCategory, V.cat.key);
    assert.equal(V.ride.passengers, 2);
    assert.equal(V.ride.categorySnapshot.name, "Test Executive");
    assert.equal(V.ride.categorySnapshot.pricePerKm, 500);
    assert.equal(String(V.ride.driver?._id || V.ride.driver), V.trip.driver.id, "matched to the eligible driver");
    assert.equal(V.ride.assignedPlateNumber, "RAD 777 X");
    assert.equal(String(V.ride.vehicle), V.vehicle._id);

    // Later price changes do not touch this booking.
    assert.equal((await ctx.api.put(`/vehicle-categories/admin/${V.cat._id}`, { pricePerKm: 900 }, { token: V.admin })).status, 200);
    const again = await ctx.api.get(`/rides/${V.ride._id}`, { token: V.trip.passenger.token });
    assert.equal(again.body.data.fare, V.quoted);
    assert.equal(again.body.data.categorySnapshot.pricePerKm, 500);

    const filtered = await ctx.api.get(`/admin/rides?category=${V.cat.key}`, { token: V.admin });
    assert.deepEqual(filtered.body.data.map((x) => String(x._id)), [String(V.ride._id)]);
    const detail = await ctx.api.get(`/vehicle-categories/admin/${V.cat._id}`, { token: V.admin });
    assert.equal(detail.body.data.stats.bookings, 1);
    assert.equal(detail.body.data.stats.activeBookings, 1);
    assert.equal(detail.body.data.vehicles[0].driverName.length > 0, true);

    // Unpublished categories cannot be booked.
    await ctx.api.post(`/vehicle-categories/admin/${V.cat._id}/status`, { status: "unpublished" }, { token: V.admin });
    assert.equal((await ctx.api.post("/rides", { ...trip, vehicleCategory: V.cat.key }, { token: V.trip.passenger.token })).status, 400);
  });

  test("admin assignment respects category eligibility", async () => {
    const r = await ctx.api.post("/rides", { pickup: { address: "A", coordinates: [30.06, -1.94] }, dropoff: { address: "B", coordinates: [30.1, -1.95] }, distance: 3, duration: 8, vehicleCategory: "luxury" }, { token: V.trip.passenger.token });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.status, "requested", `luxury accepts registered vehicles only; none exist, so the admin assigns (got ${JSON.stringify(r.body.data.driver)})`);
    V.ride2 = r.body.data;
    const a = await ctx.api.put(`/admin/rides/${V.ride2._id}/assign`, { driverId: V.trip.driver.id, scheduledTime: "now" }, { token: V.admin });
    assert.equal(a.status, 409);
    assert.equal(a.body.code, "CATEGORY_MISMATCH");
    await ctx.api.put(`/admin/rides/${V.ride2._id}/cancel`, { reason: "test" }, { token: V.admin });
  });

  test("history is protected: categories in use cannot be deleted, vehicles in use are archived", async () => {
    const del = await ctx.api.del(`/vehicle-categories/admin/${V.cat._id}`, { token: V.admin });
    assert.equal(del.status, 409);
    assert.equal(del.body.code, "CATEGORY_IN_USE");
    assert.equal(del.body.data.rides, 1);

    await ctx.api.put(`/admin/rides/${V.ride._id}/cancel`, { reason: "test cleanup" }, { token: V.admin });
    const rm = await ctx.api.del(`/vehicle-categories/admin/vehicles/${V.vehicle._id}`, { token: V.admin });
    assert.equal(rm.body.data.result, "archived", "used by a booking");
    const arch = await ctx.api.post(`/vehicle-categories/admin/${V.cat._id}/status`, { status: "archived" }, { token: V.admin });
    assert.equal(arch.status, 200);
    assert.ok(!(await ctx.api.get("/vehicle-categories")).body.data.some((c) => c._id === V.cat._id));
    assert.ok(!(await ctx.api.get("/vehicle-categories/admin", { token: V.admin })).body.data.some((c) => c._id === V.cat._id), "archived are hidden by default");
    assert.ok((await ctx.api.get("/vehicle-categories/admin?status=archived", { token: V.admin })).body.data.some((c) => c._id === V.cat._id));
    assert.equal((await ctx.api.put(`/vehicle-categories/admin/${V.cat._id}`, { name: "x y" }, { token: V.admin })).status, 409, "archived cannot be edited");
    const old = await ctx.api.get(`/rides/${V.ride._id}`, { token: V.trip.passenger.token });
    assert.equal(old.body.data.categorySnapshot.name, "Test Executive", "history keeps the category");

    // An unused draft and an unused vehicle are deleted for good.
    const d = await ctx.api.post("/vehicle-categories/admin", newCategory({ name: "Unused Draft" }), { token: V.admin });
    const v = await ctx.api.post("/vehicle-categories/admin/vehicles", { category: d.body.data._id, plateNumber: "RAE 100 B" }, { token: V.admin });
    assert.equal(v.status, 201, JSON.stringify(v.body));
    assert.equal((await ctx.api.del(`/vehicle-categories/admin/${d.body.data._id}`, { token: V.admin })).status, 409, "has a vehicle");
    assert.equal((await ctx.api.del(`/vehicle-categories/admin/vehicles/${v.body.data._id}`, { token: V.admin })).body.data.result, "deleted");
    assert.equal((await ctx.api.del(`/vehicle-categories/admin/${d.body.data._id}`, { token: V.admin })).status, 200);
    assert.equal((await ctx.api.get(`/vehicle-categories/admin/${d.body.data._id}`, { token: V.admin })).status, 404);
    const logs = (await ctx.api.get("/admin/audit?targetType=vehicle", { token: V.admin })).body.data || [];
    assert.ok(logs.some((l) => l.action === "vehicle.archive") && logs.some((l) => l.action === "vehicle.delete"));
  });

  test("reports: vehicle category filter, bookings column and per-category report", async () => {
    const opt = await ctx.api.get("/documents/options", { token: V.admin });
    assert.ok(opt.body.data.vehicleCategories.some((c) => c.value === V.cat.key));
    const rep = await ctx.api.post("/documents/reports/preview", { category: "vehicle_categories", filters: { category: V.cat.key } }, { token: V.admin });
    assert.equal(rep.status, 200, JSON.stringify(rep.body));
    assert.equal(rep.body.data.rows.length, 1);
    assert.equal(rep.body.data.rows[0].category, "Test Executive");
    assert.equal(rep.body.data.rows[0].bookings, 1);
    assert.match(rep.body.data.filterText, /Vehicle category: Test Executive/);
    const b = await ctx.api.post("/documents/reports/preview", { category: "bookings", filters: { category: V.cat.key } }, { token: V.admin });
    assert.ok(b.body.data.columns.some((c) => c.key === "category"));
    assert.deepEqual(b.body.data.rows.map((r) => r.category), ["Test Executive"]);
    const x = await ctx.api.post("/documents/reports", { category: "vehicle_categories", format: "xlsx", filters: {} }, { token: V.admin });
    assert.equal(x.status, 201, JSON.stringify(x.body));
  });

  test("rides without a category keep working as before", async () => {
    const r = await ctx.api.post("/rides", { pickup: { address: "A", coordinates: [30.06, -1.94] }, dropoff: { address: "B", coordinates: [30.1, -1.95] }, distance: 4 }, { token: V.trip.passenger.token });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    // Older app versions send no category: the server prices the trip with the standard category.
    assert.ok(r.body.data.fare > 0);
    assert.equal(r.body.data.fare, r.body.data.pricing.confirmedFare);
    assert.ok(r.body.data.pricing.category.key);
    assert.equal(r.body.data.vehicleCategory, undefined);
    await ctx.api.put(`/admin/rides/${r.body.data._id}/cancel`, { reason: "test" }, { token: V.admin });
  });
}

module.exports = { registerVehicleCategoryTests };
