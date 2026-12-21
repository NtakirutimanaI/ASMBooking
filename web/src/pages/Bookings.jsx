import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { getRides, getDrivers, assignRide, cancelRideAdmin, getVehicleCategories } from "../api";
import { Card, Badge, Button, Input, Select, Empty, Loading } from "../components/ui";

export default function Bookings() {
  const navigate = useNavigate();
  const [rides, setRides] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [reassignId, setReassignId] = useState("");
  const [reassignTime, setReassignTime] = useState("");
  const [cancelId, setCancelId] = useState("");
  const [params, setParams] = useSearchParams();
  const category = params.get("category") || "";
  const [categories, setCategories] = useState([]);
  const setCategory = (v) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set("category", v); else n.delete("category"); return n; }, { replace: true });
  const categoryName = (r) => r.categorySnapshot?.name || categories.find((c) => c.key === r.vehicleCategory)?.name || (r.vehicleCategory ? r.vehicleCategory : "");

  const load = useCallback(async () => {
    try {
      const [r, d, c] = await Promise.all([getRides(), getDrivers(), getVehicleCategories({ status: "all" }).catch(() => ({ data: [] }))]);
      setRides(r.data || []);
      setDrivers(d.data || []);
      setCategories(c.data || []);
    } catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const inCategory = (r) => !category || (category === "none" ? !r.vehicleCategory : r.vehicleCategory === category);
    return rides.filter(inCategory).filter((r) => !term || [r._id, r.passenger?.name, r.driver?.name, r.pickup?.address, r.dropoff?.address, r.assignedPlateNumber, r.categorySnapshot?.name].filter(Boolean).some((v) => String(v).toLowerCase().includes(term)));
  }, [rides, q, category]);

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
        <div><h1 className="text-2xl font-extrabold text-slate-900">Booking & Trip Management</h1><p className="text-sm text-slate-500">{filtered.length === rides.length ? `${rides.length} bookings` : `${filtered.length} of ${rides.length} bookings`}</p></div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <div className="sm:w-52">
            <Select aria-label="Vehicle category" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All vehicle categories</option>
              {categories.map((c) => <option key={c._id} value={c.key}>{c.name}{c.status !== "published" ? ` (${c.status})` : ""}</option>)}
              <option value="none">No category recorded</option>
            </Select>
          </div>
          <Input icon="search" placeholder="Search reference, passenger, driver, location" value={q} onChange={(e) => setQ(e.target.value)} className="sm:w-72" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Ref</th><th className="py-2">Passenger</th><th className="py-2">Driver</th><th className="py-2">Category</th><th className="py-2">Route</th><th className="py-2">Fare</th><th className="py-2">Payment</th><th className="py-2">Status</th><th className="py-2">Actions</th></tr></thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={String(r._id)} className="border-b border-slate-100">
                    <td className="py-2 font-mono text-xs">{String(r._id).slice(-8)}</td>
                    <td className="py-2">{r.passenger?.name || "-"}</td>
                    <td className="py-2">{r.driver?.name || "Unassigned"}</td>
                    <td className="py-2 text-xs">{categoryName(r) ? <span className="whitespace-nowrap">{categoryName(r)}{r.passengers > 1 ? ` · ${r.passengers} pax` : ""}</span> : <span className="text-slate-400">—</span>}</td>
                    <td className="py-2 text-xs text-slate-600">{r.pickup?.address} → {r.dropoff?.address}</td>
                    <td className="py-2">{r.fare != null ? Number(r.fare).toLocaleString() : 0} RWF</td>
                    <td className="py-2 text-xs">{r.paymentMethod || "cash"} · {r.paymentStatus || "pending"}</td>
                    <td className="py-2"><Badge tone={r.status === "completed" ? "green" : r.status === "cancelled" ? "red" : "amber"}>{String(r.status).replace(/_/g, " ")}</Badge></td>
                    <td className="py-2">
                      <div className="flex flex-nowrap gap-1">
                        <Button icon="eye" variant="secondary" size="sm" onClick={() => setSelected(r)}>View</Button>
                        {r.status === "completed" ? <Button icon="receipt" variant="secondary" size="sm" title="Generate a bill for this trip" onClick={() => navigate(`/billing?tab=bills&ride=${encodeURIComponent(r._id)}`)}>Bill</Button> : null}
                        {r.status !== "completed" && r.status !== "cancelled" ? <Button icon="xCircle" variant="danger" size="sm" onClick={() => cancel(r)}>Cancel</Button> : null}
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 ? <tr><td colSpan={9} className="py-6"><Empty>No bookings found.</Empty></td></tr> : null}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 text-base font-extrabold">Reassign driver</h2>
            <Select value={reassignId} onChange={(e) => setReassignId(e.target.value)}><option value="">Select driver</option>{drivers.filter((d) => d.role === "driver").map((d) => <option key={String(d._id)} value={String(d._id)}>{d.name}</option>)}</Select>
            <Input label="Pickup time" type="datetime-local" value={reassignTime} onChange={(e) => setReassignTime(e.target.value)} className="mt-2" />
            <Button icon="swap" className="mt-2 w-full" onClick={() => selected && reassign(selected)}>Reassign selected</Button>
          </Card>
          <Card>
            <h2 className="mb-3 text-base font-extrabold">Booking details</h2>
            {selected ? (
              <div className="space-y-2 text-sm">
                <p><span className="text-slate-500">Passenger:</span> {selected.passenger?.name || "-"}</p>
                <p><span className="text-slate-500">Driver:</span> {selected.driver?.name || "Unassigned"}{selected.assignedPlateNumber ? ` · ${selected.assignedPlateNumber}` : ""}</p>
                <p><span className="text-slate-500">Vehicle category:</span> {categoryName(selected) || "Not recorded"}{selected.passengers ? ` · ${selected.passengers} passenger${selected.passengers === 1 ? "" : "s"}` : ""}</p>
                {selected.categorySnapshot?.pricePerKm != null ? <p className="text-xs text-slate-500">Priced at booking: {Number(selected.categorySnapshot.baseFare || 0).toLocaleString()} base + {Number(selected.categorySnapshot.pricePerKm).toLocaleString()}/km{selected.categorySnapshot.pricePerMinute ? ` + ${Number(selected.categorySnapshot.pricePerMinute).toLocaleString()}/min` : ""}{selected.categorySnapshot.minimumFare ? `, minimum ${Number(selected.categorySnapshot.minimumFare).toLocaleString()}` : ""} {selected.categorySnapshot.currency || "RWF"}</p> : null}
                <p><span className="text-slate-500">Pickup:</span> {selected.pickup?.address}</p>
                <p><span className="text-slate-500">Destination:</span> {selected.dropoff?.address}</p>
                <p><span className="text-slate-500">Fare:</span> {selected.fare != null ? Number(selected.fare).toLocaleString() : 0} RWF</p>
                <p><span className="text-slate-500">Payment:</span> {selected.paymentMethod} · {selected.paymentStatus}</p>
                <p><span className="text-slate-500">Status:</span> {String(selected.status).replace(/_/g, " ")}</p>
                <div className="flex gap-2 pt-1">
                  <Button icon="x" variant="secondary" onClick={() => setSelected(null)}>Close</Button>
                  {selected.status === "completed" ? <Button icon="receipt" onClick={() => navigate(`/billing?tab=bills&ride=${encodeURIComponent(selected._id)}`)}>Generate bill</Button> : null}
                  {selected.status !== "completed" && selected.status !== "cancelled" ? <Button icon="xCircle" variant="danger" onClick={() => cancel(selected)}>Cancel</Button> : null}
                </div>
              </div>
            ) : <Empty>Select a booking.</Empty>}
          </Card>
        </div>
      </div>
    </div>
  );
}
