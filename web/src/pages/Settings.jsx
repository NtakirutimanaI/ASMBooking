import React, { useCallback, useEffect, useState } from "react";
import { getAuditLogs, getSettings, updateSettings, getSignupSettings, getContactSettings, saveContactSettings, saveSignupSettings, getAssignmentSettings, saveAssignmentSettings, getSoundSettings, saveSoundSettings, getPaymentConfig } from "../api";
import { TONES, previewTone, setAdminTone } from "../utils/sounds";
import { motionOn, setMotion } from "../motion";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { Card, Button, Input, Badge, Empty, Loading, Pager, usePaged } from "../components/ui";
import Icon from "../components/Icon";

// Settings are split into sections, each with its own link (/settings/<section>), so only one
// section is on screen at a time. /settings selects none and shows the animated settings picture.
const SECTIONS = [
  { key: "dispatch", label: "Trips & drivers", icon: "steering", hint: "How bookings get a driver" },
  { key: "notifications", label: "Notifications", icon: "bell", hint: "Notification sounds" },
  { key: "payments", label: "Payments", icon: "wallet", hint: "Ways to pay" },
  { key: "passenger-app", label: "Passenger app", icon: "user", hint: "Sign-up steps and contact details" },
  { key: "display", label: "Display & animations", icon: "eye", hint: "Turn animations on or off" },
  { key: "security", label: "Security", icon: "shield", hint: "Security and application settings" },
  { key: "audit", label: "Audit log", icon: "clock", hint: "Recent activity" },
];

export default function Settings() {
  const { section } = useParams();
  const navigate = useNavigate();
  const current = SECTIONS.find((x) => x.key === section) || null;
  if (section && !current) return <Navigate to="/settings" replace />; // an unknown section
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Settings & Security</h1>
        <p className="text-sm text-slate-500">Choose a section. Admin accounts are in Users → Admins.</p>
        </div>
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <nav aria-label="Settings sections" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:sticky lg:top-4 lg:mx-0 lg:w-60 lg:shrink-0 lg:flex-col lg:overflow-visible lg:rounded-xl lg:border lg:border-slate-200 lg:bg-white lg:p-2">
          {SECTIONS.map((x) => (
            <button type="button" key={x.key} onClick={() => navigate(`/settings/${x.key}`)} aria-current={section === x.key ? "page" : undefined}
              className={`flex shrink-0 items-center text-left gap-2.5 rounded-lg px-3 py-2 text-sm ${section === x.key ? "bg-[#E0F0F4] font-bold text-[#00566C]" : "font-medium text-slate-700 hover:bg-slate-100"}`}>
              <Icon name={x.icon} size={18} />
              <span className="min-w-0">
                <span className="block whitespace-nowrap">{x.label}</span>
                <span className="hidden truncate text-xs font-normal text-slate-500 lg:block">{x.hint}</span>
              </span>
            </button>
          ))}
        </nav>
        {!current ? <SettingsWelcome /> : (
        <section className="min-w-0 flex-1 space-y-4" aria-label={current.label}>
          {current.key === "dispatch" ? <DriverAssignment /> : null}
          {current.key === "notifications" ? <NotificationSounds /> : null}
          {current.key === "payments" ? <PaymentMethods /> : null}
          {current.key === "passenger-app" ? <><SignupSteps /><ContactDetails /></> : null}
          {current.key === "display" ? <DisplaySettings /> : null}
          {current.key === "security" ? <SecuritySettings /> : null}
          {current.key === "audit" ? <AuditLog /> : null}
        </section>
        )}
      </div>
    </div>
  );
}

// Shown when no section is chosen: two gears turning (brand teal and orange) and the sections as
// shortcuts. The gears stand still for people who ask their system for reduced motion.
function SettingsWelcome() {
  const teeth = (n, r1, r2) => Array.from({ length: n }, (_, i) => {
    const a = (i * 360) / n;
    return <rect key={i} x={-r2 * 0.16} y={-r1 - (r2 - r1)} width={r2 * 0.32} height={(r2 - r1) + 4} rx="2" transform={`rotate(${a})`} />;
  });
  return (
    <section className="flex min-w-0 flex-1 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-10 text-center" aria-label="Settings">
      <svg viewBox="0 0 220 170" className="h-44 w-56" role="img" aria-label="Settings">
        <defs>
          <linearGradient id="gearTeal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0A7C96" /><stop offset="1" stopColor="#00566C" /></linearGradient>
          <linearGradient id="gearOrange" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFC233" /><stop offset="1" stopColor="#EBBD3D" /></linearGradient>
        </defs>
        <ellipse cx="110" cy="158" rx="80" ry="7" fill="#E0F0F4" />
        <g transform="translate(88 82)">
          <g className="dr-gear-cw" fill="url(#gearTeal)">
            {teeth(10, 46, 58)}
            <circle r="48" />
            <circle r="20" fill="#FFFFFF" />
            <circle r="9" fill="#EBBD3D" />
          </g>
        </g>
        <g transform="translate(158 48)">
          <g className="dr-gear-ccw" fill="url(#gearOrange)">
            {teeth(8, 24, 33)}
            <circle r="26" />
            <circle r="10" fill="#FFFFFF" />
            <circle r="4.5" fill="#00566C" />
          </g>
        </g>
        <circle className="dr-gear-dot" cx="172" cy="122" r="5" fill="#16A34A" />
        <circle className="dr-gear-dot dr-gear-dot2" cx="40" cy="34" r="4" fill="#EBBD3D" />
      </svg>
      <h2 className="mt-4 text-lg font-extrabold text-slate-900">Settings</h2>
      <p className="mt-1 max-w-md text-sm text-slate-500">Choose a section on the left to see and change how DIRECT RIDE works.</p>
    </section>
  );
}

// Display & animations: one switch for every animation in this console (kept in this browser).
const ANIMATED = [
  ["Home figures", "count up and rise in one after another"],
  ["Charts", "bars grow, lines and rings draw themselves, donuts turn in"],
  ["Pages", "content rises in when you open a page"],
  ["Start pictures", "Settings gears and the page icons on Users, Pricing, Bills and Messages"],
  ["Small touches", "the Live dot breathes, figure tiles lift on hover, buttons press in"],
];
function DisplaySettings() {
  const [on, setOn] = useState(motionOn);
  const toggle = () => { setMotion(!on); setOn(!on); };
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-extrabold">Animations</h2>
          <p className="text-xs text-slate-500">Applies at once, in this browser. The first time, it follows your computer's “reduce motion” setting.</p>
        </div>
        <button type="button" role="switch" aria-checked={on} onClick={toggle} data-testid="motion-switch"
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${on ? "bg-[#00566C]" : "bg-slate-300"}`}>
          <span className="sr-only">Animations</span>
          <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-6" : "translate-x-1"}`} />
        </button>
      </div>
      <p className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${on ? "bg-[#E0F0F4] text-[#00566C]" : "bg-slate-100 text-slate-600"}`}>
        <Icon name={on ? "play" : "pause"} size={14} />{on ? "Animations are on" : "Animations are off: nothing moves"}
      </p>
      <ul className="mt-4 space-y-2 text-sm">
        {ANIMATED.map(([what, how]) => (
          <li key={what} className="flex gap-2"><Icon name={on ? "checkCircle" : "xCircle"} size={18} className={on ? "text-[#15803D]" : "text-slate-400"} /><span><b>{what}</b>: {how}</span></li>
        ))}
      </ul>
    </Card>
  );
}

// Security & application settings (as before; Save keeps the same values).
function SecuritySettings() {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    try { setSettings((await getSettings()).data); } catch { setSettings(null); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const saveSecurity = async () => {
    setMsg("");
    try { await updateSettings({ ...(settings || {}), security: { otpEnabled: true, twoFactor: true, sessionTimeoutMinutes: 30 } }); setMsg("Security settings saved."); load(); }
    catch (e) { setMsg(e.message); }
  };
  if (loading) return <Loading />;
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-base font-extrabold">Security & application settings</h2>
        <Button icon="save" onClick={saveSecurity}>Save security settings</Button>
      </div>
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
      {msg ? <p className="mt-2 text-xs text-slate-600" role="status">{msg}</p> : null}
    </Card>
  );
}

// Audit log: recent activity (as before).
function AuditLog() {
  const [logs, setLogs] = useState(null);
  useEffect(() => { getAuditLogs().then((r) => setLogs(r.data || [])).catch(() => setLogs([])); }, []);
  const pagedLogs = usePaged(logs || []);
  if (!logs) return <Loading />;
  return (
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

// How bookings get a driver: the system picks one (auto) or an administrator assigns every booking (manual).
const ASSIGN_MODES = [
  ["auto", "Auto assign", "The system gives each new booking to a driver straight away: a free online driver, the passenger's favourite, or one finishing a trip nearby. If nobody answers in 3 minutes it tries the next driver, and asks you only when no driver is available."],
  ["manual", "Manual assign", "The system never picks a driver. Every new booking waits for an administrator, and you are notified to assign a driver in Bookings."],
];
function DriverAssignment() {
  const [mode, setMode] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { getAssignmentSettings().then((r) => { setMode(r.data.mode); setSaved(r.data.mode); }).catch((e) => setMsg(e.message)); }, []);
  const save = async () => {
    setBusy(true); setMsg("");
    try {
      const r = await saveAssignmentSettings({ mode });
      setSaved(r.data.mode); setMode(r.data.mode);
      setMsg(r.data.mode === "auto" ? "Auto assign is on. New bookings get a driver automatically." : "Manual assign is on. Every new booking waits for an administrator to assign a driver.");
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold">Driver assignment</h2>
          <p className="text-xs text-slate-500">Applies to new bookings and to bookings still waiting for a driver. Drivers already assigned keep their trips.</p>
        </div>
        <Button icon="save" onClick={save} disabled={!mode || mode === saved || busy}>{busy ? "Saving…" : "Save"}</Button>
      </div>
      {!mode ? (msg ? <p className="text-sm text-red-700">{msg}</p> : <Loading />) : (
        <div className="grid gap-3 md:grid-cols-2" role="radiogroup" aria-label="Driver assignment">
          {ASSIGN_MODES.map(([key, title, text]) => (
            <label key={key} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${mode === key ? "border-[#00566C] bg-[#E6F2F5]" : "border-slate-200"}`}>
              <input type="radio" name="assign-mode" value={key} checked={mode === key} onChange={() => setMode(key)} className="mt-1 accent-[#00566C]" />
              <span>
                <span className="flex items-center gap-2 text-sm font-bold">{title}{saved === key ? <Badge tone="green">Active</Badge> : null}</span>
                <span className="mt-0.5 block text-xs text-slate-600">{text}</span>
              </span>
            </label>
          ))}
        </div>
      )}
      {mode && msg ? <p className="mt-2 text-xs text-slate-600" role="status">{msg}</p> : null}
    </Card>
  );
}

// Notification sounds: one tone per kind of account, the same choices as in the admin app.
// Click a tone to hear it; Save applies it on every phone and this console straight away.
const SOUND_ROLES = [["passenger", "Passengers"], ["driver", "Drivers"], ["admin", "Administrators"]];
function NotificationSounds() {
  const [v, setV] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { getSoundSettings().then((r) => { setV(r.data); setSaved(r.data); }).catch((e) => setMsg(e.message)); }, []);
  const changed = v && JSON.stringify(v) !== JSON.stringify(saved);
  const pick = (role, key) => { setV({ ...v, [role]: key }); previewTone(key); };
  const save = async () => {
    setBusy(true); setMsg("");
    try { const r = await saveSoundSettings(v); setV(r.data); setSaved(r.data); setAdminTone(r.data.admin); setMsg("Saved. Every phone and this console now play the selected tones for new notifications and messages."); }
    catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold">Notification sounds</h2>
          <p className="text-xs text-slate-500">Click a tone to hear it. Played when a notification or a chat message arrives while the app is open (phones in silent mode stay silent).</p>
        </div>
        <Button icon="save" onClick={save} disabled={!changed || busy}>{busy ? "Saving…" : "Save sounds"}</Button>
      </div>
      {!v ? (msg ? <p className="text-sm text-red-700">{msg}</p> : <Loading />) : (
        <div className="space-y-3">
          {SOUND_ROLES.map(([role, label]) => (
            <div key={role}>
              <p className="mb-1 text-xs font-semibold text-slate-600">{label}</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`${label} tone`}>
                {TONES.map((tone) => {
                  const on = v[role] === tone.key;
                  return (
                    <button key={tone.key} type="button" role="radio" aria-checked={on} onClick={() => pick(role, tone.key)}
                      className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${on ? "border-[#00566C] bg-[#00566C] text-white" : "border-slate-300 text-slate-700 hover:border-[#00566C]"}`}>
                      {tone.file ? (on ? "🔊 " : "♪ ") : "🔇 "}{tone.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      {v && msg ? <p className="mt-2 text-xs text-slate-600" role="status">{msg}</p> : null}
    </Card>
  );
}

// Which ways to pay are switched on (read only, as in the admin app). MTN MoMo and Airtel Money
// switch on when their merchant keys are set on the server.
const METHOD_LABELS = { mtn_momo: "MTN MoMo", airtel_money: "Airtel Money", cash: "Cash", wallet: "Wallet", card: "Card", mobile_money: "Mobile money" };
function PaymentMethods() {
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    getPaymentConfig().then((r) => {
      const m = r.data?.methods || r.data?.available || {};
      const list = Array.isArray(m)
        ? m.map((x) => [METHOD_LABELS[x.key || x.method || x] || (x.key || x.method || x), x.available !== false])
        : Object.entries(m).map(([k, v]) => [METHOD_LABELS[k] || k, typeof v === "object" ? v.available !== false : !!v]);
      setRows(list);
    }).catch((e) => setMsg(e.message));
  }, []);
  return (
    <Card>
      <h2 className="text-base font-extrabold">Payment methods</h2>
      <p className="mb-3 text-xs text-slate-500">MTN MoMo and Airtel Money switch on when their merchant keys are set on the server.</p>
      {!rows ? (msg ? <p className="text-sm text-red-700">{msg}</p> : <Loading />) : rows.length ? (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map(([label, on]) => (
            <li key={label} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <span className="font-semibold">{label}</span>
              <Badge tone={on ? "green" : "slate"} dot>{on ? "Available" : "Not configured"}</Badge>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-500">Payment configuration could not be loaded.</p>}
    </Card>
  );
}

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
