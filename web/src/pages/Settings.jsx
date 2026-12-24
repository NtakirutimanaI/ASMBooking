import React, { useCallback, useEffect, useState } from "react";
import { getUsers, getAuditLogs, getSettings, updateSettings, getSignupSettings, getContactSettings, saveContactSettings, saveSignupSettings } from "../api";
import { Card, Button, Input, Badge, Empty, Loading, Pager, usePaged } from "../components/ui";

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

  const saveSecurity = async () => {
    try { await updateSettings({ ...(settings || {}), security: { otpEnabled: true, twoFactor: true, sessionTimeoutMinutes: 30 } }); alert("Security settings saved."); load(); }
    catch (e) { alert(e.message); }
  };

  const pagedLogs = usePaged(logs);
  if (loading && !users.length) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold text-slate-900">Settings & Security</h1><p className="text-sm text-slate-500">Sign-up, contact details, security and audit logs. Admin accounts are in Users → Admins.</p></div>
        <Button icon="save" onClick={saveSecurity}>Save security settings</Button>
      </div>

      <SignupSteps />
      <ContactDetails />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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
                {pagedLogs.rows.map((l) => (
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
        <Pager paged={pagedLogs} label="entries" />
      </Card>
    </div>
  );
}

// Passenger sign-up in the mobile app: email, a code sent to that email, then one "Sign up"
// page with a password. These switches choose what else that page asks.
const SIGNUP_STEPS = [
  ["askName", "First and last name", "When off, the name is taken from the email address. Passengers can change it in their profile."],
  ["askPhone", "Country and phone number", "When off, passengers add their number later in their profile."],
  ["verifyPhone", "Confirm the phone number by SMS code", "Adds a code page after “Finish”. Needs the phone number switch."],
  ["askTerms", "Terms and privacy policy checkboxes", "When off, passengers are asked to accept them the first time they sign in."],
];
const CONTACT_FIELDS = [
  ["website", "Website", "https://directride.rw", "“Visit our website” in the app"],
  ["email", "Contact email", "help@directride.rw", "“Contact us” → Email"],
  ["phone", "Contact phone", "+250788000000", "“Contact us” → Call"],
];

function ContactDetails() {
  const [v, setV] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { getContactSettings().then((r) => { setV(r.data); setSaved(r.data); }).catch((e) => setMsg(e.message)); }, []);
  const changed = v && JSON.stringify(v) !== JSON.stringify(saved);
  const save = async () => {
    setBusy(true); setMsg("");
    try { const r = await saveContactSettings(v); setV(r.data); setSaved(r.data); setMsg("Contact details saved. Passengers see them under Settings → Reach us."); }
    catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold">Contact details for passengers</h2>
          <p className="text-xs text-slate-500">Shown in the app under Settings → Reach us. Leave a field empty to hide it; in-app support chat is always offered.</p>
        </div>
        <Button icon="save" onClick={save} disabled={!changed || busy}>{busy ? "Saving…" : "Save contact details"}</Button>
      </div>
      {!v ? (msg ? <p className="text-sm text-red-700">{msg}</p> : <Loading />) : (
        <div className="grid gap-3 md:grid-cols-3">
          {CONTACT_FIELDS.map(([key, label, placeholder, hint]) => (
            <label key={key} className="text-sm">
              <span className="font-semibold">{label}</span>
              <input value={v[key] || ""} placeholder={placeholder} onChange={(e) => setV({ ...v, [key]: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#00566C]" />
              <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>
            </label>
          ))}
        </div>
      )}
      {v && msg ? <p className="mt-2 text-xs text-slate-600" role="status">{msg}</p> : null}
    </Card>
  );
}

function SignupSteps() {
  const [v, setV] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { getSignupSettings().then((r) => { setV(r.data); setSaved(r.data); }).catch((e) => setMsg(e.message)); }, []);
  const changed = v && JSON.stringify(v) !== JSON.stringify(saved);
  const save = async () => {
    setBusy(true); setMsg("");
    try { const r = await saveSignupSettings(v); setV(r.data); setSaved(r.data); setMsg("Sign-up settings saved. The app uses them for new sign-ups."); }
    catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold">Passenger sign-up steps</h2>
          <p className="text-xs text-slate-500">Always: email → code sent to that email → “Sign up” page with a password. Choose what else the page asks.</p>
        </div>
        <Button icon="save" onClick={save} disabled={!changed || busy}>{busy ? "Saving…" : "Save sign-up steps"}</Button>
      </div>
      {!v ? (msg ? <p className="text-sm text-red-700">{msg}</p> : <Loading />) : (
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
          {SIGNUP_STEPS.map(([key, label, hint]) => {
            const locked = key === "verifyPhone" && !v.askPhone;
            return (
            <label key={key} className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${locked ? "cursor-not-allowed opacity-60" : "cursor-pointer"} ${v[key] ? "border-[#00566C] bg-[#00566C]/5" : "border-slate-200"}`}>
              <input type="checkbox" className="mt-1" disabled={locked} checked={!!v[key]}
                onChange={(e) => setV({ ...v, [key]: e.target.checked, ...(key === "askPhone" && !e.target.checked ? { verifyPhone: false } : {}) })} />
              <span>
                <span className="flex items-center gap-2 font-semibold">{label} <Badge tone={v[key] ? "green" : "slate"}>{v[key] ? "On" : "Off"}</Badge></span>
                <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>
              </span>
            </label>
            );
          })}
        </div>
      )}
      {v && msg ? <p className="mt-2 text-xs text-slate-600" role="status">{msg}</p> : null}
    </Card>
  );
}
