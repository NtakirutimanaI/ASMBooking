import React, { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../AuthContext";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: "📊", section: "A. Main Dashboard" },
  { to: "/live-map", label: "Live Map & Monitoring", icon: "🗺️", section: "B. Live Map" },
  { to: "/passengers", label: "Passenger Management", icon: "🧑‍🤝‍🧑", section: "C. Passengers" },
  { to: "/drivers", label: "Driver Management", icon: "🛠️", section: "D. Drivers" },
  { to: "/bookings", label: "Booking & Trip Management", icon: "🚗", section: "E. Bookings" },
  { to: "/pricing", label: "Pricing & Commission", icon: "💲", section: "F. Pricing" },
  { to: "/payments", label: "Payments & Financials", icon: "🏦", section: "G. Payments" },
  { to: "/promotions", label: "Promotions & Marketing", icon: "🎁", section: "H. Promotions" },
  { to: "/support", label: "Support & Complaints", icon: "🎧", section: "I. Support" },
  { to: "/notifications", label: "Notifications", icon: "🔔", section: "J. Notifications" },
  { to: "/settings", label: "Settings & Security", icon: "⚙️", section: "K. Settings" },
  { to: "/reports", label: "Reports & Analytics", icon: "📈", section: "L. Reports" },
];

export default function Layout({ children }) {
  const [open, setOpen] = useState(false);
  const { signOut } = useAuth();
  const location = useLocation();

  return (
    <div className="flex min-h-screen bg-slate-100 text-slate-900">
      {open ? <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} /> : null}

      <aside className={`fixed inset-y-0 left-0 z-40 w-72 transform bg-[#001f4d] text-white transition-transform duration-200 lg:static lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#f5a800] text-lg font-black text-[#001f4d]">A</div>
          <div>
            <p className="text-sm font-extrabold leading-tight">ASMBooking</p>
            <p className="text-[11px] text-white/60">Admin Console</p>
          </div>
          <button className="ml-auto lg:hidden" onClick={() => setOpen(false)}>✕</button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3">
          {NAV.map((item) => (
            <div key={item.to} className="mb-3">
              <p className="mb-1 px-3 text-[10px] font-bold uppercase tracking-wider text-white/40">{item.section}</p>
              <NavLink
                to={item.to}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${isActive ? "bg-[#f5a800] text-[#001f4d]" : "text-white/80 hover:bg-white/10"}`
                }
              >
                <span className="text-base">{item.icon}</span>
                {item.label}
              </NavLink>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 p-4">
          <button onClick={signOut} className="w-full rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold text-white hover:bg-white/20">
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded-lg p-2 text-slate-700 hover:bg-slate-100">☰</button>
          <span className="text-sm font-extrabold text-[#001f4d]">ASMBooking Admin</span>
        </header>
        <main className="min-w-0 flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
