const asyncHandler = require("express-async-handler");

const GOOGLE_KEY = process.env.GOOGLE_MAPS_API_KEY || process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || "";

const ok = (res, data) => res.json({ success: true, data });
const clampText = (v, max = 140) => String(v || "").trim().slice(0, max);
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const RW_DISTRICTS = [
  { name: "Nyarugenge", province: "Kigali City", latitude: -1.9441, longitude: 30.0619 },
  { name: "Gasabo", province: "Kigali City", latitude: -1.915, longitude: 30.104 },
  { name: "Kicukiro", province: "Kigali City", latitude: -1.9709, longitude: 30.1044 },
  { name: "Bugesera", province: "Eastern Province", latitude: -2.205, longitude: 30.145 },
  { name: "Gatsibo", province: "Eastern Province", latitude: -1.5833, longitude: 30.45 },
  { name: "Kayonza", province: "Eastern Province", latitude: -1.9509, longitude: 30.5203 },
  { name: "Kirehe", province: "Eastern Province", latitude: -2.2565, longitude: 30.7262 },
  { name: "Ngoma", province: "Eastern Province", latitude: -2.159, longitude: 30.542 },
  { name: "Nyagatare", province: "Eastern Province", latitude: -1.2983, longitude: 30.3217 },
  { name: "Rwamagana", province: "Eastern Province", latitude: -1.9487, longitude: 30.4347 },
  { name: "Burera", province: "Northern Province", latitude: -1.477, longitude: 29.835 },
  { name: "Gakenke", province: "Northern Province", latitude: -1.702, longitude: 29.785 },
  { name: "Gicumbi", province: "Northern Province", latitude: -1.576, longitude: 30.067 },
  { name: "Musanze", province: "Northern Province", latitude: -1.4998, longitude: 29.634 },
  { name: "Rulindo", province: "Northern Province", latitude: -1.738, longitude: 30.011 },
  { name: "Gisagara", province: "Southern Province", latitude: -2.618, longitude: 29.846 },
  { name: "Huye", province: "Southern Province", latitude: -2.5967, longitude: 29.7394 },
  { name: "Kamonyi", province: "Southern Province", latitude: -2.016, longitude: 29.9 },
  { name: "Muhanga", province: "Southern Province", latitude: -2.0845, longitude: 29.7527 },
  { name: "Nyamagabe", province: "Southern Province", latitude: -2.472, longitude: 29.581 },
  { name: "Nyanza", province: "Southern Province", latitude: -2.3519, longitude: 29.7509 },
  { name: "Nyaruguru", province: "Southern Province", latitude: -2.694, longitude: 29.523 },
  { name: "Ruhango", province: "Southern Province", latitude: -2.232, longitude: 29.78 },
  { name: "Karongi", province: "Western Province", latitude: -2.059, longitude: 29.348 },
  { name: "Ngororero", province: "Western Province", latitude: -1.862, longitude: 29.625 },
  { name: "Nyabihu", province: "Western Province", latitude: -1.652, longitude: 29.506 },
  { name: "Nyamasheke", province: "Western Province", latitude: -2.361, longitude: 29.147 },
  { name: "Rubavu", province: "Western Province", latitude: -1.6792, longitude: 29.2567 },
  { name: "Rusizi", province: "Western Province", latitude: -2.484, longitude: 28.907 },
  { name: "Rutsiro", province: "Western Province", latitude: -1.938, longitude: 29.325 },
];
const toRad = (v) => (v * Math.PI) / 180;
const haversineKm = (a, b) => {
  const R = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
};
const nearestDistrict = (latitude, longitude) => {
  let best = null; let bestD = Infinity;
  for (const d of RW_DISTRICTS) { const dist = haversineKm({ latitude, longitude }, d); if (dist < bestD) { bestD = dist; best = d; } }
  return best;
};

exports.searchPlaces = asyncHandler(async (req, res) => {
  const input = clampText(req.query.input, 140);
  if (input.length < 2) return ok(res, []);
  if (!GOOGLE_KEY) return ok(res, []);
  const lat = num(req.query.lat);
  const lng = num(req.query.lng);
  const radius = num(req.query.radius) || 50000;
  const bias = lat !== null && lng !== null ? `&location=${lat},${lng}&radius=${radius}` : "";
  const url = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(input)}&components=country:rw&language=en${bias}&key=${GOOGLE_KEY}`;
  const r = await fetch(url);
  const json = await r.json().catch(() => ({}));
  if (!["OK", "ZERO_RESULTS"].includes(json.status)) return ok(res, []);
  const items = (json.predictions || []).slice(0, 8).map((p) => ({
    id: p.place_id,
    description: p.description,
    main: p.structured_formatting?.main_text || p.description,
    secondary: p.structured_formatting?.secondary_text || "",
  }));
  return ok(res, items);
});

exports.searchVillages = asyncHandler(async (req, res) => {
  const district = clampText(req.query.district, 80);
  const province = clampText(req.query.province, 80);
  const q = clampText(req.query.q, 100);
  if (!GOOGLE_KEY) return ok(res, []);
  const lat = num(req.query.lat);
  const lng = num(req.query.lng);
  const radius = num(req.query.radius) || 30000;
  const query = q ? `${q}, ${district}, ${province}, Rwanda` : `villages in ${district} district ${province} Rwanda`;
  const loc = lat !== null && lng !== null ? `&location=${lat},${lng}&radius=${radius}` : "";
  const url = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(query)}&language=en${loc}&key=${GOOGLE_KEY}`;
  const r = await fetch(url);
  const json = await r.json().catch(() => ({}));
  if (!["OK", "ZERO_RESULTS"].includes(json.status)) return ok(res, []);
  const items = (json.results || []).slice(0, 12).map((p) => ({
    id: p.place_id,
    description: p.formatted_address || p.name,
    main: p.name,
    secondary: p.formatted_address || `${district}, ${province}`,
    latitude: p.geometry?.location?.lat,
    longitude: p.geometry?.location?.lng,
  }));
  return ok(res, items);
});

exports.placeDetails = asyncHandler(async (req, res) => {
  const placeId = clampText(req.query.placeId, 300);
  if (!placeId || !GOOGLE_KEY) return ok(res, null);
  const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(placeId)}&fields=geometry,formatted_address,name,address_component&key=${GOOGLE_KEY}`;
  const r = await fetch(url);
  const json = await r.json().catch(() => ({}));
  const result = json.result;
  const loc = result?.geometry?.location;
  if (!loc) return ok(res, null);
  const comps = result.address_components || [];
  const find = (type) => comps.find((c) => (c.types || []).includes(type))?.long_name || "";
  const district = find("administrative_area_level_2") || find("administrative_area_level_3") || "";
  const province = find("administrative_area_level_1") || "";
  const village = find("sublocality") || find("sublocality_level_1") || find("neighborhood") || find("locality") || find("administrative_area_level_4") || find("administrative_area_level_5") || "";
  return ok(res, { address: result.formatted_address || result.name, latitude: loc.lat, longitude: loc.lng, district, province, village });
});

exports.reverseGeocode = asyncHandler(async (req, res) => {
  const lat = num(req.query.lat);
  const lng = num(req.query.lng);
  if (lat === null || lng === null) { res.status(400); throw new Error("lat and lng are required"); }
  if (!GOOGLE_KEY) {
    const d = nearestDistrict(lat, lng);
    return ok(res, { address: d ? `Near ${d.name}, ${d.province}, Rwanda` : "Current location", latitude: lat, longitude: lng, district: d?.name || "", province: d?.province || "" });
  }
  const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&language=en&key=${GOOGLE_KEY}`;
  const r = await fetch(url);
  const json = await r.json().catch(() => ({}));
  const result = (json.results || [])[0];
  if (!result) {
    const d = nearestDistrict(lat, lng);
    return ok(res, { address: d ? `Near ${d.name}, ${d.province}, Rwanda` : "Current location", latitude: lat, longitude: lng, district: d?.name || "", province: d?.province || "" });
  }
  const comps = result.address_components || [];
  const find = (type) => comps.find((c) => (c.types || []).includes(type))?.long_name || "";
  return ok(res, {
    address: result.formatted_address,
    latitude: lat,
    longitude: lng,
    district: find("administrative_area_level_2") || find("administrative_area_level_3") || "",
    province: find("administrative_area_level_1") || "",
    village: find("sublocality") || find("sublocality_level_1") || find("neighborhood") || find("locality") || find("administrative_area_level_4") || find("administrative_area_level_5") || "",
  });
});

exports.route = asyncHandler(async (req, res) => {
  const originLat = num(req.query.originLat);
  const originLng = num(req.query.originLng);
  const destLat = num(req.query.destLat);
  const destLng = num(req.query.destLng);
  if ([originLat, originLng, destLat, destLng].some((v) => v === null)) {
    res.status(400); throw new Error("Valid origin/destination coordinates are required");
  }
  if (!GOOGLE_KEY) return ok(res, { source: "estimate", distanceKm: null, durationMin: null });
  const origin = `${originLat},${originLng}`;
  const destination = `${destLat},${destLng}`;
  const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&mode=driving&region=rw&key=${GOOGLE_KEY}`;
  const r = await fetch(url);
  const json = await r.json().catch(() => ({}));
  const leg = json.routes?.[0]?.legs?.[0];
  if (!leg) return ok(res, { source: "unavailable", distanceKm: null, durationMin: null });
  return ok(res, {
    source: "google",
    distanceKm: Math.max(0.1, Math.round((leg.distance.value / 1000) * 10) / 10),
    durationMin: Math.max(1, Math.round(leg.duration.value / 60)),
    startAddress: leg.start_address,
    endAddress: leg.end_address,
    polyline: json.routes?.[0]?.overview_polyline?.points || "", // the road, drawn on the passenger map
  });
});
