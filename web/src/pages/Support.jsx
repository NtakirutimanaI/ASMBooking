import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getComplaints, updateComplaint } from "../api";
import { Card, Badge, Button, Select, Textarea, Empty, Loading, Pager, usePaged } from "../components/ui";

export default function Support() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [resolution, setResolution] = useState("");
  const [status, setStatus] = useState("open");

  const load = useCallback(async () => {
    try { setItems((await getComplaints()).data || []); }
    catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const open = items.filter((i) => i.status === "open" || i.status === "investigating" || i.status === "escalated");

  const save = async () => {
    if (!selected) return;
    try { await updateComplaint(selected._id, { status, resolution }); setSelected(null); setResolution(""); load(); }
    catch (e) { alert(e.message); }
  };

  const pagedTickets = usePaged(open);
  if (loading && !items.length) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold text-slate-900">Support & Complaints</h1><p className="text-sm text-slate-500">Complaints, lost items, accidents, disputes</p></div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Type</th><th className="py-2">Against</th><th className="py-2">Description</th><th className="py-2">Status</th><th className="py-2">Actions</th></tr></thead>
              <tbody>
                {pagedTickets.rows.map((c) => (
                  <tr key={String(c._id)} className="border-b border-slate-100">
                    <td className="py-2"><Badge tone="purple">{c.type}</Badge></td>
                    <td className="py-2">{c.against}</td>
                    <td className="py-2 max-w-xs truncate">{c.description}</td>
                    <td className="py-2"><Badge tone={c.status === "resolved" ? "green" : c.escalated ? "red" : "amber"}>{c.status}</Badge></td>
                    <td className="py-2"><Button icon="arrowRight" variant="secondary" size="sm" onClick={() => { setSelected(c); setStatus(c.status); setResolution(c.resolution || ""); }}>Handle</Button></td>
                  </tr>
                ))}
                {open.length === 0 ? <tr><td colSpan={5} className="py-6"><Empty>No open complaints.</Empty></td></tr> : null}
              </tbody>
            </table>
          </div>
          <Pager paged={pagedTickets} label="tickets" />
        </Card>

        <Card>
          <h2 className="mb-3 text-base font-extrabold">Complaint detail</h2>
          {selected ? (
            <div className="space-y-3">
              <p className="text-sm">{selected.description}</p>
              <p className="text-xs text-slate-500">Reported by {selected.reportedByName || "system"} · {new Date(selected.createdAt).toLocaleString()}</p>
              <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="open">Open</option><option value="investigating">Investigating</option>
                <option value="escalated">Escalated</option><option value="resolved">Resolved</option>
              </Select>
              <Textarea label="Resolution" value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="Resolution notes" rows={3} />
              <div className="flex gap-2">
                <Button icon="x" variant="secondary" onClick={() => setSelected(null)}>Close</Button>
                <Button icon="save" onClick={save}>Save</Button>
              </div>
            </div>
          ) : <Empty>Select a complaint.</Empty>}
        </Card>
      </div>
    </div>
  );
}
