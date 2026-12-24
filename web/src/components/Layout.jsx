import React, { useCallback, useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../AuthContext";
import Icon from "./Icon";
import { useChat } from "../chat/ChatContext";
import { applyTheme, savedTheme } from "../theme";
import { getMyNotifications } from "../api";

// Unread notifications for the bell: on load, every minute, on a live "notification"
// event, and back to zero when the inbox is opened.
function useUnreadNotifications(chat) {
  const [count, setCount] = useState(0);
  const load = useCallback(() => { getMyNotifications().then((r) => setCount((r.data || []).filter((n) => !n.read).length)).catch(() => {}); }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    const read = () => setCount(0);
    window.addEventListener("dr:notifications-read", read);
    return () => { clearInterval(t); window.removeEventListener("dr:notifications-read", read); };
  }, [load]);
  useEffect(() => (chat?.on ? chat.on("notification", load) : undefined), [chat, load]);
  return count;
}
const initials = (name) => String(name || "A").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

// Same look as the DIRECT RIDE app menu: dark brand band with the signed-in account,
// then one line per module, grouped by area of work.
const NAV = [
  { group: "Overview", items: [
    { to: "/dashboard", label: "Home", icon: "dashboard" },
    { to: "/live-map", label: "Live map", icon: "map" },
  ] },
  { group: "Operations", items: [
    { to: "/bookings", label: "Trips", icon: "route" },
    { to: "/users", label: "Users", icon: "users" },
    { to: "/vehicle-categories", label: "Vehicle categories", icon: "car" },
  ] },
  { group: "Finance", items: [
    { to: "/pricing", label: "Pricing & commission", icon: "tag" },
    { to: "/payments", label: "Payments", icon: "wallet" },
    { to: "/promotions", label: "Promotions", icon: "ticket" },
    { to: "/billing", label: "Bills & statements", icon: "receipt" },
  ] },
  { group: "Engagement", items: [
    { to: "/messages", label: "Messages", icon: "chat" },
    { to: "/support", label: "Support", icon: "headset" },
  ] },
  { group: "System", items: [
    { to: "/reports", label: "Reports", icon: "chart" },
    { to: "/policies", label: "Policies & rules", icon: "file" },
    { to: "/settings", label: "Settings", icon: "settings" },
  ] },
];
// Pages opened from the top bar or the account band, not from the menu.
const EXTRA = [{ to: "/notifications", label: "Notifications", group: "Engagement" }, { to: "/account", label: "My account", group: "Account" }];
const ALL = [...NAV.flatMap((s) => s.items.map((i) => ({ ...i, group: s.group }))), ...EXTRA];

export default function Layout({ children }) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState(savedTheme);
  const toggleTheme = () => { const next = theme === "dark" ? "light" : "dark"; applyTheme(next); setTheme(next); };
  const { user, signOut } = useAuth();
  const location = useLocation();
  const chat = useChat();
  const page = ALL.find((i) => location.pathname.startsWith(i.to)) || ALL[0];
  const unreadNotes = useUnreadNotifications(chat);

  return (
    <div className="flex min-h-screen bg-[#F5F6F7] text-slate-900">
      {open ? <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} /> : null}

      <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 transform flex-col bg-white shadow-lg transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 lg:shadow-none lg:border-r lg:border-[#ECEEEF] ${open ? "translate-x-0" : "-translate-x-full"}`}>
        {/* Logo on top, then the account band (opens My account), as in the app menu */}
        <div className="flex items-center gap-2.5 border-b border-[#ECEEEF] px-4 py-3">
          <img src="/direct_ride.png" alt="" className="h-9 w-9 shrink-0 rounded-lg object-contain" />
          <span className="text-base font-black tracking-wide text-[#00566C]">DIRECT RIDE</span>
          <button className="ml-auto rounded p-1 text-slate-500 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><Icon name="x" size={18} /></button>
        </div>
        <NavLink to="/account" onClick={() => setOpen(false)} title="My account" className="flex items-center gap-3 bg-[#003D50] px-4 py-4 text-white hover:bg-[#00475D]">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F5A800] text-base font-black text-[#003D50]">{initials(user?.name)}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{user?.name || "Admin"}</p>
            {user?.email ? <p className="truncate text-[11px] text-[#C9DCE2]">{user.email}</p> : null}
            <p className="mt-0.5 text-[10px] font-extrabold tracking-wider text-[#F5A800]">ADMINISTRATOR</p>
          </div>
          <Icon name="chevronRight" size={16} className="text-white/60" />
        </NavLink>

        <nav className="flex-1 overflow-y-auto py-2">
          {NAV.map((section) => (
            <div key={section.group} className="mb-1">
              <p className="px-5 pb-1 pt-3 text-[10px] font-extrabold uppercase tracking-wider text-[#7A868C]">{section.group}</p>
              {section.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 border-l-4 px-4 py-2 text-sm transition-colors ${isActive ? "border-[#F5A800] bg-[#E0F0F4] font-bold text-[#00566C]" : "border-transparent font-medium text-slate-700 hover:bg-[#F5F6F7]"}`
                  }
                >
                  <Icon name={item.icon} size={18} />
                  <span className="truncate">{item.label}</span>
                  {item.to === "/messages" && chat?.unread ? <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-[#F5A800] px-1.5 text-[11px] font-black text-[#003D50]">{chat.unread > 99 ? "99+" : chat.unread}</span> : null}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <button onClick={signOut} className="flex items-center gap-3 border-t border-[#ECEEEF] px-5 py-3 text-sm font-bold text-[#B91C1C] hover:bg-red-50">
          <Icon name="logout" size={18} />
          Sign out
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Page header, as in the app: menu, title, messages and notifications */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 bg-white px-3 shadow-[0_2px_5px_rgba(0,0,0,0.08)] lg:px-6">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded p-2 text-slate-700 hover:bg-slate-100 lg:hidden"><Icon name="menu" size={22} /></button>
          <div className="min-w-0">
            <p className="hidden text-[10px] font-extrabold uppercase tracking-wider text-[#7A868C] sm:block">{page.group}</p>
            <h1 className="truncate text-lg font-semibold leading-tight text-slate-900">{page.label}</h1>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <button type="button" onClick={toggleTheme} aria-label={theme === "dark" ? "Light mode" : "Dark mode"} title={theme === "dark" ? "Light mode" : "Dark mode"} className="rounded-full p-2 text-[#00566C] hover:bg-[#E0F0F4]">
              <Icon name={theme === "dark" ? "sun" : "moon"} size={20} />
            </button>
            <NavLink to="/messages" aria-label="Messages" className="relative rounded-full p-2 text-[#00566C] hover:bg-[#E0F0F4]">
              <Icon name="chat" size={20} />
              {chat?.unread ? <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F5A800] px-1 text-[10px] font-black text-[#003D50]">{chat.unread > 99 ? "99+" : chat.unread}</span> : null}
            </NavLink>
            <NavLink to="/notifications" aria-label={unreadNotes ? `Notifications, ${unreadNotes} new` : "Notifications"} className="relative rounded-full p-2 text-[#00566C] hover:bg-[#E0F0F4]">
              <Icon name="bell" size={20} />
              {unreadNotes ? <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full border border-white bg-[#DC2626] px-1 text-[10px] font-black text-white">{unreadNotes > 99 ? "99+" : unreadNotes}</span> : null}
            </NavLink>
          </div>
        </header>
        <main className="dr-main min-w-0 flex-1 p-3 lg:p-5">{children}</main>
      </div>
    </div>
  );
}
