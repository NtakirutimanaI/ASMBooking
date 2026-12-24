// Rwanda geography used by maps and pricing: regions, districts, shapes and Kigali local time.

const REGIONS = [
  { key: "kigali", name: "Kigali City", nameRw: "Umujyi wa Kigali" },
  { key: "south", name: "Southern Province", nameRw: "Intara y'Amajyepfo" },
  { key: "east", name: "Eastern Province", nameRw: "Intara y'Iburasirazuba" },
  { key: "north", name: "Northern Province", nameRw: "Intara y'Amajyaruguru" },
  { key: "west", name: "Western Province", nameRw: "Intara y'Iburengerazuba" },
];

// District names, their province and approximate centre point.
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

// Province name (English, French or Kinyarwanda, as map services return it) -> region key.
function regionKeyOf(province) {
  const p = String(province || "").toLowerCase();
  if (!p) return null;
  if (/kigali/.test(p)) return "kigali";
  if (/south|sud|amajyepfo/.test(p)) return "south";
  if (/east|est\b|iburasirazuba/.test(p)) return "east";
  if (/north|nord|amajyaruguru/.test(p)) return "north";
  if (/west|ouest|iburengerazuba/.test(p)) return "west";
  return null;
}

const regionName = (key) => REGIONS.find((r) => r.key === key)?.name || key;
const districtByName = (name) => RW_DISTRICTS.find((d) => d.name.toLowerCase() === String(name || "").trim().toLowerCase()) || null;

const toRad = (v) => (v * Math.PI) / 180;
// Points are { latitude, longitude } or [lng, lat].
const ll = (p) => (Array.isArray(p) ? { latitude: Number(p[1]), longitude: Number(p[0]) } : { latitude: Number(p.latitude ?? p.lat), longitude: Number(p.longitude ?? p.lng) });
function haversineKm(a, b) {
  const A = ll(a); const B = ll(b);
  const dLat = toRad(B.latitude - A.latitude);
  const dLng = toRad(B.longitude - A.longitude);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(A.latitude)) * Math.cos(toRad(B.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

// Rwanda with a small margin; points outside are not served.
const inRwanda = (p) => {
  const { latitude: lat, longitude: lng } = ll(p);
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -2.9 && lat <= -1.0 && lng >= 28.8 && lng <= 30.95;
};

// Nearest district centre (an approximation near district borders).
function nearestDistrict(p) {
  const P = ll(p);
  let best = null; let bestD = Infinity;
  for (const d of RW_DISTRICTS) { const dist = haversineKm(P, d); if (dist < bestD) { bestD = dist; best = d; } }
  return best ? { ...best, distanceKm: bestD } : null;
}

function pointInPolygon(p, points) {
  const { latitude: y, longitude: x } = ll(p);
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]; const [xj, yj] = points[j];
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi)) inside = !inside;
  }
  return inside;
}

// Distance in metres from a point to a line segment (local flat approximation, fine for < 50 km).
function pointSegmentMeters(p, a, b) {
  const P = ll(p); const A = ll(a); const B = ll(b);
  const k = Math.cos(toRad(P.latitude)) * 111320;
  const ax = (A.longitude - P.longitude) * k; const ay = (A.latitude - P.latitude) * 110540;
  const bx = (B.longitude - P.longitude) * k; const by = (B.latitude - P.latitude) * 110540;
  const dx = bx - ax; const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  const cx = ax + t * dx; const cy = ay + t * dy;
  return Math.sqrt(cx * cx + cy * cy);
}

function pointNearLine(p, points, meters) {
  for (let i = 1; i < points.length; i++) if (pointSegmentMeters(p, points[i - 1], points[i]) <= meters) return true;
  return points.length === 1 ? haversineKm(p, points[0]) * 1000 <= meters : false;
}

function shapeContains(shape, p) {
  if (!shape) return false;
  if (shape.type === "circle" && Array.isArray(shape.center)) return haversineKm(p, shape.center) <= Number(shape.radiusKm || 0);
  if (shape.type === "polygon" && Array.isArray(shape.points) && shape.points.length >= 3) return pointInPolygon(p, shape.points);
  return false;
}

// Kigali local time (Africa/Kigali, UTC+2 all year) of an instant.
function kigaliParts(date) {
  const d = new Date(date);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Kigali", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23",
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    weekday: parts.weekday, // Mon..Sun
    weekend: parts.weekday === "Sat" || parts.weekday === "Sun",
  };
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const hhmmToMin = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
// Is a Kigali clock time (minutes) inside [start, end)? Windows may cross midnight.
function inWindow(minutes, start, end) {
  if (!HHMM.test(start || "") || !HHMM.test(end || "")) return false;
  const s = hhmmToMin(start); const e = hhmmToMin(end);
  if (s === e) return true;
  return s < e ? minutes >= s && minutes < e : minutes >= s || minutes < e;
}

module.exports = {
  REGIONS, RW_DISTRICTS, regionKeyOf, regionName, districtByName, haversineKm, inRwanda, nearestDistrict,
  pointInPolygon, pointNearLine, shapeContains, kigaliParts, inWindow, HHMM, ll,
};
