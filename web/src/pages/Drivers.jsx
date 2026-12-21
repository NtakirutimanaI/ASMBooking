import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getDrivers, approveDriver, rejectDriver, updateUser, deleteUser } from "../api";
import { Card, Badge, Button, Input, Empty, Loading } from "../components/ui";

export default function Drivers() {
  const [drivers, setDrivers] = useState([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [action, setAction] = useState("");

  const load = useCallback(async () => {
    try { setDrivers((await getDrivers()).data || []); }
    catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return drivers;
    return drivers.filter((d) => [d.name, d.email, d.phone, d._id, d.plateNumber, d.vehicleModel].filter(Boolean).some((v) => String(v).toLowerCase().includes(term)));
  }, [drivers, q]);

  const act = async (fn, okMsg) => {
    setAction("busy");
    try { await fn(); await load(); alert(okMsg); }
    catch (e) { alert(e.message); }
    finally { setAction(""); }
  };

  const approve = (d) => act(() => approveDriver(d._id), "Driver approved.");
  const reject = (d) => {
    if (!rejectReason.trim()) { alert("Please provide a rejection reason."); return; }
    act(() => rejectDriver(d._id, rejectReason.trim()), "Driver rejected.");
    setRejectReason("");
  };
  const suspend = (d) => act(() => updateUser(d._id, { role: "passenger" }), "Driver deactivated (role changed).");
  const reactivate = (d) => act(() => updateUser(d._id, { role: "driver" }), "Driver reactivated.");
  const remove = (d) => { if (confirm(`Delete driver ${d.name}?`)) act(() => deleteUser(d._id), "Driver removed."); };

  if (loading && !drivers.length) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold text-slate-900">Driver Management</h1><p className="text-sm text-slate-500">{drivers.length} drivers</p></div>
        <Input icon="search" placeholder="Search name, email, plate, ID" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Driver</th><th className="py-2">Vehicle</th><th className="py-2">Status</th><th className="py-2">Documents</th><th className="py-2">Actions</th></tr></thead>
              <tbody>
                {filtered.map((d) => (
                  <tr key={String(d._id)} className="border-b border-slate-100">
                    <td className="py-2">
                      <p className="font-semibold">{d.name}</p>
                      <p className="text-xs text-slate-500">{d.email} · {d.phone}</p>
                    </td>
                    <td className="py-2 text-slate-600">{d.vehicleModel || "-"}<br /><span className="text-xs">{d.plateNumber || ""}</span></td>
                    <td className="py-2">
                      {d.isVerified ? <Badge tone="green">Verified</Badge> : <Badge tone="amber">Pending</Badge>}
                      <div className="mt-1"><Badge tone={d.isOnline ? "green" : "slate"}>{d.isOnline ? "Online" : "Offline"}</Badge></div>
                    </td>
                    <td className="py-2 text-xs text-slate-600">License: {d.licenseNumber || "—"}<br />National ID: {d.nationalId || "—"}</td>
                    <td className="py-2">
                      <div className="flex flex-nowrap gap-1">
                        {!d.isVerified ? <Button icon="check" size="sm" onClick={() => approve(d)} disabled={action === "busy"}>Approve</Button> : null}
                        {!d.isVerified ? <Button icon="x" variant="danger" size="sm" onClick={() => reject(d)} disabled={action === "busy"}>Reject</Button> : null}
                        {d.isVerified ? <Button icon="pause" variant="secondary" size="sm" onClick={() => suspend(d)} disabled={action === "busy"}>Deactivate</Button> : <Button icon="play" variant="secondary" size="sm" onClick={() => reactivate(d)} disabled={action === "busy"}>Reactivate</Button>}
                        <Button icon="eye" variant="ghost" size="sm" onClick={() => setSelected(d)}>View</Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 ? <tr><td colSpan={5} className="py-6"><Empty>No drivers found.</Empty></td></tr> : null}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 text-base font-extrabold">Driver profile</h2>
          {selected ? (
            <div className="space-y-3">
              <p className="font-semibold">{selected.name}</p>
              <p className="text-sm text-slate-600">{selected.email} · {selected.phone}</p>
              <p className="text-sm">Vehicle: {selected.vehicleModel} ({selected.plateNumber})</p>
              <p className="text-sm">License: {selected.licenseNumber || "—"} · National ID: {selected.nationalId || "—"}</p>
              <p className="text-sm">Verification: {selected.isVerified ? "Approved" : "Pending"}</p>
              {rejectReason !== undefined && !selected.isVerified ? (
                <div className="space-y-2">
                  <Input placeholder="Rejection reason" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
                  <Button icon="x" variant="danger" onClick={() => reject(selected)} disabled={action === "busy"}>Confirm reject</Button>
                </div>
              ) : null}
              <div className="flex gap-2">
                <Button icon="x" variant="secondary" onClick={() => setSelected(null)}>Close</Button>
                {!selected.isVerified ? <Button icon="check" onClick={() => approve(selected)} disabled={action === "busy"}>Approve</Button> : null}
              </div>
            </div>
          ) : <Empty>Select a driver to view details.</Empty>}
        </Card>
      </div>
    </div>
  );
}
