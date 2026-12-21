import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getUsers, getRides, updateUser, deleteUser, updateUserRole } from "../api";
import { Card, Badge, Button, Input, Empty, Loading } from "../components/ui";

export default function Passengers() {
  const [users, setUsers] = useState([]);
  const [rides, setRides] = useState([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [action, setAction] = useState("");

  const load = useCallback(async () => {
    try {
      const [u, r] = await Promise.all([getUsers(), getRides()]);
      setUsers((u.data || []).filter((x) => x.role === "passenger"));
      setRides(r.data || []);
    } catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return users;
    return users.filter((u) => [u.name, u.email, u.phone, u._id].filter(Boolean).some((v) => String(v).toLowerCase().includes(term)));
  }, [users, q]);

  const passengerRides = useMemo(() => rides.filter((r) => String(r.passenger?._id || r.passenger) === String(selected?._id || selected?.id)), [rides, selected]);

  const changeRole = async (u, role) => {
    setAction("role");
    try { await updateUserRole(u._id, role); await load(); } catch (e) { alert(e.message); }
    finally { setAction(""); }
  };
  const remove = async (u) => {
    if (!confirm(`Delete/block ${u.name}? This cannot be undone.`)) return;
    setAction("delete");
    try { await deleteUser(u._id); await load(); setSelected(null); } catch (e) { alert(e.message); }
    finally { setAction(""); }
  };

  if (loading && !users.length) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold text-slate-900">Passenger Management</h1><p className="text-sm text-slate-500">{users.length} passengers</p></div>
        <Input icon="search" placeholder="Search name, phone, email, ID" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Name</th><th className="py-2">Contact</th><th className="py-2">Email</th><th className="py-2">Trips</th><th className="py-2">Actions</th></tr></thead>
              <tbody>
                {filtered.map((u) => (
                  <tr key={String(u._id)} className="border-b border-slate-100">
                    <td className="py-2 font-semibold">{u.name}</td>
                    <td className="py-2 text-slate-600">{u.phone}</td>
                    <td className="break-all py-2 text-slate-600">{u.email}</td>
                    <td className="py-2">{rides.filter((r) => String(r.passenger?._id || r.passenger) === String(u._id)).length}</td>
                    <td className="py-2">
                      <div className="flex flex-nowrap gap-1">
                        <Button icon="eye" variant="secondary" size="sm" onClick={() => setSelected(u)}>View</Button>
                        <Button icon="steering" variant="ghost" size="sm" onClick={() => changeRole(u, "driver")} disabled={action === "role"}>Make driver</Button>
                        <Button icon="ban" variant="danger" size="sm" onClick={() => remove(u)} disabled={action === "delete"}>Block</Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 ? <tr><td colSpan={5} className="py-6"><Empty>No passengers found.</Empty></td></tr> : null}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 text-base font-extrabold">Passenger profile</h2>
          {selected ? (
            <div className="space-y-3">
              <div><p className="text-xs text-slate-500">Name</p><p className="font-semibold">{selected.name}</p></div>
              <div><p className="text-xs text-slate-500">Phone / Email</p><p className="text-sm">{selected.phone} · {selected.email}</p></div>
              <div><p className="text-xs text-slate-500">Booking history ({passengerRides.length})</p>
                <ul className="mt-1 space-y-1">
                  {passengerRides.slice(0, 10).map((r) => (
                    <li key={String(r._id)} className="text-xs text-slate-600">{String(r.status).replace(/_/g, " ")} · {r.fare != null ? Number(r.fare).toLocaleString() : 0} RWF · {new Date(r.createdAt).toLocaleDateString()}</li>
                  ))}
                  {passengerRides.length === 0 ? <li className="text-slate-400">No rides.</li> : null}
                </ul>
              </div>
              <div className="flex gap-2">
                <Button icon="x" variant="secondary" onClick={() => setSelected(null)}>Close</Button>
                <Button icon="ban" variant="danger" onClick={() => remove(selected)} disabled={action === "delete"}>Block account</Button>
              </div>
            </div>
          ) : <Empty>Select a passenger to view details.</Empty>}
        </Card>
      </div>
    </div>
  );
}
