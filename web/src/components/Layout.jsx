import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

// Sidebar and top-bar items are buttons, not links, so the browser does not show the page
// address in the bottom corner on hover. className may be a function of { isActive }, as with NavLink.
function NavLink({ to, className, children, onClick, ...rest }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isActive = pathname === to || pathname.startsWith(`${to}/`);
  const cls = typeof className === "function" ? className({ isActive }) : className;
  return (
    <button type="button" {...rest} aria-current={isActive ? "page" : undefined}
      className={`text-left ${cls || ""}`}
      onClick={(e) => { onClick?.(e); navigate(to); }}>
      {children}
    </button>
  );
}
import { useAuth } from "../AuthContext";
import Icon from "./Icon";
import { PageIcon } from "./PageWelcome";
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
    { to: "/promotions", label: "Promotions", icon: "ticket" },
    { to: "/billing", label: "Bills & statements", icon: "receipt" },
  ] },
  { group: "Engagement", items: [
    { to: "/messages", label: "Messages", icon: "chat" },
  ] },
  { group: "System", items: [
    { to: "/reports", label: "Reports", icon: "chart" },
    { to: "/policies", label: "Policies & rules", icon: "file" },
    { to: "/settings", label: "Settings", icon: "settings" },
  ] },
];
// Pages opened from the top bar or the account band, not from the menu.
const EXTRA = [{ to: "/notifications", label: "Notifications", group: "Engagement", icon: "bell" }, { to: "/account", label: "My account", group: "Account", icon: "user" }];
const ALL = [...NAV.flatMap((s) => s.items.map((i) => ({ ...i, group: s.group }))), ...EXTRA];

export default function Layout({ children }) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState(savedTheme);
  const toggleTheme = () => { const next = theme === "dark" ? "light" : "dark"; applyTheme(next); setTheme(next); };
  const { user, signOut } = useAuth();
  const location = useLocation();
  // A new page rises in (animations on). Replayed only when the page itself changes, not when
  // a tab, a section or a conversation inside it does (nothing is reloaded).
  const mainRef = useRef(null);
  const pageKey = location.pathname.split("/")[1] || "";
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    el.classList.remove("dr-page-in");
    void el.offsetWidth; // restart the animation
    el.classList.add("dr-page-in");
  }, [pageKey]);

  // Charts and figure groups (.dr-reveal) animate when they scroll into view, and again each time
  // they come back after leaving the screen (index.css). New ones are picked up as pages change.
  useEffect(() => {
    const root = mainRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        // In view: a fifth of it shows, or (for tall groups) a good part of the screen is filled by it.
        if (e.isIntersecting && (e.intersectionRatio >= 0.2 || e.intersectionRect.height >= window.innerHeight * 0.3)) e.target.classList.add("dr-inview");
        else if (!e.isIntersecting) e.target.classList.remove("dr-inview");
      });
    }, { threshold: [0, 0.05, 0.1, 0.2, 0.4] });
    const watched = new WeakSet();
    const scan = () => root.querySelectorAll(".dr-reveal").forEach((el) => { if (!watched.has(el)) { watched.add(el); io.observe(el); } });
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(root, { childList: true, subtree: true });
    return () => { mo.disconnect(); io.disconnect(); };
  }, []);
  const chat = useChat();
  const page = ALL.find((i) => location.pathname.startsWith(i.to)) || ALL[0];
  const unreadNotes = useUnreadNotifications(chat);

  return (
    <div className="flex h-screen overflow-hidden bg-[#F5F6F7] text-slate-900">
      {open ? <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} /> : null}

      <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 transform flex-col bg-white shadow-lg transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 lg:shadow-none lg:border-r lg:border-[#ECEEEF] ${open ? "translate-x-0" : "-translate-x-full"}`}>
        {/* Account band with the logo at the top (opens My account), as in the app menu */}
        <button className="absolute right-2 top-2 z-10 rounded p-1 text-white/70 hover:bg-white/10 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><Icon name="x" size={18} /></button>
        <NavLink to="/account" onClick={() => setOpen(false)} title="My account" className="flex w-full items-center gap-3 bg-[#003D50] px-4 py-4 text-white hover:bg-[#00475D]">
          {user?.profileImage
            ? <img src={user.profileImage} alt="" className="h-12 w-12 shrink-0 rounded-full border-2 border-[#EBBD3D] bg-white object-cover" />
            : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[#EBBD3D] bg-white p-1.5"><img src="/direct_ride.png" alt="DIRECT RIDE" className="h-full w-full object-contain" /></span>}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{user?.name || "Admin"}</p>
            {user?.email ? <p className="truncate text-[11px] text-[#C9DCE2]">{user.email}</p> : null}
            <p className="mt-0.5 text-[10px] font-extrabold tracking-wider text-[#EBBD3D]">ADMINISTRATOR</p>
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
                    `flex w-full items-center gap-3 border-l-4 px-4 py-2 text-sm transition-colors ${isActive ? "border-[#EBBD3D] bg-[#E0F0F4] font-bold text-[#00566C]" : "border-transparent font-medium text-slate-700 hover:bg-[#F5F6F7]"}`
                  }
                >
                  <Icon name={item.icon} size={18} />
                  <span className="truncate">{item.label}</span>
                  {item.to === "/messages" && chat?.unread ? <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-[#EBBD3D] px-1.5 text-[11px] font-black text-[#003D50]">{chat.unread > 99 ? "99+" : chat.unread}</span> : null}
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

      <div className="flex h-screen min-w-0 flex-1 flex-col">
        {/* Page header, as in the app: menu, title, messages and notifications */}
        <header className="z-20 flex h-14 shrink-0 items-center gap-2 bg-white px-3 shadow-[0_2px_5px_rgba(0,0,0,0.08)] lg:px-6">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded p-2 text-slate-700 hover:bg-slate-100 lg:hidden"><Icon name="menu" size={22} /></button>
          <PageIcon key={page.to} icon={page.icon || "dashboard"} small />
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
              {chat?.unread ? <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#EBBD3D] px-1 text-[10px] font-black text-[#003D50]">{chat.unread > 99 ? "99+" : chat.unread}</span> : null}
            </NavLink>
            <NavLink to="/notifications" aria-label={unreadNotes ? `Notifications, ${unreadNotes} new` : "Notifications"} className="relative rounded-full p-2 text-[#00566C] hover:bg-[#E0F0F4]">
              <Icon name="bell" size={20} />
              {unreadNotes ? <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full border border-white bg-[#DC2626] px-1 text-[10px] font-black text-white">{unreadNotes > 99 ? "99+" : unreadNotes}</span> : null}
            </NavLink>
          </div>
        </header>
        <main ref={mainRef} className="dr-main min-h-0 min-w-0 flex-1 overflow-y-auto p-2 lg:p-3">{children}</main>
      </div>
    </div>
  );
}
