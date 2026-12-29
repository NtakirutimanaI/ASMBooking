import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getWithdrawals, approveWithdrawal, getRides, getPaymentSplit, savePaymentSplit, getDriverBalances, confirmDebtPayment } from "../api";
import { Card, Badge, Button, Empty, Loading, StatCard, Pager, usePaged, Input } from "../components/ui";

// The payment parts of Pricing & commission: payments (stats, withdrawals, statements),
// driver wallets & debts, and the fare split.
export function PaymentsTab() {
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

  const pagedWithdrawals = usePaged(withdrawals);
  const pagedPayments = usePaged(completed);
  if (loading && !withdrawals.length) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatCard label="Platform revenue" value={`${revenue.toLocaleString()} RWF`} icon="coins" tone="green" compact />
        <StatCard label="Cash rides" value={`${cash.toLocaleString()} RWF`} icon="banknote" tone="primary" compact />
        <StatCard label="Digital / mobile money" value={`${digital.toLocaleString()} RWF`} icon="wallet" tone="blue" compact />
        <StatCard label="Completed trips" value={completed.length} icon="checkCircle" tone="green" compact />
      </div>

      <Card>
        <h2 className="mb-3 text-base font-extrabold">Withdrawal requests</h2>
        {withdrawals.length === 0 ? <Empty>No withdrawal requests.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Driver</th><th className="py-2">Amount</th><th className="py-2">Method</th><th className="py-2">Status</th><th className="py-2">Actions</th></tr></thead>
              <tbody>
                {pagedWithdrawals.rows.map((w) => (
                  <tr key={String(w._id)} className="border-b border-slate-100">
                    <td className="py-2">{w.driver?.name || w.driverName || w.driver || "-"}</td>
                    <td className="py-2">{Number(w.amount || 0).toLocaleString()} RWF</td>
                    <td className="py-2">{w.method || "mobile_money"}</td>
                    <td className="py-2"><Badge tone={w.status === "approved" ? "green" : w.status === "rejected" ? "red" : "amber"}>{w.status}</Badge></td>
                    <td className="py-2">
                      {w.status !== "approved" ? <Button icon="check" size="sm" onClick={() => approve(w._id, "approved")}>Approve</Button> : null}
                      {w.status !== "rejected" ? <Button icon="x" variant="danger" size="sm" onClick={() => approve(w._id, "rejected")}>Reject</Button> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager paged={pagedWithdrawals} label="requests" />
      </Card>

      <Card>
        <h2 className="mb-3 text-base font-extrabold">Transaction statements (completed trips)</h2>
        {completed.length === 0 ? <Empty>No completed trips.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Ref</th><th className="py-2">Passenger</th><th className="py-2">Driver</th><th className="py-2">Method</th><th className="py-2">Fare</th><th className="py-2">Status</th></tr></thead>
              <tbody>
                {pagedPayments.rows.map((r) => (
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
        <Pager paged={pagedPayments} label="payments" />
      </Card>
    </div>
  );
}

const rwf = (n) => `${Math.round(Number(n) || 0).toLocaleString()} RWF`;

// Every driver's wallet and debt (cash debt); confirm money a driver sent to the system number.
export function DriverBalances() {
  const [list, setList] = useState(null);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState(null); // { id, amount, reference }
  const load = useCallback(() => getDriverBalances().then((r) => setList(r.data || [])).catch((e) => setMsg(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const paged = usePaged(list || []);
  const confirm = async () => {
    try { await confirmDebtPayment(form.id, Number(form.amount), form.reference); setForm(null); setMsg("Payment confirmed. The driver's debt was reduced."); load(); }
    catch (e) { setMsg(e.message); }
  };
  const owed = (list || []).reduce((a, d) => a + d.cashDebt, 0);
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-extrabold">Driver wallets & debts</h2>
        <Badge tone={owed ? "red" : "green"}>{rwf(owed)} owed</Badge>
      </div>
      {msg ? <p className="mb-2 text-sm text-slate-600">{msg}</p> : null}
      {!list ? <Loading /> : list.length === 0 ? <Empty>No driver has money in the wallet or debt.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Driver</th><th className="py-2">Phone</th><th className="py-2">Wallet</th><th className="py-2">Debt</th><th className="py-2">Actions</th></tr></thead>
            <tbody>
              {paged.rows.map((d) => (
                <tr key={d._id} className="border-b border-slate-100 align-top">
                  <td className="py-2 font-semibold">{d.name}{d.plateNumber ? <span className="block text-xs font-normal text-slate-500">{d.plateNumber}</span> : null}</td>
                  <td className="py-2">{d.phone || "-"}</td>
                  <td className="py-2 font-semibold text-green-700">{rwf(d.walletBalance)}</td>
                  <td className={`py-2 font-bold ${d.cashDebt ? "text-red-600" : "text-slate-400"}`}>{rwf(d.cashDebt)}</td>
                  <td className="py-2">
                    {d.cashDebt > 0 && form?.id !== d._id ? <Button icon="check" size="sm" onClick={() => setForm({ id: d._id, amount: String(d.cashDebt), reference: "" })}>Confirm payment</Button> : null}
                    {form?.id === d._id ? (
                      <div className="flex flex-wrap items-end gap-2">
                        <Input label="Amount (RWF)" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^0-9]/g, "") })} placeholder="e.g. 5000" />
                        <Input label="Reference" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="Transaction ID" />
                        <Button icon="check" size="sm" onClick={confirm}>Save</Button>
                        <Button icon="x" size="sm" variant="danger" onClick={() => setForm(null)}>Cancel</Button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager paged={paged} label="drivers" />
    </Card>
  );
}

// How each paid fare is shared when the driver taps End Trip, and the system number for debt.
const SPLIT = [["driverPercent", "Driver share (%)"], ["systemPercent", "System owner income (%)"], ["providerPercent", "Payment provider fee (%)"]];
export function PaymentSplit() {
  const [v, setV] = useState(null);
  const [saved, setSaved] = useState(null);
  const [msg, setMsg] = useState("");
  useEffect(() => { getPaymentSplit().then((r) => { setV(r.data); setSaved(r.data); }).catch((e) => setMsg(e.message)); }, []);
  if (!v) return <Card><h2 className="text-base font-extrabold">Fare split</h2>{msg ? <p className="text-sm text-red-600">{msg}</p> : <Loading />}</Card>;
  const total = SPLIT.reduce((a, [k]) => a + (Number(v[k]) || 0), 0);
  const changed = JSON.stringify(v) !== JSON.stringify(saved);
  const save = async () => {
    try {
      const r = await savePaymentSplit({ ...v, driverPercent: Number(v.driverPercent), systemPercent: Number(v.systemPercent), providerPercent: Number(v.providerPercent), minWithdrawal: Number(v.minWithdrawal) || 0 });
      setV(r.data); setSaved(r.data); setMsg("Fare split saved.");
    } catch (e) { setMsg(e.message); }
  };
  return (
    <Card>
      <h2 className="text-base font-extrabold">Fare split</h2>
      <p className="mb-3 text-sm text-slate-500">How each paid fare is shared when the driver ends the trip. System owner + provider fee is the platform commission used in reports and bills. Parking goes to the driver in full. Total must be 100%.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {SPLIT.map(([k, label]) => <Input key={k} label={label} value={String(v[k] ?? "")} onChange={(e) => setV({ ...v, [k]: e.target.value.replace(/[^0-9.]/g, "") })} placeholder="0" />)}
        <Input label="System number (drivers pay debt here)" value={v.systemNumber || ""} onChange={(e) => setV({ ...v, systemNumber: e.target.value })} placeholder="+2507..." />
        <Input label="Name on the system number" value={v.systemNumberName || ""} onChange={(e) => setV({ ...v, systemNumberName: e.target.value })} placeholder="DIRECT RIDE" />
        <Input label="Minimum driver withdrawal (RWF)" value={String(v.minWithdrawal ?? "")} onChange={(e) => setV({ ...v, minWithdrawal: e.target.value.replace(/[^0-9]/g, "") })} placeholder="1000" />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className={`text-sm font-extrabold ${total === 100 ? "text-green-700" : "text-red-600"}`}>Total: {total}%</span>
        <Button icon="check" disabled={!changed || total !== 100} onClick={save}>Save fare split</Button>
        {msg ? <span className="text-sm text-slate-600">{msg}</span> : null}
      </div>
    </Card>
  );
}
