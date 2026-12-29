// DIRECT RIDE pricing engine: geographical zones, versioned pricing rules, verified road
// sections, and the one fare calculation used by passenger quotes, bookings and the admin
// fare simulator. Works with MongoDB and with the offline data file.
const crypto = require("crypto");
const mongoose = require("mongoose");
const PricingZone = require("../models/PricingZone");
const PricingRule = require("../models/PricingRule");
const RoadSection = require("../models/RoadSection");
const FareQuote = require("../models/FareQuote");
const Setting = require("../models/Setting");
const { state, makeId } = require("./fallbackStore");
const geo = require("./rwandaGeo");
const routing = require("./routing");

const dbReady = () => mongoose.connection.readyState === 1;
const T = (q) => mongoose.trusted(q);
const httpError = (status, message, code, data) => Object.assign(new Error(message), { statusCode: status, code, data });
const plain = (d) => (d && typeof d.toObject === "function" ? d.toObject() : d ? JSON.parse(JSON.stringify(d)) : d);
const idOf = (d) => (d ? String(d._id || d.id || "") : "");
const round10 = (n) => Math.round(Number(n || 0) / 10) * 10;
const round1 = (n) => Math.round(Number(n || 0) * 10) / 10;
const money = (n) => `${Math.round(n).toLocaleString("en-US")} RWF`;

const ROAD_CLASSES = [
  { key: "paved", label: "Tarmac / Asphalt Road", labelRw: "Umuhanda wa kaburimbo" },
  { key: "gravel_good", label: "Good Dirt / Gravel Road", labelRw: "Umuhanda w'igitaka umeze neza" },
  { key: "dirt_poor", label: "Poor-condition Dirt Road", labelRw: "Umuhanda w'igitaka mubi" },
  { key: "rough", label: "Rough / Damaged Road", labelRw: "Umuhanda wangiritse" },
  { key: "very_difficult", label: "Very Difficult Terrain", labelRw: "Umuhanda utoroshye cyane" },
];
const ROAD_KEYS = ROAD_CLASSES.map((r) => r.key);
const roadLabel = (k) => ROAD_CLASSES.find((r) => r.key === k)?.label || k;

// Surface and condition are recorded separately; the price class follows from both.
function classifyRoad(surface, condition) {
  if (condition === "very_difficult") return "very_difficult";
  if (condition === "rough") return "rough";
  if (surface === "paved") return condition === "good" ? "paved" : "rough"; // damaged tarmac
  return condition === "good" ? "gravel_good" : "dirt_poor";
}

// ---- storage (MongoDB or offline file) -------------------------------------------------------
const STORES = { zones: [PricingZone, "pricingZones"], rules: [PricingRule, "pricingRules"], roads: [RoadSection, "roadSections"] };
const store = (name) => {
  const [Model, key] = STORES[name];
  const list = () => { state[key] = state[key] || []; return state[key]; };
  return {
    async all(filter = () => true) {
      if (dbReady()) return (await Model.find().lean()).map((d) => ({ ...d, _id: String(d._id) })).filter(filter);
      return list().filter(filter).map((d) => ({ ...d }));
    },
    async get(id) {
      if (!id) return null;
      if (dbReady()) { if (!mongoose.isValidObjectId(id)) return null; const d = await Model.findById(id).lean(); return d ? { ...d, _id: String(d._id) } : null; }
      const d = list().find((x) => x._id === String(id)); return d ? { ...d } : null;
    },
    async insert(doc) {
      const now = new Date().toISOString();
      if (dbReady()) { const d = plain(await Model.create(doc)); return { ...d, _id: String(d._id) }; }
      const d = { _id: makeId(key.replace(/s$/, "")), ...doc, createdAt: now, updatedAt: now };
      list().push(d); return { ...d };
    },
    async update(id, changes) {
      if (dbReady()) { const d = await Model.findByIdAndUpdate(id, { $set: changes }, { new: true }).lean(); return d ? { ...d, _id: String(d._id) } : null; }
      const d = list().find((x) => x._id === String(id));
      if (!d) return null;
      Object.assign(d, changes, { updatedAt: new Date().toISOString() });
      return { ...d };
    },
    async remove(id) {
      if (dbReady()) { await Model.deleteOne({ _id: id }); return; }
      state[key] = list().filter((x) => x._id !== String(id));
    },
  };
};
const Zones = store("zones");
const Rules = store("rules");
const Roads = store("roads");

// ---- engine settings -------------------------------------------------------------------------
const ENGINE_DEFAULT = () => ({ allowApproximateRoutes: process.env.NODE_ENV !== "production", quoteMinutes: 30, fixedFares: process.env.FIXED_FARES !== "off" });
async function engineSettings() {
  if (!dbReady()) return { ...ENGINE_DEFAULT(), ...(state.settings?.pricingEngine || {}) };
  const doc = await Setting.findOne({ key: "pricingEngine" }).lean();
  return { ...ENGINE_DEFAULT(), ...(doc?.value || {}) };
}
async function saveEngineSettings(input) {
  const value = { ...(await engineSettings()) };
  if (input.allowApproximateRoutes !== undefined) value.allowApproximateRoutes = !!input.allowApproximateRoutes;
  if (input.fixedFares !== undefined) value.fixedFares = !!input.fixedFares;
  if (input.quoteMinutes !== undefined) {
    const n = Number(input.quoteMinutes);
    if (!Number.isInteger(n) || n < 5 || n > 240) throw httpError(400, "A price stays valid between 5 and 240 minutes.");
    value.quoteMinutes = n;
  }
  if (!dbReady()) { state.settings = { ...(state.settings || {}), pricingEngine: value }; return value; }
  await Setting.findOneAndUpdate({ key: "pricingEngine" }, { value }, { upsert: true });
  return value;
}

// ---- zones -----------------------------------------------------------------------------------
// Kigali City and the four provinces always exist (geography only; they carry no prices).
let regionsReady = false;
async function ensureRegionZones() {
  if (regionsReady) return;
  const existing = await Zones.all((z) => z.level === "region");
  for (const r of geo.REGIONS) {
    if (!existing.some((z) => z.region === r.key)) {
      try { await Zones.insert({ key: `region-${r.key}`, name: r.name, nameRw: r.nameRw, level: "region", region: r.key, shape: { type: "admin" }, priority: 0, active: true, createdBy: "system" }); }
      catch (e) { if (e?.code !== 11000) throw e; }
    }
  }
  regionsReady = true;
}

const slug = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
const isLngLat = (p) => Array.isArray(p) && p.length === 2 && geo.inRwanda(p);

function cleanZone(body = {}, { partial = false, current = null } = {}) {
  const out = {};
  const has = (k) => !partial || body[k] !== undefined;
  if (has("name")) { const n = String(body.name || "").trim(); if (n.length < 2 || n.length > 80) throw httpError(400, "Give the zone a name (2 to 80 characters)."); out.name = n; }
  if (body.nameRw !== undefined) out.nameRw = String(body.nameRw || "").trim().slice(0, 80);
  const level = has("level") ? body.level : current?.level;
  if (has("level")) { if (!["district", "sector", "custom"].includes(body.level)) throw httpError(400, "Zone type must be district, sector or custom area."); out.level = body.level; }
  if (has("region")) { if (!geo.REGIONS.some((r) => r.key === body.region)) throw httpError(400, "Choose Kigali City or a province."); out.region = body.region; }
  const region = out.region || current?.region;
  if (level === "district" || body.district !== undefined) {
    if (level === "district" || body.district) {
      const d = geo.districtByName(body.district ?? current?.district);
      if (!d) throw httpError(400, "Choose one of Rwanda's 30 districts.");
      if (region && geo.regionKeyOf(d.province) !== region) throw httpError(400, `${d.name} is in ${d.province}.`);
      out.district = d.name;
    }
  }
  if (level === "sector") {
    const s = String(body.sector ?? current?.sector ?? "").trim();
    if (s.length < 2) throw httpError(400, "Enter the sector name.");
    out.sector = s.slice(0, 60);
  }
  if (has("shape") && body.shape !== undefined) {
    const sh = body.shape || {};
    if (sh.type === "circle") {
      if (!isLngLat(sh.center)) throw httpError(400, "The circle centre must be a point in Rwanda ([longitude, latitude]).");
      const r = Number(sh.radiusKm);
      if (!(r >= 0.1 && r <= 150)) throw httpError(400, "The circle radius must be between 0.1 and 150 km.");
      out.shape = { type: "circle", center: sh.center.map(Number), radiusKm: r };
    } else if (sh.type === "polygon") {
      if (!Array.isArray(sh.points) || sh.points.length < 3 || sh.points.length > 500 || !sh.points.every(isLngLat)) throw httpError(400, "An area needs 3 to 500 points in Rwanda ([longitude, latitude]).");
      out.shape = { type: "polygon", points: sh.points.map((p) => p.map(Number)) };
    } else out.shape = { type: "admin" };
  }
  const shapeType = (out.shape || current?.shape || {}).type || "admin";
  if (level === "custom" && shapeType === "admin") throw httpError(400, "A custom area needs a circle or a drawn area.");
  if (body.priority !== undefined) { const p = Number(body.priority); if (!Number.isInteger(p) || p < 0 || p > 100) throw httpError(400, "Priority must be 0 to 100."); out.priority = p; }
  if (body.active !== undefined) out.active = !!body.active;
  return out;
}

async function listZones({ includeInactive = true } = {}) {
  await ensureRegionZones();
  const order = { region: 0, district: 1, sector: 2, custom: 3 };
  return (await Zones.all((z) => includeInactive || z.active !== false))
    .sort((a, b) => geo.REGIONS.findIndex((r) => r.key === a.region) - geo.REGIONS.findIndex((r) => r.key === b.region) || order[a.level] - order[b.level] || a.name.localeCompare(b.name));
}

async function createZone(body, actor) {
  await ensureRegionZones();
  const z = cleanZone(body);
  const all = await Zones.all();
  if (all.some((x) => x.name.toLowerCase() === z.name.toLowerCase())) throw httpError(409, "A zone with this name already exists.");
  if (z.level === "district" && all.some((x) => x.level === "district" && x.district === z.district && x.active !== false && (x.shape?.type || "admin") === "admin" && (z.shape?.type || "admin") === "admin")) {
    throw httpError(409, `${z.district} already has a district zone.`);
  }
  let key = slug(`${z.region}-${z.name}`) || `zone-${Date.now()}`;
  if (all.some((x) => x.key === key)) key = `${key}-${crypto.randomBytes(2).toString("hex")}`;
  return Zones.insert({ key, shape: { type: "admin" }, priority: z.level === "custom" ? 10 : 0, active: true, ...z, createdBy: actor, updatedBy: actor });
}

async function updateZone(zone, body, actor) {
  if (zone.level === "region") {
    const allowed = {};
    if (body.nameRw !== undefined) allowed.nameRw = String(body.nameRw || "").trim().slice(0, 80);
    if (body.active === false) throw httpError(400, "Kigali City and the provinces cannot be switched off.");
    return Zones.update(zone._id, { ...allowed, updatedBy: actor });
  }
  const changes = cleanZone({ ...body, level: body.level || zone.level }, { partial: true, current: zone });
  if (changes.name && (await Zones.all((x) => x._id !== zone._id && x.name.toLowerCase() === changes.name.toLowerCase())).length) throw httpError(409, "A zone with this name already exists.");
  return Zones.update(zone._id, { ...changes, updatedBy: actor });
}

// ---- rules -----------------------------------------------------------------------------------
const PRICE_FIELDS = ["baseFare", "pricePerKm", "pricePerMinute", "minimumFare", "waitingFeePerMinute", "freeWaitingMinutes", "extraPassengerFee", "includedPassengers", "luggageFee", "longDistanceAfterKm", "longDistancePerKm"];
const num = (v, label, max = 1000000) => {
  const n = v === "" || v == null ? 0 : Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max) throw httpError(400, `${label} must be a number from 0 to ${max.toLocaleString("en-US")}.`);
  return n;
};
const LABEL = { baseFare: "Base fare", pricePerKm: "Price per km", pricePerMinute: "Price per minute", minimumFare: "Minimum fare", waitingFeePerMinute: "Waiting fee per minute", freeWaitingMinutes: "Free waiting minutes", extraPassengerFee: "Extra passenger fee", includedPassengers: "Passengers included", luggageFee: "Luggage fee", longDistanceAfterKm: "Long distance starts after (km)", longDistancePerKm: "Long distance extra per km" };

function cleanSurcharge(s = {}, label) {
  return { percent: num(s.percent, `${label} percentage`, 300), fixed: num(s.fixed, `${label} fixed amount`, 200000) };
}
function cleanWindow(w = {}, label) {
  const enabled = !!w.enabled;
  const out = { enabled, ...cleanSurcharge(w, label), start: w.start || "", end: w.end || "" };
  if (enabled && (!geo.HHMM.test(out.start) || !geo.HHMM.test(out.end))) throw httpError(400, `${label}: enter start and end times as HH:MM (Kigali time).`);
  return out;
}

async function cleanRule(body = {}, { current = null } = {}) {
  const src = { ...(current || {}), ...body };
  const name = String(src.name || "").trim();
  if (name.length < 2 || name.length > 100) throw httpError(400, "Give the pricing rule a name (2 to 100 characters).");
  const zone = await Zones.get(src.zone);
  if (!zone || zone.active === false) throw httpError(400, "Choose an active geographical zone.");
  const category = String(src.category || "*");
  if (category !== "*") {
    const VC = require("./vehicleCategories");
    const cat = await VC.getCategory(category);
    if (!cat || cat.status === "archived") throw httpError(400, "Choose a vehicle category (or all categories).");
  }
  const p = src.prices || {};
  const prices = Object.fromEntries(PRICE_FIELDS.map((f) => [f, num(p[f], LABEL[f], f === "includedPassengers" ? 60 : f.endsWith("Km") && f.startsWith("longDistanceAfter") ? 2000 : 1000000)]));
  if (!(prices.pricePerKm > 0)) throw httpError(400, "Price per km must be more than 0.");
  if (!Number.isInteger(prices.includedPassengers)) throw httpError(400, "Passengers included must be a whole number.");
  const t = src.time || {};
  const hol = t.holiday || {};
  const dates = [...new Set((Array.isArray(hol.dates) ? hol.dates : String(hol.dates || "").split(/[\s,]+/)).map((d) => String(d).trim()).filter(Boolean))];
  if (dates.length > 60 || dates.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(new Date(`${d}T00:00:00Z`).getTime()))) throw httpError(400, "Public holidays must be dates written YYYY-MM-DD.");
  const time = {
    night: cleanWindow(t.night, "Night-time"),
    lateNight: cleanWindow(t.lateNight, "Late-night"),
    weekend: { enabled: !!t.weekend?.enabled, ...cleanSurcharge(t.weekend, "Weekend") },
    holiday: { enabled: !!hol.enabled, ...cleanSurcharge(hol, "Public holiday"), dates },
  };
  const r = src.road || {};
  const road = Object.fromEntries(ROAD_KEYS.map((k) => [k, {
    percent: num(r[k]?.percent, `${roadLabel(k)} percentage`, 300),
    fixed: num(r[k]?.fixed, `${roadLabel(k)} fixed amount`, 200000),
    perKm: num(r[k]?.perKm, `${roadLabel(k)} charge per km`, 100000),
    minKm: num(r[k]?.minKm, `${roadLabel(k)} minimum km`, 1000),
  }]));
  const date = (v, label) => {
    if (v === "" || v == null) return null;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) throw httpError(400, `${label} is not a valid date.`);
    return d.toISOString();
  };
  const effectiveFrom = date(src.effectiveFrom, "Effective date");
  const effectiveTo = date(src.effectiveTo, "Expiry date");
  if (effectiveFrom && effectiveTo && new Date(effectiveTo) <= new Date(effectiveFrom)) throw httpError(400, "The expiry date must be after the effective date.");
  return { name, zone: zone._id, category, prices, time, road, effectiveFrom, effectiveTo };
}

const ruleWindow = (r) => [r.effectiveFrom ? new Date(r.effectiveFrom).getTime() : -Infinity, r.effectiveTo ? new Date(r.effectiveTo).getTime() : Infinity];
const overlaps = (a, b) => { const [a1, a2] = ruleWindow(a); const [b1, b2] = ruleWindow(b); return a1 < b2 && b1 < a2; };
const effectiveAt = (r, t) => { const [f, to] = ruleWindow(r); return t >= f && t < to; };

async function listRules({ zone, category, status } = {}) {
  return (await Rules.all((r) => (!zone || r.zone === zone) && (!category || r.category === category) && (!status || r.status === status)))
    .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
}

async function createRule(body, actor) {
  const clean = await cleanRule(body);
  const doc = await Rules.insert({ ...clean, status: "draft", version: 0, createdBy: actor, updatedBy: actor });
  return Rules.update(doc._id, { lineage: doc._id });
}

async function updateRule(rule, body, actor) {
  if (rule.status !== "draft") throw httpError(409, "Published or inactive prices cannot be changed. Use “Edit” to make a new draft.", "NOT_DRAFT");
  const clean = await cleanRule(body, { current: rule });
  return Rules.update(rule._id, { ...clean, updatedBy: actor });
}

// A new draft based on a published / inactive rule. Publishing it replaces the original.
async function draftFrom(rule, actor) {
  const open = await Rules.all((r) => r.status === "draft" && r.replaces === rule._id);
  if (open.length) return open[0];
  const { _id, createdAt, updatedAt, status, version, publishedAt, publishedBy, deactivatedAt, deactivatedBy, __v, ...rest } = rule;
  return Rules.insert({ ...rest, status: "draft", version: 0, lineage: rule.lineage || rule._id, replaces: rule.status === "published" ? rule._id : undefined, createdBy: actor, updatedBy: actor });
}

async function publishRule(rule, actor) {
  if (rule.status !== "draft") throw httpError(409, "Only drafts can be published.");
  const clean = await cleanRule({}, { current: rule }); // re-check against current zones / categories
  const live = await Rules.all((r) => r.status === "published" && r.zone === clean.zone && r.category === clean.category && r._id !== rule.replaces);
  const clash = live.find((r) => overlaps(r, clean));
  if (clash) throw httpError(409, `“${clash.name}” already prices this zone and category for overlapping dates. Edit or deactivate it first.`, "PRICING_CONFLICT", { ruleId: clash._id });
  const lineage = rule.lineage || rule._id;
  const versions = (await Rules.all((r) => (r.lineage || r._id) === lineage)).map((r) => Number(r.version || 0));
  const version = Math.max(0, ...versions) + 1;
  const now = new Date().toISOString();
  if (rule.replaces) {
    const old = await Rules.get(rule.replaces);
    if (old && old.status === "published") await Rules.update(old._id, { status: "inactive", deactivatedAt: now, deactivatedBy: actor });
  }
  return Rules.update(rule._id, { status: "published", version, lineage, publishedAt: now, publishedBy: actor, updatedBy: actor });
}

async function deactivateRule(rule, actor) {
  if (rule.status !== "published") throw httpError(409, "Only published prices can be deactivated.");
  return Rules.update(rule._id, { status: "inactive", deactivatedAt: new Date().toISOString(), deactivatedBy: actor, updatedBy: actor });
}

async function deleteRule(rule) {
  if (rule.status !== "draft") throw httpError(409, "Only drafts can be deleted. Published prices are kept as history; deactivate them instead.");
  await Rules.remove(rule._id);
}

async function ruleHistory(rule) {
  const lineage = rule.lineage || rule._id;
  return (await Rules.all((r) => (r.lineage || r._id) === lineage)).sort((a, b) => Number(b.version || 0) - Number(a.version || 0) || new Date(b.createdAt) - new Date(a.createdAt));
}

// ---- road sections ---------------------------------------------------------------------------
function cleanRoad(body = {}, { current = null } = {}) {
  const src = { ...(current || {}), ...body };
  const name = String(src.name || "").trim();
  if (name.length < 2 || name.length > 100) throw httpError(400, "Name the road section (2 to 100 characters).");
  if (!["paved", "unpaved"].includes(src.surface)) throw httpError(400, "Choose the road surface: paved (tarmac) or unpaved (dirt / gravel).");
  if (!["good", "poor", "rough", "very_difficult"].includes(src.condition)) throw httpError(400, "Choose the road condition.");
  if (!Array.isArray(src.points) || src.points.length < 2 || src.points.length > 1000 || !src.points.every(isLngLat)) throw httpError(400, "Draw the road with 2 to 1000 points in Rwanda ([longitude, latitude]).");
  const width = num(src.widthMeters ?? 60, "Road width", 500);
  return { name, surface: src.surface, condition: src.condition, classification: classifyRoad(src.surface, src.condition), points: src.points.map((p) => p.map(Number)), widthMeters: Math.max(20, width), notes: String(src.notes || "").trim().slice(0, 300) };
}

// ---- zone detection --------------------------------------------------------------------------
// Administrative place of a point: from Google reverse geocoding when configured, otherwise the
// nearest district centre (marked approximate).
async function adminPlace(point, hint = {}) {
  const hinted = geo.regionKeyOf(hint.province) || (geo.districtByName(hint.district) ? geo.regionKeyOf(geo.districtByName(hint.district).province) : null);
  if (hint.district && geo.districtByName(hint.district)) {
    const d = geo.districtByName(hint.district);
    return { region: geo.regionKeyOf(d.province), district: d.name, sector: hint.sector || null, source: hint.source || "map" };
  }
  if (process.env.GOOGLE_MAPS_API_KEY) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${point.latitude},${point.longitude}&language=en&key=${process.env.GOOGLE_MAPS_API_KEY}`;
      const json = await (await fetch(url)).json();
      const comps = json.results?.[0]?.address_components || [];
      const find = (type) => comps.find((c) => (c.types || []).includes(type))?.long_name || "";
      const district = geo.districtByName(find("administrative_area_level_2"));
      const region = geo.regionKeyOf(find("administrative_area_level_1")) || (district && geo.regionKeyOf(district.province));
      if (region) return { region, district: district?.name || null, sector: find("administrative_area_level_3") || null, source: "google" };
    } catch { /* fall back below */ }
  }
  const d = geo.nearestDistrict(point);
  return { region: hinted || geo.regionKeyOf(d.province), district: d.name, sector: null, source: "approximate" };
}

function zoneChain(zones, point, place) {
  const shaped = zones.filter((z) => z.active !== false && z.shape && z.shape.type !== "admin" && geo.shapeContains(z.shape, point))
    .sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0) || ({ sector: 0, custom: 1, district: 2 }[a.level] ?? 3) - ({ sector: 0, custom: 1, district: 2 }[b.level] ?? 3));
  const sector = place.sector ? zones.find((z) => z.active !== false && z.level === "sector" && (z.shape?.type || "admin") === "admin" && z.sector?.toLowerCase() === String(place.sector).toLowerCase() && (!z.district || z.district === place.district)) : null;
  const district = place.district ? zones.find((z) => z.active !== false && z.level === "district" && (z.shape?.type || "admin") === "admin" && z.district === place.district) : null;
  const region = zones.find((z) => z.level === "region" && z.region === (shaped[0]?.region && !place.region ? shaped[0].region : place.region));
  return [...shaped, sector, district, region].filter(Boolean).filter((z, i, a) => a.findIndex((x) => x._id === z._id) === i);
}

// ---- the fare calculation ----------------------------------------------------------------------
const CATEGORY_DEFAULT = "category-default";

function pickRule(chain, publishedRules, categoryKey, at) {
  const t = new Date(at).getTime();
  for (const z of chain) {
    const here = publishedRules.filter((r) => r.zone === z._id && effectiveAt(r, t));
    const hit = here.find((r) => r.category === categoryKey) || here.find((r) => r.category === "*");
    if (hit) return { rule: hit, zone: z };
  }
  return null;
}

// Prices used when no rule applies: the vehicle category's own prices (no surcharges).
const defaultRuleFor = (category, zone) => ({
  _id: CATEGORY_DEFAULT, name: `${category.name} standard prices`, version: 0, category: category.key, zone: zone?._id || null,
  prices: { baseFare: Number(category.baseFare || 0), pricePerKm: Number(category.pricePerKm || 0), pricePerMinute: Number(category.pricePerMinute || 0), minimumFare: Number(category.minimumFare || 0) },
  time: {}, road: {}, isDefault: true,
});

// Splits the route into short pieces with the road distance spread along the line.
function routePieces(route, maxPieces = 400) {
  const pts = route.points?.length >= 2 ? route.points : null;
  if (!pts) return [];
  const raw = [];
  for (let i = 1; i < pts.length; i++) raw.push([pts[i - 1], pts[i], geo.haversineKm(pts[i - 1], pts[i])]);
  const geomKm = raw.reduce((s, x) => s + x[2], 0) || 1;
  const step = Math.max(0.5, geomKm / maxPieces);
  const pieces = [];
  for (const [a, b, km] of raw) {
    const n = Math.max(1, Math.ceil(km / step));
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n;
      pieces.push({ mid: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], km: (km / n) * (route.distanceKm / geomKm) });
    }
  }
  return pieces;
}

function roadAt(roads, point) {
  let best = null;
  for (const r of roads) if (geo.pointNearLine(point, r.points, Math.max(20, Number(r.widthMeters || 60)) / 2) && (!best || ROAD_KEYS.indexOf(r.classification) > ROAD_KEYS.indexOf(best.classification))) best = r;
  return best;
}

function timeSurcharges(rule, local, base) {
  const out = [];
  const t = rule.time || {};
  const late = t.lateNight?.enabled && geo.inWindow(local.minutes, t.lateNight.start, t.lateNight.end);
  const night = !late && t.night?.enabled && geo.inWindow(local.minutes, t.night.start, t.night.end);
  const add = (key, label, s) => { const amount = base * Number(s.percent || 0) / 100 + Number(s.fixed || 0); if (amount > 0) out.push({ key, label, amount, detail: [s.percent ? `${s.percent}%` : "", s.fixed ? money(s.fixed) : ""].filter(Boolean).join(" + ") }); };
  if (late) add("late_night", `Late-night charge (${t.lateNight.start}–${t.lateNight.end})`, t.lateNight);
  else if (night) add("night", `Night-time charge (${t.night.start}–${t.night.end})`, t.night);
  const holiday = t.holiday?.enabled && (t.holiday.dates || []).includes(local.date);
  if (holiday) add("holiday", "Public holiday charge", t.holiday);
  else if (t.weekend?.enabled && local.weekend) add("weekend", "Weekend charge", t.weekend);
  return { lines: out, period: late ? "late-night" : night ? "night" : "day", special: holiday ? "holiday" : t.weekend?.enabled && local.weekend ? "weekend" : null };
}

// Fare of one category over an analysed route.
// A category's fixed price (Admin > Vehicle Categories > Fixed price): used instead of the distance
// price when set. Per trip, or per day for RENT (the booking multiplies it by the days). The
// pricing setting "fixedFares" (off) goes back to distance prices everywhere.
function fixedFareFor(category) {
  const amount = Number(category?.fixedFare || 0);
  if (!(amount > 0)) return null;
  const VC = require("./vehicleCategories");
  const perDay = VC.serviceOf(category) === "rent";
  return { amount: Math.round(amount), perDay, label: `${category.name}${perDay ? ", per day" : ""}` };
}

function fareForCategory(category, ctx, { passengers = 1, luggage = 0 } = {}) {
  const { pickupChain, pieces, published, at, local, route } = ctx;
  const chooseFor = (chain) => {
    const hit = pickRule(chain, published, category.key, at);
    return hit ? { rule: hit.rule, zone: hit.zone } : { rule: defaultRuleFor(category, chain[chain.length - 1]), zone: chain[chain.length - 1] };
  };
  const main = chooseFor(pickupChain);
  const p = main.rule.prices || {};
  const lines = [];
  const rulesUsed = new Map();
  const useRule = (r, z) => { if (!rulesUsed.has(r._id)) rulesUsed.set(r._id, { ruleId: r._id, name: r.name, version: r.version || 0, zoneId: z?._id || null, zone: z?.name || null, category: r.category, isDefault: !!r.isDefault }); };
  useRule(main.rule, main.zone);

  lines.push({ key: "base", label: "Base fare", amount: Number(p.baseFare || 0) });

  // Distance: each piece of the route at the price of the zone it is in.
  const byRate = new Map();
  const road = new Map();
  for (const piece of pieces) {
    const { rule, zone } = chooseFor(piece.chain);
    useRule(rule, zone);
    const rate = Number(rule.prices?.pricePerKm || 0);
    const k = `${zone?._id}|${rate}`;
    const g = byRate.get(k) || { zone: zone?.name || "Rwanda", rate, km: 0 };
    g.km += piece.km; byRate.set(k, g);
    if (piece.road) {
      const cfg = rule.road?.[piece.road.classification] || {};
      const r = road.get(piece.road.classification) || { km: 0, perKm: 0, percent: 0, fixed: 0, minKm: 0 };
      r.km += piece.km;
      r.perKm += Number(cfg.perKm || 0) * piece.km;
      r.percent += (Number(cfg.percent || 0) / 100) * rate * piece.km;
      r.fixed = Math.max(r.fixed, Number(cfg.fixed || 0));
      r.minKm = Math.max(r.minKm, Number(cfg.minKm || 0));
      road.set(piece.road.classification, r);
    }
  }
  if (!pieces.length) byRate.set("all", { zone: main.zone?.name || "Rwanda", rate: Number(p.pricePerKm || 0), km: route.distanceKm });
  let distanceCharge = 0;
  for (const g of byRate.values()) {
    const amount = g.km * g.rate;
    distanceCharge += amount;
    lines.push({ key: "distance", label: byRate.size > 1 ? `Distance in ${g.zone}` : "Distance charge", detail: `${round1(g.km)} km × ${money(g.rate)}`, amount });
  }
  const longAfter = Number(p.longDistanceAfterKm || 0);
  if (longAfter > 0 && Number(p.longDistancePerKm || 0) > 0 && route.distanceKm > longAfter) {
    lines.push({ key: "long_distance", label: "Long-distance charge", detail: `${round1(route.distanceKm - longAfter)} km × ${money(p.longDistancePerKm)}`, amount: (route.distanceKm - longAfter) * Number(p.longDistancePerKm) });
  }
  if (Number(p.pricePerMinute || 0) > 0) {
    lines.push({ key: "time", label: "Travel time", detail: `${Math.round(route.durationMin)} min × ${money(p.pricePerMinute)}`, amount: route.durationMin * Number(p.pricePerMinute) });
  }
  const included = Number(p.includedPassengers || 0);
  if (Number(p.extraPassengerFee || 0) > 0 && included > 0 && passengers > included) {
    lines.push({ key: "passengers", label: "Extra passengers", detail: `${passengers - included} × ${money(p.extraPassengerFee)}`, amount: (passengers - included) * Number(p.extraPassengerFee) });
  }
  if (Number(p.luggageFee || 0) > 0 && luggage > 0) lines.push({ key: "luggage", label: "Luggage", detail: `${luggage} × ${money(p.luggageFee)}`, amount: luggage * Number(p.luggageFee) });
  const travel = lines.reduce((s, l) => s + l.amount, 0);

  // Road surcharges: once per road class over the whole route (never per zone crossed).
  for (const [cls, r] of road) {
    if (r.km < r.minKm) continue;
    const amount = r.perKm + r.percent + r.fixed;
    if (amount > 0) lines.push({ key: `road_${cls}`, label: `Road surcharge: ${roadLabel(cls)}`, detail: `${round1(r.km)} km`, amount });
  }
  // Time of travel: once per trip, using the prices of the pickup zone.
  const timed = timeSurcharges(main.rule, local, travel);
  lines.push(...timed.lines);

  const raw = lines.reduce((s, l) => s + l.amount, 0);
  let total = round10(raw);
  const minimum = Number(p.minimumFare || 0);
  if (total < minimum) { lines.push({ key: "minimum", label: "Minimum fare adjustment", amount: minimum - total }); total = minimum; }
  const rules = [...rulesUsed.values()];
  // A fixed price set on the category (see fixedFareFor) replaces the distance price.
  const fixed = ctx.fixedFares === false ? null : fixedFareFor(category);
  if (fixed) {
    lines.length = 0;
    lines.push({ key: "fixed", label: `Fixed fare: ${fixed.label}`, amount: fixed.amount });
    total = fixed.amount;
  }
  return {
    category: { key: category.key, name: category.name, _id: idOf(category) },
    total,
    currency: fixed ? "RWF" : category.currency || "RWF",
    ...(fixed ? { fixed: true, perDay: !!fixed.perDay } : {}),
    breakdown: lines.map((l) => ({ ...l, amount: Math.round(l.amount) })),
    rules,
    pricingVersion: rules.map((r) => `${r.ruleId}@v${r.version}`).sort().join(","),
    period: timed.period,
    specialDay: timed.special,
    waiting: { feePerMinute: Number(p.waitingFeePerMinute || 0), freeMinutes: Number(p.freeWaitingMinutes || 0) },
  };
}

const pointOf = (loc) => {
  if (!loc) return null;
  if (Array.isArray(loc.coordinates) && loc.coordinates.length === 2) return { latitude: Number(loc.coordinates[1]), longitude: Number(loc.coordinates[0]) };
  const lat = Number(loc.latitude ?? loc.lat); const lng = Number(loc.longitude ?? loc.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { latitude: lat, longitude: lng } : null;
};

// Analyses the trip once (route, zones, road classes, time) and prices the requested categories.
// options: at (trip time), categories (list of category docs), passengers, luggage,
//          previewRule (a draft treated as published, for the admin preview),
//          roadOverride (price the whole route as one road class, for the simulator).
async function calculate({ pickup, dropoff, at, categories, passengers = 1, luggage = 0, previewRule = null, roadOverride = null }) {
  const a = pointOf(pickup); const b = pointOf(dropoff);
  if (!a || !b) throw httpError(400, "Choose both the pickup point and the destination.", "INVALID_LOCATION");
  if (!geo.inRwanda(a) || !geo.inRwanda(b)) throw httpError(400, "DIRECT RIDE serves trips inside Rwanda only.", "OUTSIDE_SERVICE_AREA");
  if (geo.haversineKm(a, b) < 0.05) throw httpError(400, "The pickup point and the destination are the same place.", "SAME_PLACE");
  const when = at ? new Date(at) : new Date();
  if (Number.isNaN(when.getTime())) throw httpError(400, "The travel date and time are not valid.");
  if (roadOverride && !ROAD_KEYS.includes(roadOverride)) throw httpError(400, "Unknown road class.");

  const settings = await engineSettings();
  const route = await routing.getRoute(a, b, { allowApproximate: settings.allowApproximateRoutes });
  await ensureRegionZones();
  const zones = (await Zones.all()).filter((z) => z.active !== false);
  let published = await Rules.all((r) => r.status === "published");
  if (previewRule) published = [...published.filter((r) => !(r.zone === previewRule.zone && r.category === previewRule.category) && r._id !== previewRule.replaces), { ...previewRule, version: "preview" }];
  const roads = roadOverride ? [] : await Roads.all((r) => r.active !== false);

  const [pickPlace, dropPlace] = await Promise.all([adminPlace(a, pickup), adminPlace(b, dropoff)]);
  const pickupChain = zoneChain(zones, [a.longitude, a.latitude], pickPlace);
  const dropoffChain = zoneChain(zones, [b.longitude, b.latitude], dropPlace);
  const pieces = routePieces(route).map((piece) => {
    const place = { ...geo.nearestDistrict(piece.mid) };
    place.region = geo.regionKeyOf(place.province);
    const chain = zoneChain(zones, piece.mid, place);
    const r = roadOverride ? { classification: roadOverride } : roadAt(roads, piece.mid);
    return { ...piece, chain, road: r ? { classification: r.classification, sectionId: r._id || null } : null };
  });
  const local = geo.kigaliParts(when);
  const ctx = { pickupChain, pieces, published, at: when, local, route, fixedFares: settings.fixedFares !== false };

  const zonesKm = new Map();
  pieces.forEach((pc) => { const z = pc.chain[0]; if (z) zonesKm.set(z._id, { zoneId: z._id, name: z.name, level: z.level, km: (zonesKm.get(z._id)?.km || 0) + pc.km }); });
  const roadKm = new Map();
  pieces.forEach((pc) => { const k = pc.road?.classification || "unverified"; roadKm.set(k, (roadKm.get(k) || 0) + pc.km); });

  const shared = {
    route: { provider: route.provider, approximate: !!route.approximate, note: route.reason || null, distanceKm: round1(route.distanceKm), durationMin: Math.max(1, Math.round(route.durationMin)) },
    pickup: { address: pickup.address || null, latitude: a.latitude, longitude: a.longitude, region: geo.regionName(pickPlace.region), district: pickPlace.district, zone: pickupChain[0]?.name || null, detection: pickPlace.source },
    dropoff: { address: dropoff.address || null, latitude: b.latitude, longitude: b.longitude, region: geo.regionName(dropPlace.region), district: dropPlace.district, zone: dropoffChain[0]?.name || null, detection: dropPlace.source },
    zones: [...zonesKm.values()].map((z) => ({ ...z, km: round1(z.km) })),
    roads: [...roadKm.entries()].map(([k, km]) => ({ classification: k, label: k === "unverified" ? "Road condition not verified" : roadLabel(k), labelRw: ROAD_CLASSES.find((r) => r.key === k)?.labelRw || null, km: round1(km) })),
    travelTime: { at: when.toISOString(), kigaliDate: local.date, kigaliTime: local.time, weekday: local.weekday, timezone: "Africa/Kigali" },
    passengers, luggage,
  };
  const fares = categories.map((c) => fareForCategory(c, ctx, { passengers, luggage }));
  return { ...shared, fares };
}

// ---- quotes shown to passengers ----------------------------------------------------------------
async function saveQuote(userId, result) {
  const settings = await engineSettings();
  const quoteId = `q_${crypto.randomBytes(12).toString("hex")}`;
  const expiresAt = new Date(Date.now() + settings.quoteMinutes * 60000);
  const data = { ...result, quoteId, expiresAt: expiresAt.toISOString() };
  if (dbReady()) await FareQuote.create({ quoteId, user: String(userId), data, expiresAt });
  else {
    state.fareQuotes = (state.fareQuotes || []).filter((q) => new Date(q.expiresAt) > new Date()).slice(-500);
    state.fareQuotes.push({ quoteId, user: String(userId), data, expiresAt: expiresAt.toISOString() });
  }
  return data;
}

async function loadQuote(userId, quoteId) {
  const q = dbReady() ? await FareQuote.findOne({ quoteId: String(quoteId) }).lean() : (state.fareQuotes || []).find((x) => x.quoteId === String(quoteId));
  if (!q || String(q.user) !== String(userId)) throw httpError(400, "This price is not available any more. Please check the fare again.", "QUOTE_NOT_FOUND");
  if (new Date(q.expiresAt) <= new Date()) throw httpError(409, "This price has expired. Please check the fare again.", "QUOTE_EXPIRED");
  return q.data;
}

// The booking's permanent record of how its fare was set.
function snapshotFor(quote, fare) {
  return {
    quoteId: quote.quoteId || null,
    quotedAt: new Date().toISOString(),
    estimatedFare: fare.total,
    confirmedFare: fare.total,
    currency: fare.currency,
    category: fare.category,
    breakdown: fare.breakdown,
    rules: fare.rules,
    pricingVersion: fare.pricingVersion,
    period: fare.period,
    specialDay: fare.specialDay,
    waiting: fare.waiting,
    route: quote.route,
    pickup: quote.pickup,
    dropoff: quote.dropoff,
    zones: quote.zones,
    roads: quote.roads,
    travelTime: quote.travelTime,
  };
}

const close = (p, q) => p && q && geo.haversineKm(p, q) <= 0.05;

module.exports = {
  ROAD_CLASSES, ROAD_KEYS, classifyRoad, CATEGORY_DEFAULT,
  Zones, Rules, Roads, ensureRegionZones, listZones, createZone, updateZone,
  listRules, createRule, updateRule, draftFrom, publishRule, deactivateRule, deleteRule, ruleHistory, cleanRule,
  cleanRoad, engineSettings, saveEngineSettings,
  fixedFareFor, calculate, saveQuote, loadQuote, snapshotFor, pointOf, close,
};
