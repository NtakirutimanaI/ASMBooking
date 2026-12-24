// Driving route between two points.
//   GOOGLE_MAPS_API_KEY -> Google Directions (distance, duration and the route line)
//   OSRM_URL            -> an OSRM routing server, e.g. a self-hosted one
//   neither             -> no road route: an approximate distance (straight line x road factor),
//                          always marked approximate. Pricing decides whether that may be used.
const { haversineKm } = require("./rwandaGeo");

const ROAD_FACTOR = 1.3;
const APPROX_SPEED_KMH = 30;
const TIMEOUT_MS = Number(process.env.ROUTING_TIMEOUT_MS) || 8000;

const provider = () => (process.env.GOOGLE_MAPS_API_KEY ? "google" : process.env.OSRM_URL ? "osrm" : "none");
const routeError = (message, code) => Object.assign(new Error(message), { statusCode: 503, code });

// Google encoded polyline -> [[lng, lat], ...]
function decodePolyline(str) {
  const out = []; let i = 0; let lat = 0; let lng = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let shift = 0; let result = 0; let b;
      do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20 && i < str.length + 1);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += delta; else lng += delta;
    }
    out.push([lng / 1e5, lat / 1e5]);
  }
  return out;
}

async function fetchJson(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw routeError(`The route service answered ${r.status}.`, "ROUTE_SERVICE_ERROR");
    return await r.json();
  } catch (e) {
    if (e.statusCode) throw e;
    throw routeError("The route service could not be reached. Please try again.", "ROUTE_SERVICE_UNAVAILABLE");
  } finally { clearTimeout(t); }
}

async function googleRoute(a, b) {
  const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${a.latitude},${a.longitude}&destination=${b.latitude},${b.longitude}&mode=driving&region=rw&key=${process.env.GOOGLE_MAPS_API_KEY}`;
  const json = await fetchJson(url);
  if (json.status === "ZERO_RESULTS" || json.status === "NOT_FOUND") throw Object.assign(new Error("No driving route was found between these places."), { statusCode: 422, code: "NO_ROUTE" });
  const leg = json.routes?.[0]?.legs?.[0];
  if (json.status !== "OK" || !leg) throw routeError("The route service could not calculate this route.", "ROUTE_SERVICE_ERROR");
  return {
    provider: "google", approximate: false,
    distanceKm: leg.distance.value / 1000,
    durationMin: leg.duration.value / 60,
    points: json.routes[0].overview_polyline?.points ? decodePolyline(json.routes[0].overview_polyline.points) : [[a.longitude, a.latitude], [b.longitude, b.latitude]],
  };
}

async function osrmRoute(a, b) {
  const base = String(process.env.OSRM_URL).replace(/\/$/, "");
  const url = `${base}/route/v1/driving/${a.longitude},${a.latitude};${b.longitude},${b.latitude}?overview=full&geometries=geojson`;
  const json = await fetchJson(url);
  if (json.code === "NoRoute" || json.code === "NoSegment") throw Object.assign(new Error("No driving route was found between these places."), { statusCode: 422, code: "NO_ROUTE" });
  const r = json.routes?.[0];
  if (json.code !== "Ok" || !r) throw routeError("The route service could not calculate this route.", "ROUTE_SERVICE_ERROR");
  return {
    provider: "osrm", approximate: false,
    distanceKm: r.distance / 1000,
    durationMin: r.duration / 60,
    points: r.geometry?.coordinates?.length ? r.geometry.coordinates : [[a.longitude, a.latitude], [b.longitude, b.latitude]],
  };
}

function approximateRoute(a, b, reason) {
  const km = haversineKm(a, b) * ROAD_FACTOR;
  return {
    provider: "approximate", approximate: true, reason,
    distanceKm: km,
    durationMin: (km / APPROX_SPEED_KMH) * 60,
    points: [[a.longitude, a.latitude], [b.longitude, b.latitude]],
  };
}

// a, b: { latitude, longitude }. Returns distance (km), duration (min), the route line and its source.
async function getRoute(a, b, { allowApproximate = false } = {}) {
  const p = provider();
  if (p === "none") {
    if (!allowApproximate) throw routeError("Route calculation is not configured on the server.", "ROUTING_NOT_CONFIGURED");
    return approximateRoute(a, b, "Route service not configured");
  }
  try {
    return p === "google" ? await googleRoute(a, b) : await osrmRoute(a, b);
  } catch (e) {
    if (e.code === "NO_ROUTE" || !allowApproximate) throw e;
    return approximateRoute(a, b, "Route service unavailable");
  }
}

module.exports = { getRoute, provider, decodePolyline, ROAD_FACTOR };
