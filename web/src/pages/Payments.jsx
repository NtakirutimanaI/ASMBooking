import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getWithdrawals, approveWithdrawal, getRides } from "../api";
import { Card, Badge, Button, Empty, Loading } from "../components/ui";

export default function Payments() {
  const [withdrawals, setWithdrawals] = useState([]);
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [w, r] = await Promise.all([getWithdrawals(), getRides()]);
      setWithdrawals(w.data || []);
      setRides(r.data || []);
    } catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const approve = async (id, status) => {
    try { await approveWithdrawal(id, status); load(); }
    catch (e) { alert(e.message); }
  };

  const completed = rides.filter((r) => r.status === "completed");
  const revenue = completed.reduce((s, r) => s + Number(r.fare || 0), 0);
  const cash = completed.filter((r) => (r.paymentMethod || "cash") === "cash").reduce((s, r) => s + Number(r.fare || 0), 0);
  const digital = completed.filter((r) => (r.paymentMethod || "") !== "cash").reduce((s, r) => s + Number(r.fare || 0), 0);

  if (loading && !withdrawals.length) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold text-slate-900">Payments & Financials</h1><p className="text-sm text-slate-500">Transactions, payouts and withdrawals</p></div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card><p className="text-xs text-slate-500">Platform revenue</p><p className="text-xl font-extrabold">{revenue.toLocaleString()} RWF</p></Card>
        <Card><p className="text-xs text-slate-500">Cash rides</p><p className="text-xl font-extrabold">{cash.toLocaleString()} RWF</p></Card>
        <Card><p className="text-xs text-slate-500">Digital / mobile money</p><p className="text-xl font-extrabold">{digital.toLocaleString()} RWF</p></Card>
        <Card><p className="text-xs text-slate-500">Completed trips</p><p className="text-xl font-extrabold">{completed.length}</p></Card>
      </div>

      <Card>
        <h2 className="mb-3 text-base font-extrabold">Withdrawal requests</h2>
        {withdrawals.length === 0 ? <Empty>No withdrawal requests.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Driver</th><th className="py-2">Amount</th><th className="py-2">Method</th><th className="py-2">Status</th><th className="py-2">Actions</th></tr></thead>
              <tbody>
                {withdrawals.map((w) => (
                  <tr key={String(w._id)} className="border-b border-slate-100">
                    <td className="py-2">{w.driver?.name || w.driverName || w.driver || "-"}</td>
                    <td className="py-2">{Number(w.amount || 0).toLocaleString()} RWF</td>
                    <td className="py-2">{w.method || "mobile_money"}</td>
                    <td className="py-2"><Badge tone={w.status === "approved" ? "green" : w.status === "rejected" ? "red" : "amber"}>{w.status}</Badge></td>
                    <td className="py-2">
                      {w.status !== "approved" ? <Button className="px-2 py-1" onClick={() => approve(w._id, "approved")}>Approve</Button> : null}
                      {w.status !== "rejected" ? <Button variant="danger" className="px-2 py-1" onClick={() => approve(w._id, "rejected")}>Reject</Button> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-base font-extrabold">Transaction statements (completed trips)</h2>
        {completed.length === 0 ? <Empty>No completed trips.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Ref</th><th className="py-2">Passenger</th><th className="py-2">Driver</th><th className="py-2">Method</th><th className="py-2">Fare</th><th className="py-2">Status</th></tr></thead>
              <tbody>
                {completed.slice(0, 100).map((r) => (
                  <tr key={String(r._id)} className="border-b border-slate-100">
                    <td className="py-2 font-mono text-xs">{String(r._id).slice(-8)}</td>
                    <td className="py-2">{r.passenger?.name || "-"}</td>
                    <td className="py-2">{r.driver?.name || "-"}</td>
                    <td className="py-2">{r.paymentMethod}</td>
                    <td className="py-2">{Number(r.fare || 0).toLocaleString()} RWF</td>
                    <td className="py-2"><Badge tone={r.paymentStatus === "paid" ? "green" : "amber"}>{r.paymentStatus || "pending"}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
