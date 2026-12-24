const asyncHandler = require("express-async-handler");
const P = require("../utils/pricingEngine");
const VC = require("../utils/vehicleCategories");
const routing = require("../utils/routing");
const geo = require("../utils/rwandaGeo");
const { audit, listAudit } = require("../utils/audit");

// Errors from the engine carry an HTTP status (and sometimes a code).
const run = (fn) => asyncHandler(async (req, res) => {
  try { await fn(req, res); } catch (e) {
    if (e && e.statusCode) {
      return res.status(e.statusCode).json({ success: false, message: e.message, error: e.message, code: e.code, data: e.data });
    }
    throw e;
  }
});
const actor = (req) => String(req.user.id);
const notFound = (what) => Object.assign(new Error(`${what} not found`), { statusCode: 404 });

async function categoriesFor(key, { publishedOnly = true } = {}) {
  if (key && key !== "all") {
    const c = await VC.getCategory(String(key));
    if (!c || (publishedOnly && c.status !== "published")) throw Object.assign(new Error("This vehicle category is not available. Please choose another one."), { statusCode: 400, code: "CATEGORY_UNAVAILABLE" });
    if (publishedOnly && c.isAvailable === false) throw Object.assign(new Error(`${c.name} is temporarily unavailable.`), { statusCode: 400, code: "CATEGORY_UNAVAILABLE" });
    return [c];
  }
  const list = publishedOnly ? await VC.publishedCategories() : (await VC.listCategories({})).filter((c) => c.status !== "archived");
  return publishedOnly ? list.filter((c) => c.isAvailable !== false) : list;
}

const tripInput = (b = {}) => {
  const passengers = b.passengers == null || b.passengers === "" ? 1 : Number(b.passengers);
  const luggage = b.luggage == null || b.luggage === "" ? 0 : Number(b.luggage);
  if (!Number.isInteger(passengers) || passengers < 1 || passengers > 60) throw Object.assign(new Error("Number of passengers is not valid."), { statusCode: 400 });
  if (!Number.isInteger(luggage) || luggage < 0 || luggage > 20) throw Object.assign(new Error("Number of bags is not valid."), { statusCode: 400 });
  return { pickup: b.pickup, dropoff: b.dropoff, at: b.at || b.travelTime || null, passengers, luggage };
};

// ---- passengers ------------------------------------------------------------------------------
// Fare for a trip, calculated from the real route. The returned quoteId keeps this price for booking.
exports.quote = run(async (req, res) => {
  const input = tripInput(req.body);
  if (input.at && new Date(input.at) < new Date(Date.now() - 5 * 60000)) throw Object.assign(new Error("The travel time is in the past."), { statusCode: 400 });
  const categories = await categoriesFor(req.body.category);
  const fits = categories.filter((c) => Number(c.capacity || 0) >= input.passengers);
  const result = await P.calculate({ ...input, categories: fits.length ? fits : categories });
  result.fares = result.fares.map((f) => {
    const c = categories.find((x) => x.key === f.category.key);
    return { ...f, capacity: c?.capacity, bookable: (c?.capacity || 0) >= input.passengers };
  });
  res.json({ success: true, data: await P.saveQuote(req.user.id, result) });
});

exports.roadClasses = run(async (req, res) => {
  res.json({ success: true, data: P.ROAD_CLASSES });
});

// ---- administrators --------------------------------------------------------------------------
exports.overview = run(async (req, res) => {
  const [zones, rules, roads, cats, settings] = await Promise.all([P.listZones(), P.listRules(), P.Roads.all(), VC.publishedCategories(), P.engineSettings()]);
  const now = Date.now();
  const live = rules.filter((r) => r.status === "published" && (!r.effectiveFrom || new Date(r.effectiveFrom).getTime() <= now) && (!r.effectiveTo || new Date(r.effectiveTo).getTime() > now));
  const dates = [...rules, ...zones, ...roads].map((x) => new Date(x.updatedAt || x.createdAt || 0).getTime()).filter(Boolean);
  res.json({
    success: true,
    data: {
      activeRules: live.length,
      scheduledRules: rules.filter((r) => r.status === "published").length - live.length,
      draftRules: rules.filter((r) => r.status === "draft").length,
      zones: zones.filter((z) => z.active !== false).length,
      regions: geo.REGIONS.map((r) => ({ ...r, zoneId: zones.find((z) => z.level === "region" && z.region === r.key)?._id, rules: live.filter((x) => zones.some((z) => z._id === x.zone && z.region === r.key)).length })),
      publishedCategories: cats.length,
      roadSections: roads.filter((r) => r.active !== false).length,
      status: live.length ? "live" : "category-prices",
      lastUpdate: dates.length ? new Date(Math.max(...dates)).toISOString() : null,
      routing: { provider: routing.provider(), allowApproximateRoutes: settings.allowApproximateRoutes, googleGeocoding: !!process.env.GOOGLE_MAPS_API_KEY },
      settings,
      districts: geo.RW_DISTRICTS.map((d) => ({ name: d.name, province: d.province, region: geo.regionKeyOf(d.province), latitude: d.latitude, longitude: d.longitude })),
      roadClasses: P.ROAD_CLASSES,
    },
  });
});

exports.listZones = run(async (req, res) => res.json({ success: true, data: await P.listZones() }));
exports.createZone = run(async (req, res) => {
  const z = await P.createZone(req.body, actor(req));
  await audit(req, "pricing.zone.create", "pricing_zone", z._id, `Pricing zone “${z.name}” created`);
  res.status(201).json({ success: true, data: z });
});
exports.updateZone = run(async (req, res) => {
  const zone = await P.Zones.get(req.params.id);
  if (!zone) throw notFound("Zone");
  const z = await P.updateZone(zone, req.body, actor(req));
  await audit(req, req.body.active === false ? "pricing.zone.deactivate" : "pricing.zone.update", "pricing_zone", z._id, `Pricing zone “${z.name}” ${req.body.active === false ? "switched off" : "updated"}`);
  res.json({ success: true, data: z });
});

exports.listRules = run(async (req, res) => {
  const { zone, category, status } = req.query;
  res.json({ success: true, data: await P.listRules({ zone, category, status }) });
});
exports.getRule = run(async (req, res) => {
  const rule = await P.Rules.get(req.params.id);
  if (!rule) throw notFound("Pricing rule");
  res.json({ success: true, data: { ...rule, history: await P.ruleHistory(rule) } });
});
exports.createRule = run(async (req, res) => {
  const r = await P.createRule(req.body, actor(req));
  await audit(req, "pricing.rule.create", "pricing_rule", r._id, `Pricing draft “${r.name}” created`);
  res.status(201).json({ success: true, data: r });
});
exports.updateRule = run(async (req, res) => {
  const rule = await P.Rules.get(req.params.id);
  if (!rule) throw notFound("Pricing rule");
  const r = await P.updateRule(rule, req.body, actor(req));
  await audit(req, "pricing.rule.update", "pricing_rule", r._id, `Pricing draft “${r.name}” edited`);
  res.json({ success: true, data: r });
});
exports.editRule = run(async (req, res) => {
  const rule = await P.Rules.get(req.params.id);
  if (!rule) throw notFound("Pricing rule");
  const d = await P.draftFrom(rule, actor(req));
  await audit(req, "pricing.rule.draft", "pricing_rule", d._id, `New draft of “${rule.name}” (v${rule.version || 0})`);
  res.status(201).json({ success: true, data: d });
});
exports.publishRule = run(async (req, res) => {
  const rule = await P.Rules.get(req.params.id);
  if (!rule) throw notFound("Pricing rule");
  const r = await P.publishRule(rule, actor(req));
  await audit(req, "pricing.rule.publish", "pricing_rule", r._id, `Prices “${r.name}” published as version ${r.version}`, { replaces: rule.replaces || null });
  res.json({ success: true, data: r });
});
exports.deactivateRule = run(async (req, res) => {
  const rule = await P.Rules.get(req.params.id);
  if (!rule) throw notFound("Pricing rule");
  const r = await P.deactivateRule(rule, actor(req));
  await audit(req, "pricing.rule.deactivate", "pricing_rule", r._id, `Prices “${r.name}” v${r.version} deactivated`);
  res.json({ success: true, data: r });
});
exports.deleteRule = run(async (req, res) => {
  const rule = await P.Rules.get(req.params.id);
  if (!rule) throw notFound("Pricing rule");
  await P.deleteRule(rule);
  await audit(req, "pricing.rule.delete", "pricing_rule", rule._id, `Pricing draft “${rule.name}” deleted`);
  res.json({ success: true });
});

exports.listRoads = run(async (req, res) => res.json({ success: true, data: (await P.Roads.all()).sort((a, b) => a.name.localeCompare(b.name)) }));
exports.createRoad = run(async (req, res) => {
  const clean = P.cleanRoad(req.body);
  const now = new Date().toISOString();
  const r = await P.Roads.insert({ ...clean, active: true, createdBy: actor(req), updatedBy: actor(req), verifiedBy: actor(req), verifiedAt: now });
  await audit(req, "pricing.road.create", "road_section", r._id, `Road section “${r.name}” recorded as ${r.classification}`);
  res.status(201).json({ success: true, data: r });
});
exports.updateRoad = run(async (req, res) => {
  const road = await P.Roads.get(req.params.id);
  if (!road) throw notFound("Road section");
  const changes = req.body.active !== undefined && Object.keys(req.body).length === 1 ? { active: !!req.body.active } : P.cleanRoad(req.body, { current: road });
  const r = await P.Roads.update(road._id, { ...changes, updatedBy: actor(req) });
  await audit(req, "pricing.road.update", "road_section", r._id, `Road section “${r.name}” ${changes.active === false ? "switched off" : "updated"}`);
  res.json({ success: true, data: r });
});
exports.verifyRoad = run(async (req, res) => {
  const road = await P.Roads.get(req.params.id);
  if (!road) throw notFound("Road section");
  const r = await P.Roads.update(road._id, { verifiedBy: actor(req), verifiedAt: new Date().toISOString() });
  await audit(req, "pricing.road.verify", "road_section", r._id, `Road section “${r.name}” condition confirmed`);
  res.json({ success: true, data: r });
});

exports.getSettings = run(async (req, res) => res.json({ success: true, data: await P.engineSettings() }));
exports.updateSettings = run(async (req, res) => {
  const v = await P.saveEngineSettings(req.body || {});
  await audit(req, "pricing.settings", "pricing_settings", "engine", `Pricing settings changed (approximate routes ${v.allowApproximateRoutes ? "allowed" : "not allowed"}, prices valid ${v.quoteMinutes} min)`);
  res.json({ success: true, data: v });
});

// Fare simulator: the same calculation as passenger bookings. Each variant may change the
// travel time, category or road class, or preview a draft rule before it is published.
exports.simulate = run(async (req, res) => {
  const input = tripInput(req.body);
  const variants = Array.isArray(req.body.variants) && req.body.variants.length ? req.body.variants.slice(0, 6) : [{ label: "Selected trip" }];
  let previewRule = null;
  if (req.body.previewRuleId) {
    const d = await P.Rules.get(req.body.previewRuleId);
    if (!d) throw notFound("Pricing rule");
    previewRule = { ...d, ...(await P.cleanRule({}, { current: d })), _id: d._id, replaces: d.replaces };
  }
  const out = [];
  for (const v of variants) {
    const categories = await categoriesFor(v.category || req.body.category, { publishedOnly: !previewRule && !req.body.includeUnpublished });
    const result = await P.calculate({ ...input, at: v.at || input.at, categories, previewRule, roadOverride: v.road || req.body.road || null });
    out.push({ label: String(v.label || "").slice(0, 60) || null, ...result });
  }
  res.json({ success: true, data: out });
});

exports.history = run(async (req, res) => {
  const all = await listAudit({ limit: 300 });
  res.json({ success: true, data: all.filter((a) => /^pricing\./.test(a.action || "")) });
});
