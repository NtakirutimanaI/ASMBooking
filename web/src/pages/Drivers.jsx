import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  getDrivers, getDriver, getDriverOptions, createDriver, updateDriver, uploadDriverDocument,
  submitDriver, reviewDriver, reviewDriverDocument, setDriverStatus,
} from "../api";
import { Card, StatCard, Badge, Button, Input, Select, Textarea, Empty, Loading, Modal, Pager, usePaged } from "../components/ui";
import Icon from "../components/Icon";

// Verification and account status colours used everywhere on this page.
const VERIFY = {
  draft: { label: "Draft", tone: "slate" },
  pending: { label: "Waiting for review", tone: "amber" },
  corrections_requested: { label: "Corrections requested", tone: "purple" },
  rejected: { label: "Rejected", tone: "red" },
  approved: { label: "Approved", tone: "green" },
};
const DOC_STATUS = {
  missing: { label: "Missing", tone: "slate" },
  pending: { label: "To review", tone: "amber" },
  approved: { label: "Accepted", tone: "green" },
  rejected: { label: "Not accepted", tone: "red" },
};
const DOCS = [
  ["profileImage", "Profile photo"],
  ["licenseImage", "Driving licence"],
  ["nationalIdImage", "National ID"],
  ["vehicleRegistration", "Vehicle registration"],
  ["insurance", "Insurance certificate"],
  ["inspectionCertificate", "Inspection certificate"],
];
const EMPTY = {
  name: "", email: "", phone: "", driverCode: "", password: "", address: "", emergencyContactName: "", emergencyContactPhone: "",
  licenseNumber: "", licenseExpiry: "", nationalId: "",
  vehicleCategory: "", vehicleMake: "", vehicleModel: "", vehicleNumber: "", vehicleColor: "", vehicleYear: "", vehicleCapacity: "",
  insuranceExpiry: "", inspectionExpiry: "",
};
const when = (v) => (v ? new Date(v).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const vehicleLine = (d) => [d.vehicleMake, d.vehicleModel].filter(Boolean).join(" ") || "—";
const initials = (name) => String(name || "D").split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase();

function VerifyBadge({ status }) {
  const v = VERIFY[status] || VERIFY.pending;
  return <Badge tone={v.tone} dot>{v.label}</Badge>;
}

function Avatar({ d, size = "h-10 w-10" }) {
  return d.profileImage
    ? <img src={d.profileImage} alt="" className={`${size} shrink-0 rounded-full object-cover ring-1 ring-slate-200`} />
    : <span className={`${size} flex shrink-0 items-center justify-center rounded-full bg-[#00566C]/10 text-xs font-bold text-[#00566C]`}>{initials(d.name)}</span>;
}

export default function Drivers() {
  const navigate = useNavigate();
  const [drivers, setDrivers] = useState([]);
  const [options, setOptions] = useState({ categories: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [verify, setVerify] = useState("");
  const [account, setAccount] = useState("");
  const [category, setCategory] = useState("");
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null); // { mode: "create" | "edit", driver? }
  const [created, setCreated] = useState(null); // { driver, temporaryPassword }

  const load = useCallback(async () => {
    try {
      const [d, o] = await Promise.all([getDrivers(), getDriverOptions().catch(() => ({ data: { categories: [] } }))]);
      setDrivers(d.data || []);
      setOptions(o.data || { categories: [] });
      setError("");
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const c = { total: drivers.length, pending: 0, corrections_requested: 0, approved: 0, suspended: 0, alerts: 0 };
    drivers.forEach((d) => {
      if (c[d.verificationStatus] !== undefined) c[d.verificationStatus] += 1;
      if (d.driverStatus === "suspended") c.suspended += 1;
      if ((d.alerts || []).length) c.alerts += 1;
    });
    return c;
  }, [drivers]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return drivers.filter((d) => {
      if (verify && d.verificationStatus !== verify) return false;
      if (account === "online" && !d.isOnline) return false;
      if (account && account !== "online" && d.driverStatus !== account) return false;
      if (category === "none" ? d.vehicleCategory : category && d.vehicleCategory !== category) return false;
      if (!term) return true;
      return [d.name, d.email, d.phone, d.driverCode, d.vehicleNumber, d.vehicleModel, d.vehicleMake, d.licenseNumber, d.nationalId]
        .filter(Boolean).some((v) => String(v).toLowerCase().includes(term));
    });
  }, [drivers, q, verify, account, category]);
  const paged = usePaged(filtered, { resetKey: `${q}|${verify}|${account}|${category}` });

  // Keeps the list in step after a change made in a dialog.
  const replace = (rec) => setDrivers((list) => (list.some((d) => d._id === rec._id) ? list.map((d) => (d._id === rec._id ? { ...d, ...rec } : d)) : [rec, ...list]));

  if (loading && !drivers.length) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Driver Management</h1>
          <p className="text-sm text-slate-500">Register drivers, check their documents and manage verification and account status.</p>
        </div>
        <div className="flex gap-2">
          <Button icon="refresh" variant="secondary" onClick={load}>Refresh</Button>
          <Button icon="plus" onClick={() => setForm({ mode: "create" })}>Register driver</Button>
        </div>
      </div>

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error} <button className="ml-2 font-semibold underline" onClick={load}>Retry</button></div> : null}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard compact label="All drivers" value={counts.total} icon="steering" tone="primary" />
        <StatCard compact label="Waiting for review" value={counts.pending} icon="clock" tone="amber" />
        <StatCard compact label="Corrections requested" value={counts.corrections_requested} icon="pencil" tone="blue" />
        <StatCard compact label="Approved" value={counts.approved} icon="checkCircle" tone="green" />
        <StatCard compact label="Suspended" value={counts.suspended} icon="pause" tone="red" />
        <StatCard compact label="Expiring papers" value={counts.alerts} icon="alert" tone="amber" hint="Licence, insurance or inspection" />
      </div>

      <Card>
        <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Input icon="search" placeholder="Search name, code, phone, plate, licence" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select value={verify} onChange={(e) => setVerify(e.target.value)} aria-label="Verification">
            <option value="">All verification statuses</option>
            {Object.entries(VERIFY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Select value={account} onChange={(e) => setAccount(e.target.value)} aria-label="Account status">
            <option value="">All account statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="online">Online now</option>
          </Select>
          <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Vehicle category">
            <option value="">All vehicle categories</option>
            {(options.categories || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            <option value="none">No category</option>
          </Select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-slate-500">
                <th className="py-2 pr-3">Driver</th><th className="py-2 pr-3">Vehicle</th><th className="py-2 pr-3">Verification</th>
                <th className="py-2 pr-3">Documents</th><th className="py-2 pr-3">Account</th><th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paged.rows.map((d) => (
                <tr key={d._id} className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={() => setOpenId(d._id)}>
                  <td className="py-2 pr-3">
                    <div className="flex items-center gap-3">
                      <Avatar d={d} />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{d.name}</p>
                        <p className="text-xs text-slate-500"><span className="font-mono font-semibold text-slate-700">{d.driverCode || "—"}</span> · {d.phone || d.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-2 pr-3 text-slate-600">
                    <p>{vehicleLine(d)}</p>
                    <p className="text-xs">{d.vehicleNumber || "No plate"}{d.vehicleCategoryName ? ` · ${d.vehicleCategoryName}` : ""}</p>
                  </td>
                  <td className="py-2 pr-3"><VerifyBadge status={d.verificationStatus} /></td>
                  <td className="py-2 pr-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-[#00566C]" style={{ width: `${(d.documentsUploaded / d.documentsRequired) * 100}%` }} /></div>
                      <span className="text-xs text-slate-600">{d.documentsUploaded}/{d.documentsRequired}</span>
                      {d.documentsToReview ? <Badge tone="amber">{d.documentsToReview} to review</Badge> : null}
                      {(d.alerts || []).length ? <span title={d.alerts.map((a) => a.message).join("\n")} className={d.alerts.some((a) => a.level === "danger") ? "text-red-600" : "text-amber-600"}><Icon name="alert" size={16} /></span> : null}
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    {d.driverStatus === "suspended" ? <Badge tone="red">Suspended</Badge> : <Badge tone={d.isOnline ? "green" : "slate"}>{d.isOnline ? "Online" : "Offline"}</Badge>}
                  </td>
                  <td className="py-2 text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="flex justify-end gap-1">
                      <Button icon="eye" size="sm" variant="ghost" onClick={() => setOpenId(d._id)}>View</Button>
                      <Button icon="pencil" size="sm" variant="ghost" onClick={() => setForm({ mode: "edit", driver: d })}>Edit</Button>
                      <Button icon="chat" size="sm" variant="ghost" onClick={() => navigate(`/messages?user=${encodeURIComponent(d._id)}`)}>Message</Button>
                    </div>
                  </td>
                </tr>
              ))}
              {!filtered.length ? <tr><td colSpan={6}><Empty icon="steering">{drivers.length ? "No drivers match these filters." : "No drivers yet. Register the first one."}</Empty></td></tr> : null}
            </tbody>
          </table>
        </div>
        <Pager paged={paged} label="drivers" />
      </Card>

      {openId ? (
        <DriverProfile
          id={openId}
          onClose={() => setOpenId(null)}
          onChanged={replace}
          onEdit={(d) => setForm({ mode: "edit", driver: d })}
          onMessage={(d) => navigate(`/messages?user=${encodeURIComponent(d._id)}`)}
        />
      ) : null}

      {form ? (
        <DriverForm
          mode={form.mode}
          driver={form.driver}
          categories={options.categories || []}
          onClose={() => setForm(null)}
          onSaved={(rec, temporaryPassword) => {
            replace(rec);
            setForm(null);
            if (form.mode === "create") setCreated({ driver: rec, temporaryPassword });
            else if (openId === rec._id) { setOpenId(null); setTimeout(() => setOpenId(rec._id), 0); }
          }}
        />
      ) : null}

      {created ? (
        <Modal title="Driver registered" subtitle={`${created.driver.name} · ${created.driver.driverCode}`} onClose={() => setCreated(null)}
          footer={<><Button variant="secondary" onClick={() => setCreated(null)}>Close</Button><Button icon="eye" onClick={() => { setOpenId(created.driver._id); setCreated(null); }}>Open profile</Button></>}>
          <div className="space-y-3 text-sm">
            <p>The driver account is saved. Status: <VerifyBadge status={created.driver.verificationStatus} /></p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase text-slate-500">Driver code</p>
              <p className="font-mono text-lg font-bold">{created.driver.driverCode}</p>
            </div>
            {created.temporaryPassword ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs font-semibold uppercase text-amber-700">Temporary password (shown only now)</p>
                <p className="font-mono text-lg font-bold text-slate-900">{created.temporaryPassword}</p>
                <p className="mt-1 text-xs text-amber-800">Give it to the driver privately. They can also set their own password with "Forgot password" in the app.</p>
              </div>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ profile
function DriverProfile({ id, onClose, onChanged, onEdit, onMessage }) {
  const [d, setD] = useState(null);
  const [tab, setTab] = useState("overview");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState({ tone: "", text: "" });
  const [marks, setMarks] = useState({}); // document review marks: { key: { status, note } }
  const [decision, setDecision] = useState("");
  const [reason, setReason] = useState("");
  const [suspendReason, setSuspendReason] = useState("");
  const [askSuspend, setAskSuspend] = useState(false);

  const load = useCallback(async () => {
    try { const r = await getDriver(id); setD(r.data); }
    catch (e) { setMsg({ tone: "error", text: e.message }); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const run = async (key, fn, ok) => {
    setBusy(key); setMsg({ tone: "", text: "" });
    try {
      const r = await fn();
      setD(r.data); onChanged(r.data);
      setMsg({ tone: "ok", text: ok });
      return true;
    } catch (e) {
      setMsg({ tone: "error", text: e.data?.missing ? `${e.message}` : e.message });
      return false;
    } finally { setBusy(""); }
  };

  const decide = async () => {
    const done = await run("review", () => reviewDriver(id, { decision, reason, documents: marks }), {
      approve: "Driver approved. They were notified and can now go online.",
      reject: "Application rejected. The driver was notified.",
      corrections: "Corrections requested. The driver was notified.",
    }[decision]);
    if (done) { setDecision(""); setReason(""); setMarks({}); }
  };

  if (!d) {
    return <Modal title="Driver profile" onClose={onClose} wide>{msg.text ? <p className="text-sm text-red-600">{msg.text}</p> : <Loading />}</Modal>;
  }
  const canSubmit = ["draft", "corrections_requested", "rejected"].includes(d.verificationStatus);
  const suspended = d.driverStatus === "suspended";

  const footer = (
    <>
      <Button icon="chat" variant="secondary" onClick={() => onMessage(d)}>Message</Button>
      {suspended
        ? <Button icon="play" variant="secondary" disabled={!!busy} onClick={() => run("status", () => setDriverStatus(id, "active"), "Driver reactivated and notified.")}>Reactivate</Button>
        : <Button icon="pause" variant="secondary" disabled={!!busy} onClick={() => setAskSuspend(true)}>Suspend</Button>}
      <Button icon="pencil" variant="secondary" onClick={() => onEdit(d)}>Edit</Button>
      {canSubmit ? <Button icon="send" disabled={!!busy} onClick={() => run("submit", () => submitDriver(id), "Submitted for verification.")}>Submit for verification</Button> : null}
      {d.verificationStatus !== "draft" ? <Button icon="shield" disabled={!!busy} onClick={() => { setTab("documents"); setDecision(d.verificationStatus === "approved" ? "corrections" : "approve"); }}>Review</Button> : null}
    </>
  );

  return (
    <Modal title={d.name} subtitle={`${d.driverCode} · registered ${when(d.createdAt)}`} onClose={onClose} wide footer={footer}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar d={d} size="h-16 w-16" />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <VerifyBadge status={d.verificationStatus} />
              {suspended ? <Badge tone="red">Suspended</Badge> : <Badge tone={d.isOnline ? "green" : "slate"}>{d.isOnline ? "Online" : "Offline"}</Badge>}
              <Badge tone="blue">{d.documentsUploaded}/{d.documentsRequired} documents</Badge>
            </div>
            <p className="text-sm text-slate-600">{d.phone} · {d.email}</p>
            {d.correctionNote ? <p className="text-sm text-purple-700"><b>Corrections asked:</b> {d.correctionNote}</p> : null}
            {d.rejectionReason && d.verificationStatus === "rejected" ? <p className="text-sm text-red-700"><b>Rejection reason:</b> {d.rejectionReason}</p> : null}
            {suspended && d.statusReason ? <p className="text-sm text-red-700"><b>Suspended:</b> {d.statusReason}</p> : null}
          </div>
        </div>

        {(d.alerts || []).map((a) => (
          <div key={a.field} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${a.level === "danger" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}><Icon name="alert" size={16} />{a.message}</div>
        ))}
        {msg.text ? <div className={`rounded-lg px-3 py-2 text-sm ${msg.tone === "error" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>{msg.text}</div> : null}

        {askSuspend ? (
          <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3">
            <Textarea label="Reason for suspension (sent to the driver)" placeholder="e.g. Repeated late pickups" rows={2} value={suspendReason} onChange={(e) => setSuspendReason(e.target.value)} />
            <div className="flex gap-2">
              <Button variant="danger" icon="pause" disabled={!!busy || suspendReason.trim().length < 3} onClick={async () => { if (await run("status", () => setDriverStatus(id, "suspended", suspendReason.trim()), "Driver suspended and notified.")) { setAskSuspend(false); setSuspendReason(""); } }}>Suspend driver</Button>
              <Button variant="secondary" onClick={() => setAskSuspend(false)}>Cancel</Button>
            </div>
          </div>
        ) : null}

        <div className="flex gap-1 border-b border-slate-200">
          {[["overview", "Profile"], ["documents", "Documents & review"], ["vehicle", "Vehicle"], ["history", "History"]].map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${tab === k ? "border-[#00566C] text-[#00566C]" : "border-transparent text-slate-500 hover:text-slate-700"}`}>{label}</button>
          ))}
        </div>

        {tab === "overview" ? (
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            <Field label="Full name" value={d.name} />
            <Field label="Driver code" value={d.driverCode} mono />
            <Field label="Phone" value={d.phone} />
            <Field label="Email" value={d.email} />
            <Field label="Address" value={d.address} />
            <Field label="Emergency contact" value={[d.emergencyContactName, d.emergencyContactPhone].filter(Boolean).join(" · ")} />
            <Field label="Driving licence number" value={d.licenseNumber} />
            <Field label="Licence expiry" value={d.licenseExpiry} />
            <Field label="National ID number" value={d.nationalId} />
            <Field label="Rating / trips" value={`${Number(d.rating || 0).toFixed(1)} ★ · ${d.totalRides || 0} trips`} />
            <Field label="Submitted" value={when(d.submittedAt)} />
            <Field label="Last decision" value={when(d.decidedAt)} />
          </dl>
        ) : null}

        {tab === "vehicle" ? (
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            <Field label="Vehicle category" value={d.vehicleCategoryName ? `${d.vehicleCategoryName}${d.vehicleCategoryStatus && d.vehicleCategoryStatus !== "published" ? ` (${d.vehicleCategoryStatus})` : ""}` : ""} />
            <Field label="Plate number" value={d.vehicleNumber} mono />
            <Field label="Make and model" value={vehicleLine(d)} />
            <Field label="Colour" value={d.vehicleColor} />
            <Field label="Year" value={d.vehicleYear} />
            <Field label="Seats" value={d.vehicleCapacity} />
            <Field label="Insurance expiry" value={d.insuranceExpiry} />
            <Field label="Inspection expiry" value={d.inspectionExpiry} />
            <div className="sm:col-span-2">
              <p className="text-xs font-semibold text-slate-500">Registered in the fleet</p>
              {(d.vehicles || []).length ? d.vehicles.map((v) => <p key={v._id} className="text-sm">{v.plateNumber} · {[v.make, v.model].filter(Boolean).join(" ")} · <Badge tone={v.status === "active" ? "green" : "slate"}>{v.status}</Badge></p>) : <p className="text-sm text-slate-500">Not yet. Choose a category and plate number to register the vehicle.</p>}
            </div>
          </dl>
        ) : null}

        {tab === "documents" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {DOCS.map(([key, label]) => (
                <DocumentCard key={key} label={label} doc={d.documents?.[key]} reviewing={!!decision} mark={marks[key]}
                  onMark={(m) => setMarks((x) => ({ ...x, [key]: { ...(x[key] || {}), ...m } }))}
                  busy={busy === `doc-${key}`} reviewBusy={busy === `rev-${key}`}
                  onReview={(status, note) => run(`rev-${key}`, () => reviewDriverDocument(id, key, status, note), status === "approved" ? `${label} approved. The driver was notified.` : `${label} not accepted. The driver was asked for a new one.`)}
                  onUpload={(file) => run(`doc-${key}`, () => uploadDriverDocument(id, key, file), `${label} uploaded.`)} />
              ))}
            </div>
            {decision ? (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-sm font-bold text-slate-900">Verification decision</p>
                <div className="flex flex-wrap gap-2">
                  {[["approve", "Approve", "check"], ["corrections", "Request corrections", "pencil"], ["reject", "Reject", "x"]].map(([k, label, icon]) => (
                    <button key={k} onClick={() => setDecision(k)} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-semibold ${decision === k ? "border-[#00566C] bg-[#00566C] text-white" : "border-slate-300 bg-white text-slate-700"}`}><Icon name={icon} size={14} />{label}</button>
                  ))}
                </div>
                {decision !== "approve"
                  ? <Textarea placeholder="e.g. The licence photo is not clear" label={decision === "reject" ? "Reason (sent to the driver)" : "What the driver must correct (sent to the driver)"} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
                  : <p className="text-xs text-slate-500">Approving accepts every document. Mark a document "Not accepted" above and choose "Request corrections" instead if one must be replaced.</p>}
                <div className="flex gap-2">
                  <Button icon="check" disabled={busy === "review" || (decision !== "approve" && reason.trim().length < 3)} onClick={decide}>Confirm decision</Button>
                  <Button variant="secondary" onClick={() => { setDecision(""); setMarks({}); }}>Cancel</Button>
                </div>
              </div>
            ) : d.verificationStatus !== "draft" ? (
              <Button icon="shield" variant="secondary" onClick={() => setDecision("approve")}>Start review</Button>
            ) : <p className="text-sm text-slate-500">Submit the application for verification before reviewing it.</p>}
          </div>
        ) : null}

        {tab === "history" ? (
          <ol className="space-y-3">
            {(d.history || []).map((h, i) => (
              <li key={i} className="flex gap-3">
                <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#00566C]" />
                <div className="min-w-0 text-sm">
                  <p className="font-semibold capitalize text-slate-900">{String(h.action).replace(/_/g, " ")} {h.status && VERIFY[h.status] ? <span className="ml-1 align-middle"><VerifyBadge status={h.status} /></span> : null}</p>
                  <p className="text-xs text-slate-500">{when(h.at)} · {h.byName || h.byRole || "system"}{h.byRole ? ` (${h.byRole})` : ""}</p>
                  {h.note ? <p className="text-slate-700">{h.note}</p> : null}
                  {(h.changes || []).length ? <p className="text-xs text-slate-600">Changed: {h.changes.join(", ")}</p> : null}
                </div>
              </li>
            ))}
            {!(d.history || []).length ? <Empty icon="clock">No history recorded yet.</Empty> : null}
          </ol>
        ) : null}
      </div>
    </Modal>
  );
}

function Field({ label, value, mono }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-slate-500">{label}</dt>
      <dd className={`text-sm text-slate-900 ${mono ? "font-mono font-semibold" : ""}`}>{value || value === 0 ? value : "—"}</dd>
    </div>
  );
}

function DocumentCard({ label, doc = {}, reviewing, mark, onMark, onUpload, onReview, busy, reviewBusy }) {
  const st = DOC_STATUS[mark?.status || doc.status] || DOC_STATUS.missing;
  const [rejectNote, setRejectNote] = useState(null); // null: not rejecting
  const inputId = `doc-${label.replace(/\W/g, "")}`;
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
      <a href={doc.url || undefined} target="_blank" rel="noreferrer" className={`flex h-32 items-center justify-center bg-slate-50 ${doc.url ? "" : "pointer-events-none"}`}>
        {!doc.uploaded ? <span className="flex flex-col items-center gap-1 text-xs text-slate-400"><Icon name="image" size={24} />Not uploaded</span>
          : doc.kind === "pdf" ? <span className="flex flex-col items-center gap-1 text-xs font-semibold text-slate-600"><Icon name="file" size={28} />PDF document · open</span>
            : <img src={doc.url} alt={label} className="h-full w-full object-cover" />}
      </a>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold text-slate-900">{label}</p>
          <Badge tone={st.tone}>{st.label}</Badge>
        </div>
        {doc.note && !mark ? <p className="text-xs text-red-600">{doc.note}</p> : null}
        {doc.uploadedAt ? <p className="text-[11px] text-slate-400">Uploaded {when(doc.uploadedAt)}{doc.uploadedBy ? ` by ${doc.uploadedBy}` : ""}</p> : null}
        {reviewing && doc.uploaded ? (
          <div className="space-y-1.5">
            <div className="flex gap-1">
              <button onClick={() => onMark({ status: "approved" })} className={`flex-1 rounded-md border px-2 py-1 text-xs font-semibold ${mark?.status === "approved" ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 text-slate-700"}`}>Accept</button>
              <button onClick={() => onMark({ status: "rejected" })} className={`flex-1 rounded-md border px-2 py-1 text-xs font-semibold ${mark?.status === "rejected" ? "border-red-600 bg-red-600 text-white" : "border-slate-300 text-slate-700"}`}>Not accepted</button>
            </div>
            {mark?.status === "rejected" ? <input className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs" placeholder="What is wrong? (sent to the driver)" value={mark.note || ""} onChange={(e) => onMark({ note: e.target.value })} /> : null}
          </div>
        ) : null}
        {/* Waiting for review (or not accepted): decide on this document alone. */}
        {!reviewing && doc.uploaded && doc.status !== "approved" ? (
          <div className="space-y-1.5">
            <div className="flex gap-1">
              <button disabled={reviewBusy} onClick={() => onReview("approved", "")} className="flex-1 rounded-md border border-emerald-600 bg-emerald-600 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">{reviewBusy ? "Saving…" : "Approve"}</button>
              {rejectNote === null
                ? <button disabled={reviewBusy} onClick={() => setRejectNote("")} className="flex-1 rounded-md border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700">Reject</button>
                : <button disabled={reviewBusy || rejectNote.trim().length < 3} onClick={async () => { if (await onReview("rejected", rejectNote.trim())) setRejectNote(null); }} className="flex-1 rounded-md border border-red-600 bg-red-600 px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">Send rejection</button>}
            </div>
            {rejectNote !== null ? <input autoFocus className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs" placeholder="Why is it not accepted? (sent to the driver)" value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} /> : null}
          </div>
        ) : null}
        <label htmlFor={inputId} className={`mt-auto inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${busy ? "opacity-50" : ""}`}>
          <Icon name="upload" size={14} />{busy ? "Uploading…" : doc.uploaded ? "Replace file" : "Upload file"}
        </label>
        <input id={inputId} type="file" accept={label === "Profile photo" ? "image/*" : "image/*,application/pdf"} className="hidden" disabled={busy}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onUpload(f); }} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ create / edit
function DriverForm({ mode, driver, categories, onClose, onSaved }) {
  const editing = mode === "edit";
  const [v, setV] = useState(() => (editing ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, driver?.[k] ?? ""])) : { ...EMPTY }));
  const [files, setFiles] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const previews = useMemo(() => Object.fromEntries(Object.entries(files).map(([k, f]) => [k, f && f.type.startsWith("image/") ? URL.createObjectURL(f) : ""])), [files]);
  useEffect(() => () => Object.values(previews).forEach((u) => u && URL.revokeObjectURL(u)), [previews]);
  const category = categories.find((c) => c._id === v.vehicleCategory);
  const categoryOptions = editing && driver?.vehicleCategory && !category && driver.vehicleCategoryName
    ? [...categories, { _id: driver.vehicleCategory, name: `${driver.vehicleCategoryName} (not published)` }] : categories;

  const save = async (submit) => {
    setBusy(true); setError("");
    try {
      const fields = { ...v };
      if (editing) {
        // Only what changed is sent, so the history shows real edits.
        Object.keys(fields).forEach((k) => { if (k === "password" || String(fields[k] ?? "") === String(driver?.[k] ?? "")) delete fields[k]; });
      } else {
        Object.keys(fields).forEach((k) => { if (fields[k] === "") delete fields[k]; });
        if (submit) fields.submit = "true";
      }
      const r = editing ? await updateDriver(driver._id, fields, files) : await createDriver(fields, files);
      onSaved(r.data, r.temporaryPassword);
    } catch (e) {
      setError(e.message);
    } finally { setBusy(false); }
  };

  const footer = (
    <>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      {editing
        ? <Button icon="save" disabled={busy} onClick={() => save(false)}>{busy ? "Saving…" : "Save changes"}</Button>
        : <>
          <Button icon="save" variant="secondary" disabled={busy} onClick={() => save(false)}>Save as draft</Button>
          <Button icon="send" disabled={busy} onClick={() => save(true)}>{busy ? "Saving…" : "Save and submit for verification"}</Button>
        </>}
    </>
  );

  return (
    <Modal title={editing ? `Edit ${driver.name}` : "Register a driver"} subtitle={editing ? `${driver.driverCode} · changes are saved to the driver's record and history` : "Saved permanently. Fields marked * are required to save; everything else is needed before verification."} onClose={onClose} wide footer={footer}>
      <div className="space-y-5">
        {error ? <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div> : null}
        <Section title="Personal details" icon="user">
          <Input label="Full name *" value={v.name} onChange={set("name")} maxLength={50} placeholder="e.g. Jean Claude Habimana" />
          <Input label="Phone number *" value={v.phone} onChange={set("phone")} placeholder="0788 123 456" />
          <Input label="Email *" type="email" value={v.email} onChange={set("email")} placeholder="e.g. jean.habimana@gmail.com" />
          <Input label="Driver code" value={v.driverCode} onChange={(e) => setV((x) => ({ ...x, driverCode: e.target.value.toUpperCase() }))} placeholder={editing ? "e.g. DR-0042" : "Leave empty to generate (DR-XXXXXX)"} maxLength={16} />
          <Input label="Address" value={v.address} onChange={set("address")} maxLength={200} placeholder="e.g. KG 11 Ave, Kicukiro, Kigali" />
          {!editing ? <Input label="Password" type="password" value={v.password} onChange={set("password")} placeholder="Leave empty for a temporary password" autoComplete="new-password" /> : <span />}
          <Input label="Emergency contact name" value={v.emergencyContactName} onChange={set("emergencyContactName")} placeholder="e.g. Marie Uwase (spouse)" />
          <Input label="Emergency contact phone" value={v.emergencyContactPhone} onChange={set("emergencyContactPhone")} placeholder="e.g. 0788 654 321" />
        </Section>

        <Section title="Licence and identity" icon="shield">
          <Input label="Driving licence number" value={v.licenseNumber} onChange={set("licenseNumber")} maxLength={40} placeholder="e.g. RW-DL-0012345" />
          <Input label="Licence expiry date" type="date" value={v.licenseExpiry} onChange={set("licenseExpiry")} />
          <Input label="National ID number" value={v.nationalId} onChange={set("nationalId")} maxLength={30} placeholder="16 digits, e.g. 1199080012345678" />
        </Section>

        <Section title="Vehicle" icon="car">
          <Select label="Vehicle category" value={v.vehicleCategory} onChange={set("vehicleCategory")}>
            <option value="">Choose an approved category</option>
            {categoryOptions.map((c) => <option key={c._id} value={c._id}>{c.name}{c.capacity ? ` · ${c.capacity} seats` : ""}</option>)}
          </Select>
          <Input label="Plate number" value={v.vehicleNumber} onChange={(e) => setV((x) => ({ ...x, vehicleNumber: e.target.value.toUpperCase() }))} placeholder="RAD 123 A" />
          <Input label="Make" value={v.vehicleMake} onChange={set("vehicleMake")} placeholder="Toyota" />
          <Input label="Model" value={v.vehicleModel} onChange={set("vehicleModel")} placeholder="Corolla" />
          <Input label="Colour" value={v.vehicleColor} onChange={set("vehicleColor")} placeholder="e.g. White" />
          <Input label="Year" type="number" value={v.vehicleYear} onChange={set("vehicleYear")} min={1950} placeholder="e.g. 2019" />
          <Input label={`Seats${category ? ` (at least ${category.capacity})` : ""}`} type="number" value={v.vehicleCapacity} onChange={set("vehicleCapacity")} min={1} max={60} placeholder={category ? `e.g. ${category.capacity}` : "e.g. 4"} />
          <Input label="Insurance expiry date" type="date" value={v.insuranceExpiry} onChange={set("insuranceExpiry")} />
          <Input label="Inspection expiry date" type="date" value={v.inspectionExpiry} onChange={set("inspectionExpiry")} />
        </Section>

        <Section title="Documents" icon="file" note="Photos (JPG, PNG, WebP) or PDF, up to 8 MB each. Documents are stored privately and only shown to administrators and the driver.">
          {DOCS.map(([key, label]) => {
            const current = driver?.documents?.[key];
            const f = files[key];
            return (
              <label key={key} className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 p-2 hover:bg-slate-50">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-400">
                  {previews[key] ? <img src={previews[key]} alt="" className="h-full w-full object-cover" />
                    : f ? <Icon name="file" size={20} />
                      : current?.uploaded ? (current.kind === "pdf" ? <Icon name="file" size={20} /> : <img src={current.url} alt="" className="h-full w-full object-cover" />)
                        : <Icon name="upload" size={20} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-800">{label}</span>
                  <span className="block truncate text-xs text-slate-500">{f ? f.name : current?.uploaded ? "Uploaded · choose a file to replace" : "Choose a file"}</span>
                </span>
                {f ? <button type="button" className="text-xs font-semibold text-slate-500 hover:text-red-600" onClick={(e) => { e.preventDefault(); setFiles((x) => { const n = { ...x }; delete n[key]; return n; }); }}>Remove</button> : null}
                <input type="file" className="hidden" accept={key === "profileImage" ? "image/*" : "image/*,application/pdf"}
                  onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) setFiles((x) => ({ ...x, [key]: file })); }} />
              </label>
            );
          })}
        </Section>
      </div>
    </Modal>
  );
}

function Section({ title, icon, note, children }) {
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold text-slate-900"><Icon name={icon} size={16} className="text-[#00566C]" />{title}</h3>
      {note ? <p className="mb-2 text-xs text-slate-500">{note}</p> : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>
    </section>
  );
}
