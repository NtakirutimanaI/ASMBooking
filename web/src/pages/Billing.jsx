import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import PageWelcome from "../components/PageWelcome";
import {
  getDocumentOptions, getDocuments, getDocument, previewReport, generateReport, createInvoice,
  voidDocument, shareDocument, revokeShare, fetchDocumentFile, getRides,
} from "../api";
import { Card, StatCard, Badge, Button, Input, Select, Textarea, Empty, Loading, Pager, usePaged } from "../components/ui";
import Icon from "../components/Icon";

// Reports are made on the Reports page (Download); every file made there is kept here.
const TABS = [
  { key: "archive", label: "Documents", icon: "archive" },
  { key: "bills", label: "Bill a trip", icon: "receipt" },
];
const STATUS_TONE = { issued: "green", void: "red", superseded: "slate" };
const STATUS_LABEL = { issued: "Issued", void: "Void", superseded: "Replaced" };
const TRIP_STATUSES = ["requested", "assigned", "accepted", "arrived", "picked_up", "in_progress", "completed", "cancelled"];
const EMPTY_FILTERS = { from: "", to: "", passenger: "", driver: "", booking: "", vehicle: "", location: "", search: "", paymentStatus: "", paymentMethod: "", status: "", category: "", accountStatus: "", verification: "", stars: "", recordStatus: "" };
const RECORD_STATUS = { complaints: ["open", "investigating", "resolved", "escalated"], promotions: ["active", "inactive", "expired"], safety: ["sos", "share_trip", "incident"] };
const pretty = (v) => String(v).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const rwf = (n) => `${Math.round(Number(n || 0)).toLocaleString()} RWF`;
const when = (v) => (v ? new Date(v).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const ref = (id) => String(id || "").slice(-8).toUpperCase();
const rowsText = (n) => `${Number(n || 0).toLocaleString()} ${Number(n) === 1 ? "row" : "rows"}`;
const kb = (n) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const cellText = (c, row) => {
  const v = row[c.key];
  if (v === null || v === undefined || v === "") return "";
  if (c.type === "money") return rwf(v);
  if (c.type === "date") return when(v);
  if (c.type === "percent") return `${Math.round(Number(v) * 100)}%`;
  if (c.type === "number") return Number(v).toLocaleString();
  return String(v);
};
const saveBlob = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};

export default function Billing() {
  const [params, setParams] = useSearchParams();
  // No tab in the address (opened from the sidebar): none selected, the animated page icon instead.
  const tab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab") : null;
  const [options, setOptions] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [error, setError] = useState("");
  const [archiveVersion, setArchiveVersion] = useState(0);

  useEffect(() => { getDocumentOptions().then((r) => setOptions(r.data)).catch((e) => setError(e.message)); }, []);
  const setTab = (key) => setParams((p) => { const n = new URLSearchParams(p); n.set("tab", key); if (key !== "bills") n.delete("ride"); return n; });
  const open = (doc) => { setViewing(doc); setArchiveVersion((v) => v + 1); };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Bills & statements</h1>
        <p className="text-sm text-slate-500">Every bill and report issued, numbered and kept here. Reports are made on the Reports page.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="tablist">
        {TABS.map((t) => (
          <Button key={t.key} icon={t.icon} variant={tab === t.key ? "primary" : "secondary"} onClick={() => setTab(t.key)}>{t.label}</Button>
        ))}
      </div>
      {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}
      {!tab ? <PageWelcome icon="receipt" title="Bills & statements" text="Open the documents already issued, or bill a completed trip." /> : null}
      {tab && !options && !error ? <Loading /> : null}
      {options && tab === "bills" ? <Bills initialRide={params.get("ride") || ""} onOpen={open} /> : null}
      {options && tab === "archive" ? <Archive key={archiveVersion} onOpen={setViewing} /> : null}
      {viewing ? <Viewer doc={viewing} onClose={() => setViewing(null)} onChanged={(d) => { setViewing(d); setArchiveVersion((v) => v + 1); }} /> : null}
    </div>
  );
}

// ---------- filters: only those the chosen report accepts ----------
function Filters({ options, category, value, onChange }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  const has = (k) => (category?.filters || []).includes(k);
  const pick = (k, label, list, any = "Any") => (has(k) && list.length ? (
    <Select label={label} value={value[k]} onChange={set(k)}>
      <option value="">{any}</option>
      {list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </Select>
  ) : null);
  const plain = (list) => list.map((v) => [v, pretty(v)]);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {has("from") ? <Input label="From" type="date" value={value.from} onChange={set("from")} /> : null}
      {has("to") ? <Input label="To" type="date" value={value.to} onChange={set("to")} /> : null}
      {pick("status", "Trip status", plain(TRIP_STATUSES))}
      {pick("recordStatus", "Status", plain(RECORD_STATUS[category?.value] || []))}
      {pick("verification", "Verification", plain(["approved", "pending", "corrections_requested", "rejected"]))}
      {pick("accountStatus", "Account", plain(["active", "deactivated", "suspended"]))}
      {pick("stars", "Stars", ["5", "4", "3", "2", "1"].map((v) => [v, `${v} ★`]))}
      {pick("passenger", "Passenger", options.passengers.map((p) => [p._id, p.name]), "All passengers")}
      {pick("driver", "Driver", options.drivers.map((d) => [d._id, `${d.name}${d.plateNumber ? ` · ${d.plateNumber}` : ""}`]), "All drivers")}
      {pick("category", "Vehicle category", [...(options.vehicleCategories || []).map((c) => [c.value, `${c.label}${c.status !== "published" ? ` (${c.status})` : ""}`]), ["none", "Not recorded"]], "All categories")}
      {pick("paymentStatus", "Payment status", plain(["paid", "pending", "processing", "failed"]))}
      {pick("paymentMethod", "Payment method", options.paymentMethods.map((m) => [m.value, m.label]))}
      {has("search") ? <Input label="Search" value={value.search} onChange={set("search")} placeholder="Name, phone, code or words" /> : null}
      {has("booking") ? <Input label="Booking ID" value={value.booking} onChange={set("booking")} placeholder="e.g. 8OX8UV2A" /> : null}
      {has("vehicle") ? <Input label="Vehicle" value={value.vehicle} onChange={set("vehicle")} placeholder="Plate or model" /> : null}
      {has("location") ? <Input label="Location" value={value.location} onChange={set("location")} placeholder="Pickup or destination" /> : null}
    </div>
  );
}

// Reports > Download: loads the report list and opens each generated file in the viewer.
export function ReportDownloads() {
  const [options, setOptions] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { getDocumentOptions().then((r) => setOptions(r.data)).catch((e) => setError(e.message)); }, []);
  if (error) return <div className="rounded bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</div>;
  if (!options) return <Loading />;
  return (
    <div className="space-y-3">
      <Reports options={options} onGenerated={setViewing} />
      {viewing ? <Viewer doc={viewing} onClose={() => setViewing(null)} onChanged={setViewing} /> : null}
    </div>
  );
}

// ---------- reports ----------
function Reports({ options, onGenerated }) {
  const [category, setCategory] = useState("summary");
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const cat = options.categories.find((c) => c.value === category);
  const clean = () => Object.fromEntries(Object.entries(filters).filter(([k, v]) => v && (cat?.filters || []).includes(k)));

  const run = async (kind) => {
    setBusy(kind); setError("");
    try {
      if (kind === "preview") setPreview((await previewReport(category, clean())).data);
      else onGenerated((await generateReport(category, clean(), kind)).data);
    } catch (e) { setError(e.message); }
    finally { setBusy(""); }
  };
  useEffect(() => { setPreview(null); }, [category]);

  return (
    <>
      <Card>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,320px)_1fr]">
          <Select label={`Report (${options.categories.length})`} value={category} onChange={(e) => setCategory(e.target.value)}>
            {[...new Set(options.categories.map((c) => c.group || "Reports"))].map((g) => (
              <optgroup key={g} label={g}>
                {options.categories.filter((c) => (c.group || "Reports") === g).map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </optgroup>
            ))}
          </Select>
          <p className="self-end pb-2 text-sm text-slate-500">{cat?.description}</p>
        </div>
        <div className="mt-4"><Filters options={options} category={cat} value={filters} onChange={setFilters} /></div>
        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button icon="eye" variant="secondary" onClick={() => run("preview")} disabled={!!busy}>{busy === "preview" ? "Loading…" : "Preview"}</Button>
          <Button icon="file" onClick={() => run("pdf")} disabled={!!busy}>{busy === "pdf" ? "Generating…" : "Generate PDF"}</Button>
          <Button icon="database" onClick={() => run("xlsx")} disabled={!!busy}>{busy === "xlsx" ? "Generating…" : "Generate Excel"}</Button>
          <Button icon="refresh" variant="ghost" onClick={() => { setFilters(EMPTY_FILTERS); setPreview(null); }}>Clear filters</Button>
        </div>
      </Card>
      {preview ? <ReportPreview data={preview} /> : null}
    </>
  );
}

function ReportPreview({ data }) {
  const pagedRows = usePaged(data.rows, { resetKey: data });
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-extrabold">{data.title} — preview</h2>
        <span className="text-xs text-slate-500">{data.filterText}</span>
      </div>
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {data.summary.slice(0, 8).map((s) => <StatCard key={s.label} label={s.label} value={typeof s.value === "number" ? s.value.toLocaleString() : s.value} icon="chart" />)}
      </div>
      {!data.rows.length ? <Empty>No records match these filters.</Empty> : (
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white"><tr className="border-b text-left text-xs uppercase text-slate-500">{data.columns.map((c) => <th key={c.key} className={`py-2 ${c.align === "right" ? "text-right" : ""}`}>{c.label}</th>)}</tr></thead>
            <tbody>
              {pagedRows.rows.map((r, i) => (
                <tr key={`${pagedRows.page}-${i}`} className="border-b border-slate-100">
                  {data.columns.map((c) => <td key={c.key} className={`py-1.5 ${c.align === "right" ? "text-right tabular-nums" : ""} ${c.type === "date" ? "whitespace-nowrap text-xs" : ""}`}>{cellText(c, r)}</td>)}
                </tr>
              ))}
              {data.totals ? (
                <tr className="border-t-2 border-slate-800 font-bold">
                  {data.columns.map((c, i) => <td key={c.key} className={`py-2 ${c.align === "right" ? "text-right tabular-nums" : ""}`}>{i === 0 ? "Total" : data.totals[c.key] !== undefined ? cellText(c, data.totals) : ""}</td>)}
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
      <Pager paged={pagedRows} />
      <p className="mt-2 text-xs text-slate-500">
        {data.totalRows > data.rows.length ? `Showing the first ${data.rows.length.toLocaleString()} of ${data.totalRows.toLocaleString()} rows. The generated file includes all of them, and the totals cover all rows. ` : `${rowsText(data.totalRows)}. `}
        {data.totalsNote}
      </p>
    </Card>
  );
}

// ---------- bills ----------
function Bills({ initialRide, onOpen }) {
  const [rides, setRides] = useState(null);
  const [q, setQ] = useState(initialRide ? ref(initialRide) : "");
  const [rideId, setRideId] = useState(initialRide);
  const [recipientType, setRecipientType] = useState("passenger");
  const [other, setOther] = useState({ name: "", organization: "", email: "", phone: "", address: "" });
  const [note, setNote] = useState("");
  const [existing, setExisting] = useState(null);
  const [issued, setIssued] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { getRides().then((r) => setRides((r.data || []).filter((x) => x.status === "completed"))).catch((e) => setError(e.message)); }, []);
  const loadIssued = useCallback(() => { if (rideId) getDocuments({ kind: "invoice", ride: rideId, limit: 50 }).then((r) => setIssued(r.data || [])).catch(() => {}); else setIssued([]); }, [rideId]);
  useEffect(() => { loadIssued(); setExisting(null); setError(""); }, [loadIssued, recipientType]);

  const ride = rides?.find((r) => String(r._id) === String(rideId));
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (rides || []).filter((r) => !t || [ref(r._id), String(r._id), r.passenger?.name, r.driver?.name, r.pickup?.address, r.dropoff?.address].some((v) => String(v || "").toLowerCase().includes(t)));
  }, [rides, q]);
  const pagedTrips = usePaged(list, { resetKey: q });

  const make = async (reissue) => {
    setBusy(true); setError(""); setExisting(null);
    try {
      const res = await createInvoice({ rideId, recipientType, recipient: recipientType === "other" ? other : undefined, note, reissue: !!reissue });
      loadIssued();
      onOpen(res.data);
    } catch (e) {
      if (e.code === "INVOICE_EXISTS") setExisting(e.data);
      else setError(e.message);
    } finally { setBusy(false); }
  };

  if (!rides) return error ? <Card className="text-sm text-red-600">{error}</Card> : <Loading />;
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,420px)_1fr]">
      <Card>
        <h2 className="mb-3 text-base font-extrabold">1. Choose a completed trip</h2>
        <Input icon="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Booking ID, passenger, driver or place" />
        <ul className="mt-3 max-h-[460px] divide-y divide-slate-100 overflow-auto">
          {list.length ? pagedTrips.rows.map((r) => (
            <li key={r._id}>
              <button onClick={() => setRideId(String(r._id))} className={`w-full rounded-lg px-2 py-2 text-left text-sm hover:bg-slate-50 ${String(r._id) === String(rideId) ? "bg-[#00566C]/10" : ""}`}>
                <span className="flex justify-between gap-2"><span className="font-semibold">#{ref(r._id)} · {r.passenger?.name || "Passenger"}</span><span className="tabular-nums">{rwf(r.fare)}</span></span>
                <span className="block truncate text-xs text-slate-500">{r.pickup?.address} → {r.dropoff?.address} · {when(r.rideEndTime || r.updatedAt || r.createdAt)}</span>
              </button>
            </li>
          )) : <Empty icon="receipt">No completed trips match.</Empty>}
        </ul>
        <Pager paged={pagedTrips} label="trips" />
      </Card>

      <Card>
        <h2 className="mb-3 text-base font-extrabold">2. Bill details</h2>
        {!ride ? <Empty icon="receipt">Choose a completed trip on the left. Bills can only be generated for completed trips.</Empty> : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-2">
              <p><span className="text-slate-500">Booking</span><br /><b>#{ref(ride._id)}</b></p>
              <p><span className="text-slate-500">Fare / discount</span><br /><b>{rwf(ride.fare)}</b>{ride.discount ? ` − ${rwf(ride.discount)}` : ""}</p>
              <p><span className="text-slate-500">Passenger</span><br />{ride.passenger?.name || "—"}</p>
              <p><span className="text-slate-500">Driver</span><br />{ride.driver?.name || "—"}</p>
              <p className="sm:col-span-2"><span className="text-slate-500">Route</span><br />{ride.pickup?.address} → {ride.dropoff?.address}</p>
              <p><span className="text-slate-500">Payment</span><br />{ride.paymentMethod || "cash"} · <Badge tone={ride.paymentStatus === "paid" ? "green" : "amber"}>{ride.paymentStatus || "pending"}</Badge></p>
            </div>
            <div>
              <span className="mb-1 block text-xs font-semibold text-slate-600">Bill for</span>
              <div className="flex flex-wrap gap-2">
                {[["passenger", "Passenger (trip invoice)"], ["driver", "Driver (earnings statement)"], ["other", "Other recipient"]].map(([v, l]) => (
                  <Button key={v} size="sm" variant={recipientType === v ? "primary" : "secondary"} icon={recipientType === v ? "check" : undefined} onClick={() => setRecipientType(v)} disabled={v === "driver" && !ride.driver}>{l}</Button>
                ))}
              </div>
            </div>
            {recipientType === "other" ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input label="Name *" value={other.name} onChange={(e) => setOther({ ...other, name: e.target.value })} placeholder="Person or company paying" />
                <Input label="Organization" placeholder="e.g. Kigali Travel Ltd" value={other.organization} onChange={(e) => setOther({ ...other, organization: e.target.value })} />
                <Input label="Email" type="email" placeholder="e.g. accounts@company.rw" value={other.email} onChange={(e) => setOther({ ...other, email: e.target.value })} />
                <Input label="Phone" placeholder="e.g. 0788123456" value={other.phone} onChange={(e) => setOther({ ...other, phone: e.target.value })} />
                <Input label="Address" className="sm:col-span-2" placeholder="e.g. KN 4 Ave, Kigali" value={other.address} onChange={(e) => setOther({ ...other, address: e.target.value })} />
              </div>
            ) : null}
            <Textarea label="Note on the bill (optional)" placeholder="e.g. Thank you for riding with DIRECT RIDE" rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            {existing ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <p><b>{existing.number}</b> already exists for this trip and recipient.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" icon="eye" variant="secondary" onClick={() => onOpen(existing)}>Open it</Button>
                  <Button size="sm" icon="refresh" onClick={() => { if (window.confirm(`Issue a new bill that replaces ${existing.number}? The old one stays in the archive marked "Replaced", and its share links stop working.`)) make(true); }}>Reissue (replace)</Button>
                </div>
              </div>
            ) : null}
            <Button icon="receipt" onClick={() => make(false)} disabled={busy}>{busy ? "Generating…" : "Generate bill (PDF)"}</Button>
            {issued.length ? (
              <div>
                <h3 className="mb-1 text-xs font-semibold uppercase text-slate-500">Bills for this trip</h3>
                <ul className="divide-y divide-slate-100 text-sm">
                  {issued.map((d) => (
                    <li key={d._id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                      <span><b>{d.number}</b> · {d.recipientName} <Badge tone={STATUS_TONE[d.status]}>{STATUS_LABEL[d.status]}</Badge></span>
                      <Button size="sm" variant="secondary" icon="eye" onClick={() => onOpen(d)}>Open</Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </Card>
    </div>
  );
}

// ---------- archive ----------
function Archive({ onOpen }) {
  const [f, setF] = useState({ q: "", kind: "", format: "", status: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(5);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { setError(""); setData(await getDocuments({ ...f, page, limit })); }
    catch (e) { setError(e.message); }
  }, [f, page, limit]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  const set = (k) => (e) => { setPage(1); setF({ ...f, [k]: e.target.value }); };
  const pages = data ? Math.max(1, Math.ceil(data.meta.total / data.meta.limit)) : 1;
  const serverPaged = { page, pages, pageSize: limit, total: data?.meta.total || 0, setPage, setPageSize: (n) => { setPage(1); setLimit(n); } };

  return (
    <Card>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Input className="lg:col-span-2" icon="search" label="Search" value={f.q} onChange={set("q")} placeholder="Number, title, recipient or booking" />
        <Select label="Type" value={f.kind} onChange={set("kind")}><option value="">All</option><option value="invoice">Bills & invoices</option><option value="report">Reports</option></Select>
        <Select label="Format" value={f.format} onChange={set("format")}><option value="">All</option><option value="pdf">PDF</option><option value="xlsx">Excel</option></Select>
        <Select label="Status" value={f.status} onChange={set("status")}><option value="">All</option><option value="issued">Issued</option><option value="void">Void</option><option value="superseded">Replaced</option></Select>
        <div className="grid grid-cols-2 gap-2">
          <Input label="From" type="date" value={f.from} onChange={set("from")} />
          <Input label="To" type="date" value={f.to} onChange={set("to")} />
        </div>
      </div>
      {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
      {!data ? <Loading /> : !data.data.length ? <Empty icon="archive">No documents match.</Empty> : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Number</th><th className="py-2">Document</th><th className="py-2">Recipient</th><th className="py-2">Created</th><th className="py-2">Status</th><th className="py-2 text-right">Total</th><th className="py-2 text-right">Actions</th></tr></thead>
            <tbody>
              {data.data.map((d) => (
                <tr key={d._id} className="border-b border-slate-100 align-top">
                  <td className="py-2 font-mono text-xs font-semibold">{d.number}</td>
                  <td className="py-2"><span className="inline-flex items-center gap-1.5"><Badge tone={d.format === "pdf" ? "red" : "green"}>{d.format === "pdf" ? "PDF" : "Excel"}</Badge>{d.title}</span>{d.kind === "report" ? <div className="text-xs text-slate-400">{d.summary?.filterText} · {rowsText(d.rowCount)}</div> : null}</td>
                  <td className="py-2">{d.recipientName || (d.kind === "report" ? "Platform" : "—")}</td>
                  <td className="py-2 text-xs text-slate-500">{when(d.createdAt)}<br />{d.createdByName}</td>
                  <td className="py-2"><Badge tone={STATUS_TONE[d.status]} dot>{STATUS_LABEL[d.status] || d.status}</Badge></td>
                  <td className="py-2 text-right tabular-nums">{d.kind === "invoice" ? rwf(d.total) : ""}</td>
                  <td className="py-2 text-right"><Button size="sm" variant="secondary" icon="eye" onClick={() => onOpen(d)}>Open</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager paged={serverPaged} label="documents" />
        </div>
      )}
    </Card>
  );
}

// ---------- viewer: preview, download, print, share, void ----------
function Viewer({ doc: initial, onClose, onChanged }) {
  const [doc, setDoc] = useState(initial);
  const [url, setUrl] = useState("");
  const [blob, setBlob] = useState(null);
  const [error, setError] = useState("");
  const [shares, setShares] = useState([]);
  const [sharing, setSharing] = useState(false);
  const frame = useRef(null);
  const name = `${doc.number}.${doc.format}`;

  useEffect(() => {
    let alive = true; let objectUrl = "";
    setUrl(""); setBlob(null); setError("");
    fetchDocumentFile(doc._id).then((b) => {
      if (!alive) return;
      objectUrl = URL.createObjectURL(b); setBlob(b); setUrl(objectUrl);
    }).catch((e) => alive && setError(e.message));
    getDocument(doc._id).then((r) => { if (alive) { setDoc(r.data); setShares(r.data.shares || []); } }).catch(() => {});
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [doc._id]);

  const download = async () => { try { saveBlob(blob || await fetchDocumentFile(doc._id, true), name); } catch (e) { alert(e.message); } };
  const print = () => { try { frame.current?.contentWindow?.focus(); frame.current?.contentWindow?.print(); } catch { window.open(url, "_blank"); } };
  const doVoid = async () => {
    const reason = window.prompt(`Void ${doc.number}? It stays in the archive marked Void, and its share links stop working.\n\nReason:`);
    if (reason === null) return;
    try { const r = await voidDocument(doc._id, reason); setDoc({ ...doc, ...r.data }); setShares([]); onChanged({ ...doc, ...r.data }); }
    catch (e) { alert(e.message); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/50 p-2 sm:p-6" role="dialog" aria-modal="true" aria-label={doc.title}>
      <div className="flex w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div className="min-w-0">
            <p className="truncate font-extrabold text-slate-900">{doc.title}</p>
            <p className="text-xs text-slate-500"><span className="font-mono">{doc.number}</span> · {when(doc.createdAt)} · {doc.createdByName} · {doc.size ? kb(doc.size) : ""} <Badge tone={STATUS_TONE[doc.status]}>{STATUS_LABEL[doc.status] || doc.status}</Badge></p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button icon="download" onClick={download} disabled={!blob}>Download</Button>
            {doc.format === "pdf" ? <Button icon="printer" variant="secondary" onClick={print} disabled={!url}>Print</Button> : null}
            <Button icon="share" variant="secondary" onClick={() => setSharing((v) => !v)} disabled={doc.status !== "issued"} title={doc.status !== "issued" ? "Void or replaced documents cannot be shared" : ""}>Share</Button>
            {doc.kind === "invoice" && doc.status === "issued" ? <Button icon="ban" variant="danger" onClick={doVoid}>Void</Button> : null}
            <Button icon="x" variant="ghost" onClick={onClose}>Close</Button>
          </div>
        </div>
        {doc.status === "void" ? <p className="bg-red-50 px-4 py-2 text-sm text-red-700">Void: {doc.voidReason}</p> : null}
        {doc.status === "superseded" ? <p className="bg-slate-50 px-4 py-2 text-sm text-slate-600">Replaced by a newer bill. Kept for the record.</p> : null}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div className="min-h-[50vh] flex-1 bg-slate-100">
            {error ? <p className="p-6 text-sm text-red-600">{error}</p> : !url ? <Loading /> : doc.format === "pdf" ? (
              <iframe ref={frame} title={`Preview of ${doc.number}`} src={url} className="h-full min-h-[60vh] w-full border-0" />
            ) : (
              <div className="p-6 text-sm text-slate-600">
                <p className="mb-3 flex items-center gap-2 font-semibold text-slate-800"><Icon name="database" size={18} /> Excel workbook — download it to open in Excel, Google Sheets or LibreOffice.</p>
                {doc.summary?.items?.length ? (
                  <dl className="grid max-w-lg grid-cols-2 gap-x-4 gap-y-1">
                    {doc.summary.items.map((s) => <React.Fragment key={s.label}><dt className="text-slate-500">{s.label}</dt><dd className="text-right font-semibold tabular-nums">{typeof s.value === "number" ? s.value.toLocaleString() : s.value}</dd></React.Fragment>)}
                  </dl>
                ) : null}
                <p className="mt-3 text-xs text-slate-400">{doc.summary?.filterText} · {rowsText(doc.rowCount)}</p>
              </div>
            )}
          </div>
          {sharing ? <SharePanel doc={doc} blob={blob} shares={shares} setShares={setShares} /> : null}
        </div>
      </div>
    </div>
  );
}

function SharePanel({ doc, blob, shares, setShares }) {
  const pagedShares = usePaged(shares, { size: 5 });
  const [hours, setHours] = useState("24");
  const [note, setNote] = useState("");
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const file = blob ? new File([blob], `${doc.number}.${doc.format}`, { type: blob.type }) : null;
  const canShareFile = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));

  const create = async () => {
    setBusy(true);
    try {
      const r = await shareDocument(doc._id, Number(hours), note);
      setLink(r.data);
      setShares([r.data, ...shares]);
    } catch (e) { alert(e.message); }
    finally { setBusy(false); }
  };
  const revoke = async (s) => {
    if (!window.confirm("Stop this link from working?")) return;
    try { await revokeShare(s._id); setShares(shares.map((x) => (x._id === s._id ? { ...x, revokedAt: new Date().toISOString() } : x))); if (link?._id === s._id) setLink(null); }
    catch (e) { alert(e.message); }
  };
  const text = link ? `${doc.title} (${doc.number}) from DIRECT RIDE: ${link.url}` : "";
  const enc = encodeURIComponent;
  const shareFile = async () => { try { await navigator.share({ files: [file], title: doc.title, text: `${doc.title} (${doc.number})` }); } catch { /* cancelled */ } };

  return (
    <aside className="w-full shrink-0 overflow-auto border-t p-4 text-sm lg:w-[340px] lg:border-l lg:border-t-0">
      <h3 className="mb-2 font-extrabold">Share</h3>
      {canShareFile ? (
        <Button icon="share" className="mb-3 w-full" onClick={shareFile}>Share the file…</Button>
      ) : null}
      <p className="mb-2 text-xs text-slate-500">Or create a download link. Anyone who has the link can open this document until it expires, so send it only to the right person.</p>
      <div className="grid grid-cols-2 gap-2">
        <Select label="Valid for" value={hours} onChange={(e) => setHours(e.target.value)}>
          <option value="1">1 hour</option><option value="24">24 hours</option><option value="72">3 days</option><option value="168">7 days</option>
        </Select>
        <Input label="Note (who it's for)" placeholder="e.g. For the finance team" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} />
      </div>
      <Button icon="link" className="mt-2 w-full" onClick={create} disabled={busy}>{busy ? "Creating…" : "Create link"}</Button>
      {link ? (
        <div className="mt-3 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
          <p className="break-all font-mono text-xs">{link.url}</p>
          <p className="text-xs text-slate-500">Expires {when(link.expiresAt)}. This link is shown only once.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" icon="copy" variant="secondary" onClick={() => navigator.clipboard?.writeText(link.url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>{copied ? "Copied" : "Copy link"}</Button>
            <a className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50" href={`https://wa.me/?text=${enc(text)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
            <a className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50" href={`mailto:?subject=${enc(`${doc.title} (${doc.number})`)}&body=${enc(text)}`}><Icon name="mail" size={14} />Email</a>
            <a className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50" href={`https://www.linkedin.com/sharing/share-offsite/?url=${enc(link.url)}`} target="_blank" rel="noopener noreferrer">LinkedIn</a>
            <a className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50" href={`https://www.facebook.com/sharer/sharer.php?u=${enc(link.url)}`} target="_blank" rel="noopener noreferrer">Facebook</a>
          </div>
          <p className="text-xs text-amber-700">Facebook and LinkedIn posts can be public. Use WhatsApp, email or "Share the file" for bills with personal details. Instagram has no web link sharing: use "Share the file" on a phone, or download and attach the file.</p>
        </div>
      ) : null}
      {shares.length ? (
        <div className="mt-4">
          <h4 className="mb-1 text-xs font-semibold uppercase text-slate-500">Links</h4>
          <ul className="divide-y divide-slate-100">
            {pagedShares.rows.map((s) => {
              const live = !s.revokedAt && new Date(s.expiresAt) > new Date();
              return (
                <li key={s._id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                  <span>{s.note || "Link"} · {live ? `until ${when(s.expiresAt)}` : s.revokedAt ? "revoked" : "expired"} · opened {s.accessCount || 0}×</span>
                  {live ? <Button size="sm" variant="ghost" onClick={() => revoke(s)}>Revoke</Button> : null}
                </li>
              );
            })}
          </ul>
          <Pager paged={pagedShares} label="links" />
        </div>
      ) : null}
    </aside>
  );
}
