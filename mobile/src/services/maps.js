import { Platform } from "react-native";
import * as Location from "expo-location";
import { API_BASE } from "./api";
import { getToken } from "./storage";

const GOOGLE_KEY = (typeof process !== "undefined" && process.env && process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY) || "";

export const hasGoogleMaps = () => !!GOOGLE_KEY;

// Calls to our own API (the maps proxy) need the signed-in user's token.
const fetchJson = async (url) => {
  try {
    const headers = {};
    if (String(url).startsWith(API_BASE)) {
      const token = await getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(url, { headers });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return null;
    return json;
  } catch {
    return null;
  }
};

const toRad = (v) => (v * Math.PI) / 180;
export const haversineKm = (a, b) => {
  if (!a || !b) return 0;
  const lat1 = a.latitude ?? a.lat;
  const lon1 = a.longitude ?? a.lng;
  const lat2 = b.latitude ?? b.lat;
  const lon2 = b.longitude ?? b.lng;
  if ([lat1, lon1, lat2, lon2].some((n) => typeof n !== "number" || Number.isNaN(n))) return 0;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lon2 - lon1);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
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

const localSuggestions = (query) => {
  const q = String(query || "").trim().toLowerCase();
  if (q.length < 2) return [];
  return RW_DISTRICTS
    .filter((d) => d.name.toLowerCase().includes(q) || d.province.toLowerCase().includes(q))
    .slice(0, 8)
    .map((d) => ({
      id: `rw-${d.name.toLowerCase()}`,
      description: `${d.name} District, ${d.province}, Rwanda`,
      main: d.name,
      secondary: `${d.province}, Rwanda`,
      latitude: d.latitude,
      longitude: d.longitude,
      province: d.province,
      district: d.name,
      local: true,
    }));
};

// Sectors and well-known places in each district (data/rwandaLocations). Their position is
// only the district centre (approx), so choosing one asks the phone for the exact spot.
const localPlaceSuggestions = (query) => {
  const q = String(query || "").trim().toLowerCase();
  if (q.length < 2) return [];
  let villages = {};
  try { villages = require("../data/rwandaLocations").DISTRICT_VILLAGES || {}; } catch { villages = {}; }
  const out = [];
  Object.entries(villages).forEach(([district, names]) => {
    const d = RW_DISTRICTS.find((x) => x.name === district);
    (names || []).forEach((name) => {
      if (!name.toLowerCase().includes(q) || name.toLowerCase() === district.toLowerCase()) return;
      out.push({
        id: `rwp-${district}-${name}`.toLowerCase().replace(/\s+/g, "-"),
        description: `${name}, ${district}, ${d?.province || ""}, Rwanda`.replace(", ,", ","),
        main: name,
        secondary: `${district}, ${d?.province || "Rwanda"}`,
        latitude: d?.latitude,
        longitude: d?.longitude,
        district,
        province: d?.province || "",
        village: name,
        local: true,
        approx: true,
      });
    });
  });
  // Names that start with the query first.
  return out.sort((a, b) => Number(!a.main.toLowerCase().startsWith(q)) - Number(!b.main.toLowerCase().startsWith(q))).slice(0, 8);
};

// ---------- the phone's own geocoder (no API key needed; not on web) ----------
const inRwanda = (c) => c && c.latitude > -2.9 && c.latitude < -1.0 && c.longitude > 28.8 && c.longitude < 31.0;
const canUseDevice = () => Platform.OS !== "web" && typeof Location.geocodeAsync === "function";
const withTimeout = (p, ms) => Promise.race([p, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);

const describeDevice = (a, latitude, longitude) => {
  if (!a) return null;
  const street = [a.streetNumber, a.street].filter(Boolean).join(" ");
  const parts = [a.name && a.name !== a.streetNumber && a.name !== street ? a.name : "", street, a.district, a.city || a.subregion, a.region].filter(Boolean);
  const uniq = parts.filter((p, i) => parts.findIndex((x) => String(x).toLowerCase() === String(p).toLowerCase()) === i);
  const address = a.formattedAddress || [...uniq, a.country || "Rwanda"].join(", ");
  const near = nearestDistrict(latitude, longitude);
  const district = RW_DISTRICTS.find((d) => [a.subregion, a.city, a.district].some((v) => String(v || "").toLowerCase().includes(d.name.toLowerCase())))?.name || near?.name || "";
  return {
    address,
    latitude,
    longitude,
    main: uniq[0] || address,
    secondary: uniq.slice(1).join(", "),
    district,
    province: a.region || near?.province || "",
    village: a.district || a.name || "",
  };
};

export const deviceReverse = async (latitude, longitude) => {
  if (!canUseDevice()) return null;
  try {
    const list = await withTimeout(Location.reverseGeocodeAsync({ latitude, longitude }), 6000);
    return describeDevice(list?.[0], latitude, longitude);
  } catch { return null; }
};

// "Nyamata" -> places in Rwanda the phone knows, with their address.
export const deviceSearch = async (query, max = 4) => {
  const q = String(query || "").trim();
  if (q.length < 2 || !canUseDevice()) return [];
  try {
    const hits = await withTimeout(Location.geocodeAsync(/rwanda/i.test(q) ? q : `${q}, Rwanda`), 7000);
    const coords = (hits || []).filter(inRwanda).slice(0, max);
    const named = await Promise.all(coords.map(async (c, i) => {
      const d = await deviceReverse(c.latitude, c.longitude);
      const main = d?.main && d.main.toLowerCase().includes(q.toLowerCase()) ? d.main : q.replace(/,?\s*rwanda$/i, "");
      return {
        id: `dev-${c.latitude.toFixed(5)},${c.longitude.toFixed(5)}-${i}`,
        description: d?.address || `${main}, Rwanda`,
        main,
        secondary: d?.secondary || d?.address || "Rwanda",
        latitude: c.latitude,
        longitude: c.longitude,
        district: d?.district || "",
        province: d?.province || "",
        village: d?.village || "",
      };
    }));
    return named;
  } catch { return []; }
};

// A place from the built-in list has only its district's centre: ask the phone for the spot.
export const refinePlace = async (item) => {
  if (!item?.approx) return item;
  const exact = (await deviceSearch(`${item.main}, ${item.district}, Rwanda`, 1))[0];
  return exact ? { ...item, ...exact, main: item.main, approx: false } : item;
};

const mergeSuggestions = (primary, fallback) => {
  const seen = new Set();
  const out = [];
  [...(primary || []), ...(fallback || [])].forEach((item) => {
    const key = String(item.description || item.main || "").toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(item);
  });
  return out.slice(0, 8);
};

export const searchPlaces = async (query, options = {}) => {
  const q = String(query || "").trim();
  if (q.length < 2) return localSuggestions(q);
  const near = options.near;
  const local = () => [...localPlaceSuggestions(q), ...localSuggestions(q)];

  const proxied = await fetchJson(`${API_BASE}/maps/places?input=${encodeURIComponent(q)}${near?.latitude ? `&lat=${near.latitude}&lng=${near.longitude}` : ""}`);
  const proxiedItems = Array.isArray(proxied?.data) ? proxied.data : [];
  if (proxiedItems.length) return mergeSuggestions(proxiedItems, local());

  if (GOOGLE_KEY) {
    const bias = near?.latitude && near?.longitude ? `&location=${near.latitude},${near.longitude}&radius=50000` : "";
    const url = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(q)}&components=country:rw&language=en${bias}&key=${GOOGLE_KEY}`;
    const json = await fetchJson(url);
    if (json && ["OK", "ZERO_RESULTS"].includes(json.status)) {
      const items = (json.predictions || []).slice(0, 8).map((p) => ({
        id: p.place_id,
        description: p.description,
        main: p.structured_formatting?.main_text || p.description,
        secondary: p.structured_formatting?.secondary_text || "",
      }));
      return mergeSuggestions(items, local());
    }
  }
  // No Google key: the phone's geocoder finds towns, sectors, streets and landmarks; the
  // built-in list of Rwandan places fills in (and answers when the phone finds nothing).
  const fromPhone = await deviceSearch(q);
  return mergeSuggestions(fromPhone, local());
};

const localVillageSuggestions = (district, province, query = "") => {
  let list = [];
  try {
    // eslint-disable-next-line global-require
    const { DISTRICT_VILLAGES } = require("../data/rwandaLocations");
    list = (DISTRICT_VILLAGES && DISTRICT_VILLAGES[district]) || [];
  } catch {
    list = [];
  }
  const q = String(query || "").trim().toLowerCase();
  const filtered = q ? list.filter((v) => v.toLowerCase().includes(q)) : list;
  const center = RW_DISTRICTS.find((d) => d.name.toLowerCase() === String(district).toLowerCase());
  return filtered.slice(0, 12).map((v, i) => ({
    id: `v-${district}-${v}-${i}`.replace(/\s+/g, "-").toLowerCase(),
    description: `${v}, ${district}, ${province}, Rwanda`,
    main: v,
    secondary: `${district}, ${province}`,
    local: true,
    village: v,
    district,
    province,
    latitude: center?.latitude,
    longitude: center?.longitude,
  }));
};

export const searchVillages = async ({ province = "", district = "", query = "", near = null } = {}) => {
  const q = String(query || "").trim();
  const local = localVillageSuggestions(district, province, q);

  const params = `province=${encodeURIComponent(province)}&district=${encodeURIComponent(district)}&q=${encodeURIComponent(q)}${near?.latitude ? `&lat=${near.latitude}&lng=${near.longitude}` : ""}`;
  const proxied = await fetchJson(`${API_BASE}/maps/villages?${params}`);
  const items = Array.isArray(proxied?.data) ? proxied.data : [];
  if (items.length) return mergeSuggestions(items, local);

  if (GOOGLE_KEY) {
    const nearPoint = near || (district ? RW_DISTRICTS.find((d) => d.name.toLowerCase() === String(district).toLowerCase()) : null);
    const text = q ? `${q}, ${district}, ${province}, Rwanda` : `${district} ${province} Rwanda`;
    const results = await searchPlaces(text, { near: nearPoint });
    const remote = (results || []).filter((r) => !String(r.id || "").startsWith("rw-")).slice(0, 12);
    return mergeSuggestions(remote, local);
  }

  return local;
};

export const placeDetails = async (placeId) => {
  if (!placeId) return null;
  if (String(placeId).startsWith("rw-")) {
    const local = RW_DISTRICTS.find((d) => `rw-${d.name.toLowerCase()}` === placeId);
    if (!local) return null;
    return { address: `${local.name} District, ${local.province}, Rwanda`, latitude: local.latitude, longitude: local.longitude, province: local.province, district: local.name };
  }

  const proxied = await fetchJson(`${API_BASE}/maps/place-details?placeId=${encodeURIComponent(placeId)}`);
  if (proxied?.data?.latitude) return proxied.data;

  if (!GOOGLE_KEY) return null;
  const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(placeId)}&fields=geometry,formatted_address,name,address_component&key=${GOOGLE_KEY}`;
  const json = await fetchJson(url);
  const r = json?.result;
  const loc = r?.geometry?.location;
  if (!loc) return null;
  const comps = r.address_components || [];
  const find = (type) => comps.find((c) => (c.types || []).includes(type))?.long_name || "";
  return {
    address: r.formatted_address || r.name,
    latitude: loc.lat,
    longitude: loc.lng,
    district: find("administrative_area_level_2") || find("administrative_area_level_3") || "",
    province: find("administrative_area_level_1") || "",
    village: find("sublocality") || find("sublocality_level_1") || find("neighborhood") || find("locality") || "",
  };
};

const nearestDistrict = (latitude, longitude) => {
  let best = null;
  let bestD = Infinity;
  for (const d of RW_DISTRICTS) {
    const dist = haversineKm({ latitude, longitude }, d);
    if (dist < bestD) { bestD = dist; best = d; }
  }
  return best;
};

export const reverseGeocode = async (latitude, longitude) => {
  if (typeof latitude !== "number" || typeof longitude !== "number") return null;
  const proxied = await fetchJson(`${API_BASE}/maps/reverse?lat=${encodeURIComponent(latitude)}&lng=${encodeURIComponent(longitude)}`);
  // The server answers "Near <district>" when it has no Google key: the phone can do better.
  if (proxied?.data?.address && !/^Near /.test(proxied.data.address)) return proxied.data;
  const fromPhone = await deviceReverse(latitude, longitude);
  if (fromPhone?.address) return fromPhone;
  if (proxied?.data?.address) return proxied.data;
  if (!GOOGLE_KEY) {
    const d = nearestDistrict(latitude, longitude);
    return {
      address: d ? `Near ${d.name}, ${d.province}, Rwanda` : "Current location",
      latitude,
      longitude,
      district: d?.name || "",
      province: d?.province || "",
    };
  }
  const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${latitude},${longitude}&language=en&key=${GOOGLE_KEY}`;
  const json = await fetchJson(url);
  const r = json?.results?.[0];
  if (!r) {
    const d = nearestDistrict(latitude, longitude);
    return { address: d ? `Near ${d.name}, ${d.province}, Rwanda` : "Current location", latitude, longitude, district: d?.name || "", province: d?.province || "" };
  }
  const comps = r.address_components || [];
  const find = (type) => comps.find((c) => (c.types || []).includes(type))?.long_name || "";
  return {
    address: r.formatted_address,
    latitude,
    longitude,
    district: find("administrative_area_level_2") || find("administrative_area_level_3") || "",
    province: find("administrative_area_level_1") || "",
    village: find("sublocality") || find("sublocality_level_1") || find("neighborhood") || find("locality") || "",
  };
};

// Google's encoded polyline -> [{ latitude, longitude }], for drawing the road on a map.
export const decodePolyline = (encoded) => {
  const points = [];
  let index = 0; let lat = 0; let lng = 0;
  const str = String(encoded || "");
  while (index < str.length) {
    let shift = 0; let result = 0; let b;
    do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20 && index < str.length);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    shift = 0; result = 0;
    do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20 && index < str.length);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return points;
};

export const getDrivingRoute = async (origin, destination) => {
  if (!origin?.latitude || !destination?.latitude) return null;

  const proxied = await fetchJson(`${API_BASE}/maps/route?originLat=${encodeURIComponent(origin.latitude)}&originLng=${encodeURIComponent(origin.longitude)}&destLat=${encodeURIComponent(destination.latitude)}&destLng=${encodeURIComponent(destination.longitude)}`);
  if (proxied?.data?.distanceKm) return proxied.data;

  if (GOOGLE_KEY) {
    const o = `${origin.latitude},${origin.longitude}`;
    const d = `${destination.latitude},${destination.longitude}`;
    const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${encodeURIComponent(o)}&destination=${encodeURIComponent(d)}&mode=driving&region=rw&key=${GOOGLE_KEY}`;
    const json = await fetchJson(url);
    const leg = json?.routes?.[0]?.legs?.[0];
    if (leg) {
      return {
        distanceKm: Math.max(0.1, Math.round((leg.distance.value / 1000) * 10) / 10),
        durationMin: Math.max(1, Math.round(leg.duration.value / 60)),
        polyline: json.routes?.[0]?.overview_polyline?.points || "",
        source: "google",
      };
    }
  }

  const km = haversineKm(origin, destination);
  const distanceKm = Math.max(1, Math.round(km * 1.25 * 10) / 10);
  const durationMin = Math.max(10, Math.round((distanceKm / 40) * 60));
  return { distanceKm, durationMin, source: "estimate" };
};
