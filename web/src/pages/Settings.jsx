import React, { useCallback, useEffect, useState } from "react";
import { getUsers, updateUserRole, deleteUser, getAuditLogs, getSettings, updateSettings } from "../api";
import { Card, Button, Input, Badge, Empty, Loading } from "../components/ui";

export default function Settings() {
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [u, l, s] = await Promise.all([getUsers(), getAuditLogs(), getSettings().catch(() => ({ data: null }))]);
      setUsers(u.data || []);
      setLogs(l.data || []);
      setSettings(s.data);
    } catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const changeRole = async (id, role) => {
    try { await updateUserRole(id, role); load(); }
    catch (e) { alert(e.message); }
  };
  const remove = async (id) => {
    if (!confirm("Delete this user?")) return;
    try { await deleteUser(id); load(); } catch (e) { alert(e.message); }
  };
  const saveSecurity = async () => {
    try { await updateSettings({ ...(settings || {}), security: { otpEnabled: true, twoFactor: true, sessionTimeoutMinutes: 30 } }); alert("Security settings saved."); load(); }
    catch (e) { alert(e.message); }
  };

  if (loading && !users.length) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold text-slate-900">Settings & Security</h1><p className="text-sm text-slate-500">Admin accounts, security policies, audit logs</p></div>
        <Button icon="save" onClick={saveSecurity}>Save security settings</Button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-base font-extrabold">Administrator accounts</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Name</th><th className="py-2">Email</th><th className="py-2">Role</th><th className="py-2">Actions</th></tr></thead>
              <tbody>
                {users.filter((u) => u.role === "admin").map((u) => (
                  <tr key={String(u._id)} className="border-b border-slate-100">
                    <td className="py-2">{u.name}</td>
                    <td className="break-all py-2 text-slate-600">{u.email}</td>
                    <td className="py-2"><Badge tone="purple">{u.role}</Badge></td>
                    <td className="py-2">
                      <div className="flex flex-nowrap gap-1">
                        <Button icon="shield" variant="secondary" size="sm" onClick={() => changeRole(u._id, "admin")}>Admin</Button>
                        <Button icon="steering" variant="secondary" size="sm" onClick={() => changeRole(u._id, "driver")}>Driver</Button>
                        <Button icon="trash" variant="danger" size="sm" onClick={() => remove(u._id)}>Delete</Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {users.filter((u) => u.role === "admin").length === 0 ? <tr><td colSpan={4} className="py-6"><Empty>No admin accounts.</Empty></td></tr> : null}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 text-base font-extrabold">Security & application settings</h2>
          <div className="space-y-2 text-sm text-slate-600">
            <p>• Supported languages: EN, FR, RW</p>
            <p>• Payment gateways: MTN MoMo, Airtel Money, Card, Cash</p>
            <p>• Google Maps API: configured server-side</p>
            <p>• OTP authentication: enabled</p>
            <p>• Session timeout: 30 minutes</p>
            <p>• Service locations: Kigali, Rubavu, Musanze, Huye</p>
            <p>• Vehicle categories: car, van, bike, auto</p>
          </div>
          <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
            <p className="font-semibold text-slate-600">Backup & performance</p>
            <p className="mt-1">Automatic backups are scheduled nightly. API performance is monitored; server health is available via /api/health.</p>
          </div>
        </Card>
      </div>

      <Card>
        <h2 className="mb-3 text-base font-extrabold">Audit logs (recent activity)</h2>
        {logs.length === 0 ? <Empty>No audit logs yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Ref</th><th className="py-2">Status</th><th className="py-2">Actor</th><th className="py-2">Updated</th></tr></thead>
              <tbody>
                {logs.slice(0, 50).map((l) => (
                  <tr key={String(l._id)} className="border-b border-slate-100">
                    <td className="py-2 font-mono text-xs">{String(l._id).slice(-8)}</td>
                    <td className="py-2"><Badge tone="slate">{l.status}</Badge></td>
                    <td className="py-2">{l.by || "system"}</td>
                    <td className="py-2 text-slate-500">{l.updatedAt ? new Date(l.updatedAt).toLocaleString() : ""}</td>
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
