import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  getVehicleCategoryOptions, getVehicleCategories, getVehicleCategory, createVehicleCategory, updateVehicleCategory,
  setVehicleCategoryStatus, deleteVehicleCategory, uploadVehicleCategoryImage, removeVehicleCategoryImage,
  createFleetVehicle, updateFleetVehicle, removeFleetVehicle,
} from "../api";
import { Card, StatCard, Badge, Button, Input, Select, Textarea, Empty, Loading, Modal, Pager, usePaged } from "../components/ui";
import Icon from "../components/Icon";

const STATUS = {
  published: { tone: "green", label: "Published", hint: "Passengers can book it" },
  draft: { tone: "amber", label: "Draft", hint: "Only administrators see it" },
  unpublished: { tone: "slate", label: "Unpublished", hint: "Hidden from new bookings" },
  archived: { tone: "purple", label: "Archived", hint: "Kept for history only" },
};
const VEHICLE_STATUS = { active: "green", inactive: "slate", maintenance: "amber", archived: "purple" };
// Icons the mobile app shows when a category has no photo (Material Community Icons names).
const APP_ICONS = [
  ["car", "Car"], ["car-sports", "Sports / luxury car"], ["car-estate", "Estate car"], ["car-electric", "Electric car"], ["leaf", "Leaf (eco)"],
  ["van-passenger", "Passenger van"], ["bus", "Minibus"], ["bus-double-decker", "Bus"], ["motorbike", "Motorbike"],
  ["human-female", "Woman"], ["camera", "Camera (tourism)"], ["taxi", "Taxi"], ["star-outline", "Star"],
];
const EXAMPLE = { km: 5, min: 15 };
// The passenger's trip map: first the service, then its level (Ride or VIP), then the categories.
const SERVICES = [["request", "REQUEST"], ["outside_kigali", "OUTSIDE KIGALI"], ["rent", "RENT"]];
const TIERS = [["ride", "RIDE"], ["vip", "VIP"]];
const TIER_HINT = { ride: "RIDE: affordable cars at lower prices.", vip: "VIP: premium cars and service at higher prices." };
const serviceLabel = (c) => `${(SERVICES.find(([v]) => v === c.service) || SERVICES[0])[1]} · ${(TIERS.find(([v]) => v === c.tier) || TIERS[0])[1]}`;

const EMPTY = {
  name: "", key: "", description: "", vehicleType: "car", service: "request", tier: "ride", icon: "car", capacity: 4, currency: "RWF",
  baseFare: "", pricePerKm: "", pricePerMinute: 0, minimumFare: 0, averageSpeedKmh: 25, displayOrder: "",
  eligibleVehicleTypes: [], isAvailable: true,
};
const EMPTY_VEHICLE = { plateNumber: "", make: "", model: "", color: "", year: "", capacity: "", driver: "", status: "active", notes: "" };
const money = (n, cur = "RWF") => `${Math.round(Number(n) || 0).toLocaleString()} ${cur}`;
const fareFor = (c, km, min) => {
  const raw = Number(c.baseFare || 0) + Number(c.pricePerKm || 0) * km + Number(c.pricePerMinute || 0) * min;
  return Math.max(Number(c.minimumFare || 0), Math.round(raw / 10) * 10);
};
const when = (v) => (v ? new Date(v).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const titleCase = (s) => String(s || "").replace(/(^|[\s-])\w/g, (m) => m.toUpperCase());

function Thumb({ cat, className = "h-28 w-full", compact = false }) {
  const [broken, setBroken] = useState(false);
  const round = compact ? "rounded-lg" : "rounded-xl";
  if (cat.image && !broken) return <img src={cat.image} alt={cat.name} onError={() => setBroken(true)} className={`${round} bg-slate-100 object-cover ${className}`} />;
  return (
    <div className={`flex flex-col items-center justify-center gap-1 ${round} bg-gradient-to-br from-[#00566C]/10 to-emerald-50 text-[#00566C] ${className}`} title={compact ? "No photo" : undefined}>
      <Icon name="car" size={compact ? 22 : 34} strokeWidth={1.4} />
      {compact ? null : <span className="text-[10px] font-semibold uppercase tracking-wide text-[#00566C]/60">No photo</span>}
    </div>
  );
}

export default function VehicleCategories() {
  const navigate = useNavigate();
  const [list, setList] = useState([]);
  const [counts, setCounts] = useState({});
  const [options, setOptions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("order");
  const [form, setForm] = useState(null);
  const [formFile, setFormFile] = useState(null);
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState("");
  const [detail, setDetail] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const load = useCallback(async () => {
    try {
      setError("");
      const [r, o] = await Promise.all([getVehicleCategories({ status, sort }), options ? Promise.resolve(null) : getVehicleCategoryOptions()]);
      setList(r.data || []);
      setCounts(r.counts || {});
      if (o) setOptions(o.data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [status, sort, options]);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return list;
    return list.filter((c) => [c.name, c.key, c.description, c.vehicleType].some((v) => String(v || "").toLowerCase().includes(term)));
  }, [list, q]);

  const totals = useMemo(() => list.reduce((t, c) => ({
    vehicles: t.vehicles + (c.stats?.activeVehicles || 0), available: t.available + (c.stats?.availableNow || 0), bookings30: t.bookings30 + (c.stats?.bookings30 || 0),
  }), { vehicles: 0, available: 0, bookings30: 0 }), [list]);

  const run = async (key, fn, done) => {
    setBusy(key); setMsg(""); setError("");
    try { const out = await fn(); await load(); if (done) setMsg(typeof done === "function" ? done(out) : done); return out; }
    catch (e) { setError(e.message); return null; }
    finally { setBusy(""); }
  };

  const openDetail = async (c) => {
    setDetail({ loading: true, ...c });
    try { setDetail((await getVehicleCategory(c._id)).data); } catch (e) { setDetail(null); setError(e.message); }
  };
  const refreshDetail = async (id) => { try { setDetail((await getVehicleCategory(id)).data); } catch { /* list still refreshes */ } };

  // ---------- create / edit ----------
  const startCreate = () => { setFormError(""); setFormFile(null); setForm({ ...EMPTY }); };
  const startEdit = (c) => {
    setFormError(""); setFormFile(null);
    setForm({ ...EMPTY, ...c, displayOrder: c.displayOrder ?? "", eligibleVehicleTypes: c.eligibleVehicleTypes || [] });
  };
  const setF = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const toggleType = (t) => setForm((f) => ({ ...f, eligibleVehicleTypes: f.eligibleVehicleTypes.includes(t) ? f.eligibleVehicleTypes.filter((x) => x !== t) : [...f.eligibleVehicleTypes, t] }));

  const validate = (f) => {
    if (String(f.name).trim().length < 2) return "Enter a category name (at least 2 characters).";
    const cap = Number(f.capacity);
    if (!Number.isInteger(cap) || cap < 1 || cap > 60) return "Passenger capacity must be a whole number from 1 to 60.";
    for (const [k, label] of [["baseFare", "Base fare"], ["pricePerKm", "Fare per km"]]) if (f[k] === "" || !(Number(f[k]) >= 0)) return `${label} is required and cannot be negative.`;
    for (const [k, label] of [["pricePerMinute", "Fare per minute"], ["minimumFare", "Minimum fare"]]) if (f[k] !== "" && !(Number(f[k]) >= 0)) return `${label} cannot be negative.`;
    if (f.averageSpeedKmh !== "" && !(Number(f.averageSpeedKmh) >= 5 && Number(f.averageSpeedKmh) <= 120)) return "Average speed must be between 5 and 120 km/h.";
    if (formFile && !/^image\/(jpeg|png|webp)$/.test(formFile.type)) return "The photo must be a JPG, PNG or WebP image.";
    if (formFile && formFile.size > 5 * 1024 * 1024) return "The photo must be 5 MB or smaller.";
    return "";
  };

  const save = async (publish) => {
    const problem = validate(form);
    if (problem) { setFormError(problem); return; }
    const body = {
      name: form.name, description: form.description, vehicleType: form.vehicleType, service: form.service || "request", tier: form.tier || "ride", icon: form.icon, capacity: Number(form.capacity),
      currency: form.currency, baseFare: Number(form.baseFare), pricePerKm: Number(form.pricePerKm), pricePerMinute: Number(form.pricePerMinute || 0),
      minimumFare: Number(form.minimumFare || 0), averageSpeedKmh: Number(form.averageSpeedKmh || 25), eligibleVehicleTypes: form.eligibleVehicleTypes,
      isAvailable: !!form.isAvailable, ...(form.displayOrder !== "" ? { displayOrder: Number(form.displayOrder) } : {}),
    };
    setBusy("save"); setFormError("");
    try {
      let saved;
      if (form._id) saved = (await updateVehicleCategory(form._id, body)).data;
      else saved = (await createVehicleCategory({ ...body, ...(form.key ? { key: form.key } : {}), status: publish ? "published" : "draft" })).data;
      if (formFile) {
        try { await uploadVehicleCategoryImage(saved._id, formFile); }
        catch (e) { setError(`${saved.name} was saved, but the photo was not uploaded: ${e.message}`); }
      }
      setForm(null); setFormFile(null);
      await load();
      setMsg(form._id ? `${saved.name} was updated.` : publish ? `${saved.name} was created and published. Passengers can now book it.` : `${saved.name} was saved as a draft.`);
      if (detail && detail._id === saved._id) refreshDetail(saved._id);
    } catch (e) {
      setFormError(e.message);
    } finally {
      setBusy("");
    }
  };

  // ---------- status, deletion ----------
  const changeStatus = (c, next) => run(`st-${c._id}`, () => setVehicleCategoryStatus(c._id, next), {
    published: `${c.name} is published. Passengers can book it.`,
    unpublished: `${c.name} is unpublished. It is hidden from new bookings; existing bookings are unchanged.`,
    archived: `${c.name} is archived. Its bookings and records are kept.`,
  }[next]).then(() => { if (detail?._id === c._id) refreshDetail(c._id); });

  const askDelete = (c) => setConfirm({
    title: `Delete ${c.name}?`,
    body: "This permanently removes the category. It is only possible when no booking or registered vehicle uses it.",
    action: "Delete permanently", tone: "danger",
    run: async () => {
      try {
        await deleteVehicleCategory(c._id);
        setConfirm(null); setDetail(null); await load(); setMsg(`${c.name} was deleted.`);
      } catch (e) {
        if (e.code === "CATEGORY_IN_USE") {
          setConfirm({
            title: `${c.name} is in use`, body: `${e.message}`, action: "Archive instead", tone: "primary",
            run: async () => { setConfirm(null); await changeStatus(c, "archived"); },
          });
        } else setConfirm((x) => ({ ...x, error: e.message }));
      }
    },
  });

  // 15 per page by default: whole rows of 3 cards
  // VIP should cost more than RIDE in the same service: compare the example trip with the
  // published categories of the other level (a warning only; the admin decides).
  const priceClash = useMemo(() => {
    if (!form || form.baseFare === "" || form.pricePerKm === "") return "";
    const svc = form.service || "request"; const tr = form.tier || "ride";
    const mine = fareFor({ ...form, baseFare: Number(form.baseFare), pricePerKm: Number(form.pricePerKm), pricePerMinute: Number(form.pricePerMinute || 0), minimumFare: Number(form.minimumFare || 0) }, EXAMPLE.km, EXAMPLE.min);
    const others = list.filter((c) => c._id !== form._id && c.status === "published" && (c.service || "request") === svc && (c.tier || "ride") !== tr).map((c) => ({ c, fare: fareFor(c, EXAMPLE.km, EXAMPLE.min) }));
    if (!others.length || !Number.isFinite(mine)) return "";
    const svcName = (SERVICES.find(([v]) => v === svc) || SERVICES[0])[1];
    if (tr === "vip") {
      const top = others.reduce((a, b) => (b.fare > a.fare ? b : a));
      return mine <= top.fare ? `This VIP price (${money(mine, form.currency)} for ${EXAMPLE.km} km) is not above ${top.c.name}, a ${svcName} RIDE category (${money(top.fare, top.c.currency)}). VIP is meant to cost more.` : "";
    }
    const low = others.reduce((a, b) => (b.fare < a.fare ? b : a));
    return mine >= low.fare ? `This RIDE price (${money(mine, form.currency)} for ${EXAMPLE.km} km) is not below ${low.c.name}, a ${svcName} VIP category (${money(low.fare, low.c.currency)}). RIDE is meant to be cheaper.` : "";
  }, [form, list]);
  const pagedCats = usePaged(shown, { size: 15, resetKey: `${q}|${status}|${sort}` });
  if (loading) return <Loading />;

  const statusFilters = [["", "Active"], ["published", "Published"], ["draft", "Drafts"], ["unpublished", "Unpublished"], ["archived", "Archived"], ["all", "All"]];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold text-slate-900">Vehicle Categories Management</h1>
          <p className="text-sm text-slate-500">The vehicle types passengers can book, with their photos, seats and prices. Changes reach the passenger and driver apps immediately.</p>
        </div>
        <Button icon="plus" onClick={startCreate}>Add New Category</Button>
      </div>

      {error ? <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert"><span>{error}</span><button className="font-semibold" onClick={() => setError("")}>Dismiss</button></div> : null}
      {msg ? <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status"><span>{msg}</span><button className="font-semibold" onClick={() => setMsg("")}>Dismiss</button></div> : null}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatCard label="Published categories" value={counts.published || 0} hint={`${counts.draft || 0} draft · ${counts.unpublished || 0} unpublished`} icon="checkCircle" tone="green" compact />
        <StatCard label="Registered vehicles" value={totals.vehicles} hint="Active vehicles in shown categories" icon="car" tone="primary" compact />
        <StatCard label="Available now" value={totals.available} hint="Online, approved and free drivers" icon="signal" tone="blue" compact />
        <StatCard label="Bookings (30 days)" value={totals.bookings30} hint="In the categories shown" icon="route" tone="amber" compact />
      </div>

      <Card>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <Input className="lg:flex-1" icon="search" placeholder="Search by name, code or vehicle type" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search categories" />
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Status filter">
            {statusFilters.map(([v, label]) => (
              <button key={v || "active"} role="tab" aria-selected={status === v} onClick={() => setStatus(v)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${status === v ? "bg-[#00566C] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                {label}{v && v !== "all" && counts[v] ? ` (${counts[v]})` : ""}
              </button>
            ))}
          </div>
          <div className="w-full lg:w-48">
            <Select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="order">Display order</option>
              <option value="name">Name</option>
              <option value="capacity">Capacity</option>
              <option value="fare">Price</option>
              <option value="updated">Recently updated</option>
            </Select>
          </div>
        </div>
      </Card>

      {!shown.length ? (
        <Card><Empty icon="car">{q ? "No category matches your search." : status === "archived" ? "No archived categories." : "No vehicle categories yet. Add the first one."}</Empty></Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {pagedCats.rows.map((c) => {
            const s = STATUS[c.status] || STATUS.draft;
            const st = c.stats || {};
            const arrivalTitle = st.avgArrivalMin != null ? `Average time from request to driver arrival over ${st.arrivalSamples} trip(s), last 90 days` : "Shown to passengers from the nearest available driver";
            return (
              <div key={c._id} className="card flex flex-col gap-2 !p-3" data-testid={`vc-card-${c.key}`}>
                <div className="flex items-start gap-3">
                  <Thumb cat={c} compact className="h-14 w-20 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="truncate text-sm font-extrabold text-slate-900" title={c.name}>{c.name}</h3>
                      <span className="shrink-0 text-[11px] text-slate-400">#{c.displayOrder || 0}</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      <Badge tone={s.tone} dot>{s.label}</Badge>
                      <Badge tone={c.tier === "vip" ? "amber" : "blue"}>{serviceLabel(c)}</Badge>
                      {c.isAvailable === false && c.status !== "archived" ? <Badge tone="red">Unavailable</Badge> : null}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500" title={c.description || ""}>{c.description || "No description."}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg bg-slate-50 px-2 py-1.5 text-xs text-slate-600">
                  <span><b className="text-slate-800">{c.capacity}</b> seats</span>
                  <span className="text-slate-300">·</span>
                  <span title={`Example trip: ${EXAMPLE.km} km, ${EXAMPLE.min} min`}><b className="text-slate-800">{money(fareFor(c, EXAMPLE.km, EXAMPLE.min), c.currency)}</b> / {EXAMPLE.km} km</span>
                  <span className="text-slate-300">·</span>
                  <span title={arrivalTitle}>Arrival <b className="text-slate-800">{st.avgArrivalMin != null ? `~${st.avgArrivalMin} min` : "Live"}</b></span>
                </div>
                <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-slate-600">
                  <span>Base {money(c.baseFare, c.currency)}</span>
                  <span>{money(c.pricePerKm, c.currency)}/km</span>
                  {c.pricePerMinute ? <span>{money(c.pricePerMinute, c.currency)}/min</span> : null}
                  {c.minimumFare ? <span>Min {money(c.minimumFare, c.currency)}</span> : null}
                </div>
                <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 border-t border-slate-100 pt-1.5 text-[11px] text-slate-500">
                  <span><b className="text-slate-700">{st.activeVehicles || 0}</b> vehicles</span>
                  <span><b className="text-slate-700">{st.availableNow || 0}</b> available now</span>
                  <span><b className="text-slate-700">{st.bookings || 0}</b> bookings</span>
                  <span><b className="text-slate-700">{money(st.revenue)}</b> revenue</span>
                </div>
                <div className="mt-auto flex flex-wrap gap-1">
                  <Button size="sm" variant="secondary" icon="eye" title="Details & vehicles" onClick={() => openDetail(c)}>Details</Button>
                  {c.status !== "archived" ? <Button size="sm" variant="secondary" icon="pencil" onClick={() => startEdit(c)}>Edit</Button> : null}
                  {["draft", "unpublished"].includes(c.status) ? <Button size="sm" icon="send" disabled={busy === `st-${c._id}`} onClick={() => changeStatus(c, "published")}>Publish</Button> : null}
                  {c.status === "published" ? <Button size="sm" variant="secondary" icon="eyeOff" disabled={busy === `st-${c._id}`} onClick={() => changeStatus(c, "unpublished")}>Unpublish</Button> : null}
                  {c.status === "archived" ? <Button size="sm" variant="secondary" icon="refresh" disabled={busy === `st-${c._id}`} onClick={() => changeStatus(c, "unpublished")}>Restore</Button> : null}
                  {c.status !== "archived" ? <Button size="sm" variant="ghost" icon="trash" className="text-red-600 hover:bg-red-50" onClick={() => askDelete(c)}>Delete</Button> : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Pager paged={pagedCats} label="categories" />

      {form ? (
        <Modal title={form._id ? `Edit ${form.name || "category"}` : "Add New Category"} subtitle={form._id ? `Code ${form.key} · ${STATUS[form.status]?.label || ""}` : "Save as a draft to prepare it, or publish it to make it bookable."}
          onClose={() => setForm(null)}
          footer={<>
            <Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
            {form._id ? <Button icon="save" disabled={busy === "save"} onClick={() => save(false)}>{busy === "save" ? "Saving…" : "Save changes"}</Button> : <>
              <Button variant="secondary" icon="save" disabled={busy === "save"} onClick={() => save(false)}>Save as draft</Button>
              <Button icon="send" disabled={busy === "save"} onClick={() => save(true)}>{busy === "save" ? "Saving…" : "Publish"}</Button>
            </>}
          </>}>
          <CategoryForm form={form} setF={setF} toggleType={toggleType} options={options} file={formFile} setFile={setFormFile} error={formError} />
        </Modal>
      ) : null}

      {detail ? (
        <CategoryDetail detail={detail} options={options} onClose={() => setDetail(null)} onEdit={() => startEdit(detail)} onRefresh={() => { refreshDetail(detail._id); load(); }}
          onStatus={(next) => changeStatus(detail, next)} onDelete={() => askDelete(detail)} onMsg={setMsg} onBookings={() => navigate(`/bookings?category=${encodeURIComponent(detail.key)}`)} />
      ) : null}

      {confirm ? (
        <Modal title={confirm.title} onClose={() => setConfirm(null)} footer={<>
          <Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button variant={confirm.tone === "danger" ? "danger" : "primary"} disabled={confirm.busy} onClick={async () => { setConfirm((x) => ({ ...x, busy: true })); await confirm.run(); }}>{confirm.action}</Button>
        </>}>
          <p className="text-sm text-slate-700">{confirm.body}</p>
          {confirm.error ? <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{confirm.error}</p> : null}
        </Modal>
      ) : null}
    </div>
  );
}

function CategoryForm({ form, setF, toggleType, options, file, setFile, error }) {
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const fileRef = useRef(null);
  const nonBookable = form.currency && !(options?.bookableCurrencies || ["RWF"]).includes(form.currency);
  const est = (km, min) => money(fareFor(form, km, min), form.currency);
  return (
    <div className="space-y-4">
      {error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p> : null}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[180px_1fr]">
        <div className="space-y-2">
          <Thumb cat={{ ...form, image: preview || form.image }} className="h-32 w-full" />
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} data-testid="vc-form-file" />
          <Button size="sm" variant="secondary" icon="upload" className="w-full" onClick={() => fileRef.current?.click()}>{form.image || file ? "Change photo" : "Upload photo"}</Button>
          {file ? <p className="truncate text-[11px] text-slate-500" title={file.name}>{file.name} · {(file.size / 1024).toFixed(0)} KB</p> : <p className="text-[11px] text-slate-400">JPG, PNG or WebP, up to 5 MB. Wide photos (4:3) look best.</p>}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input label="Vehicle / category name *" value={form.name} onChange={setF("name")} maxLength={60} placeholder="e.g. Ride – 4 Seats" />
          {form._id ? <Input label="Code" value={form.key} disabled /> : <Input label="Code (optional)" value={form.key} onChange={setF("key")} maxLength={40} placeholder="made from the name" />}
          <div className="sm:col-span-2"><Textarea label="Description" rows={2} value={form.description} onChange={setF("description")} maxLength={300} placeholder="What passengers get with this category" /></div>
          <Select label="Service in the app (trip map button)" value={form.service || "request"} onChange={setF("service")}>
            {SERVICES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
          <div>
            <Select label="Level (inside the service)" value={form.tier || "ride"} onChange={setF("tier")}>
              {TIERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
            <p className="mt-1 text-[11px] text-slate-500">{TIER_HINT[form.tier || "ride"]}</p>
          </div>
          {priceClash ? <p className="sm:col-span-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800" data-testid="vc-price-clash">{priceClash}</p> : null}
          <Select label="Vehicle type" value={form.vehicleType} onChange={setF("vehicleType")}>
            {(options?.vehicleKinds || ["car"]).map((k) => <option key={k} value={k}>{titleCase(k)}</option>)}
          </Select>
          <Select label="App icon (when there is no photo)" value={form.icon} onChange={setF("icon")}>
            {APP_ICONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-extrabold text-slate-800">Capacity and pricing</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Input label="Passenger capacity *" type="number" min={1} max={60} step={1} value={form.capacity} onChange={setF("capacity")} />
          <Select label="Currency" value={form.currency} onChange={setF("currency")}>
            {(options?.currencies || ["RWF"]).map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Input label="Base fare *" type="number" min={0} value={form.baseFare} onChange={setF("baseFare")} />
          <Input label="Fare per km *" type="number" min={0} value={form.pricePerKm} onChange={setF("pricePerKm")} />
          <Input label="Fare per minute" type="number" min={0} value={form.pricePerMinute} onChange={setF("pricePerMinute")} />
          <Input label="Minimum fare" type="number" min={0} value={form.minimumFare} onChange={setF("minimumFare")} />
          <Input label="Average speed (km/h)" type="number" min={5} max={120} value={form.averageSpeedKmh} onChange={setF("averageSpeedKmh")} />
          <Input label="Display order" type="number" min={0} max={999} value={form.displayOrder} onChange={setF("displayOrder")} placeholder="last" />
        </div>
        {nonBookable ? <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Payments are settled in {(options?.bookableCurrencies || ["RWF"]).join(", ")}, so a category priced in {form.currency} can be saved as a draft but cannot be published.</p> : null}
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <p className="font-semibold text-slate-700">Fare = base + km × fare per km + minutes × fare per minute, never below the minimum fare (rounded to 10).</p>
          <p className="mt-1">Examples: 2 km / 8 min → <b>{est(2, 8)}</b> · 5 km / 15 min → <b>{est(5, 15)}</b> · 12 km / 30 min → <b>{est(12, 30)}</b></p>
          <p className="mt-1">Arrival time shown to passengers is calculated from the nearest available driver, using the average speed above.</p>
        </div>
      </div>

      <div>
        <h3 className="mb-1 text-sm font-extrabold text-slate-800">Who can drive this category</h3>
        <p className="mb-2 text-xs text-slate-500">Drivers with a vehicle registered here (Details & vehicles) always qualify. You can also let drivers without a registered vehicle qualify by the vehicle type they chose when they applied:</p>
        <div className="flex flex-wrap gap-2">
          {(options?.driverVehicleTypes || []).map((t) => (
            <label key={t} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${form.eligibleVehicleTypes.includes(t) ? "border-[#00566C] bg-[#00566C]/5 text-[#00566C]" : "border-slate-300 text-slate-600"}`}>
              <input type="checkbox" checked={form.eligibleVehicleTypes.includes(t)} onChange={() => toggleType(t)} />
              {t === "bike" ? "Motorbike" : t === "auto" ? "Auto-rickshaw" : titleCase(t)} drivers
            </label>
          ))}
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={!!form.isAvailable} onChange={setF("isAvailable")} />
          Available for booking (untick to pause it temporarily while keeping it visible)
        </label>
      </div>
    </div>
  );
}

function CategoryDetail({ detail, options, onClose, onEdit, onRefresh, onStatus, onDelete, onMsg, onBookings }) {
  const [vehicle, setVehicle] = useState(null);
  const [vErr, setVErr] = useState("");
  const [busy, setBusy] = useState("");
  const [imgErr, setImgErr] = useState("");
  const fileRef = useRef(null);
  const pagedVehicles = usePaged(detail.vehicles || [], { size: 5, resetKey: detail._id });
  if (detail.loading) return <Modal title={detail.name} onClose={onClose} wide><Loading /></Modal>;
  const st = detail.stats || {};
  const s = STATUS[detail.status] || STATUS.draft;
  const drivers = (options?.drivers || []).slice().sort((a, b) => (b.approved - a.approved) || String(a.name).localeCompare(String(b.name)));
  const archived = detail.status === "archived";

  const pickImage = async (file) => {
    if (!file) return;
    setImgErr("");
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setImgErr("Choose a JPG, PNG or WebP image."); return; }
    if (file.size > 5 * 1024 * 1024) { setImgErr("The photo must be 5 MB or smaller."); return; }
    setBusy("img");
    try { await uploadVehicleCategoryImage(detail._id, file); onMsg(`The photo of ${detail.name} was updated.`); onRefresh(); }
    catch (e) { setImgErr(e.message); }
    finally { setBusy(""); if (fileRef.current) fileRef.current.value = ""; }
  };
  const removeImage = async () => {
    setBusy("img");
    try { await removeVehicleCategoryImage(detail._id); onMsg(`The photo of ${detail.name} was removed.`); onRefresh(); }
    catch (e) { setImgErr(e.message); }
    finally { setBusy(""); }
  };

  const saveVehicle = async () => {
    setVErr("");
    if (!vehicle.plateNumber.trim()) { setVErr("Enter the plate number."); return; }
    if (vehicle.capacity !== "" && Number(vehicle.capacity) < detail.capacity) { setVErr(`This category needs vehicles with at least ${detail.capacity} seats.`); return; }
    const body = { ...vehicle, category: detail._id, capacity: vehicle.capacity === "" ? undefined : Number(vehicle.capacity), year: vehicle.year === "" ? undefined : Number(vehicle.year) };
    delete body._id;
    setBusy("veh");
    try {
      if (vehicle._id) await updateFleetVehicle(vehicle._id, body); else await createFleetVehicle(body);
      onMsg(`${vehicle.plateNumber.toUpperCase()} was ${vehicle._id ? "updated" : "registered"} in ${detail.name}.`);
      setVehicle(null); onRefresh();
    } catch (e) { setVErr(e.message); }
    finally { setBusy(""); }
  };
  const removeVehicle = async (v) => {
    if (!window.confirm(`Remove ${v.plateNumber} from ${detail.name}? Vehicles used by bookings are archived instead of deleted.`)) return;
    setBusy(`rm-${v._id}`);
    try { const r = await removeFleetVehicle(v._id); onMsg(r.data.result === "archived" ? `${v.plateNumber} was archived (it is used by ${r.data.bookings} booking${r.data.bookings === 1 ? "" : "s"}).` : `${v.plateNumber} was deleted.`); onRefresh(); }
    catch (e) { setVErr(e.message); }
    finally { setBusy(""); }
  };
  const setV = (k) => (e) => setVehicle((v) => ({ ...v, [k]: e.target.value }));

  return (
    <Modal wide title={detail.name} subtitle={`Code ${detail.key} · created ${when(detail.createdAt)} · updated ${when(detail.updatedAt)}`} onClose={onClose}
      footer={<>
        <Button variant="secondary" icon="route" onClick={onBookings}>View bookings</Button>
        {!archived ? <Button variant="secondary" icon="pencil" onClick={onEdit}>Edit</Button> : null}
        {["draft", "unpublished"].includes(detail.status) ? <Button icon="send" onClick={() => onStatus("published")}>Publish</Button> : null}
        {detail.status === "published" ? <Button variant="secondary" icon="eyeOff" onClick={() => onStatus("unpublished")}>Unpublish</Button> : null}
        {!archived ? <Button variant="secondary" icon="archive" onClick={() => onStatus("archived")}>Archive</Button> : <Button variant="secondary" icon="refresh" onClick={() => onStatus("unpublished")}>Restore</Button>}
        {!archived ? <Button variant="danger" icon="trash" onClick={onDelete}>Delete</Button> : null}
      </>}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_1fr]">
        <div className="space-y-2">
          <Thumb cat={detail} className="h-40 w-full" />
          {!archived ? (
            <div className="flex gap-2">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => pickImage(e.target.files?.[0])} data-testid="vc-detail-file" />
              <Button size="sm" variant="secondary" icon="upload" className="flex-1" disabled={busy === "img"} onClick={() => fileRef.current?.click()}>{busy === "img" ? "Uploading…" : detail.image ? "Change photo" : "Upload photo"}</Button>
              {detail.image ? <Button size="sm" variant="ghost" icon="trash" disabled={busy === "img"} onClick={removeImage}>Remove</Button> : null}
            </div>
          ) : null}
          {imgErr ? <p className="text-xs text-red-600">{imgErr}</p> : null}
          <div className="flex flex-wrap gap-1"><Badge tone={s.tone} dot>{s.label}</Badge>{detail.isAvailable === false ? <Badge tone="red">Paused</Badge> : <Badge tone="blue">Bookable when published</Badge>}</div>
          <p className="text-xs text-slate-500">{s.hint}</p>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl bg-slate-50 p-3 text-xs">
            <dt className="text-slate-500">Seats</dt><dd className="text-right font-semibold">{detail.capacity}</dd>
            <dt className="text-slate-500">Service</dt><dd className="text-right font-semibold">{serviceLabel(detail)}</dd>
            <dt className="text-slate-500">Vehicle type</dt><dd className="text-right font-semibold">{titleCase(detail.vehicleType)}</dd>
            <dt className="text-slate-500">Base fare</dt><dd className="text-right font-semibold">{money(detail.baseFare, detail.currency)}</dd>
            <dt className="text-slate-500">Per km</dt><dd className="text-right font-semibold">{money(detail.pricePerKm, detail.currency)}</dd>
            <dt className="text-slate-500">Per minute</dt><dd className="text-right font-semibold">{money(detail.pricePerMinute, detail.currency)}</dd>
            <dt className="text-slate-500">Minimum</dt><dd className="text-right font-semibold">{money(detail.minimumFare, detail.currency)}</dd>
            <dt className="text-slate-500">Avg. speed</dt><dd className="text-right font-semibold">{detail.averageSpeedKmh} km/h</dd>
            <dt className="text-slate-500">Open to</dt><dd className="text-right font-semibold">{(detail.eligibleVehicleTypes || []).length ? detail.eligibleVehicleTypes.join(", ") : "Registered only"}</dd>
          </dl>
          {detail.description ? <p className="text-xs text-slate-600">{detail.description}</p> : null}
        </div>

        <div className="min-w-0 space-y-4">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {[["Bookings", st.bookings || 0, `${st.bookings30 || 0} in 30 days`], ["Completed", st.completed || 0, `${st.cancelled || 0} cancelled · ${st.activeBookings || 0} active`], ["Revenue", money(st.revenue), "Completed trips"], ["Avg. arrival", st.avgArrivalMin != null ? `${st.avgArrivalMin} min` : "—", st.arrivalSamples ? `${st.arrivalSamples} trips, 90 days` : "No arrivals yet"]].map(([l, v, h]) => (
              <div key={l} className="rounded-xl border border-slate-200 p-3"><p className="text-[11px] font-semibold uppercase text-slate-400">{l}</p><p className="text-lg font-extrabold text-slate-900">{v}</p><p className="text-[11px] text-slate-500">{h}</p></div>
            ))}
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-800">Registered vehicles ({(detail.vehicles || []).filter((v) => v.status !== "archived").length}) · {st.availableNow || 0} available now</h3>
              {!archived && !vehicle ? <Button size="sm" icon="plus" onClick={() => { setVErr(""); setVehicle({ ...EMPTY_VEHICLE }); }}>Register vehicle</Button> : null}
            </div>
            {vErr && !vehicle ? <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{vErr}</p> : null}
            {vehicle ? (
              <div className="mb-3 rounded-xl border border-[#00566C]/30 bg-[#00566C]/5 p-3">
                <p className="mb-2 text-sm font-bold text-slate-800">{vehicle._id ? `Edit ${vehicle.plateNumber}` : "Register a vehicle"}</p>
                {vErr ? <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">{vErr}</p> : null}
                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                  <Input label="Plate number *" value={vehicle.plateNumber} onChange={setV("plateNumber")} maxLength={20} placeholder="RAD 123 A" />
                  <Input label="Make" value={vehicle.make} onChange={setV("make")} maxLength={40} placeholder="Toyota" />
                  <Input label="Model" value={vehicle.model} onChange={setV("model")} maxLength={60} placeholder="Corolla" />
                  <Input label="Colour" value={vehicle.color} onChange={setV("color")} maxLength={30} />
                  <Input label="Year" type="number" value={vehicle.year} onChange={setV("year")} />
                  <Input label={`Seats (min ${detail.capacity})`} type="number" min={detail.capacity} value={vehicle.capacity} onChange={setV("capacity")} placeholder={String(detail.capacity)} />
                  <Select label="Driver" value={vehicle.driver || ""} onChange={setV("driver")}>
                    <option value="">No driver yet</option>
                    {drivers.map((d) => <option key={d._id} value={d._id}>{d.name}{d.plateNumber ? ` · ${d.plateNumber}` : ""}{d.approved ? "" : " (not approved)"}</option>)}
                  </Select>
                  <Select label="Status" value={vehicle.status} onChange={setV("status")}>
                    <option value="active">Active</option><option value="inactive">Inactive</option><option value="maintenance">Maintenance</option>
                  </Select>
                </div>
                <p className="mt-2 text-[11px] text-slate-500">A driver with a registered vehicle is offered only the categories of their registered vehicles.</p>
                <div className="mt-2 flex justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => { setVehicle(null); setVErr(""); }}>Cancel</Button>
                  <Button size="sm" icon="save" disabled={busy === "veh"} onClick={saveVehicle}>{busy === "veh" ? "Saving…" : "Save vehicle"}</Button>
                </div>
              </div>
            ) : null}
            {!(detail.vehicles || []).length ? (
              <Empty icon="car">No vehicles registered in this category yet.{(detail.eligibleVehicleTypes || []).length ? ` Drivers who registered a ${detail.eligibleVehicleTypes.join(" or ")} can still serve it.` : " Register vehicles so drivers can be matched to it."}</Empty>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr><th className="px-3 py-2">Plate</th><th className="px-3 py-2">Vehicle</th><th className="px-3 py-2">Seats</th><th className="px-3 py-2">Driver</th><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">Actions</th></tr>
                  </thead>
                  <tbody>
                    {pagedVehicles.rows.map((v) => (
                      <tr key={v._id} className="border-t border-slate-100">
                        <td className="px-3 py-2 font-bold text-slate-800">{v.plateNumber}</td>
                        <td className="px-3 py-2 text-slate-600">{[v.make, v.model, v.color, v.year].filter(Boolean).join(" · ") || "—"}</td>
                        <td className="px-3 py-2">{v.capacity || detail.capacity}</td>
                        <td className="px-3 py-2">
                          {v.driverName ? <span className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${v.driverOnline ? (v.driverBusy ? "bg-amber-500" : "bg-emerald-500") : "bg-slate-300"}`} title={v.driverOnline ? (v.driverBusy ? "On a trip" : "Online") : "Offline"} />{v.driverName}</span> : <span className="text-slate-400">Unassigned</span>}
                        </td>
                        <td className="px-3 py-2"><Badge tone={VEHICLE_STATUS[v.status] || "slate"}>{titleCase(v.status)}</Badge></td>
                        <td className="px-3 py-2 text-right">
                          {v.status !== "archived" && !archived ? (
                            <span className="inline-flex gap-1">
                              <Button size="sm" variant="secondary" icon="pencil" onClick={() => { setVErr(""); setVehicle({ ...EMPTY_VEHICLE, ...v, year: v.year || "", capacity: v.capacity || "", driver: v.driver || "", notes: v.notes || "" }); }}>Edit</Button>
                              <Button size="sm" variant="ghost" icon="trash" className="text-red-600" disabled={busy === `rm-${v._id}`} onClick={() => removeVehicle(v)}>Remove</Button>
                            </span>
                          ) : <span className="text-xs text-slate-400">Kept for history</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pager paged={pagedVehicles} label="vehicles" />
          </div>
        </div>
      </div>
    </Modal>
  );
}
