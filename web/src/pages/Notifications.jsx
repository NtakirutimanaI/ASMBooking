import React, { useState } from "react";
import { sendNotification } from "../api";
import { Card, Button, Input, Select, Textarea } from "../components/ui";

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

export default function Notifications() {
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold text-slate-900">Notifications Management</h1><p className="text-sm text-slate-500">Send push, SMS, email and system notifications</p></div>
      </div>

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
