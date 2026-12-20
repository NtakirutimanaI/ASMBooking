import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getRides, getDrivers, assignRide, cancelRideAdmin } from "../api";
import { Card, Badge, Button, Input, Select, Empty, Loading } from "../components/ui";

export default function Bookings() {
  const [rides, setRides] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [reassignId, setReassignId] = useState("");
  const [reassignTime, setReassignTime] = useState("");
  const [cancelId, setCancelId] = useState("");

  const load = useCallback(async () => {
    try {
      const [r, d] = await Promise.all([getRides(), getDrivers()]);
      setRides(r.data || []);
      setDrivers(d.data || []);
    } catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return rides;
    return rides.filter((r) => [r._id, r.passenger?.name, r.driver?.name, r.pickup?.address, r.dropoff?.address].filter(Boolean).some((v) => String(v).toLowerCase().includes(term)));
  }, [rides, q]);

  const reassign = async (ride) => {
    if (!reassignId || !reassignTime) { alert("Select a driver and pickup time."); return; }
    try { await assignRide(ride._id, reassignId, reassignTime); await load(); alert("Driver reassigned."); setReassignId(""); setReassignTime(""); }
    catch (e) { alert(e.message); }
  };
  const cancel = async (ride) => {
    if (!confirm("Cancel this booking?")) return;
    try { await cancelRideAdmin(ride._id, { reason: "Cancelled by admin" }); await load(); alert("Booking cancelled."); }
    catch (e) { alert(e.message); }
  };

  if (loading && !rides.length) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold text-slate-900">Booking & Trip Management</h1><p className="text-sm text-slate-500">{rides.length} bookings</p></div>
        <Input placeholder="Search reference, passenger, driver, location" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Ref</th><th className="py-2">Passenger</th><th className="py-2">Driver</th><th className="py-2">Route</th><th className="py-2">Fare</th><th className="py-2">Payment</th><th className="py-2">Status</th><th className="py-2">Actions</th></tr></thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={String(r._id)} className="border-b border-slate-100">
                    <td className="py-2 font-mono text-xs">{String(r._id).slice(-8)}</td>
                    <td className="py-2">{r.passenger?.name || "-"}</td>
                    <td className="py-2">{r.driver?.name || "Unassigned"}</td>
                    <td className="py-2 text-xs text-slate-600">{r.pickup?.address} → {r.dropoff?.address}</td>
                    <td className="py-2">{r.fare != null ? Number(r.fare).toLocaleString() : 0} RWF</td>
                    <td className="py-2">{r.paymentMethod || "cash"} · {r.paymentStatus || "pending"}</td>
                    <td className="py-2"><Badge tone={r.status === "completed" ? "green" : r.status === "cancelled" ? "red" : "amber"}>{String(r.status).replace(/_/g, " ")}</Badge></td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-1">
                        <Button variant="secondary" className="px-2 py-1" onClick={() => setSelected(r)}>View</Button>
                        {r.status !== "completed" && r.status !== "cancelled" ? <Button variant="danger" className="px-2 py-1" onClick={() => cancel(r)}>Cancel</Button> : null}
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 ? <tr><td colSpan={8} className="py-6"><Empty>No bookings found.</Empty></td></tr> : null}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 text-base font-extrabold">Reassign driver</h2>
            <Select value={reassignId} onChange={(e) => setReassignId(e.target.value)}><option value="">Select driver</option>{drivers.filter((d) => d.role === "driver").map((d) => <option key={String(d._id)} value={String(d._id)}>{d.name}</option>)}</Select>
            <Input label="Pickup time" type="datetime-local" value={reassignTime} onChange={(e) => setReassignTime(e.target.value)} className="mt-2" />
            <Button className="mt-2 w-full" onClick={() => selected && reassign(selected)}>Reassign selected</Button>
          </Card>
          <Card>
            <h2 className="mb-3 text-base font-extrabold">Booking details</h2>
            {selected ? (
              <div className="space-y-2 text-sm">
                <p><span className="text-slate-500">Passenger:</span> {selected.passenger?.name || "-"}</p>
                <p><span className="text-slate-500">Driver:</span> {selected.driver?.name || "Unassigned"}</p>
                <p><span className="text-slate-500">Pickup:</span> {selected.pickup?.address}</p>
                <p><span className="text-slate-500">Destination:</span> {selected.dropoff?.address}</p>
                <p><span className="text-slate-500">Fare:</span> {selected.fare != null ? Number(selected.fare).toLocaleString() : 0} RWF</p>
                <p><span className="text-slate-500">Payment:</span> {selected.paymentMethod} · {selected.paymentStatus}</p>
                <p><span className="text-slate-500">Status:</span> {String(selected.status).replace(/_/g, " ")}</p>
                <div className="flex gap-2 pt-1">
                  <Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>
                  {selected.status !== "completed" && selected.status !== "cancelled" ? <Button variant="danger" onClick={() => cancel(selected)}>Cancel</Button> : null}
                </div>
              </div>
            ) : <Empty>Select a booking.</Empty>}
          </Card>
        </div>
      </div>
    </div>
  );
}
