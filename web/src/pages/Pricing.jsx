import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import PageWelcome from "../components/PageWelcome";
import { PaymentsTab, DriverBalances, PaymentSplit } from "./Payments";
import {
  getSettings, getVehicleCategories,
  getPricingOverview, getPricingZones, createPricingZone, updatePricingZone,
  getPricingRules, getPricingRule, createPricingRule, updatePricingRule, editPricingRule, publishPricingRule, deactivatePricingRule, deletePricingRule,
  getRoadSections, createRoadSection, updateRoadSection, verifyRoadSection,
  updatePricingSettings, simulateFare, getPricingHistory, getTripCharges, saveTripCharges,
} from "../api";
import { Card, StatCard, Badge, Button, Input, Select, Textarea, Empty, Loading, Modal, usePaged, Pager } from "../components/ui";
import Icon from "../components/Icon";

// Pricing management: geographical zones (Kigali City and the four provinces, districts,
// sectors, custom areas), versioned price rules per zone and vehicle category, road sections
// with verified conditions, and a fare simulator that uses the same engine as passenger bookings.

const rwf = (n) => (n == null || n === "" || Number.isNaN(Number(n)) ? "—" : `${Math.round(Number(n)).toLocaleString("en-US")} RWF`);
const when = (d) => (d ? new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const STATUS_TONE = { draft: "amber", published: "green", inactive: "slate" };
const STATUS_LABEL = { draft: "Draft", published: "Published", inactive: "Inactive" };
const LEVEL_LABEL = { region: "Province / City", district: "District", sector: "Sector", custom: "Custom area" };
const PERIOD_LABEL = { day: "Daytime", night: "Night", lateNight: "Late night" };
const PRICE_FIELDS = [
  ["baseFare", "Base fare (RWF)"], ["pricePerKm", "Price per km (RWF)"], ["pricePerMinute", "Price per minute (RWF)"], ["minimumFare", "Minimum fare (RWF)"],
  ["waitingFeePerMinute", "Waiting fee / min (RWF)"], ["freeWaitingMinutes", "Free waiting (min)"], ["extraPassengerFee", "Extra passenger fee (RWF)"], ["includedPassengers", "Passengers included"],
  ["luggageFee", "Luggage fee per bag (RWF)"], ["longDistanceAfterKm", "Long distance after (km)"], ["longDistancePerKm", "Long distance extra / km (RWF)"],
];
const TIME_PARTS = [["night", "Night", true], ["lateNight", "Late night", true], ["weekend", "Weekend (Sat–Sun)", false], ["holiday", "Public holidays", false]];
const ROAD_FIELDS = [["percent", "% of trip"], ["fixed", "Fixed (RWF)"], ["perKm", "Per km (RWF)"], ["minKm", "Applies from (km)"]];

const emptyRule = (zone = "") => ({
  name: "", zone, category: "*", effectiveFrom: "", effectiveTo: "",
  prices: { baseFare: "", pricePerKm: "", pricePerMinute: 0, minimumFare: "", waitingFeePerMinute: 0, freeWaitingMinutes: 5, extraPassengerFee: 0, includedPassengers: 4, luggageFee: 0, longDistanceAfterKm: 0, longDistancePerKm: 0 },
  time: {
    night: { enabled: false, start: "21:00", end: "05:00", percent: 0, fixed: 0 },
    lateNight: { enabled: false, start: "00:00", end: "04:00", percent: 0, fixed: 0 },
    weekend: { enabled: false, percent: 0, fixed: 0 },
    holiday: { enabled: false, percent: 0, fixed: 0, dates: [] },
  },
  road: Object.fromEntries(["paved", "gravel_good", "dirt_poor", "rough", "very_difficult"].map((k) => [k, { percent: 0, fixed: 0, perKm: 0, minKm: 0 }])),
});
const dateInput = (v) => (v ? new Date(v).toISOString().slice(0, 10) : "");
// The admin enters Kigali time (UTC+2, no daylight saving).
const kigaliIso = (local) => (local ? `${local}:00+02:00` : null);
const kigaliNow = () => new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 16);

function Confirm({ title, message, confirmLabel = "Confirm", tone = "primary", onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true); setError("");
    try { await onConfirm(); onClose(); } catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
      <Button variant={tone === "danger" ? "danger" : "primary"} onClick={go} disabled={busy}>{busy ? "Please wait…" : confirmLabel}</Button>
    </>}>
      <p className="text-sm text-slate-700">{message}</p>
      {error ? <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p> : null}
    </Modal>
  );
}

const PRICING_TABS = [
  ["regions", "Regions", "map"], ["rules", "Price rules", "tag"], ["zones", "Zones", "landmark"], ["roads", "Road conditions", "route"],
  ["waiting", "Waiting & parking", "clock"], ["split", "Fare split", "coins"], ["balances", "Wallets & debts", "wallet"], ["payments", "Payments", "banknote"],
  ["simulator", "Fare simulator", "activity"], ["history", "History", "clock"], ["settings", "Settings", "settings"],
];

function Tabs({ value, onChange, items }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1" role="tablist">
      {items.map(([k, label, icon]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ${value === k ? "bg-[#00566C] text-white" : "text-slate-600 hover:bg-slate-100"}`}>
          <Icon name={icon} size={15} />{label}
        </button>
      ))}
    </div>
  );
}

export default function Pricing() {
  const [ov, setOv] = useState(null);
  const [zones, setZones] = useState([]);
  const [rules, setRules] = useState([]);
  const [roads, setRoads] = useState([]);
  const [cats, setCats] = useState([]);
  const [error, setError] = useState("");
  // The tab is kept in the address (?tab=), so /payments and other links open the right one.
  const [params, setParams] = useSearchParams();
  // No tab in the address (opened from the sidebar): none selected, the animated page icon instead.
  const tab = params.get("tab") || null;
  const setTab = useCallback((t) => setParams({ tab: t }, { replace: true }), [setParams]);
  const [editor, setEditor] = useState(null);
  const [zoneForm, setZoneForm] = useState(null);
  const [roadForm, setRoadForm] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [historyOf, setHistoryOf] = useState(null);
  const [preview, setPreview] = useState(null);
  const [toast, setToast] = useState("");

  const load = useCallback(async () => {
    try {
      const [o, z, r, rd, c] = await Promise.all([getPricingOverview(), getPricingZones(), getPricingRules(), getRoadSections(), getVehicleCategories({ status: "all" }).catch(() => ({ data: [] }))]);
      setOv(o.data); setZones(z.data || []); setRules(r.data || []); setRoads(rd.data || []);
      setCats((c.data || []).filter((x) => x.status !== "archived"));
      setError("");
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(""), 3500); return () => clearTimeout(t); }, [toast]);

  const zoneById = useMemo(() => Object.fromEntries(zones.map((z) => [z._id, z])), [zones]);
  const catName = useCallback((k) => (k === "*" ? "All categories" : cats.find((c) => c.key === k)?.name || k), [cats]);

  const act = (kind, rule) => {
    const name = `“${rule.name}”`;
    const cfg = {
      publish: { title: "Publish prices", message: `Publish ${name}? New bookings in ${zoneById[rule.zone]?.name || "this zone"} will use these prices${rule.replaces ? " and the version it replaces will be kept as inactive" : ""}. Bookings already made keep their price.`, confirmLabel: "Publish", run: () => publishPricingRule(rule._id), done: "Prices published." },
      deactivate: { title: "Deactivate prices", message: `Deactivate ${name}? New bookings will use the next zone's prices (district → province) or the vehicle category prices. Existing bookings are not changed.`, confirmLabel: "Deactivate", tone: "danger", run: () => deactivatePricingRule(rule._id), done: "Prices deactivated." },
      delete: { title: "Delete draft", message: `Delete the draft ${name}? Only drafts can be deleted; published prices are kept for the records.`, confirmLabel: "Delete draft", tone: "danger", run: () => deletePricingRule(rule._id), done: "Draft deleted." },
    }[kind];
    setConfirm({ ...cfg, onConfirm: async () => { await cfg.run(); setToast(cfg.done); await load(); } });
  };
  const newVersion = async (rule) => {
    try { const d = await editPricingRule(rule._id); await load(); setEditor({ rule: d.data }); }
    catch (e) { setToast(e.message); }
  };
  const openPreview = (r) => { setPreview(r); setTab("simulator"); };

  if (error && !ov) return <Card><p className="text-sm text-red-700" role="alert">Could not load pricing: {error}</p><Button className="mt-3" variant="secondary" icon="refresh" onClick={load}>Try again</Button></Card>;
  if (!ov) return <Loading />;

  const routing = ov.routing || {};
  const ruleProps = { catName, onEdit: (r) => setEditor({ rule: r }), onAct: act, onNewVersion: newVersion, onHistory: setHistoryOf, onPreview: openPreview };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Pricing & Commission</h1>
          <p className="text-sm text-slate-500">Fares, fees, the fare split and every payment in one place.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon="activity" onClick={() => setTab("simulator")}>Fare simulator</Button>
          <Button icon="plus" onClick={() => setEditor({ rule: emptyRule(ov.regions?.[0]?.zoneId || "") })}>New price rule</Button>
        </div>
      </div>

      {routing.provider === "none" ? (
        // Short notice; the full explanation shows on hover.
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-900" role="status" data-testid="routing-warning"
          title={`No route service is configured. Distances are estimated (straight line × 1.3) and shown as approximate. ${routing.allowApproximateRoutes ? "Approximate prices are allowed." : "Bookings are refused until a route service answers."} Set GOOGLE_MAPS_API_KEY or OSRM_URL on the backend for road distances.`}>
          <Icon name="alert" size={14} className="shrink-0" />
          <span>Approximate distances: no route service. {routing.allowApproximateRoutes ? null : <b>Bookings refused.</b>}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Active price rules" value={ov.activeRules} icon="check" tone="green" hint={ov.scheduledRules ? `${ov.scheduledRules} scheduled` : null} compact />
        <StatCard label="Drafts" value={ov.draftRules} icon="pencil" tone="amber" compact />
        <StatCard label="Pricing zones" value={ov.zones} icon="map" tone="primary" compact />
        <StatCard label="Published categories" value={ov.publishedCategories} icon="car" tone="blue" compact />
        <StatCard label="Recorded road sections" value={ov.roadSections} icon="route" tone="primary" compact />
        <StatCard label="Prices in use" value={ov.status === "live" ? "By zone" : "Default"} icon="activity" tone={ov.status === "live" ? "green" : "amber"} hint={`Updated ${when(ov.lastUpdate)}`} compact />
      </div>

      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1"><Tabs value={tab} onChange={setTab} items={PRICING_TABS} /></div>
      </div>
      {!tab ? <PageWelcome icon="tag" title="Pricing & commission" text="Choose what to look at or change: prices by region, rules, zones, roads, waiting and parking, the fare split, wallets and payments." /> : null}

      {tab === "regions" ? <RegionsTab ov={ov} zones={zones} rules={rules} onNew={(zone) => setEditor({ rule: emptyRule(zone) })} {...ruleProps} /> : null}
      {tab === "rules" ? <RulesTab rules={rules} zones={zones} zoneById={zoneById} cats={cats} {...ruleProps} /> : null}
      {tab === "zones" ? <ZonesTab zones={zones} rules={rules} ov={ov} onAdd={() => setZoneForm({})} onEdit={(z) => setZoneForm(z)} onToggle={(z) => setConfirm({ title: z.active === false ? "Switch zone on" : "Switch zone off", message: `${z.active === false ? "Switch on" : "Switch off"} “${z.name}”? ${z.active === false ? "Its published prices apply again." : "Trips there will use the district or province prices instead."}`, confirmLabel: z.active === false ? "Switch on" : "Switch off", tone: z.active === false ? "primary" : "danger", onConfirm: async () => { await updatePricingZone(z._id, { active: z.active === false }); setToast("Zone updated."); await load(); } })} /> : null}
      {tab === "roads" ? <RoadsTab roads={roads} ov={ov} onAdd={() => setRoadForm({})} onEdit={(r) => setRoadForm(r)} onVerify={(r) => setConfirm({ title: "Confirm road condition", message: `Confirm that “${r.name}” is still ${r.surface} and in ${String(r.condition).replace("_", " ")} condition today?`, confirmLabel: "Confirm condition", onConfirm: async () => { await verifyRoadSection(r._id); setToast("Road condition confirmed."); await load(); } })} onToggle={(r) => setConfirm({ title: r.active === false ? "Use road section" : "Stop using road section", message: `${r.active === false ? "Use" : "Stop using"} “${r.name}” for road surcharges?`, confirmLabel: r.active === false ? "Use it" : "Stop using", tone: r.active === false ? "primary" : "danger", onConfirm: async () => { await updateRoadSection(r._id, { active: r.active === false }); setToast("Road section updated."); await load(); } })} /> : null}
      {tab === "simulator" ? <Simulator ov={ov} cats={cats} rules={rules} preview={preview} setPreview={setPreview} /> : null}
      {tab === "waiting" ? <WaitingParkingTab cats={cats} onSaved={(m) => setToast(m)} /> : null}
      {tab === "split" ? <PaymentSplit /> : null}
      {tab === "balances" ? <DriverBalances /> : null}
      {tab === "payments" ? <PaymentsTab /> : null}
      {tab === "history" ? <HistoryTab /> : null}
      {tab === "settings" ? <SettingsTab ov={ov} onSaved={(m) => { setToast(m); load(); }} onOpenSplit={() => setTab("split")} /> : null}

      {editor ? <RuleEditor rule={editor.rule} zones={zones} cats={cats} ov={ov} onClose={() => setEditor(null)} onSaved={async (published) => { setEditor(null); setToast(published ? "Prices published." : "Draft saved."); await load(); }} onPreview={async (r) => { setEditor(null); await load(); openPreview(r); }} /> : null}
      {zoneForm ? <ZoneForm zone={zoneForm} ov={ov} onClose={() => setZoneForm(null)} onSaved={async () => { setZoneForm(null); setToast("Zone saved."); await load(); }} /> : null}
      {roadForm ? <RoadForm road={roadForm} onClose={() => setRoadForm(null)} onSaved={async () => { setRoadForm(null); setToast("Road section saved."); await load(); }} /> : null}
      {confirm ? <Confirm {...confirm} onClose={() => setConfirm(null)} /> : null}
      {historyOf ? <RuleHistory id={historyOf._id} catName={catName} zoneById={zoneById} onClose={() => setHistoryOf(null)} /> : null}
      {toast ? <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-lg" role="status">{toast}</div> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------- rule card / table

function RuleActions({ rule, onEdit, onAct, onNewVersion, onHistory, onPreview }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {rule.status === "draft" ? <>
        <Button size="sm" variant="secondary" icon="pencil" onClick={() => onEdit(rule)}>Edit</Button>
        <Button size="sm" variant="secondary" icon="activity" onClick={() => onPreview(rule)}>Preview fare</Button>
        <Button size="sm" icon="check" onClick={() => onAct("publish", rule)}>Publish</Button>
        <Button size="sm" variant="secondary" icon="trash" onClick={() => onAct("delete", rule)} title="Delete draft">Delete</Button>
      </> : null}
      {rule.status === "published" ? <>
        <Button size="sm" variant="secondary" icon="pencil" onClick={() => onNewVersion(rule)} title="Prices in use are not changed directly: a new draft version is created">Edit</Button>
        <Button size="sm" variant="secondary" icon="ban" onClick={() => onAct("deactivate", rule)}>Deactivate</Button>
      </> : null}
      {rule.status === "inactive" ? <Button size="sm" variant="secondary" icon="copy" onClick={() => onNewVersion(rule)}>Reuse as draft</Button> : null}
      <Button size="sm" variant="secondary" icon="clock" onClick={() => onHistory(rule)}>History</Button>
    </div>
  );
}

function RuleSummary({ rule }) {
  const p = rule.prices || {};
  const t = rule.time || {};
  const roadOn = Object.entries(rule.road || {}).filter(([, v]) => v && (v.percent || v.fixed || v.perKm));
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
      <div><dt className="text-slate-500">Base fare</dt><dd className="font-semibold text-slate-800">{rwf(p.baseFare)}</dd></div>
      <div><dt className="text-slate-500">Per km</dt><dd className="font-semibold text-slate-800">{rwf(p.pricePerKm)}</dd></div>
      <div><dt className="text-slate-500">Minimum</dt><dd className="font-semibold text-slate-800">{rwf(p.minimumFare)}</dd></div>
      <div><dt className="text-slate-500">Per minute</dt><dd className="font-semibold text-slate-800">{rwf(p.pricePerMinute)}</dd></div>
      <div className="col-span-2 sm:col-span-4"><dt className="sr-only">Surcharges</dt><dd className="mt-1 flex flex-wrap gap-1">
        {t.night?.enabled ? <Badge tone="purple">Night {t.night.start}–{t.night.end}{t.night.percent ? ` +${t.night.percent}%` : ""}{t.night.fixed ? ` +${rwf(t.night.fixed)}` : ""}</Badge> : null}
        {t.lateNight?.enabled ? <Badge tone="purple">Late night {t.lateNight.start}–{t.lateNight.end}{t.lateNight.percent ? ` +${t.lateNight.percent}%` : ""}</Badge> : null}
        {t.weekend?.enabled ? <Badge tone="blue">Weekend{t.weekend.percent ? ` +${t.weekend.percent}%` : ""}</Badge> : null}
        {t.holiday?.enabled ? <Badge tone="blue">Holidays ({(t.holiday.dates || []).length})</Badge> : null}
        {roadOn.map(([k]) => <Badge key={k} tone="amber">Road: {k.replace("_", " ")}</Badge>)}
        {p.waitingFeePerMinute ? <Badge>Waiting {rwf(p.waitingFeePerMinute)}/min after {p.freeWaitingMinutes || 0} min</Badge> : null}
      </dd></div>
    </dl>
  );
}

function RegionsTab({ ov, zones, rules, catName, onNew, ...actions }) {
  const [region, setRegion] = useState(ov.regions?.[0]?.key || "kigali");
  const inRegion = zones.filter((z) => z.region === region);
  const ids = new Set(inRegion.map((z) => z._id));
  const list = rules.filter((r) => ids.has(r.zone) && r.status !== "inactive").sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === "published" ? -1 : 1));
  const reg = ov.regions.find((r) => r.key === region);
  const zoneName = (id) => zones.find((z) => z._id === id)?.name || "—";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Region">
        {ov.regions.map((r) => (
          <button key={r.key} role="tab" aria-selected={region === r.key} onClick={() => setRegion(r.key)} className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${region === r.key ? "border-[#00566C] bg-[#00566C]/10 text-[#00566C]" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"}`}>
            {r.name} <span className="ml-1 text-xs font-normal text-slate-500">{r.rules} active</span>
          </button>
        ))}
      </div>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">{reg?.name}</h2>
            <p className="text-xs text-slate-500">{reg?.nameRw} · {inRegion.length} zone{inRegion.length === 1 ? "" : "s"}: {inRegion.map((z) => z.name).join(", ")}</p>
          </div>
          <Button icon="plus" onClick={() => onNew(reg?.zoneId || "")}>Add prices for {reg?.name}</Button>
        </div>
        {!list.length ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
            No prices are set for {reg?.name}. Trips here use each vehicle category's own prices until a rule is published.
          </div>
        ) : (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {list.map((r) => (
              <div key={r._id} className="rounded-xl border border-slate-200 p-3" data-testid="region-rule">
                <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900">{r.name}</p>
                    <p className="text-xs text-slate-500">{zoneName(r.zone)} · {catName(r.category)}{r.version ? ` · v${r.version}` : ""}</p>
                  </div>
                  <Badge tone={STATUS_TONE[r.status]} dot>{STATUS_LABEL[r.status]}</Badge>
                </div>
                <RuleSummary rule={r} />
                <div className="mt-3"><RuleActions rule={r} {...actions} /></div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function RulesTab({ rules, zones, zoneById, catName, cats, ...actions }) {
  const [status, setStatus] = useState("");
  const [region, setRegion] = useState("");
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const list = rules.filter((r) => (!status || r.status === status) && (!region || zoneById[r.zone]?.region === region) && (!cat || r.category === cat) && (!q || r.name.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));
  const paged = usePaged(list, { resetKey: `${status}|${region}|${cat}|${q}` });
  return (
    <Card>
      <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Input icon="search" placeholder="Search price rules" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search price rules" />
        <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option><option value="published">Published</option><option value="draft">Drafts</option><option value="inactive">Inactive (history)</option></Select>
        <Select aria-label="Region" value={region} onChange={(e) => setRegion(e.target.value)}><option value="">All regions</option>{zones.filter((z) => z.level === "region").map((z) => <option key={z.region} value={z.region}>{z.name}</option>)}</Select>
        <Select aria-label="Vehicle category" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All vehicle categories</option><option value="*">Rules for all categories</option>{cats.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</Select>
      </div>
      {!paged.total ? <Empty icon="tag">No price rules match.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-3">Rule</th><th className="py-2 pr-3">Zone</th><th className="py-2 pr-3">Category</th><th className="py-2 pr-3">Prices</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Updated</th><th className="py-2">Actions</th>
            </tr></thead>
            <tbody>
              {paged.rows.map((r) => (
                <tr key={r._id} className="border-b border-slate-100 align-top" data-testid="rule-row">
                  <td className="py-2.5 pr-3 font-semibold text-slate-900">{r.name}{r.version ? <span className="ml-1 text-xs font-normal text-slate-500">v{r.version}</span> : null}</td>
                  <td className="py-2.5 pr-3 text-slate-700">{zoneById[r.zone]?.name || "—"}<div className="text-xs text-slate-400">{LEVEL_LABEL[zoneById[r.zone]?.level] || ""}</div></td>
                  <td className="py-2.5 pr-3 text-slate-700">{catName(r.category)}</td>
                  <td className="py-2.5 pr-3 text-slate-700">{rwf(r.prices?.baseFare)} base<div className="text-xs text-slate-500">{rwf(r.prices?.pricePerKm)}/km · min {rwf(r.prices?.minimumFare)}</div></td>
                  <td className="py-2.5 pr-3"><Badge tone={STATUS_TONE[r.status]} dot>{STATUS_LABEL[r.status]}</Badge>{r.effectiveFrom && new Date(r.effectiveFrom) > new Date() ? <div className="mt-1 text-xs text-sky-700">From {dateInput(r.effectiveFrom)}</div> : null}</td>
                  <td className="py-2.5 pr-3 text-xs text-slate-500">{when(r.updatedAt || r.createdAt)}</td>
                  <td className="py-2.5"><RuleActions rule={r} {...actions} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager paged={paged} label="rules" />
    </Card>
  );
}

// ---------------------------------------------------------------------------- rule editor

function NumberField({ label, value, onChange, step = 1, disabled, placeholder = "e.g. 0" }) {
  return <Input label={label} placeholder={placeholder} type="number" min="0" step={step} value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} />;
}

function RuleEditor({ rule, zones, cats, ov, onClose, onSaved, onPreview }) {
  const [f, setF] = useState(() => {
    const base = emptyRule(rule.zone);
    return {
      ...base, ...rule,
      prices: { ...base.prices, ...(rule.prices || {}) },
      time: Object.fromEntries(Object.keys(base.time).map((k) => [k, { ...base.time[k], ...(rule.time?.[k] || {}) }])),
      road: Object.fromEntries(Object.keys(base.road).map((k) => [k, { ...base.road[k], ...(rule.road?.[k] || {}) }])),
      effectiveFrom: dateInput(rule.effectiveFrom), effectiveTo: dateInput(rule.effectiveTo),
    };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [askPublish, setAskPublish] = useState(false);
  const readOnly = !!rule._id && rule.status !== "draft";
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const setPrice = (k, v) => setF((x) => ({ ...x, prices: { ...x.prices, [k]: v } }));
  const setTime = (part, k, v) => setF((x) => ({ ...x, time: { ...x.time, [part]: { ...x.time[part], [k]: v } } }));
  const setRoad = (cls, k, v) => setF((x) => ({ ...x, road: { ...x.road, [cls]: { ...x.road[cls], [k]: v } } }));
  const groups = (ov.regions || []).map((r) => ({ ...r, zones: zones.filter((z) => z.region === r.key && z.active !== false) }));
  const holidayText = typeof f.time.holiday.dates === "string" ? f.time.holiday.dates : (f.time.holiday.dates || []).join(", ");
  const body = () => ({ name: f.name, zone: f.zone, category: f.category, prices: f.prices, time: { ...f.time, holiday: { ...f.time.holiday, dates: holidayText } }, road: f.road, effectiveFrom: f.effectiveFrom || null, effectiveTo: f.effectiveTo || null });
  const persist = async () => (rule._id ? updatePricingRule(rule._id, body()) : createPricingRule(body()));
  const save = async (publish) => {
    setBusy(true); setError("");
    try {
      const saved = await persist();
      if (publish) await publishPricingRule(saved.data._id);
      onSaved(publish);
    } catch (e) {
      setError(e.code === "PRICING_CONFLICT" ? `${e.message} Edit or deactivate the published rule first.` : e.message);
      setAskPublish(false); setBusy(false);
    }
  };
  const preview = async () => {
    setBusy(true); setError("");
    try { const saved = await persist(); onPreview(saved.data); }
    catch (e) { setError(e.message); setBusy(false); }
  };

  return (
    <Modal wide title={readOnly ? f.name : rule._id ? `Edit draft: ${f.name || "price rule"}` : "New price rule"}
      subtitle={readOnly ? "Published and inactive prices cannot be changed. Use Edit to create a new version." : rule.replaces ? "New version of published prices. The current version stays in use until you publish this one." : "Saved as a draft. Passengers only see prices after they are published."}
      onClose={onClose}
      footer={readOnly ? <Button variant="secondary" onClick={onClose}>Close</Button> : <>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="secondary" icon="activity" onClick={preview} disabled={busy}>Save &amp; preview fare</Button>
        <Button variant="secondary" icon="save" onClick={() => save(false)} disabled={busy}>Save draft</Button>
        <Button icon="check" onClick={() => setAskPublish(true)} disabled={busy}>Publish</Button>
      </>}>
      <fieldset disabled={readOnly || busy} className="space-y-5">
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input label="Rule name" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Kigali City – Ride 4 Seats" className="lg:col-span-2" />
          <Select label="Zone" value={f.zone} onChange={(e) => set({ zone: e.target.value })}>
            <option value="">Choose a zone…</option>
            {groups.map((g) => <optgroup key={g.key} label={g.name}>{g.zones.map((z) => <option key={z._id} value={z._id}>{z.name}{z.level !== "region" ? ` (${LEVEL_LABEL[z.level]})` : ""}</option>)}</optgroup>)}
          </Select>
          <Select label="Vehicle category" value={f.category} onChange={(e) => set({ category: e.target.value })}>
            <option value="*">All categories</option>
            {cats.map((c) => <option key={c.key} value={c.key}>{c.name}{c.status !== "published" ? ` (${c.status}, not bookable)` : ""}</option>)}
          </Select>
          <Input label="Effective from (optional)" type="date" value={f.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} />
          <Input label="Expires on (optional)" type="date" value={f.effectiveTo} onChange={(e) => set({ effectiveTo: e.target.value })} />
        </section>

        <section>
          <h3 className="mb-2 text-sm font-extrabold text-slate-800">Prices</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {PRICE_FIELDS.map(([k, label]) => <NumberField key={k} label={label} value={f.prices[k]} onChange={(v) => setPrice(k, v)} />)}
          </div>
        </section>

        <section>
          <h3 className="mb-1 text-sm font-extrabold text-slate-800">Time of travel <span className="font-normal text-slate-500">(Kigali time of the trip)</span></h3>
          <p className="mb-2 text-xs text-slate-500">Percentages apply to the trip price before road surcharges. Late night replaces night; a public holiday replaces the weekend charge.</p>
          <div className="space-y-2">
            {TIME_PARTS.map(([k, label, hasWindow]) => (
              <div key={k} className="grid grid-cols-2 items-end gap-2 rounded-lg border border-slate-200 p-2.5 sm:grid-cols-6">
                <label className="col-span-2 flex items-center gap-2 self-center text-sm font-semibold text-slate-700 sm:col-span-1">
                  <input type="checkbox" checked={!!f.time[k].enabled} onChange={(e) => setTime(k, "enabled", e.target.checked)} /> {label}
                </label>
                {hasWindow ? <>
                  <Input label="From" type="time" value={f.time[k].start} onChange={(e) => setTime(k, "start", e.target.value)} disabled={!f.time[k].enabled} />
                  <Input label="To" type="time" value={f.time[k].end} onChange={(e) => setTime(k, "end", e.target.value)} disabled={!f.time[k].enabled} />
                </> : k === "holiday"
                  ? <Input className="col-span-2" label="Dates (YYYY-MM-DD, comma separated)" value={holidayText} onChange={(e) => setTime(k, "dates", e.target.value)} disabled={!f.time[k].enabled} placeholder="2027-07-04, 2027-12-25" />
                  : <div className="hidden sm:col-span-2 sm:block" />}
                <NumberField label="% increase" value={f.time[k].percent} onChange={(v) => setTime(k, "percent", v)} disabled={!f.time[k].enabled} />
                <NumberField label="Fixed (RWF)" value={f.time[k].fixed} onChange={(v) => setTime(k, "fixed", v)} disabled={!f.time[k].enabled} />
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-1 text-sm font-extrabold text-slate-800">Road condition surcharges</h3>
          <p className="mb-2 text-xs text-slate-500">Charged once per trip for the kilometres on road sections recorded under “Road conditions”, never assumed from the province or district. Roads that are not recorded have no surcharge.</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 pr-2">Road class</th>{ROAD_FIELDS.map(([k, l]) => <th key={k} className="py-1 pr-2">{l}</th>)}</tr></thead>
              <tbody>
                {(ov.roadClasses || []).map((rc) => (
                  <tr key={rc.key} className="border-t border-slate-100">
                    <td className="py-1.5 pr-2"><p className="font-semibold text-slate-800">{rc.label}</p><p className="text-xs text-slate-500">{rc.labelRw}</p></td>
                    {ROAD_FIELDS.map(([k, l]) => <td key={k} className="py-1.5 pr-2"><input aria-label={`${rc.label} ${l}`} placeholder="0" type="number" min="0" className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" value={f.road[rc.key]?.[k] ?? 0} onChange={(e) => setRoad(rc.key, k, e.target.value === "" ? "" : Number(e.target.value))} /></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </fieldset>
      {error ? <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p> : null}
      {askPublish ? <Confirm title="Publish prices" message={`Publish “${f.name || "this rule"}”? New bookings will use these prices${rule.replaces ? " and the current version will be kept as inactive" : ""}. Bookings already made keep their price.`} confirmLabel="Publish" onConfirm={() => save(true)} onClose={() => setAskPublish(false)} /> : null}
    </Modal>
  );
}

function RuleHistory({ id, catName, zoneById, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { getPricingRule(id).then((r) => setData(r.data)).catch((e) => setError(e.message)); }, [id]);
  return (
    <Modal title="Price versions" subtitle={data ? `${data.name} · ${zoneById[data.zone]?.name || ""} · ${catName(data.category)}` : ""} onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      {error ? <p className="text-sm text-red-700">{error}</p> : !data ? <Loading /> : (
        <ol className="space-y-2">
          {(data.history || []).map((h) => (
            <li key={h._id} className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-900">{h.version ? `Version ${h.version}` : "Draft"}: {h.name}</p>
                <Badge tone={STATUS_TONE[h.status]} dot>{STATUS_LABEL[h.status]}</Badge>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">Created {when(h.createdAt)}{h.publishedAt ? ` · published ${when(h.publishedAt)}` : ""}{h.deactivatedAt ? ` · inactive since ${when(h.deactivatedAt)}` : ""}</p>
              <div className="mt-2"><RuleSummary rule={h} /></div>
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------- zones

function ZonesTab({ zones, rules, ov, onAdd, onEdit, onToggle }) {
  const [region, setRegion] = useState("");
  const list = zones.filter((z) => !region || z.region === region)
    .sort((a, b) => a.region.localeCompare(b.region) || (a.level === "region" ? -1 : b.level === "region" ? 1 : a.name.localeCompare(b.name)));
  const paged = usePaged(list, { resetKey: region });
  const count = (id) => rules.filter((r) => r.zone === id && r.status === "published").length;
  const area = (z) => (z.shape?.type === "circle"
    ? `Circle of ${z.shape.radiusKm} km around ${Number(z.shape.center?.[1]).toFixed(4)}, ${Number(z.shape.center?.[0]).toFixed(4)}`
    : z.shape?.type === "polygon" ? `Drawn area (${z.shape.points?.length || 0} points)`
      : [z.sector, z.district, ov.regions.find((r) => r.key === z.region)?.name].filter(Boolean).join(", "));
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div className="w-full sm:w-64"><Select aria-label="Region" value={region} onChange={(e) => setRegion(e.target.value)}><option value="">All regions</option>{ov.regions.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</Select></div>
        <Button icon="plus" onClick={onAdd}>Add zone</Button>
      </div>
      <p className="mb-3 text-xs text-slate-500">The most specific zone wins: custom areas, then sectors, districts and finally the province or Kigali City. A trip crossing several zones is charged per kilometre in each zone.</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">Zone</th><th className="py-2 pr-3">Level</th><th className="py-2 pr-3">Area</th><th className="py-2 pr-3">Published prices</th><th className="py-2 pr-3">Status</th><th className="py-2">Actions</th></tr></thead>
          <tbody>
            {paged.rows.map((z) => (
              <tr key={z._id} className="border-b border-slate-100" data-testid="zone-row">
                <td className="py-2.5 pr-3"><p className="font-semibold text-slate-900">{z.name}</p>{z.nameRw ? <p className="text-xs text-slate-500">{z.nameRw}</p> : null}</td>
                <td className="py-2.5 pr-3 text-slate-700">{LEVEL_LABEL[z.level]}</td>
                <td className="py-2.5 pr-3 text-xs text-slate-600">{area(z)}</td>
                <td className="py-2.5 pr-3">{count(z._id)}</td>
                <td className="py-2.5 pr-3"><Badge tone={z.active === false ? "slate" : "green"} dot>{z.active === false ? "Off" : "On"}</Badge></td>
                <td className="py-2.5">{z.level === "region" ? <span className="text-xs text-slate-400">Always on</span> : <div className="flex gap-1.5"><Button size="sm" variant="secondary" icon="pencil" onClick={() => onEdit(z)}>Edit</Button><Button size="sm" variant="secondary" icon={z.active === false ? "play" : "pause"} onClick={() => onToggle(z)}>{z.active === false ? "Switch on" : "Switch off"}</Button></div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager paged={paged} label="zones" />
    </Card>
  );
}

const parsePoints = (text) => String(text || "").split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => {
  const [lat, lng] = l.split(/[\s,;]+/).map(Number);
  return [lng, lat];
});
const pointsText = (pts) => (pts || []).map(([lng, lat]) => `${lat}, ${lng}`).join("\n");

function ZoneForm({ zone, ov, onClose, onSaved }) {
  const [f, setF] = useState({ name: zone.name || "", nameRw: zone.nameRw || "", level: zone.level || "district", region: zone.region || "kigali", district: zone.district || "", sector: zone.sector || "", priority: zone.priority || 0, shapeType: zone.shape?.type || "admin", lat: zone.shape?.center?.[1] ?? "", lng: zone.shape?.center?.[0] ?? "", radiusKm: zone.shape?.radiusKm ?? 1, points: pointsText(zone.shape?.points) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const districts = (ov.districts || []).filter((d) => d.region === f.region);
  const save = async () => {
    setBusy(true); setError("");
    const shape = f.shapeType === "circle" ? { type: "circle", center: [Number(f.lng), Number(f.lat)], radiusKm: Number(f.radiusKm) } : f.shapeType === "polygon" ? { type: "polygon", points: parsePoints(f.points) } : { type: "admin" };
    const body = { name: f.name, nameRw: f.nameRw, level: f.level, region: f.region, district: f.level === "custom" ? "" : f.district, sector: f.level === "sector" ? f.sector : "", priority: Number(f.priority) || 0, shape };
    try { if (zone._id) await updatePricingZone(zone._id, body); else await createPricingZone(body); onSaved(); }
    catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <Modal title={zone._id ? `Edit zone: ${zone.name}` : "Add pricing zone"} subtitle="Zones decide which prices apply where. Add a district or sector, or mark a custom area." onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button icon="save" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save zone"}</Button></>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input label="Name" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Kigali Airport area" />
        <Input label="Name in Kinyarwanda (optional)" placeholder="e.g. Ikibuga cy'indege" value={f.nameRw} onChange={(e) => set({ nameRw: e.target.value })} />
        <Select label="Level" value={f.level} onChange={(e) => set({ level: e.target.value, shapeType: e.target.value === "custom" && f.shapeType === "admin" ? "circle" : f.shapeType })}><option value="district">District</option><option value="sector">Sector</option><option value="custom">Custom area (route, airport, town)</option></Select>
        <Select label="Province / City" value={f.region} onChange={(e) => set({ region: e.target.value, district: "" })}>{ov.regions.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</Select>
        {f.level !== "custom" ? <Select label="District" value={f.district} onChange={(e) => set({ district: e.target.value })}><option value="">Choose…</option>{districts.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}</Select> : null}
        {f.level === "sector" ? <Input label="Sector" value={f.sector} onChange={(e) => set({ sector: e.target.value })} placeholder="e.g. Kimironko" /> : null}
        <Select label="Area on the map" value={f.shapeType} onChange={(e) => set({ shapeType: e.target.value })}>
          {f.level !== "custom" ? <option value="admin">Administrative boundary (from the address)</option> : null}
          <option value="circle">Circle around a point</option><option value="polygon">Drawn area (list of points)</option>
        </Select>
        <Input label="Priority (higher wins on overlap)" placeholder="e.g. 10" type="number" min="0" value={f.priority} onChange={(e) => set({ priority: e.target.value })} />
        {f.shapeType === "circle" ? <>
          <Input label="Centre latitude" type="number" step="0.0001" value={f.lat} onChange={(e) => set({ lat: e.target.value })} placeholder="-1.9686" />
          <Input label="Centre longitude" type="number" step="0.0001" value={f.lng} onChange={(e) => set({ lng: e.target.value })} placeholder="30.1395" />
          <Input label="Radius (km)" placeholder="e.g. 2" type="number" step="0.1" min="0.1" value={f.radiusKm} onChange={(e) => set({ radiusKm: e.target.value })} />
        </> : null}
        {f.shapeType === "polygon" ? <div className="sm:col-span-2"><Textarea label="Points: one “latitude, longitude” per line (at least 3)" rows={5} value={f.points} onChange={(e) => set({ points: e.target.value })} placeholder={"-1.95, 30.05\n-1.95, 30.10\n-1.99, 30.08"} /></div> : null}
      </div>
      {f.shapeType === "admin" && f.level === "sector" && !ov.routing?.googleGeocoding ? <p className="mt-3 text-xs text-amber-700">Sector detection from addresses needs Google geocoding on the server, which is not configured. Mark the sector as a circle or a list of points instead.</p> : null}
      {error ? <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p> : null}
    </Modal>
  );
}

// ---------------------------------------------------------------------------- roads

function RoadsTab({ roads, ov, onAdd, onEdit, onVerify, onToggle }) {
  const [q, setQ] = useState("");
  const list = roads.filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()));
  const paged = usePaged(list, { resetKey: q });
  const label = (k) => (ov.roadClasses || []).find((r) => r.key === k);
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div className="w-full sm:w-72"><Input icon="search" placeholder="Search road sections" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search road sections" /></div>
        <Button icon="plus" onClick={onAdd}>Record road section</Button>
      </div>
      <p className="mb-3 text-xs text-slate-500">Record the surface and the condition separately: a gravel road in good condition is not a poor road. Only recorded sections that a route passes over are charged.</p>
      {!paged.total ? <Empty icon="route">No road sections recorded yet, so no trip has a road surcharge.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">Road section</th><th className="py-2 pr-3">Surface / condition</th><th className="py-2 pr-3">Pricing class</th><th className="py-2 pr-3">Condition confirmed</th><th className="py-2 pr-3">Status</th><th className="py-2">Actions</th></tr></thead>
            <tbody>
              {paged.rows.map((r) => (
                <tr key={r._id} className="border-b border-slate-100" data-testid="road-row">
                  <td className="py-2.5 pr-3"><p className="font-semibold text-slate-900">{r.name}</p><p className="text-xs text-slate-500">{(r.points || []).length} points{r.notes ? ` · ${r.notes}` : ""}</p></td>
                  <td className="py-2.5 pr-3 capitalize text-slate-700">{r.surface} · {String(r.condition).replace("_", " ")}</td>
                  <td className="py-2.5 pr-3"><p className="font-semibold text-slate-800">{label(r.classification)?.label || r.classification}</p><p className="text-xs text-slate-500">{label(r.classification)?.labelRw}</p></td>
                  <td className="py-2.5 pr-3 text-xs text-slate-500">{when(r.verifiedAt)}</td>
                  <td className="py-2.5 pr-3"><Badge tone={r.active === false ? "slate" : "green"} dot>{r.active === false ? "Not used" : "Used"}</Badge></td>
                  <td className="py-2.5"><div className="flex flex-wrap gap-1.5"><Button size="sm" variant="secondary" icon="pencil" onClick={() => onEdit(r)}>Edit</Button><Button size="sm" variant="secondary" icon="check" onClick={() => onVerify(r)}>Confirm</Button><Button size="sm" variant="secondary" icon={r.active === false ? "play" : "pause"} onClick={() => onToggle(r)}>{r.active === false ? "Use" : "Stop"}</Button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager paged={paged} label="road sections" />
    </Card>
  );
}

function RoadForm({ road, onClose, onSaved }) {
  const [f, setF] = useState({ name: road.name || "", surface: road.surface || "paved", condition: road.condition || "good", widthMeters: road.widthMeters ?? "", notes: road.notes || "", points: pointsText(road.points) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    setBusy(true); setError("");
    const body = { name: f.name, surface: f.surface, condition: f.condition, widthMeters: f.widthMeters === "" ? undefined : Number(f.widthMeters), notes: f.notes, points: parsePoints(f.points) };
    try { if (road._id) await updateRoadSection(road._id, body); else await createRoadSection(body); onSaved(); }
    catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <Modal title={road._id ? `Edit road section: ${road.name}` : "Record road section"} subtitle="Saving records the condition as confirmed today, in your name." onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button icon="save" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save road section"}</Button></>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input label="Name" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Nyamata – Ruhuha feeder road" className="sm:col-span-2" />
        <Select label="Surface" value={f.surface} onChange={(e) => set({ surface: e.target.value })}><option value="paved">Paved (tarmac / asphalt)</option><option value="unpaved">Unpaved (dirt / gravel)</option></Select>
        <Select label="Condition" value={f.condition} onChange={(e) => set({ condition: e.target.value })}><option value="good">Good</option><option value="poor">Poor</option><option value="rough">Rough / damaged</option><option value="very_difficult">Very difficult terrain</option></Select>
        <Input label="Width in metres (optional)" placeholder="e.g. 50" type="number" min="0" value={f.widthMeters} onChange={(e) => set({ widthMeters: e.target.value })} />
        <Input label="Notes (optional)" value={f.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="e.g. potholes after km 3" />
        <div className="sm:col-span-2"><Textarea label="Road line: one “latitude, longitude” per line along the road (at least 2)" rows={5} value={f.points} onChange={(e) => set({ points: e.target.value })} placeholder={"-2.1500, 30.0900\n-2.1700, 30.1200"} /></div>
      </div>
      {error ? <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p> : null}
    </Modal>
  );
}

// ---------------------------------------------------------------------------- simulator

function PlacePicker({ label, value, onChange, districts }) {
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-2.5">
      <Select label={label} value={value.district} onChange={(e) => {
        const d = districts.find((x) => x.name === e.target.value);
        onChange(d ? { district: d.name, address: `${d.name} (district centre)`, latitude: d.latitude, longitude: d.longitude } : { ...value, district: "" });
      }}>
        <option value="">Custom coordinates</option>
        {districts.map((d) => <option key={d.name} value={d.name}>{d.name} ({d.province})</option>)}
      </Select>
      <div className="grid grid-cols-2 gap-2">
        <Input label="Latitude" placeholder="e.g. -1.9441" type="number" step="0.0001" value={value.latitude ?? ""} onChange={(e) => onChange({ ...value, district: "", address: "", latitude: e.target.value === "" ? "" : Number(e.target.value) })} />
        <Input label="Longitude" placeholder="e.g. 30.0619" type="number" step="0.0001" value={value.longitude ?? ""} onChange={(e) => onChange({ ...value, district: "", address: "", longitude: e.target.value === "" ? "" : Number(e.target.value) })} />
      </div>
    </div>
  );
}

function Simulator({ ov, cats, rules, preview, setPreview }) {
  const districts = ov.districts || [];
  const pick = (d = {}) => ({ district: d.name || "", address: d.name ? `${d.name} (district centre)` : "", latitude: d.latitude ?? "", longitude: d.longitude ?? "" });
  const [from, setFrom] = useState(() => pick(districts.find((d) => d.name === "Nyarugenge") || districts[0]));
  const [to, setTo] = useState(() => pick(districts.find((d) => d.name === "Gasabo") || districts[1]));
  const [at, setAt] = useState(kigaliNow());
  const [category, setCategory] = useState(preview && preview.category !== "*" ? preview.category : "");
  const [passengers, setPassengers] = useState(1);
  const [luggage, setLuggage] = useState(0);
  const [cmp, setCmp] = useState({ time: true, road: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [open, setOpen] = useState(null);
  const drafts = rules.filter((r) => r.status === "draft");

  const run = async () => {
    setBusy(true); setError(""); setResult(null);
    const date = at.slice(0, 10);
    const variants = [{ label: preview ? `With draft “${preview.name}”` : "Selected time" }];
    if (cmp.time) variants.push({ label: "Daytime (12:00)", at: kigaliIso(`${date}T12:00`) }, { label: "Night (22:30)", at: kigaliIso(`${date}T22:30`) });
    if (cmp.road) variants.push({ label: "Whole route on tarmac", road: "paved" }, { label: "Whole route on poor dirt road", road: "dirt_poor" });
    try {
      const r = await simulateFare({
        pickup: { address: from.address, latitude: from.latitude, longitude: from.longitude },
        dropoff: { address: to.address, latitude: to.latitude, longitude: to.longitude },
        at: kigaliIso(at), category: category || undefined, passengers, luggage,
        previewRuleId: preview?._id, variants: variants.slice(0, 6),
      });
      setResult(r.data);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const base = result?.[0];
  return (
    <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
      <Card>
        <h2 className="mb-1 text-base font-extrabold">Fare simulator</h2>
        <p className="mb-3 text-xs text-slate-500">Uses the same route service and pricing engine as passenger bookings. Nothing is booked or saved.</p>
        <div className="space-y-3">
          <PlacePicker label="Pickup" value={from} onChange={setFrom} districts={districts} />
          <PlacePicker label="Destination" value={to} onChange={setTo} districts={districts} />
          <Input label="Travel date and time (Kigali)" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
          <Select label="Vehicle category" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All published categories</option>{cats.filter((c) => c.status === "published" || preview).map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</Select>
          <div className="grid grid-cols-2 gap-2">
            <Input label="Passengers" placeholder="e.g. 2" type="number" min="1" value={passengers} onChange={(e) => setPassengers(Number(e.target.value) || 1)} />
            <Input label="Bags" placeholder="e.g. 1" type="number" min="0" value={luggage} onChange={(e) => setLuggage(Number(e.target.value) || 0)} />
          </div>
          <Select label="Preview a draft (optional)" value={preview?._id || ""} onChange={(e) => setPreview(drafts.find((d) => d._id === e.target.value) || null)}>
            <option value="">Published prices only</option>
            {drafts.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
          </Select>
          <fieldset className="space-y-1.5 text-sm">
            <legend className="mb-1 text-xs font-semibold text-slate-600">Also compare</legend>
            <label className="flex items-center gap-2"><input type="checkbox" checked={cmp.time} onChange={(e) => setCmp({ ...cmp, time: e.target.checked })} /> Daytime and night</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={cmp.road} onChange={(e) => setCmp({ ...cmp, road: e.target.checked })} /> Tarmac and poor dirt road</label>
          </fieldset>
          <Button icon="activity" onClick={run} disabled={busy} className="w-full justify-center">{busy ? "Calculating…" : "Calculate fare"}</Button>
          {error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p> : null}
        </div>
      </Card>

      <div className="space-y-4">
        {!result ? <Card><Empty icon="route">Choose a pickup and destination, then calculate.</Empty></Card> : <>
          <Card>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-extrabold text-slate-900">{base.route.distanceKm} km · about {base.route.durationMin} min</h3>
              {base.route.approximate ? <Badge tone="amber" dot>Approximate distance</Badge> : <Badge tone="green" dot>Road route ({base.route.provider})</Badge>}
              <Badge tone="slate">{base.travelTime.weekday} {base.travelTime.kigaliTime}, Kigali</Badge>
            </div>
            <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              {[["From", base.pickup], ["To", base.dropoff]].map(([l, p]) => (
                <div key={l}><p className="text-xs font-semibold text-slate-500">{l}</p><p className="font-semibold text-slate-800">{p.address || `${p.latitude}, ${p.longitude}`}</p><p className="text-xs text-slate-500">{[...new Set([p.zone, p.district, p.region].filter(Boolean))].join(" · ")}{p.detection === "approximate" ? " (nearest district)" : ""}</p></div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
              {base.zones.map((z) => <Badge key={z.zoneId || z.name} tone="blue">{z.name}: {z.km} km</Badge>)}
              {base.roads.map((r) => <Badge key={r.classification} tone={r.classification === "unverified" ? "slate" : "amber"}>{r.label}: {r.km} km</Badge>)}
            </div>
          </Card>
          {result.length > 1 ? (
            <Card>
              <h3 className="mb-2 text-sm font-extrabold text-slate-800">Comparison</h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm" data-testid="sim-compare">
                  <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="py-1.5 pr-3">Vehicle category</th>{result.map((v, i) => <th key={i} className="py-1.5 pr-3 text-right">{v.label}<div className="font-normal">{PERIOD_LABEL[v.fares[0]?.period] || ""}</div></th>)}</tr></thead>
                  <tbody>
                    {result[0].fares.map((f) => (
                      <tr key={f.category.key} className="border-b border-slate-100">
                        <td className="py-1.5 pr-3 font-semibold text-slate-800">{f.category.name}</td>
                        {result.map((v, i) => { const x = v.fares.find((y) => y.category.key === f.category.key); return <td key={i} className={`py-1.5 pr-3 text-right ${i ? "text-slate-700" : "font-bold text-slate-900"}`}>{rwf(x?.total)}</td>; })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}
          {result.slice(0, 1).map((v, vi) => (
            <Card key={vi}>
              <h3 className="mb-2 text-sm font-extrabold text-slate-800">Fare details: {v.label || "Trip"}{v.fares[0] ? <span className="ml-2 font-normal text-slate-500">{PERIOD_LABEL[v.fares[0].period] || v.fares[0].period}{v.fares[0].specialDay ? ` · ${v.fares[0].specialDay}` : ""}</span> : null}</h3>
              <div className="divide-y divide-slate-100">
                {v.fares.map((f) => {
                  const key = `${vi}:${f.category.key}`;
                  return (
                    <div key={f.category.key} className="py-2" data-testid="sim-fare">
                      <button className="flex w-full items-center justify-between gap-3 text-left" onClick={() => setOpen(open === key ? null : key)} aria-expanded={open === key}>
                        <span className="min-w-0"><span className="font-semibold text-slate-900">{f.category.name}</span><span className="ml-2 text-xs text-slate-500">{f.rules.map((r) => (r.ruleId === "category-default" ? "category prices" : `${r.name} ${r.version === "preview" ? "(draft)" : `v${r.version}`}`)).join(" + ")}</span></span>
                        <span className="flex shrink-0 items-center gap-2 font-extrabold text-slate-900">{rwf(f.total)}<Icon name={open === key ? "chevronUp" : "chevronDown"} size={16} /></span>
                      </button>
                      {open === key ? (
                        <table className="mt-2 w-full text-xs"><tbody>
                          {f.breakdown.map((l, i) => <tr key={i} className="border-t border-slate-100"><td className="py-1 pr-2 text-slate-700">{l.label}{l.detail ? <span className="text-slate-400"> · {l.detail}</span> : null}</td><td className="py-1 text-right font-semibold text-slate-800">{rwf(l.amount)}</td></tr>)}
                          <tr className="border-t border-slate-300"><td className="py-1 font-bold">Total (rounded to 10 RWF)</td><td className="py-1 text-right font-extrabold">{rwf(f.total)}</td></tr>
                          {f.waiting?.feePerMinute ? <tr><td colSpan={2} className="pt-1 text-slate-500">Waiting at pickup: {rwf(f.waiting.feePerMinute)}/min after {f.waiting.freeMinutes} free minutes, added at the end of the trip.</td></tr> : null}
                        </tbody></table>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </Card>
          ))}
        </>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------- history & settings

function HistoryTab() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { getPricingHistory().then((r) => setRows(r.data || [])).catch((e) => setError(e.message)); }, []);
  const paged = usePaged(rows || []);
  if (error) return <Card><p className="text-sm text-red-700">{error}</p></Card>;
  if (!rows) return <Loading />;
  return (
    <Card>
      <h2 className="mb-3 text-base font-extrabold">Pricing changes</h2>
      {!rows.length ? <Empty icon="clock">No pricing changes yet.</Empty> : (
        <ul className="divide-y divide-slate-100">
          {paged.rows.map((a, i) => (
            <li key={a._id || i} className="flex flex-wrap items-start justify-between gap-2 py-2.5" data-testid="history-row">
              <div className="min-w-0"><p className="text-sm font-semibold text-slate-800">{a.summary}</p><p className="text-xs text-slate-500">{a.actorName || a.actor?.name || "Administrator"}</p></div>
              <span className="text-xs text-slate-500">{when(a.createdAt || a.at)}</span>
            </li>
          ))}
        </ul>
      )}
      <Pager paged={paged} label="changes" />
    </Card>
  );
}

function SettingsTab({ ov, onSaved, onOpenSplit }) {
  const [engine, setEngine] = useState({ allowApproximateRoutes: !!ov.settings?.allowApproximateRoutes, quoteMinutes: ov.settings?.quoteMinutes || 30 });
  const [legacy, setLegacy] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [ask, setAsk] = useState(false);
  useEffect(() => { getSettings().then((r) => setLegacy(r.data || {})).catch((e) => setError(e.message)); }, []);
  const saveEngine = async () => {
    setBusy("engine"); setError("");
    try { await updatePricingSettings(engine); onSaved("Pricing settings saved."); } catch (e) { setError(e.message); } finally { setBusy(""); }
  };
  const provider = { google: "Google Directions", osrm: "OSRM" }[ov.routing?.provider] || "Not configured";
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <h2 className="mb-1 text-base font-extrabold">Commission</h2>
        <p className="mb-3 text-xs text-slate-500">Share of each fare kept by DIRECT RIDE: system owner income + payment provider fee. It is set in one place, the fare split.</p>
        {!legacy ? <Loading /> : <>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt className="text-slate-500">Platform commission</dt><dd className="font-extrabold">{Math.round(Number(legacy.commissionRate || 0) * 100)}%</dd>
            <dt className="text-slate-500">Driver share</dt><dd className="font-extrabold">{legacy.driverPercent ?? 100 - Math.round(Number(legacy.commissionRate || 0) * 100)}%</dd>
          </dl>
          <button type="button" onClick={onOpenSplit} className="mt-3 inline-block rounded-lg bg-[#00566C] px-3 py-2 text-sm font-bold text-white">Change in Fare split</button>
        </>}
        <p className="mt-4 text-xs text-slate-500">Each vehicle category's own prices (used where no zone prices are published) are set in <Link to="/vehicle-categories" className="font-semibold text-[#00566C] underline">Vehicle Categories</Link>.</p>
      </Card>
      <Card>
        <h2 className="mb-1 text-base font-extrabold">Route service and quotes</h2>
        <dl className="mb-3 grid grid-cols-2 gap-2 text-sm">
          <dt className="text-slate-500">Route service</dt><dd className="font-semibold">{provider}</dd>
          <dt className="text-slate-500">District detection</dt><dd className="font-semibold">{ov.routing?.googleGeocoding ? "Google geocoding" : "Nearest district centre (approximate)"}</dd>
        </dl>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={engine.allowApproximateRoutes} onChange={(e) => (e.target.checked ? setAsk(true) : setEngine({ ...engine, allowApproximateRoutes: false }))} />
          <span><span className="font-semibold">Allow approximate distances</span><br /><span className="text-xs text-slate-500">When the route service is missing or down, estimate the distance (straight line × 1.3) and label the price “approximate”. When off, passengers cannot book until the route service answers.</span></span>
        </label>
        <Input className="mt-3" label="A price shown to a passenger stays valid for (minutes)" placeholder="e.g. 15" type="number" min="5" max="240" value={engine.quoteMinutes} onChange={(e) => setEngine({ ...engine, quoteMinutes: Number(e.target.value) })} />
        <Button className="mt-3" icon="save" onClick={saveEngine} disabled={busy === "engine"}>{busy === "engine" ? "Saving…" : "Save settings"}</Button>
      </Card>
      {error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 lg:col-span-2" role="alert">{error}</p> : null}
      {ask ? <Confirm title="Allow approximate distances" message="Prices will be calculated from estimated distances whenever the route service is unavailable. Passengers see that the distance is approximate. Continue?" confirmLabel="Allow" onConfirm={async () => setEngine({ ...engine, allowApproximateRoutes: true })} onClose={() => setAsk(false)} /> : null}
    </div>
  );
}

// Waiting time (at pickup and at stops during the trip) and parking fees paid by the driver.
// The rules in force at booking are saved on each ride, so a change applies to new bookings.
function WaitingParkingTab({ cats, onSaved }) {
  const [v, setV] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ask, setAsk] = useState(false);
  useEffect(() => { getTripCharges().then((r) => { setV(r.data); setSaved(r.data); }).catch((e) => setError(e.message)); }, []);
  if (!v) return error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p> : <Loading />;
  const set = (part, key) => (val) => setV({ ...v, [part]: { ...v[part], [key]: val } });
  const setCat = (key, field) => (e) => setV({ ...v, categories: { ...v.categories, [key]: { ...(v.categories?.[key] || {}), [field]: e.target.value === "" ? "" : Number(e.target.value) } } });
  const changed = JSON.stringify(v) !== JSON.stringify(saved);
  const save = async () => {
    setBusy(true); setError("");
    try { const r = await saveTripCharges(v); setV(r.data); setSaved(r.data); onSaved("Waiting & parking rules saved. They apply to new bookings."); }
    catch (e) { setError(e.message); } finally { setBusy(false); setAsk(false); }
  };
  const toggle = ({ part, label }) => (
    <label className="flex items-center gap-2 text-sm font-semibold">
      <input type="checkbox" checked={!!v[part].enabled} onChange={(e) => set(part, "enabled")(e.target.checked)} />
      {label}
      <Badge tone={v[part].enabled ? "green" : "slate"}>{v[part].enabled ? "On" : "Off"}</Badge>
    </label>
  );
  const waiting = ({ part, title, text, example }) => {
    const w = v[part];
    return (
      <Card key={part}>
        <h2 className="mb-1 text-base font-extrabold">{title}</h2>
        <p className="mb-3 text-xs text-slate-500">{text}</p>
        {toggle({ part, label: "Charge passengers for this waiting" })}
        <div className={`mt-3 grid grid-cols-3 gap-2 ${w.enabled ? "" : "opacity-60"}`}>
          <NumberField label="Free minutes" value={w.freeMinutes} onChange={set(part, "freeMinutes")} />
          <NumberField label="Fee per minute (RWF)" value={w.feePerMinute} onChange={set(part, "feePerMinute")} step={10} />
          <NumberField label="Most minutes charged" value={w.maxMinutes} onChange={set(part, "maxMinutes")} />
        </div>
        <p className="mt-2 text-xs text-slate-500">{example(w)}</p>
      </Card>
    );
  };
  const rwf = (n) => `${Math.round(Number(n) || 0).toLocaleString()} RWF`;
  const pk = v.parking;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {waiting({ part: "pickupWaiting", title: "Waiting at pickup",
        text: "Starts when the driver taps “Arrived” and stops when the trip starts. A price rule with its own waiting fee is used instead for its zone.",
        example: (w) => `Example: a ${Number(w.freeMinutes) + 5} minute wait costs ${rwf(Math.min(5, w.maxMinutes) * w.feePerMinute)} (${w.freeMinutes} min free).` })}
      {waiting({ part: "stopWaiting", title: "Waiting at stops",
        text: "During the trip the driver starts and ends each stop (e.g. a shop or school). Each stop has its own free minutes.",
        example: (w) => `Example: a ${Number(w.freeMinutes) + 10} minute stop costs ${rwf(Math.min(10, w.maxMinutes) * w.feePerMinute)}.` })}
      <Card>
        <h2 className="mb-1 text-base font-extrabold">Parking fees</h2>
        <p className="mb-3 text-xs text-slate-500">Parking the driver pays during a trip is added to the fare at cost. DIRECT RIDE takes no commission on it; the driver gets it back in full.</p>
        {toggle({ part: "parking", label: "Drivers can add parking fees" })}
        <div className={`mt-3 grid grid-cols-3 gap-2 ${pk.enabled ? "" : "opacity-60"}`}>
          <NumberField label="Most per trip (RWF)" value={pk.maxPerTrip} onChange={set("parking", "maxPerTrip")} step={100} />
          <NumberField label="Most fees per trip" value={pk.maxEntries} onChange={set("parking", "maxEntries")} />
          <NumberField label="Receipt photo above (RWF)" value={pk.receiptRequiredAbove} onChange={set("parking", "receiptRequiredAbove")} step={100} />
        </div>
        <p className="mt-2 text-xs text-slate-500">The passenger is notified of each fee and sees the receipt. You can remove a fee from an unpaid trip in Booking &amp; Trip Management.</p>
      </Card>
      <Card>
        <h2 className="mb-1 text-base font-extrabold">Parking places and fees</h2>
        <p className="mb-3 text-xs text-slate-500">Known places with their fee, including the airport. Drivers choose the place and its fee is added to the fare. A place with fee 0 is not offered to drivers.</p>
        <div className="space-y-2">
          {(pk.places || []).map((p, i) => {
            const setPlace = (patch) => setV({ ...v, parking: { ...pk, places: pk.places.map((x, j) => (j === i ? { ...x, ...patch } : x)) } });
            return (
              <div key={p.id || i} className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 p-2">
                <div className="min-w-48 flex-1"><Input label={p.airport ? "Airport" : `Place ${i + 1}`} value={p.name || ""} onChange={(e) => setPlace({ name: e.target.value })} placeholder="e.g. Kigali Heights parking" /></div>
                <div className="w-32"><NumberField label="Fee (RWF)" value={p.fee} onChange={(val) => setPlace({ fee: val })} step={100} /></div>
                <label className="flex items-center gap-1 pb-2 text-xs font-semibold"><input type="checkbox" checked={!!p.airport} onChange={(e) => setPlace({ airport: e.target.checked })} />Airport</label>
                <Button icon="x" size="sm" variant="danger" onClick={() => setV({ ...v, parking: { ...pk, places: pk.places.filter((_, j) => j !== i) } })}>Remove</Button>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <Button icon="plus" size="sm" variant="secondary" onClick={() => setV({ ...v, parking: { ...pk, places: [...(pk.places || []), { name: "", fee: 0, airport: false }] } })}>Add place</Button>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={!!pk.allowOther} onChange={(e) => setV({ ...v, parking: { ...pk, allowOther: e.target.checked } })} />
            Allow other places (driver enters the amount; receipt rule applies)
          </label>
        </div>
      </Card>
      <Card>
        <h2 className="mb-1 text-base font-extrabold">Fee per minute by vehicle category</h2>
        <p className="mb-3 text-xs text-slate-500">Leave empty to use the fee above.</p>
        {!cats.length ? <Empty>No vehicle categories yet.</Empty> : (
          <div className="max-h-72 overflow-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Category</th><th className="py-1">At pickup (RWF/min)</th><th className="py-1">At stops (RWF/min)</th></tr></thead>
              <tbody>
                {cats.map((c) => (
                  <tr key={c._id || c.key} className="border-t border-slate-100">
                    <td className="py-1.5 pr-2 font-semibold">{c.name}</td>
                    {["pickupFeePerMinute", "stopFeePerMinute"].map((f) => (
                      <td key={f} className="py-1.5 pr-2">
                        <input type="number" min="0" step="10" aria-label={`${c.name} ${f === "pickupFeePerMinute" ? "at pickup" : "at stops"}`}
                          className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-sm"
                          placeholder={String(v[f === "pickupFeePerMinute" ? "pickupWaiting" : "stopWaiting"].feePerMinute)}
                          value={v.categories?.[c.key]?.[f] ?? ""} onChange={setCat(c.key, f)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 lg:col-span-2" role="alert">{error}</p> : null}
      <div className="flex items-center gap-3 lg:col-span-2">
        <Button icon="save" onClick={() => setAsk(true)} disabled={busy || !changed}>{busy ? "Saving…" : "Save waiting & parking rules"}</Button>
        {changed ? <Button variant="secondary" onClick={() => setV(saved)}>Undo changes</Button> : <span className="text-xs text-slate-500">No unsaved changes.</span>}
      </div>
      {ask ? <Confirm title="Save waiting & parking rules" message="New bookings will use these rules. Rides already booked keep the rules shown when they were booked. Continue?" confirmLabel="Save" onConfirm={save} onClose={() => setAsk(false)} /> : null}
    </div>
  );
}
