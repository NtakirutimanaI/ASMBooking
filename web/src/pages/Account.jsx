// My account: the signed-in admin's profile and password (the mobile app's My account).
// Opened from the account band at the top of the sidebar.
import React, { useEffect, useState } from "react";
import { getProfile, updateProfile, uploadProfilePhoto } from "../api";
import { useAuth } from "../AuthContext";
import { Card, Button, Input, Loading } from "../components/ui";

const initials = (name) => String(name || "A").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export default function Account() {
  const { updateUser } = useAuth();
  const [me, setMe] = useState(null);
  const [form, setForm] = useState({ name: "", phone: "" });
  const [pw, setPw] = useState({ currentPassword: "", password: "", confirm: "" });
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState({ profile: "", password: "" });
  const [error, setError] = useState("");

  useEffect(() => {
    getProfile().then((r) => { setMe(r.data); setForm({ name: r.data?.name || "", phone: r.data?.phone || "" }); }).catch((e) => setError(e.message));
  }, []);

  const saveProfile = async () => {
    if (form.name.trim().length < 2) { setMsg((m) => ({ ...m, profile: "Enter your full name (2-50 characters)." })); return; }
    setBusy("profile"); setMsg((m) => ({ ...m, profile: "" }));
    try {
      const body = { name: form.name.trim() };
      if (form.phone.trim() && form.phone.trim() !== (me.phone || "")) body.phone = form.phone.trim();
      const r = await updateProfile(body);
      setMe((x) => ({ ...x, ...(r.data || body) }));
      updateUser({ name: r.data?.name || body.name });
      setMsg((m) => ({ ...m, profile: "Profile saved." }));
    } catch (e) { setMsg((m) => ({ ...m, profile: e.message })); }
    finally { setBusy(""); }
  };

  const savePassword = async () => {
    const p = pw.password;
    const problem = !pw.currentPassword ? "Enter your current password."
      : p.length < 8 || !/[A-Za-z]/.test(p) || !/\d/.test(p) ? "The new password needs at least 8 characters, with a letter and a number."
      : p !== pw.confirm ? "The two new passwords do not match." : "";
    if (problem) { setMsg((m) => ({ ...m, password: problem })); return; }
    setBusy("password"); setMsg((m) => ({ ...m, password: "" }));
    try {
      await updateProfile({ currentPassword: pw.currentPassword, password: p });
      setPw({ currentPassword: "", password: "", confirm: "" });
      setMsg((m) => ({ ...m, password: "Password changed." }));
    } catch (e) { setMsg((m) => ({ ...m, password: e.message })); }
    finally { setBusy(""); }
  };

  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { setMsg((m) => ({ ...m, profile: "The photo is too large (max 8 MB)." })); return; }
    setBusy("photo"); setMsg((m) => ({ ...m, profile: "" }));
    try {
      const r = await uploadProfilePhoto(file);
      setMe(r.data); updateUser({ profileImage: r.data.profileImage });
      setMsg((m) => ({ ...m, profile: "Photo saved. Passengers and drivers see it in DIRECT RIDE Support chats." }));
    } catch (err) { setMsg((m) => ({ ...m, profile: err.message })); }
    finally { setBusy(""); }
  };

  if (error) return <div className="rounded bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</div>;
  if (!me) return <Loading />;
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <div className="flex items-center gap-4 rounded bg-[#003D50] px-5 py-5 text-white">
        <label className="group relative h-16 w-16 shrink-0 cursor-pointer" title="Change profile photo">
          {me.profileImage
            ? <img src={me.profileImage} alt="Profile" className="h-16 w-16 rounded-full object-cover ring-2 ring-[#EBBD3D]" />
            : <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#EBBD3D] text-2xl font-black text-[#003D50]">{initials(me.name)}</span>}
          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded bg-white px-1.5 text-[10px] font-extrabold text-[#003D50] shadow">{busy === "photo" ? "…" : "EDIT"}</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onPhoto} disabled={busy === "photo"} />
        </label>
        <div className="min-w-0">
          <p className="truncate text-lg font-extrabold text-[#EBBD3D]">{me.name}</p>
          <p className="truncate text-sm text-[#C9DCE2]">{me.email}</p>
          <p className="mt-1 text-[10px] font-extrabold tracking-wider text-[#EBBD3D]">ADMINISTRATOR</p>
        </div>
      </div>

      <Card>
        <h2 className="mb-3 text-base font-extrabold">Profile</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input label="Full name" placeholder="e.g. Jean Mugisha" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label="Email" placeholder="name@example.com" value={me.email || ""} disabled />
          <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+250 7XX XXX XXX" />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button icon="save" onClick={saveProfile} disabled={busy === "profile"}>{busy === "profile" ? "Saving…" : "Save"}</Button>
          {msg.profile ? <span className="text-sm text-slate-600" role="status">{msg.profile}</span> : null}
        </div>
      </Card>

      <Card>
        <h2 className="mb-3 text-base font-extrabold">Security · Edit password</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input label="Current password" placeholder="Enter your current password" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
          <Input label="New password" placeholder="At least 8 characters" type="password" autoComplete="new-password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} />
          <Input label="Repeat new password" placeholder="Type the new password again" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
        </div>
        <p className="mt-1 text-xs text-slate-500">At least 8 characters, with a letter and a number.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button icon="shield" onClick={savePassword} disabled={busy === "password"}>{busy === "password" ? "Saving…" : "Change password"}</Button>
          {msg.password ? <span className="text-sm text-slate-600" role="status">{msg.password}</span> : null}
        </div>
      </Card>
    </div>
  );
}
