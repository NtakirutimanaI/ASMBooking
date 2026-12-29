// Notifications: Inbox (what was sent to this admin; opened from the bell with the red count)
// and Send (to one account or everyone), as in the mobile app.
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { sendNotification, getMyNotifications, markMyNotificationsRead } from "../api";
import { Card, Button, Input, Select, Textarea, Empty, Loading, Pager, usePaged } from "../components/ui";
import Icon from "../components/Icon";
import { useChat } from "../chat/ChatContext";

const TYPES = [
  { value: "push", label: "Push notification" },
  { value: "sms", label: "SMS notification" },
  { value: "email", label: "Email notification" },
  { value: "booking", label: "Booking confirmation" },
  { value: "driver-approval", label: "Driver approval" },
  { value: "payment", label: "Payment notification" },
  { value: "promotional", label: "Promotional" },
  { value: "emergency", label: "Emergency" },
  { value: "maintenance", label: "System maintenance" },
];

function SendNotification() {
  const [form, setForm] = useState({ userId: "", title: "", message: "", type: "push" });
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!form.title || !form.message) { alert("Title and message are required."); return; }
    setSending(true);
    try {
      const res = await sendNotification({ ...form, userId: form.userId || undefined });
      alert(`Notification sent to ${res.data?.recipients ?? 0} recipient(s).`);
      setForm({ userId: "", title: "", message: "", type: "push" });
    } catch (e) { alert(e.message); }
    finally { setSending(false); }
  };

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="mb-3 text-base font-extrabold">Send notification</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input label="User ID (leave blank for all users)" value={form.userId} placeholder="Blank = all users" onChange={(e) => setForm({ ...form, userId: e.target.value })} />
          <Select label="Type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
          <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Notification title" />
          <Textarea label="Message" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Message body" rows={3} />
        </div>
        <Button icon="send" className="mt-3" onClick={send} disabled={sending}>{sending ? "Sending…" : "Send notification"}</Button>
      </Card>

      <Card>
        <h2 className="mb-2 text-base font-extrabold">Common notification templates</h2>
        <ul className="space-y-2 text-sm text-slate-600">
          <li>• Booking confirmation: "Your ride is confirmed. Please wait for the driver."</li>
          <li>• Driver approval: "Your driver application has been approved. You can now go online."</li>
          <li>• Payment: "Payment received. Thank you for riding with DIRECT RIDE."</li>
          <li>• Promotional: "Get 20% off your first ride with code WELCOME20."</li>
          <li>• Emergency: "Emergency maintenance in progress. Some rides may be delayed."</li>
        </ul>
      </Card>
    </div>
  );
}

export default function Notifications() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "send" ? "send" : "inbox";
  return (
    <div className="space-y-3">
      <div className="flex w-fit gap-1 rounded bg-white p-1 shadow-sm" role="tablist">
        {[["inbox", "Inbox"], ["send", "Send"]].map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setParams(k === "inbox" ? {} : { tab: k })}
            className={`rounded px-4 py-1.5 text-sm ${tab === k ? "bg-[#00566C] font-bold text-white" : "text-[#00566C] hover:bg-[#E0F0F4]"}`}>{label}</button>
        ))}
      </div>
      {tab === "inbox" ? <Inbox /> : <SendNotification />}
    </div>
  );
}

const when = (v) => (v ? new Date(v).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

function Inbox() {
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const navigate = useNavigate();
  const chat = useChat();
  const load = useCallback(async () => {
    try {
      const r = await getMyNotifications();
      setList(r.data || []); setError("");
      // Opening the inbox reads everything: the bell count goes back to zero.
      if ((r.data || []).some((n) => !n.read)) { await markMyNotificationsRead().catch(() => {}); window.dispatchEvent(new Event("dr:notifications-read")); }
    } catch (e) { setError(e.message); setList([]); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => (chat?.on ? chat.on("notification", load) : undefined), [chat, load]);
  const shown = (list || []).filter((n) => filter === "all" || !n.read);
  const paged = usePaged(shown, { resetKey: filter });
  if (!list) return <Loading />;
  const fresh = list.filter((n) => !n.read).length;
  return (
    <Card>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="text-base font-extrabold">Inbox</h2>
        <span className="text-sm text-slate-500">{fresh ? `${fresh} new` : "Ride updates and alerts"}</span>
        <div className="ml-auto flex gap-1">
          {[["all", `All (${list.length})`], ["new", `New (${fresh})`]].map(([k, label]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} className={`rounded px-3 py-1 text-xs font-bold ${filter === k ? "bg-[#00566C] text-white" : "border border-[#00566C] text-[#00566C]"}`}>{label}</button>
          ))}
          <Button icon="refresh" variant="ghost" size="sm" onClick={load}>Refresh</Button>
        </div>
      </div>
      {error ? <p className="mb-2 text-sm text-red-700">{error}</p> : null}
      {shown.length ? (
        <ul className="divide-y divide-slate-100">
          {paged.rows.map((n) => (
            <li key={String(n._id)}>
              {/* One compact row: title and time on one line, the message on one line (full text on hover). */}
              <button type="button" disabled={!n.ride} onClick={() => navigate("/bookings")} title={n.message || ""} className={`flex w-full items-center gap-2.5 px-1 py-1.5 text-left ${n.ride ? "hover:bg-[#F5F6F7]" : "cursor-default"}`}>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#E0F0F4] text-[#00566C]"><Icon name="bell" size={14} /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className={`min-w-0 flex-1 truncate text-sm ${n.read ? "font-semibold text-slate-700" : "font-extrabold text-slate-900"}`}>{n.title || "Notification"}</span>
                    <span className="shrink-0 text-xs text-slate-500">{when(n.createdAt)}</span>
                  </span>
                  {n.message ? <span className="block truncate text-sm text-slate-600">{n.message}</span> : null}
                </span>
                {!n.read ? <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#DC2626]" aria-label="New" /> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : <Empty>{filter === "new" ? "No new notifications." : "No notifications yet."}</Empty>}
      <Pager paged={paged} label="notifications" />
    </Card>
  );
}
