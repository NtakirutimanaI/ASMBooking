const asyncHandler = require("express-async-handler");
const VC = require("../utils/vehicleCategories");
const { audit } = require("../utils/audit");
const { storeImage, requestBaseUrl } = require("../utils/uploads");

// Runs a handler and answers expected errors (validation, conflicts) with their code and data,
// so the screens can react to them (e.g. offer to archive a category that is in use).
const handle = (fn) => asyncHandler(async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e && e.statusCode && e.statusCode < 500) {
      return res.status(e.statusCode).json({ success: false, error: e.message, ...(e.code ? { code: e.code } : {}), ...(e.data ? { data: e.data } : {}) });
    }
    throw e;
  }
});

const notFound = () => VC.httpError(404, "Vehicle category not found");
const loadCategory = async (req) => {
  const c = await VC.getCategory(req.params.id);
  if (!c) throw notFound();
  return c;
};

const summaryOf = (c) => `${c.name} (${c.capacity} seats, ${c.currency} ${c.baseFare} + ${c.pricePerKm}/km)`;

// ---------------------------------------------------------------- passengers and drivers

// Published categories (public: used by the booking screens and driver registration).
exports.listPublished = handle(async (req, res) => {
  const list = await VC.publishedCategories();
  res.json({ success: true, data: list.map(VC.publicCategory) });
});

// Fare and arrival estimates for a trip. Body: pickup {latitude, longitude} or {coordinates},
// distanceKm, durationMin, passengers. Driver positions are never returned, only counts and times.
exports.estimate = handle(async (req, res) => {
  const b = req.body || {};
  const num = (v) => (v === undefined || v === null || v === "" ? undefined : Number(v));
  const distanceKm = num(b.distanceKm);
  const durationMin = num(b.durationMin);
  const passengers = num(b.passengers) || 1;
  if (distanceKm !== undefined && (!Number.isFinite(distanceKm) || distanceKm < 0 || distanceKm > 2000)) throw VC.httpError(400, "Distance is not valid.");
  if (durationMin !== undefined && (!Number.isFinite(durationMin) || durationMin < 0 || durationMin > 3000)) throw VC.httpError(400, "Duration is not valid.");
  if (!Number.isInteger(passengers) || passengers < 1 || passengers > 60) throw VC.httpError(400, "Number of passengers is not valid.");
  const p = b.pickup || {};
  const lat = Number(p.latitude ?? p.coordinates?.[1]);
  const lng = Number(p.longitude ?? p.coordinates?.[0]);
  const pickup = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { coordinates: [lng, lat] } : null;
  let data = await VC.estimate({ pickup, distanceKm, durationMin, passengers });
  const meta = { etaMethod: "straight-line distance from the nearest available driver, adjusted for roads", maxPickupKm: VC.MAX_PICKUP_KM };
  // With a destination, fares come from the pricing engine (real route and published prices).
  if (b.dropoff && pickup) {
    const PE = require("../utils/pricingEngine");
    try {
      const cats = (await VC.publishedCategories()).filter((c) => data.some((d) => d.key === c.key));
      const result = await PE.calculate({ pickup: { ...(b.pickup || {}), coordinates: pickup.coordinates }, dropoff: b.dropoff, at: b.travelAt || null, categories: cats, passengers });
      const quote = await PE.saveQuote(req.user.id, result);
      data = data.map((d) => {
        const f = quote.fares.find((x) => x.category.key === d.key);
        return f ? { ...d, estimatedFare: f.total, fareBreakdown: f.breakdown, pricingPeriod: f.period } : d;
      });
      meta.quoteId = quote.quoteId;
      meta.quoteExpiresAt = quote.expiresAt;
      meta.route = quote.route;
      meta.pickup = quote.pickup;
      meta.dropoff = quote.dropoff;
      meta.roads = quote.roads;
      meta.zones = quote.zones;
    } catch (e) {
      if (!e.statusCode) throw e;
      data = data.map((d) => ({ ...d, estimatedFare: null }));
      meta.pricingError = e.message;
      meta.pricingErrorCode = e.code || null;
    }
  }
  res.json({ success: true, data, meta });
});

// The signed-in driver's registered vehicles and the published categories they can serve.
exports.mine = handle(async (req, res) => {
  res.json({ success: true, data: await VC.driverCategories(req.user.id) });
});

// ---------------------------------------------------------------- administrators

exports.adminOptions = handle(async (req, res) => {
  const drivers = (await VC.loadDrivers()).map((d) => ({ _id: d.userId, name: d.name, phone: d.phone, approved: d.approved, vehicleType: d.vehicleType, vehicleModel: d.vehicleModel, plateNumber: d.plateNumber }));
  res.json({
    success: true,
    data: {
      vehicleKinds: VC.VEHICLE_KINDS, driverVehicleTypes: VC.DRIVER_VEHICLE_TYPES, currencies: VC.CURRENCIES,
      bookableCurrencies: VC.BOOKABLE_CURRENCIES, vehicleStatuses: VC.VEHICLE_STATUSES, statuses: VC.STATUSES, drivers,
    },
  });
});

// All categories with statistics. Query: q, status (draft|published|unpublished|archived|all), sort.
exports.adminList = handle(async (req, res) => {
  const status = String(req.query.status || "");
  const statuses = VC.STATUSES.includes(status) ? [status] : status === "all" ? undefined : ["draft", "published", "unpublished"];
  const list = await VC.listCategories({ statuses, q: req.query.q, sort: req.query.sort });
  const stats = await VC.categoryStats(list);
  const counts = {};
  (await VC.listCategories({})).forEach((c) => { counts[c.status] = (counts[c.status] || 0) + 1; });
  res.json({ success: true, data: list.map((c) => ({ ...c, service: VC.serviceOf(c), tier: VC.tierOf(c), stats: stats[String(c._id)] })), counts });
});

exports.adminGet = handle(async (req, res) => {
  const c = await loadCategory(req);
  const [stats, vehicles, drivers, usage] = await Promise.all([
    VC.categoryStats([c]), VC.listVehicles({ category: c._id, includeArchived: true }), VC.loadDrivers(), VC.categoryUsage(c),
  ]);
  const byId = new Map(drivers.map((d) => [d.userId, d]));
  const list = vehicles.map((v) => {
    const d = v.driver ? byId.get(String(v.driver)) : null;
    return { ...v, driverName: d?.name || "", driverPhone: d?.phone || "", driverOnline: !!d?.online, driverBusy: !!d?.busy, driverApproved: !!d?.approved, hasLocation: !!d?.location };
  });
  res.json({ success: true, data: { ...c, service: VC.serviceOf(c), tier: VC.tierOf(c), stats: stats[String(c._id)], usage, vehicles: list } });
});

exports.adminCreate = handle(async (req, res) => {
  const c = await VC.createCategory(req.body || {}, req.user.id);
  await audit(req, "vehicle_category.create", "vehicle_category", c._id, `Created ${c.status} category ${summaryOf(c)}`);
  res.status(201).json({ success: true, data: c });
});

exports.adminUpdate = handle(async (req, res) => {
  const before = await loadCategory(req);
  const c = await VC.updateCategory(before, req.body || {}, req.user.id);
  const changed = Object.keys(req.body || {}).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(c[k]));
  await audit(req, "vehicle_category.update", "vehicle_category", c._id, `Updated ${c.name}${changed.length ? `: ${changed.join(", ")}` : ""}`,
    changed.length ? { before: Object.fromEntries(changed.map((k) => [k, before[k]])), after: Object.fromEntries(changed.map((k) => [k, c[k]])) } : undefined);
  res.json({ success: true, data: c });
});

exports.adminSetStatus = handle(async (req, res) => {
  const before = await loadCategory(req);
  const status = String(req.body?.status || "");
  const c = await VC.setCategoryStatus(before, status, req.user.id);
  if (before.status !== c.status) await audit(req, `vehicle_category.${status === "archived" ? "archive" : status === "published" ? "publish" : "unpublish"}`, "vehicle_category", c._id, `${c.name}: ${before.status} → ${c.status}`);
  res.json({ success: true, data: c });
});

exports.adminDelete = handle(async (req, res) => {
  const c = await loadCategory(req);
  await VC.deleteCategory(c);
  await audit(req, "vehicle_category.delete", "vehicle_category", c._id, `Deleted category ${c.name} (${c.key}); no bookings or vehicles referred to it`);
  res.json({ success: true, data: { deleted: true } });
});

exports.adminUploadImage = handle(async (req, res) => {
  const c = await loadCategory(req);
  if (c.status === "archived") throw VC.httpError(409, "Restore this category before changing its image.", "ARCHIVED");
  if (!req.file) throw VC.httpError(400, "Choose an image (JPG, PNG or WebP, up to 5 MB).");
  if (req.file.size > 5 * 1024 * 1024) throw VC.httpError(400, "Image too large (max 5MB)");
  const url = await storeImage(req.file, "vehicle-categories", requestBaseUrl(req), "vehicle image");
  const updated = await VC.saveCategory(c._id, { image: url, updatedBy: String(req.user.id) });
  await audit(req, "vehicle_category.image", "vehicle_category", c._id, `${c.image ? "Changed" : "Added"} the image of ${c.name}`);
  res.json({ success: true, data: updated });
});

exports.adminRemoveImage = handle(async (req, res) => {
  const c = await loadCategory(req);
  const updated = await VC.saveCategory(c._id, { image: "", updatedBy: String(req.user.id) });
  await audit(req, "vehicle_category.image", "vehicle_category", c._id, `Removed the image of ${c.name}`);
  res.json({ success: true, data: updated });
});

// ---------------------------------------------------------------- registered vehicles

const loadVehicle = async (req) => {
  const v = await VC.getVehicle(req.params.vehicleId);
  if (!v) throw VC.httpError(404, "Vehicle not found");
  return v;
};

exports.adminListVehicles = handle(async (req, res) => {
  const [vehicles, categories, drivers] = await Promise.all([
    VC.listVehicles({ category: req.query.category || undefined, includeArchived: req.query.archived === "1", q: req.query.q }),
    VC.listCategories({}), VC.loadDrivers(),
  ]);
  const cat = new Map(categories.map((c) => [String(c._id), c]));
  const drv = new Map(drivers.map((d) => [d.userId, d]));
  res.json({
    success: true,
    data: vehicles.map((v) => ({ ...v, categoryName: cat.get(String(v.category))?.name || "", driverName: drv.get(String(v.driver || ""))?.name || "", driverOnline: !!drv.get(String(v.driver || ""))?.online })),
  });
});

exports.adminCreateVehicle = handle(async (req, res) => {
  const v = await VC.createVehicle(req.body || {}, req.user.id);
  await audit(req, "vehicle.create", "vehicle", v._id, `Registered ${v.plateNumber}${v.driver ? ` for driver ${v.driver}` : ""} in category ${v.category}`);
  res.status(201).json({ success: true, data: v });
});

exports.adminUpdateVehicle = handle(async (req, res) => {
  const before = await loadVehicle(req);
  const v = await VC.updateVehicle(before, req.body || {}, req.user.id);
  const changed = ["plateNumber", "category", "driver", "status", "capacity", "make", "model", "color", "year"].filter((k) => String(before[k] ?? "") !== String(v[k] ?? ""));
  await audit(req, "vehicle.update", "vehicle", v._id, `Updated ${v.plateNumber}${changed.length ? `: ${changed.join(", ")}` : ""}`,
    changed.length ? { before: Object.fromEntries(changed.map((k) => [k, before[k] ?? null])), after: Object.fromEntries(changed.map((k) => [k, v[k] ?? null])) } : undefined);
  res.json({ success: true, data: v });
});

exports.adminRemoveVehicle = handle(async (req, res) => {
  const v = await loadVehicle(req);
  const out = await VC.removeVehicle(v, req.user.id);
  await audit(req, out.result === "archived" ? "vehicle.archive" : "vehicle.delete", "vehicle", v._id,
    out.result === "archived" ? `Archived ${v.plateNumber} (used by ${out.bookings} booking${out.bookings === 1 ? "" : "s"})` : `Deleted ${v.plateNumber}`);
  res.json({ success: true, data: out });
});
