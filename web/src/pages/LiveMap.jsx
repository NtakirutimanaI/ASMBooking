import React, { useCallback, useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline } from "react-leaflet";
import L from "leaflet";
import { getLiveDrivers, getRides } from "../api";
import { Card, Badge, Loading, Empty } from "../components/ui";

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({ iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png", iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png", shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png" });

const KIGALI = [-1.9441, 30.0619];

export default function LiveMap() {
  const [drivers, setDrivers] = useState([]);
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [d, r] = await Promise.all([getLiveDrivers(), getRides()]);
      setDrivers(d.data || []);
      setRides(r.data || []);
    } catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);

  const online = drivers.filter((d) => d.isOnline);
  const activeRides = rides.filter((r) => ["accepted", "arrived", "picked_up", "in_progress"].includes(r.status));

  if (loading && !drivers.length) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Live Map & Monitoring</h1>
          <p className="text-sm text-slate-500">Online drivers: {online.length} · Active trips: {activeRides.length}</p>
        </div>
        <div className="flex gap-2">
          <Badge tone="green" dot>{online.length} online</Badge>
          <Badge tone="slate" dot>{drivers.length - online.length} offline</Badge>
        </div>
      </div>

      <Card className="overflow-hidden p-0">
        <div className="h-[520px] w-full">
          <MapContainer center={KIGALI} zoom={12} style={{ height: "100%", width: "100%" }}>
            <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {drivers.filter((d) => d.lastLocation?.coordinates).map((d) => {
              const [lng, lat] = d.lastLocation.coordinates;
              return (
                <Marker key={String(d._id)} position={[lat, lng]}>
                  <Popup>
                    <div className="p-1">
                      <p className="text-sm font-bold">{d.name}</p>
                      <p className="text-xs text-slate-500">{d.plateNumber} · {d.vehicleModel}</p>
                    {d.categories?.length ? <p className="text-[11px] font-semibold text-[#00566C]">{d.categories.join(" · ")}</p> : null}
                      <Badge tone={d.isOnline ? "green" : "slate"}>{d.isOnline ? "Online" : "Offline"}</Badge>
                      <p className="mt-1 text-xs">{d.isVerified ? "Verified" : "Pending verification"}</p>
                    </div>
                  </Popup>
                </Marker>
              );
            })}
            {activeRides.map((r) => {
              const p = r.pickup?.coordinates;
              const d = r.dropoff?.coordinates;
              if (!p || !d) return null;
              return (
                <Polyline key={String(r._id)} positions={[[p[1], p[0]], [d[1], d[0]]]} pathOptions={{ color: "#00566C", dashArray: "6 8" }} />
              );
            })}
          </MapContainer>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-base font-extrabold">Active trips</h2>
          {activeRides.length === 0 ? <Empty>No active trips.</Empty> : (
            <ul className="divide-y divide-slate-100">
              {activeRides.map((r) => (
                <li key={String(r._id)} className="flex items-center justify-between py-2">
                  <div>
                    <p className="text-sm font-semibold">{r.passenger?.name || "Passenger"}</p>
                    <p className="text-xs text-slate-500">{r.pickup?.address} → {r.dropoff?.address}</p>
                  </div>
                  <Badge tone="amber">{String(r.status).replace(/_/g, " ")}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-3 text-base font-extrabold">Drivers</h2>
          {drivers.length === 0 ? <Empty>No drivers.</Empty> : (
            <ul className="divide-y divide-slate-100">
              {drivers.map((d) => (
                <li key={String(d._id)} className="flex items-center justify-between py-2">
                  <div>
                    <p className="text-sm font-semibold">{d.name}</p>
                    <p className="text-xs text-slate-500">{d.plateNumber} · {d.vehicleModel}</p>
                    {d.categories?.length ? <p className="text-[11px] font-semibold text-[#00566C]">{d.categories.join(" · ")}</p> : null}
                  </div>
                  <Badge tone={d.isOnline ? "green" : d.isVerified ? "slate" : "amber"}>
                    {d.isOnline ? "Online" : d.isVerified ? "Offline" : "Pending"}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
