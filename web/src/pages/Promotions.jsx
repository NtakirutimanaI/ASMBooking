import React, { useCallback, useEffect, useState } from "react";
import { getPromotions, createPromotion } from "../api";
import { Card, Badge, Button, Input, Select, Empty, Loading, Pager, usePaged } from "../components/ui";

export default function Promotions() {
  const [promos, setPromos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ code: "", discountType: "percent", discountValue: 10, expiresAt: "", maxUses: "", campaign: "" });

  const load = useCallback(async () => {
    try { setPromos((await getPromotions()).data || []); }
    catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const create = async () => {
    if (!form.code) { alert("Code is required."); return; }
    try {
      await createPromotion({ ...form, discountValue: Number(form.discountValue || 0), maxUses: form.maxUses ? Number(form.maxUses) : null, expiresAt: form.expiresAt || undefined });
      setForm({ code: "", discountType: "percent", discountValue: 10, expiresAt: "", maxUses: "", campaign: "" });
      load();
    } catch (e) { alert(e.message); }
  };

  const pagedPromos = usePaged(promos);
  if (loading && !promos.length) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold text-slate-900">Promotions & Marketing</h1><p className="text-sm text-slate-500">Create promo codes and campaigns</p></div>
      </div>

      <Card>
        <h2 className="mb-3 text-base font-extrabold">New promotion</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input label="Code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="WELCOME20" />
          <Select label="Type" value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value })}>
            <option value="percent">Percent</option><option value="amount">Amount</option>
          </Select>
          <Input label="Discount value" type="number" value={form.discountValue} placeholder="e.g. 20" onChange={(e) => setForm({ ...form, discountValue: e.target.value })} />
          <Input label="Expires at" type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
          <Input label="Max uses" type="number" value={form.maxUses} placeholder="e.g. 100 (blank = unlimited)" onChange={(e) => setForm({ ...form, maxUses: e.target.value })} />
          <Input label="Campaign" value={form.campaign} placeholder="e.g. Welcome campaign" onChange={(e) => setForm({ ...form, campaign: e.target.value })} />
        </div>
        <Button icon="plus" className="mt-3" onClick={create}>Create promotion</Button>
      </Card>

      <Card>
        <h2 className="mb-3 text-base font-extrabold">Active promotions</h2>
        {promos.length === 0 ? <Empty>No promotions yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Code</th><th className="py-2">Discount</th><th className="py-2">Uses</th><th className="py-2">Expires</th><th className="py-2">Status</th></tr></thead>
              <tbody>
                {pagedPromos.rows.map((p) => (
                  <tr key={String(p._id)} className="border-b border-slate-100">
                    <td className="py-2 font-mono font-semibold">{p.code}</td>
                    <td className="py-2">{p.discountType === "percent" ? `${p.discountValue}%` : `${p.discountValue} RWF`}</td>
                    <td className="py-2">{p.uses || 0}{p.maxUses ? ` / ${p.maxUses}` : ""}</td>
                    <td className="py-2">{p.expiresAt ? new Date(p.expiresAt).toLocaleDateString() : "No expiry"}</td>
                    <td className="py-2"><Badge tone={p.active ? "green" : "slate"}>{p.active ? "Active" : "Inactive"}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager paged={pagedPromos} label="promotions" />
      </Card>
    </div>
  );
}
