import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getSettings, updateSettings } from "../api";
import { Card, Button, Input, Loading } from "../components/ui";

const empty = {
  commissionRate: 0.2,
  categories: [
    { category: "car", baseFare: 2300, pricePerKm: 2100, pricePerMinute: 0, minimumFare: 1000, waitingFeePerMinute: 0, airportSurcharge: 0 },
    { category: "van", baseFare: 3500, pricePerKm: 2600, pricePerMinute: 0, minimumFare: 1500, waitingFeePerMinute: 0, airportSurcharge: 0 },
    { category: "bike", baseFare: 1200, pricePerKm: 1200, pricePerMinute: 0, minimumFare: 800, waitingFeePerMinute: 0, airportSurcharge: 0 },
  ],
};

export default function Pricing() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try { setData((await getSettings()).data || empty); }
    catch { setData(empty); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const setCat = (idx, field, val) => {
    const cats = (data.categories || []).map((c, i) => (i === idx ? { ...c, [field]: Number(val) || 0 } : c));
    setData({ ...data, categories: cats });
  };

  const save = async () => {
    setSaving(true);
    try { await updateSettings(data); alert("Pricing saved."); load(); }
    catch (e) { alert(e.message); }
    finally { setSaving(false); }
  };

  if (loading && !data) return <Loading />;
  if (!data) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold text-slate-900">Pricing & Commission</h1><p className="text-sm text-slate-500">Configure per vehicle category and service area</p></div>
        <Button icon="save" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save pricing"}</Button>
      </div>

      <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
        Passenger fares are now set for each vehicle category (photo, seats, base fare, per km, per minute and minimum) in{" "}
        <Link to="/vehicle-categories" className="font-semibold underline">Vehicle Categories</Link>. The car / van / bike values below were used to create the first categories and are kept for reference.
      </div>

      <Card>
        <h2 className="mb-3 text-base font-extrabold">Global</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input label="Commission rate (0.2 = 20%)" type="number" step="0.01" value={data.commissionRate} placeholder="e.g. 0.2" onChange={(e) => setData({ ...data, commissionRate: Number(e.target.value) })} />
        </div>
      </Card>

      {(data.categories || []).map((c, idx) => (
        <Card key={c.category}>
          <h2 className="mb-3 text-base font-extrabold capitalize">{c.category}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Input label="Base fare" type="number" value={c.baseFare} placeholder="e.g. 1000" onChange={(e) => setCat(idx, "baseFare", e.target.value)} />
            <Input label="Price per km" type="number" value={c.pricePerKm} placeholder="e.g. 500" onChange={(e) => setCat(idx, "pricePerKm", e.target.value)} />
            <Input label="Price per minute" type="number" value={c.pricePerMinute} placeholder="e.g. 50" onChange={(e) => setCat(idx, "pricePerMinute", e.target.value)} />
            <Input label="Minimum fare" type="number" value={c.minimumFare} placeholder="e.g. 1500" onChange={(e) => setCat(idx, "minimumFare", e.target.value)} />
            <Input label="Waiting fee / min" type="number" value={c.waitingFeePerMinute} placeholder="e.g. 30" onChange={(e) => setCat(idx, "waitingFeePerMinute", e.target.value)} />
            <Input label="Airport surcharge" type="number" value={c.airportSurcharge} placeholder="e.g. 2000" onChange={(e) => setCat(idx, "airportSurcharge", e.target.value)} />
          </div>
        </Card>
      ))}
    </div>
  );
}
