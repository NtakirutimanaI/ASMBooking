import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { getRides, getDrivers, assignRide, cancelRideAdmin, getVehicleCategories, getRideCharges, removeRideParking } from "../api";
import { Card, Badge, Button, Input, Select, Empty, Loading, Pager, usePaged } from "../components/ui";
import Icon from "../components/Icon";

// The date and time the passenger asked for: a later booking ("YYYY-MM-DD HH:MM") or "now"
// (the time of booking, with the day it was booked). Assignments always use it.
const requestedText = (r) => {
  const v = String(r?.requestedTime || "").trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(v)) return v;
  const d = r?.createdAt ? new Date(r.createdAt) : null;
  const p2 = (n) => String(n).padStart(2, "0");
  const day = d && !Number.isNaN(d.getTime()) ? `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ` : "";
  return v ? `${day}${v} · as soon as possible` : "As soon as possible";
};

export default function Bookings() {
  const navigate = useNavigate();
  const [rides, setRides] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [reassignId, setReassignId] = useState("");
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

  // The pickup time is always the one the passenger requested; the server uses it.
  const reassign = async (ride) => {
    if (!reassignId) { alert("Select a driver."); return; }
    try { await assignRide(ride._id, reassignId); await load(); alert("Driver reassigned."); setReassignId(""); }
    catch (e) { alert(e.message); }
  };
  const cancel = async (ride) => {
    if (!confirm("Cancel this booking?")) return;
    try { await cancelRideAdmin(ride._id, { reason: "Cancelled by admin" }); await load(); alert("Booking cancelled."); }
    catch (e) { alert(e.message); }
  };

  const pagedRides = usePaged(filtered, { resetKey: `${q}|${category}` });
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

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px] 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="min-w-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-2 font-semibold">Booking</th>
                  <th className="py-2 pr-2 font-semibold">Passenger / Driver</th>
                  <th className="py-2 pr-2 font-semibold">Trip</th>
                  <th className="py-2 pr-2 text-right font-semibold">Fare</th>
                  <th className="py-2 pr-2 font-semibold">Status</th>
                  <th className="py-2 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedRides.rows.map((r) => {
                  const isSelected = selected && String(selected._id) === String(r._id);
                  const open = !["completed", "cancelled"].includes(r.status);
                  return (
                    <tr key={String(r._id)} onClick={() => setSelected(r)} className={`cursor-pointer border-b border-slate-100 align-top transition-colors ${isSelected ? "bg-[#00566C]/5" : "hover:bg-slate-50"}`}>
                      <td className="py-2 pr-2">
                        <p className="whitespace-nowrap font-mono text-xs font-semibold text-slate-700">#{String(r._id).slice(-8)}</p>
                        {r.createdAt ? <p className="whitespace-nowrap text-[11px] text-slate-400">{new Date(r.createdAt).toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false })}</p> : null}
                        <p className="whitespace-nowrap text-[11px] font-semibold text-amber-700" title="Pickup time requested by the passenger">Pickup: {requestedText(r).replace(" · as soon as possible", " (now)")}</p>
                      </td>
                      <td className="py-2 pr-2">
                        <p className="max-w-[145px] truncate font-semibold text-slate-800" title={r.passenger?.name || ""}>{r.passenger?.name || "-"}</p>
                        <p className={`max-w-[145px] truncate text-xs ${r.driver?.name ? "text-slate-500" : "italic text-slate-400"}`} title={r.driver?.name || ""}>
                          {r.driver?.name ? <>Driver: {r.driver.name}{r.assignedPlateNumber ? ` · ${r.assignedPlateNumber}` : ""}</> : "Unassigned"}
                        </p>
                      </td>
                      <td className="py-2 pr-2">
                        {categoryName(r) ? <p className="mb-0.5 whitespace-nowrap text-[11px] font-semibold text-[#00566C]">{categoryName(r)}{r.passengers > 1 ? ` · ${r.passengers} pax` : ""}</p> : null}
                        <p className="flex max-w-[170px] items-center gap-1.5 text-xs text-slate-700" title={r.pickup?.address || ""}><span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" /><span className="truncate">{r.pickup?.address || "—"}</span></p>
                        <p className="flex max-w-[170px] items-center gap-1.5 text-xs text-slate-500" title={r.dropoff?.address || ""}><span className="h-2 w-2 shrink-0 rounded-sm bg-red-500" /><span className="truncate">{r.dropoff?.address || "—"}</span></p>
                      </td>
                      <td className="py-2 pr-2 text-right">
                        <p className="whitespace-nowrap font-semibold text-slate-900">{r.fare != null ? Number(r.fare).toLocaleString() : 0} RWF</p>
                        <p className="mt-0.5 whitespace-nowrap text-[11px] capitalize text-slate-500">{String(r.paymentMethod || "cash").replace(/_/g, " ")}</p>
                        <Badge tone={r.paymentStatus === "paid" ? "green" : r.paymentStatus === "failed" ? "red" : "amber"}>{r.paymentStatus || "pending"}</Badge>
                      </td>
                      <td className="py-2 pr-2"><Badge tone={r.status === "completed" ? "green" : r.status === "cancelled" ? "red" : "amber"} dot>{String(r.status).replace(/_/g, " ")}</Badge></td>
                      <td className="py-2">
                        {/* Small icon buttons side by side (names show on hover) keep each row short. */}
                        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                          <RowAction icon="eye" label="View details" onClick={() => setSelected(r)} />
                          <RowAction icon="chat" label="Open the ride chat (passenger and driver)" onClick={() => navigate(`/messages?ride=${encodeURIComponent(r._id)}`)} />
                          {r.status === "completed" ? <RowAction icon="receipt" label="Generate a bill for this trip" onClick={() => navigate(`/billing?tab=bills&ride=${encodeURIComponent(r._id)}`)} /> : null}
                          {open ? <RowAction icon="xCircle" label="Cancel this booking" danger onClick={() => cancel(r)} /> : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 ? <tr><td colSpan={6} className="py-6"><Empty>No bookings found.</Empty></td></tr> : null}
              </tbody>
            </table>
          </div>
          <Pager paged={pagedRides} label="bookings" />
        </Card>

        <div className="space-y-4">
          <Card>
            <h2 className="mb-2 text-base font-extrabold">Reassign driver</h2>
            <Select value={reassignId} onChange={(e) => setReassignId(e.target.value)}><option value="">Select driver</option>{drivers.filter((d) => d.role === "driver").map((d) => <option key={String(d._id)} value={String(d._id)}>{d.name}</option>)}</Select>
            <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm" data-testid="reassign-time">
              <p className="text-xs font-semibold text-slate-500">Pickup time (requested by the passenger)</p>
              <p className="font-bold text-slate-800">{selected ? requestedText(selected) : "Select a booking"}</p>
            </div>
            <Button icon="swap" className="mt-2 w-full" onClick={() => selected && reassign(selected)}>Reassign selected</Button>
          </Card>
          <Card>
            <h2 className="mb-2 text-base font-extrabold">Booking details</h2>
            {selected ? (
              <div className="space-y-1 text-sm">
                <p><span className="text-slate-500">Requested pickup:</span> <b>{requestedText(selected)}</b></p>
                <p><span className="text-slate-500">Passenger:</span> {selected.passenger?.name || "-"}</p>
                <p><span className="text-slate-500">Driver:</span> {selected.driver?.name || "Unassigned"}{selected.assignedPlateNumber ? ` · ${selected.assignedPlateNumber}` : ""}</p>
                <p><span className="text-slate-500">Vehicle category:</span> {categoryName(selected) || "Not recorded"}{selected.passengers ? ` · ${selected.passengers} passenger${selected.passengers === 1 ? "" : "s"}` : ""}</p>
                {selected.returnTrip ? <p className="text-xs font-semibold text-amber-700">Return trip: there and back, charged twice.</p> : null}
                {selected.rentalUntil ? <p className="text-xs text-slate-600">Rental: {selected.requestedTime} → {selected.rentalUntil}{selected.rentalDays ? ` (${selected.rentalDays} day${selected.rentalDays === 1 ? "" : "s"})` : ""}</p> : null}
                {Number(selected.categorySnapshot?.fixedFare) > 0 ? <p className="text-xs text-slate-500">Fixed price at booking: {Number(selected.categorySnapshot.fixedFare).toLocaleString()} {selected.categorySnapshot.currency || "RWF"}{selected.categorySnapshot.service === "rent" ? " per day" : ""}</p> : selected.categorySnapshot?.pricePerKm != null ? <p className="text-xs text-slate-500">Priced at booking: {Number(selected.categorySnapshot.baseFare || 0).toLocaleString()} base + {Number(selected.categorySnapshot.pricePerKm).toLocaleString()}/km{selected.categorySnapshot.pricePerMinute ? ` + ${Number(selected.categorySnapshot.pricePerMinute).toLocaleString()}/min` : ""}{selected.categorySnapshot.minimumFare ? `, minimum ${Number(selected.categorySnapshot.minimumFare).toLocaleString()}` : ""} {selected.categorySnapshot.currency || "RWF"}</p> : null}
                <p><span className="text-slate-500">Pickup:</span> {selected.pickup?.address}</p>
                <p><span className="text-slate-500">Destination:</span> {selected.dropoff?.address}</p>
                <p><span className="text-slate-500">Fare:</span> {selected.fare != null ? Number(selected.fare).toLocaleString() : 0} RWF</p>
                <ExtraCharges ride={selected} onChanged={load} />
                <p><span className="text-slate-500">Payment:</span> {selected.paymentMethod} · {selected.paymentStatus}{selected.prepaid && selected.paymentStatus !== "paid" ? ` · ${Number(selected.prepaid.amount || 0).toLocaleString()} RWF paid before the extra charges` : ""}</p>
                <p><span className="text-slate-500">Status:</span> {String(selected.status).replace(/_/g, " ")}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <Button icon="x" variant="secondary" size="sm" onClick={() => setSelected(null)}>Close</Button>
                  <Button icon="chat" variant="secondary" size="sm" onClick={() => navigate(`/messages?ride=${encodeURIComponent(selected._id)}`)}>Ride chat</Button>
                  {selected.status === "completed" ? <Button icon="receipt" size="sm" onClick={() => navigate(`/billing?tab=bills&ride=${encodeURIComponent(selected._id)}`)}>Generate bill</Button> : null}
                  {selected.status !== "completed" && selected.status !== "cancelled" ? <Button icon="xCircle" variant="danger" size="sm" onClick={() => cancel(selected)}>Cancel</Button> : null}
                </div>
              </div>
            ) : <p className="flex items-center gap-2 text-sm text-slate-500"><Icon name="arrowRight" size={16} className="rotate-180 text-[#00566C]" />Select a booking in the list to see its details.</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}

// A small square icon button for a table row; its name shows on hover and is read by screen readers.
function RowAction({ icon, label, onClick, danger = false }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label}
      className={`flex h-8 w-8 items-center justify-center rounded border transition-colors ${danger ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100" : "border-[#C9DCE2] bg-white text-[#00566C] hover:bg-[#E0F0F4]"}`}>
      <Icon name={icon} size={16} />
    </button>
  );
}

// Waiting time and parking fees on one trip, with receipts. A parking fee can be removed
// (with a reason sent to the passenger and driver) while the trip is unpaid.
function ExtraCharges({ ride, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const id = String(ride._id);
  const has = ride.extraCharges || ride.liveCharges || (ride.parkingFees || []).length || (ride.waitStops || []).length;
  useEffect(() => {
    setData(null); setError("");
    if (!has) return;
    getRideCharges(id).then((r) => setData(r.data)).catch((e) => setError(e.message));
  }, [id, has, ride.status, (ride.parkingFees || []).length]);
  if (!has) return null;
  if (error) return <p className="text-xs text-red-700">{error}</p>;
  if (!data) return <p className="text-xs text-slate-500">Loading extra charges…</p>;
  const c = data.charges || {};
  const rwf = (n) => `${Math.round(Number(n) || 0).toLocaleString()} RWF`;
  const remove = async (e) => {
    const reason = window.prompt(`Remove the parking fee of ${rwf(e.amount)}? Give a reason (sent to the passenger and the driver):`);
    if (!reason) return;
    setBusy(e._id); setError("");
    try { const r = await removeRideParking(id, e._id, reason); setData(r.data); onChanged?.(); }
    catch (err) { setError(err.message); } finally { setBusy(""); }
  };
  const canRemove = !["paid", "processing"].includes(ride.paymentStatus) && ride.status !== "cancelled";
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
      <p className="mb-1 font-bold text-slate-700">Waiting & parking {ride.status === "completed" ? "" : "(so far)"}</p>
      {data.baseFare != null ? <p className="flex justify-between"><span className="text-slate-500">Trip fare</span><span>{rwf(data.baseFare)}</span></p> : null}
      {c.pickupWaiting?.enabled ? <p className="flex justify-between"><span className="text-slate-500">Waiting at pickup · {c.pickupWaiting.minutes} min ({c.pickupWaiting.chargedMinutes} charged)</span><span>{rwf(c.pickupWaiting.fee)}</span></p> : null}
      {c.stopWaiting?.enabled ? <p className="flex justify-between"><span className="text-slate-500">Waiting at stops · {c.stopWaiting.stops} stop(s), {c.stopWaiting.minutes} min</span><span>{rwf(c.stopWaiting.fee)}</span></p> : null}
      {c.parking?.enabled || data.parkingFees.length ? <p className="flex justify-between"><span className="text-slate-500">Parking (no commission)</span><span>{rwf(c.parking?.fee)}</span></p> : null}
      {data.parkingFees.map((e) => (
        <div key={e._id} className={`ml-2 flex items-center justify-between gap-2 ${e.status === "removed" ? "text-slate-400 line-through" : ""}`}>
          <span className="truncate">{rwf(e.amount)}{e.note ? ` · ${e.note}` : ""}{e.status === "removed" && e.removedReason ? ` (${e.removedReason})` : ""}</span>
          <span className="flex shrink-0 gap-2">
            {e.receiptUrl ? <a href={e.receiptUrl} target="_blank" rel="noreferrer" className="font-semibold text-[#00566C] underline">Receipt</a> : <span className="text-slate-400">No receipt</span>}
            {e.status !== "removed" && canRemove ? <button type="button" className="font-semibold text-red-600 disabled:opacity-50" disabled={busy === e._id} onClick={() => remove(e)}>Remove</button> : null}
          </span>
        </div>
      ))}
      <p className="mt-1 flex justify-between border-t border-slate-200 pt-1 font-bold"><span>Extra charges</span><span>{rwf(c.total)}</span></p>
    </div>
  );
}
