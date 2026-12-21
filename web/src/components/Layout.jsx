import React, { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../AuthContext";
import Icon from "./Icon";

// Sidebar: one line icon per module, grouped by area of work.
const NAV = [
  { group: "Overview", items: [
    { to: "/dashboard", label: "Dashboard", icon: "dashboard" },
    { to: "/live-map", label: "Live Map & Monitoring", icon: "map" },
  ] },
  { group: "Operations", items: [
    { to: "/bookings", label: "Booking & Trip Management", icon: "route" },
    { to: "/passengers", label: "Passenger Management", icon: "users" },
    { to: "/drivers", label: "Driver Management", icon: "steering" },
    { to: "/vehicle-categories", label: "Vehicle Categories", icon: "car" },
  ] },
  { group: "Finance", items: [
    { to: "/pricing", label: "Pricing & Commission", icon: "tag" },
    { to: "/payments", label: "Payments & Financials", icon: "wallet" },
    { to: "/promotions", label: "Promotions & Marketing", icon: "ticket" },
    { to: "/billing", label: "Billing & Reports", icon: "receipt" },
  ] },
  { group: "Engagement", items: [
    { to: "/support", label: "Support & Complaints", icon: "headset" },
    { to: "/notifications", label: "Notifications", icon: "bell" },
  ] },
  { group: "System", items: [
    { to: "/reports", label: "Reports & Analytics", icon: "chart" },
    { to: "/policies", label: "Policies & Rules", icon: "file" },
    { to: "/settings", label: "Settings & Security", icon: "settings" },
  ] },
];

export default function Layout({ children }) {
  const [open, setOpen] = useState(false);
  const { signOut } = useAuth();
  const location = useLocation();

  return (
    <div className="flex min-h-screen bg-slate-100 text-slate-900">
      {open ? <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} /> : null}

      <aside className={`fixed inset-y-0 left-0 z-40 flex w-72 transform flex-col bg-[#001f4d] text-white transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white p-1">
            <img src="/direct_ride.png" alt="DIRECT RIDE" className="h-full w-full object-contain" />
          </div>
          <div>
            <p className="text-sm font-extrabold leading-tight text-[#16a34a]">DIRECT RIDE</p>
            <p className="text-[11px] text-white/60">Admin Console</p>
          </div>
          <button className="ml-auto rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><Icon name="x" size={20} /></button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {NAV.map((section) => (
            <div key={section.group} className="mb-4">
              <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-white/40">{section.group}</p>
              {section.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${isActive ? "bg-[#f5a800] text-[#001f4d]" : "text-white/75 hover:bg-white/10 hover:text-white"}`
                  }
                >
                  <Icon name={item.icon} size={20} />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 p-4">
          <button onClick={signOut} className="flex w-full items-center justify-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold text-white hover:bg-white/20">
            <Icon name="logout" size={18} />
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded-lg p-2 text-slate-700 hover:bg-slate-100"><Icon name="menu" size={22} /></button>
          <img src="/direct_ride.png" alt="" className="h-7 w-7 object-contain" />
          <span className="text-sm font-extrabold text-[#16a34a]">DIRECT RIDE Admin</span>
        </header>
        <main className="min-w-0 flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
