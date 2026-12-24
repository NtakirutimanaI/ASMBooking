import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getPolicies, createPolicy, updatePolicy, publishPolicy, duplicatePolicy, deletePolicy, getPolicyAcceptances, getActionLog } from "../api";
import { Card, StatCard, Badge, Button, Input, Select, Textarea, Empty, Loading, Pager, usePaged } from "../components/ui";

const TYPES = [
  { value: "privacy", label: "Privacy Policy", icon: "shield" },
  { value: "terms", label: "Terms & Conditions", icon: "file" },
  { value: "rules", label: "Rules & Regulations", icon: "landmark" },
];
const AUDIENCE = { all: "Everyone", passenger: "Passengers", driver: "Drivers" };
const STATUS_TONE = { published: "green", draft: "amber", archived: "slate" };
const EMPTY = { type: "privacy", title: "", summary: "", body: "", audience: "all", requiresAcceptance: true };
const when = (v) => (v ? new Date(v).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

// Same light formatting as the mobile app: "# " heading, "- " bullet, blank line = paragraph.
// Rendered as text only, never as HTML.
function PolicyText({ body }) {
  return (
    <div className="space-y-3 text-sm leading-relaxed text-slate-700">
      {String(body || "").split(/\n{2,}/).map((block, i) => (
        <div key={i} className="space-y-1">
          {block.split("\n").map((line, j) => {
            if (/^#{1,3}\s/.test(line)) return <h3 key={j} className="text-base font-extrabold text-slate-900">{line.replace(/^#{1,3}\s/, "")}</h3>;
            if (/^[-*]\s/.test(line)) return <p key={j} className="flex gap-2 pl-1"><span className="text-slate-400">•</span><span>{line.replace(/^[-*]\s/, "")}</span></p>;
            return <p key={j}>{line}</p>;
          })}
        </div>
      ))}
    </div>
  );
}

export default function Policies() {
  const [list, setList] = useState([]);
  const [log, setLog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [type, setType] = useState("privacy");
  const [form, setForm] = useState(null);
  const [view, setView] = useState(null);
  const [accepts, setAccepts] = useState(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const [p, a] = await Promise.all([getPolicies(), getActionLog({ targetType: "policy", limit: 30 }).catch(() => ({ data: [] }))]);
      setList(p.data || []);
      setLog(a.data || []);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const live = (t) => list.find((p) => p.type === t && p.status === "published");
  const nextVersion = (t) => list.filter((p) => p.type === t).reduce((m, p) => Math.max(m, Number(p.version || 0)), 0) + 1;
  const ofType = useMemo(() => list.filter((p) => p.type === type)
    .sort((a, b) => (a.status === "draft" ? -1 : 0) - (b.status === "draft" ? -1 : 0) || (b.version || 0) - (a.version || 0)), [list, type]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));

  const run = async (key, fn, done) => {
    setBusy(key); setMsg("");
    try { await fn(); await load(); if (done) setMsg(done); }
    catch (e) { alert(e.message); }
    finally { setBusy(""); }
  };

  const save = () => {
    if (form.title.trim().length < 3) { alert("The title must be at least 3 characters."); return; }
    if (form.body.trim().length < 20) { alert("Write the policy text (at least 20 characters)."); return; }
    const data = { type: form.type, title: form.title.trim(), summary: form.summary.trim(), body: form.body, audience: form.audience, requiresAcceptance: form.requiresAcceptance };
    run("save", async () => {
      if (form._id) await updatePolicy(form._id, data); else await createPolicy(data);
      setType(form.type); setForm(null);
    }, "Draft saved. Nobody sees a draft until you publish it.");
  };

  const publish = (p) => {
    const current = live(p.type);
    const text = `Publish "${p.title}" as version ${nextVersion(p.type)} for ${AUDIENCE[p.audience] || "everyone"}?` +
      (current ? `\n\nThe current version ${current.version} will be archived.` : "") +
      (p.requiresAcceptance !== false ? "\n\nUsers will have to accept it before they continue using the app." : "") +
      "\n\nA published version cannot be edited or deleted.";
    if (!window.confirm(text)) return;
    run(`pub-${p._id}`, () => publishPolicy(p._id), "Published. The new version is live.");
  };

  const remove = (p) => {
    if (!window.confirm(`Delete the draft "${p.title}"? Published versions are never deleted.`)) return;
    run(`del-${p._id}`, () => deletePolicy(p._id), "Draft deleted.");
  };

  const edit = (p) => { setView(null); setForm({ _id: p._id, type: p.type, title: p.title || "", summary: p.summary || "", body: p.body || "", audience: p.audience || "all", requiresAcceptance: p.requiresAcceptance !== false }); };
  const newVersion = (p) => run(`dup-${p._id}`, async () => { const r = await duplicatePolicy(p._id); edit(r.data); });
  const showAccepts = async (p) => {
    try { setAccepts({ policy: p, ...(await getPolicyAcceptances(p._id)).data }); }
    catch (e) { alert(e.message); }
  };

  const pagedVersions = usePaged(ofType, { resetKey: type });
  const pagedAccepts = usePaged(accepts?.recent || [], { resetKey: accepts?.policy?._id });
  const pagedLog = usePaged(log);
  if (loading) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Policies & Rules</h1>
          <p className="text-sm text-slate-500">Write and publish the Privacy Policy, Terms & Conditions and Rules. Each publish creates a new version that users accept.</p>
        </div>
        {!form ? <Button icon="plus" onClick={() => { setView(null); setForm({ ...EMPTY, type, title: TYPES.find((t) => t.value === type).label }); }}>New draft</Button> : null}
      </div>

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error} <button className="ml-2 font-semibold underline" onClick={load}>Retry</button></div> : null}
      {msg ? <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{msg}<button className="font-semibold" onClick={() => setMsg("")}>Dismiss</button></div> : null}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {TYPES.map((t) => {
          const p = live(t.value);
          return <StatCard key={t.value} label={t.label} value={p ? `Version ${p.version}` : "Not published"} hint={p ? `Published ${when(p.publishedAt)}` : "Users are not asked to accept anything yet"} icon={t.icon} tone={p ? "green" : "amber"} compact />;
        })}
        <StatCard label="Acceptances of live versions" value={list.filter((p) => p.status === "published").reduce((n, p) => n + Number(p.acceptances || 0), 0).toLocaleString()} icon="check" tone="blue" compact />
      </div>

      {form ? (
        <Card>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-base font-extrabold">{form._id ? "Edit draft" : "New draft"}</h2>
            <Badge tone="amber" dot>Draft — not visible to users</Badge>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select label="Type" value={form.type} onChange={set("type")} disabled={!!form._id}>
                  {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </Select>
                <Select label="Applies to" value={form.audience} onChange={set("audience")}>
                  {Object.entries(AUDIENCE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </Select>
              </div>
              <Input label="Title" value={form.title} maxLength={120} onChange={set("title")} placeholder="e.g. Privacy Policy" />
              <Input label="Short summary of changes (optional)" value={form.summary} maxLength={300} onChange={set("summary")} placeholder="Shown to users above the text" />
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={form.requiresAcceptance} onChange={set("requiresAcceptance")} className="h-4 w-4 accent-[#00566C]" />
                Users must accept this policy (registration and on update)
              </label>
              <Textarea label="Text" rows={16} value={form.body} onChange={set("body")} placeholder={"# Heading\nA paragraph of text.\n\n- A bullet point"} />
              <p className="text-xs text-slate-500">Start a line with “# ” for a heading and “- ” for a bullet. Leave an empty line between paragraphs. {form.body.length.toLocaleString()} / 50,000 characters.</p>
              <div className="flex flex-wrap gap-2">
                <Button icon="save" onClick={save} disabled={!!busy}>{busy === "save" ? "Saving…" : "Save draft"}</Button>
                <Button variant="secondary" icon="x" onClick={() => setForm(null)}>Cancel</Button>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Preview — as users will see it</p>
              <h2 className="text-lg font-extrabold text-slate-900">{form.title || "Untitled"}</h2>
              {form.summary ? <p className="my-2 rounded-lg bg-sky-50 p-2 text-sm text-sky-800">{form.summary}</p> : null}
              <div className="mt-2 max-h-[520px] overflow-auto"><PolicyText body={form.body} /></div>
            </div>
          </div>
        </Card>
      ) : null}

      <Card>
        <div className="mb-3 flex flex-wrap gap-2">
          {TYPES.map((t) => (
            <Button key={t.value} size="sm" icon={t.icon} variant={type === t.value ? "primary" : "secondary"} onClick={() => setType(t.value)}>{t.label}</Button>
          ))}
        </div>
        {ofType.length === 0 ? <Empty icon="file">Nothing written yet. Use “New draft” to start.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Title</th><th className="py-2">Version</th><th className="py-2">Status</th><th className="py-2">Applies to</th><th className="py-2">Accepted by</th><th className="py-2">Date</th><th className="py-2 text-right">Actions</th></tr></thead>
              <tbody>
                {pagedVersions.rows.map((p) => (
                  <tr key={p._id} className="border-b border-slate-100 align-top">
                    <td className="py-2 font-semibold text-slate-800">{p.title}<div className="text-xs font-normal text-slate-400">{p.requiresAcceptance !== false ? "Acceptance required" : "For information"}</div></td>
                    <td className="py-2">{p.status === "draft" ? "—" : `v${p.version}`}</td>
                    <td className="py-2"><Badge tone={STATUS_TONE[p.status]} dot>{p.status}</Badge></td>
                    <td className="py-2">{AUDIENCE[p.audience] || "Everyone"}</td>
                    <td className="py-2">{p.status === "draft" ? "—" : <button className="font-semibold text-[#00566C] hover:underline" onClick={() => showAccepts(p)}>{Number(p.acceptances || 0).toLocaleString()} {Number(p.acceptances) === 1 ? "user" : "users"}</button>}</td>
                    <td className="py-2 text-xs text-slate-500">{p.status === "draft" ? `Edited ${when(p.updatedAt)}` : `Published ${when(p.publishedAt)}`}</td>
                    <td className="py-2">
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button size="sm" variant="secondary" icon="eye" onClick={() => { setForm(null); setView(p); }}>View</Button>
                        {p.status === "draft" ? (
                          <>
                            <Button size="sm" variant="secondary" icon="file" onClick={() => edit(p)} disabled={!!busy}>Edit</Button>
                            <Button size="sm" icon="send" onClick={() => publish(p)} disabled={!!busy}>{busy === `pub-${p._id}` ? "Publishing…" : "Publish"}</Button>
                            <Button size="sm" variant="danger" icon="trash" onClick={() => remove(p)} disabled={!!busy}>Delete</Button>
                          </>
                        ) : (
                          <Button size="sm" variant="secondary" icon="plus" onClick={() => newVersion(p)} disabled={!!busy}>New version</Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager paged={pagedVersions} label="versions" />
      </Card>

      {view ? (
        <Card>
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">{view.title}</h2>
              <p className="text-xs text-slate-500">{view.status === "draft" ? "Draft" : `Version ${view.version} · published ${when(view.publishedAt)}`} · {AUDIENCE[view.audience] || "Everyone"}</p>
            </div>
            <Button size="sm" variant="ghost" icon="x" onClick={() => setView(null)}>Close</Button>
          </div>
          {view.summary ? <p className="mb-3 rounded-lg bg-sky-50 p-2 text-sm text-sky-800">{view.summary}</p> : null}
          <PolicyText body={view.body} />
        </Card>
      ) : null}

      {accepts ? (
        <Card>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-base font-extrabold">Acceptances — {accepts.policy.title} v{accepts.policy.version} ({accepts.total})</h2>
            <Button size="sm" variant="ghost" icon="x" onClick={() => setAccepts(null)}>Close</Button>
          </div>
          {!accepts.recent?.length ? <Empty>No one has accepted this version yet.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">User ID</th><th className="py-2">Version</th><th className="py-2">Where</th><th className="py-2">Accepted</th></tr></thead>
                <tbody>
                  {pagedAccepts.rows.map((a) => (
                    <tr key={`${a.user}-${a.policy}`} className="border-b border-slate-100">
                      <td className="py-2 font-mono text-xs break-all">{a.user}</td>
                      <td className="py-2">v{a.version}</td>
                      <td className="py-2 capitalize">{a.channel}</td>
                      <td className="py-2 text-xs text-slate-500">{when(a.acceptedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager paged={pagedAccepts} label="acceptances" />
        </Card>
      ) : null}

      <Card>
        <h2 className="mb-3 text-base font-extrabold">Policy change log</h2>
        {!log.length ? <Empty icon="clock">No policy changes recorded yet.</Empty> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {pagedLog.rows.map((l) => (
              <li key={l._id || `${l.createdAt}-${l.action}`} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span><span className="font-semibold text-slate-800">{l.actorName || "Admin"}</span> <span className="text-slate-600">{l.summary || l.action}</span></span>
                <span className="text-xs text-slate-400">{when(l.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
        <Pager paged={pagedLog} label="changes" />
      </Card>
    </div>
  );
}
