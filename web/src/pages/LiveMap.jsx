// Live map: every driver wherever they are, updated live. Positions arrive from the server the
// moment a driver's phone sends them (socket "driver:location"), with a 5-second refresh as a
// fallback. Click a driver to follow the car; "All cars" frames every driver again.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import { useNavigate } from "react-router-dom";
import { getLiveDrivers, getRides } from "../api";
import { Badge, Loading, Empty, Pager, usePaged, Input } from "../components/ui";
import Icon from "../components/Icon";
import { useChat } from "../chat/ChatContext";

const KIGALI = [-1.9441, 30.0619];
const ACTIVE = ["assigned", "accepted", "arrived", "picked_up", "in_progress"];
const posOf = (d) => (Array.isArray(d.lastLocation?.coordinates) && d.lastLocation.coordinates.length === 2 ? [d.lastLocation.coordinates[1], d.lastLocation.coordinates[0]] : null);
const ago = (t) => {
  if (!t) return "never";
  const s = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(t).toLocaleDateString();
};

// Car marker: green online, amber on a trip, grey offline; turned to the heading when known.
const carIcon = (state, heading, selected) => {
  const color = state === "trip" ? "#F5A800" : state === "online" ? "#0aac23" : "#8A969C";
  const rot = Number.isFinite(heading) ? heading : 0;
  return L.divIcon({
    className: "",
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -16],
    html: `<div style="width:34px;height:34px;border-radius:50%;background:${color};border:${selected ? 3 : 2}px solid ${selected ? "#003D50" : "#fff"};box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;transform:rotate(${rot}deg)">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff"><path d="M12 2 5 20l7-3 7 3z"/></svg></div>`,
  });
};

// Keeps the map on the followed car, or frames every car when asked.
function MapControl({ follow, fitKey, points, expanded }) {
  const map = useMap();
  // The map box changes size when expanded or shrunk: redraw the tiles for the new size.
  useEffect(() => { const t = setTimeout(() => map.invalidateSize(), 60); return () => clearTimeout(t); }, [expanded, map]);
  useEffect(() => { if (follow) map.flyTo(follow, Math.max(map.getZoom(), 15), { duration: 0.6 }); }, [follow?.[0], follow?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!points.length) return;
    if (points.length === 1) map.setView(points[0], 14);
    else map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 15 });
  }, [fitKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export default function LiveMap() {
  const navigate = useNavigate();
  const chat = useChat();
  const [drivers, setDrivers] = useState([]);
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [followId, setFollowId] = useState("");
  const [fitKey, setFitKey] = useState(0);
  const [, setTick] = useState(0);
  const [expanded, setExpanded] = useState(false); // map fills the whole screen
  useEffect(() => {
    if (!expanded) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setExpanded(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);
  const fitted = useRef(false);

  const load = useCallback(async () => {
    try {
      const [d, r] = await Promise.all([getLiveDrivers(), getRides()]);
      setDrivers(d.data || []);
      setRides(r.data || []);
    } catch { /* keep the last positions */ }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 15000); return () => clearInterval(t); }, []); // "x s ago" labels

  // Live pushes from the server: move the car at once.
  useEffect(() => {
    if (!chat?.on) return undefined;
    const offLoc = chat.on("driver:location", (p) => setDrivers((list) => {
      if (!p?.driverId) return list;
      const known = list.some((d) => String(d._id) === p.driverId);
      return known ? list.map((d) => (String(d._id) === p.driverId ? { ...d, lastLocation: p.lastLocation } : d)) : [...list, { _id: p.driverId, name: p.name, lastLocation: p.lastLocation, isOnline: true }];
    }));
    const offStatus = chat.on("driver:status", (p) => setDrivers((list) => list.map((d) => (String(d._id) === p?.driverId ? { ...d, isOnline: !!p.isOnline } : d))));
    return () => { offLoc?.(); offStatus?.(); };
  }, [chat]);

  const activeRides = rides.filter((r) => ACTIVE.includes(r.status));
  const onTrip = useMemo(() => new Set(activeRides.map((r) => String(r.driver?._id || r.driver || ""))), [activeRides]);
  const stateOf = (d) => (onTrip.has(String(d._id)) ? "trip" : d.isOnline ? "online" : "offline");
  const counts = { all: drivers.length, online: drivers.filter((d) => d.isOnline).length, trip: drivers.filter((d) => onTrip.has(String(d._id))).length, offline: drivers.filter((d) => !d.isOnline).length };
  const list = drivers
    .filter((d) => filter === "all" || (filter === "trip" ? onTrip.has(String(d._id)) : filter === "online" ? d.isOnline : !d.isOnline))
    .filter((d) => !q || [d.name, d.plateNumber, d.vehicleModel].some((v) => String(v || "").toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => Number(!!b.isOnline) - Number(!!a.isOnline) || String(a.name).localeCompare(String(b.name)));
  const pagedDrivers = usePaged(list, { size: 10, resetKey: `${filter}${q}` });
  const pagedTrips = usePaged(activeRides, { size: 5 });
  const located = drivers.filter(posOf);
  const followed = drivers.find((d) => String(d._id) === followId);
  const followPos = followed ? posOf(followed) : null;

  useEffect(() => { if (!fitted.current && located.length) { fitted.current = true; setFitKey((k) => k + 1); } }, [located.length]);

  if (loading && !drivers.length) return <Loading />;

  return (
    <div className="grid h-[calc(100vh-110px)] min-h-[560px] grid-cols-1 gap-3 lg:grid-cols-[1fr_340px]">
      <div className={expanded ? "fixed inset-0 z-[1000] bg-white" : "relative overflow-hidden rounded bg-white shadow-sm"}>
        <MapContainer center={KIGALI} zoom={12} style={{ height: "100%", width: "100%" }}>
          <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <MapControl follow={followPos} fitKey={fitKey} points={located.map(posOf)} expanded={expanded} />
          {located.map((d) => (
            <Marker key={String(d._id)} position={posOf(d)} icon={carIcon(stateOf(d), d.lastLocation?.heading, String(d._id) === followId)} eventHandlers={{ click: () => setFollowId(String(d._id)) }}>
              <Popup>
                <div className="min-w-[160px] p-1">
                  <p className="text-sm font-bold">{d.name}</p>
                  <p className="text-xs text-slate-500">{[d.plateNumber, d.vehicleModel].filter(Boolean).join(" · ")}</p>
                  {d.categories?.length ? <p className="text-[11px] font-semibold text-[#00566C]">{d.categories.join(" · ")}</p> : null}
                  <p className="mt-1 text-xs">{stateOf(d) === "trip" ? "On a trip" : d.isOnline ? "Online" : "Offline"} · seen {ago(d.lastLocation?.updatedAt)}</p>
                </div>
              </Popup>
            </Marker>
          ))}
          {activeRides.map((r) => {
            const p = r.pickup?.coordinates, d = r.dropoff?.coordinates;
            return p && d ? <Polyline key={String(r._id)} positions={[[p[1], p[0]], [d[1], d[0]]]} pathOptions={{ color: "#00566C", dashArray: "6 8", weight: 2 }} /> : null;
          })}
        </MapContainer>
        <div className="pointer-events-none absolute left-3 top-3 z-[500] flex flex-wrap gap-2">
          <span className="pointer-events-auto flex items-center gap-1.5 rounded bg-white px-2.5 py-1 text-xs font-bold text-slate-800 shadow"><span className="h-2 w-2 animate-pulse rounded-full bg-[#0aac23]" />LIVE · {counts.online} online · {counts.trip} on a trip</span>
          {followed ? <span className="pointer-events-auto flex items-center gap-1.5 rounded bg-[#003D50] px-2.5 py-1 text-xs font-bold text-white shadow">Following {followed.name}<button type="button" onClick={() => setFollowId("")} className="ml-1 text-white/80 hover:text-white" aria-label="Stop following">✕</button></span> : null}
        </div>
        <button type="button" onClick={() => setExpanded((v) => !v)} title={expanded ? "Make the map small again (Esc)" : "Expand the map to fill the screen"}
          className="absolute right-3 top-3 z-[500] flex items-center gap-1.5 rounded bg-[#00566C] px-3 py-2 text-xs font-bold text-white shadow hover:bg-[#003D50]">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {expanded ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
          </svg>
          {expanded ? "Shrink" : "Expand"}
        </button>
        <button type="button" onClick={() => { setFollowId(""); setFitKey((k) => k + 1); }} className="absolute bottom-4 right-3 z-[500] flex items-center gap-1.5 rounded bg-white px-3 py-2 text-xs font-bold text-[#00566C] shadow hover:bg-[#E0F0F4]">
          <Icon name="map" size={15} /> All cars
        </button>
        <div className="absolute bottom-4 left-3 z-[500] flex gap-3 rounded bg-white/95 px-3 py-1.5 text-[11px] text-slate-700 shadow">
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#0aac23]" />Online</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#F5A800]" />On a trip</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#8A969C]" />Offline</span>
        </div>
      </div>

      <div className="flex min-h-0 flex-col gap-3">
        <div className="flex min-h-0 flex-1 flex-col rounded bg-white p-3 shadow-sm">
          <div className="mb-2 flex flex-wrap gap-1">
            {[["all", "All"], ["online", "Online"], ["trip", "On a trip"], ["offline", "Offline"]].map(([k, label]) => (
              <button key={k} type="button" onClick={() => setFilter(k)} className={`rounded px-2.5 py-1 text-xs font-bold ${filter === k ? "bg-[#00566C] text-white" : "border border-[#00566C] text-[#00566C] hover:bg-[#E0F0F4]"}`}>{label} ({counts[k]})</button>
            ))}
          </div>
          <Input icon="search" placeholder="Driver, plate or model" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="mt-2 min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
            {pagedDrivers.rows.map((d) => {
              const st = stateOf(d);
              const here = posOf(d);
              return (
                <li key={String(d._id)}>
                  <button type="button" disabled={!here} onClick={() => setFollowId(String(d._id))} className={`flex w-full items-center gap-2.5 px-1 py-2 text-left ${String(d._id) === followId ? "bg-[#E0F0F4]" : "hover:bg-[#F5F6F7]"} ${here ? "" : "cursor-default opacity-70"}`}>
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${st === "trip" ? "bg-[#F5A800]" : st === "online" ? "bg-[#0aac23]" : "bg-[#8A969C]"}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">{d.name}</span>
                      <span className="block truncate text-xs text-slate-500">{[d.plateNumber, d.vehicleModel].filter(Boolean).join(" · ") || "No vehicle"}</span>
                    </span>
                    <span className="shrink-0 text-right text-[11px] text-slate-500">{here ? ago(d.lastLocation?.updatedAt) : "No location"}</span>
                  </button>
                </li>
              );
            })}
            {!list.length ? <li className="py-4"><Empty>No drivers match.</Empty></li> : null}
          </ul>
          <Pager paged={pagedDrivers} label="drivers" />
        </div>
        <div className="rounded bg-white p-3 shadow-sm">
          <h2 className="mb-2 text-sm font-extrabold">Active trips ({activeRides.length})</h2>
          {activeRides.length === 0 ? <p className="text-xs text-slate-500">No active trips.</p> : (
            <ul className="divide-y divide-slate-100">
              {pagedTrips.rows.map((r) => (
                <li key={String(r._id)} className="flex items-center gap-2 py-1.5">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => r.driver && setFollowId(String(r.driver._id || r.driver))}>
                    <p className="truncate text-xs font-semibold">{r.passenger?.name || "Passenger"} · {r.driver?.name || "No driver"}</p>
                    <p className="truncate text-[11px] text-slate-500">{r.pickup?.address} → {r.dropoff?.address}</p>
                  </button>
                  <Badge tone="amber">{String(r.status).replace(/_/g, " ")}</Badge>
                  <button type="button" title="Open in Trips" onClick={() => navigate("/bookings")} className="text-[#00566C]"><Icon name="chevronRight" size={16} /></button>
                </li>
              ))}
            </ul>
          )}
          <Pager paged={pagedTrips} label="trips" />
        </div>
      </div>
    </div>
  );
}
