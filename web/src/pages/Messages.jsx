// Messages: ride chats (passenger + driver) and support conversations with passengers and drivers.
// /messages, /messages/:id, /messages?ride=<rideId>, /messages?user=<userId>
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { chatApi, getUsers } from "../api";
import { useChat } from "../chat/ChatContext";
import { Avatar, EMOJIS, Ticks, TypingDots, dayLabel, laterStatus, lastSeenText, listTime, timeOf } from "../chat/ChatParts";
import { Badge, Button, Empty, Modal, Pager, usePaged } from "../components/ui";
import Icon from "../components/Icon";
import Complaints from "./Support";
import PageWelcome from "../components/PageWelcome";

const MAX_TEXT = 2000;
const TYPING_SAFETY_MS = 8000;

function mergeMessages(prev, incoming) {
  const byId = new Map(prev.map((m) => [m._id, m]));
  incoming.forEach((m) => {
    const old = byId.get(m._id);
    byId.set(m._id, old ? { ...old, ...m, status: laterStatus(old.status, m.status) } : m);
  });
  return [...byId.values()].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
}

const MESSAGE_TABS = [["chats", "Chats", "chat", "/messages?tab=chats"], ["complaints", "Complaints", "headset", "/messages?tab=complaints"]];

export default function Messages() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [opening, setOpening] = useState("");

  // ?ride= / ?user=: open (or create) that conversation, then show it.
  useEffect(() => {
    const ride = params.get("ride");
    const user = params.get("user");
    if (!ride && !user) return;
    setOpening("");
    (ride ? chatApi.openRide(ride) : chatApi.openSupport(user))
      .then((r) => navigate(`/messages/${r.data._id}`, { replace: true }))
      .catch((e) => setOpening(e.message || "Could not open this conversation"));
  }, [params, navigate]);

  // Two tabs: chats, and complaints (lost items, accidents, disputes).
  const complaints = params.get("tab") === "complaints";
  // Opened from the sidebar (no tab, no conversation): none selected, the animated page icon instead.
  const welcome = !id && !params.get("tab") && !params.get("ride") && !params.get("user");
  const tabs = (
    <div className="flex items-center gap-1" role="tablist">
      {MESSAGE_TABS.map(([k, label, icon, to]) => {
        const on = !welcome && (k === "complaints") === complaints;
        return (
          <button key={k} type="button" role="tab" aria-selected={on} onClick={() => navigate(to)} data-testid={`messages-tab-${k}`}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-bold ${on ? "bg-[#00566C] text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>
            <Icon name={icon} size={15} />{label}
          </button>
        );
      })}
    </div>
  );
  if (complaints) return <div className="space-y-3">{tabs}<Complaints /></div>;
  if (welcome) return <div className="space-y-3">{tabs}<PageWelcome icon="chat" title="Messages" text="Chat with passengers and drivers, or handle complaints such as lost items, accidents and disputes." /></div>;

  return (
    <div className="space-y-2">
    {tabs}
    <div className="flex h-[calc(100vh-7.75rem)] min-h-[420px] overflow-hidden rounded-xl border border-slate-200 bg-white lg:h-[calc(100vh-8.75rem)]">
      <div className={`${id ? "hidden md:flex" : "flex"} w-full flex-col border-r border-slate-200 md:w-80 xl:w-96`}>
        <Inbox activeId={id} />
      </div>
      <div className={`${id ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}>
        {opening ? <div className="m-auto max-w-sm p-6 text-center text-sm text-red-600">{opening}</div>
          : id ? <Room key={id} conversationId={id} onBack={() => navigate("/messages?tab=chats")} />
            : (
              <div className="dr-chat-wall m-auto flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
                <img src="/direct_ride.png" alt="" className="h-16 w-16 object-contain opacity-80" />
                <p className="text-lg font-extrabold text-slate-800">DIRECT RIDE Messages</p>
                <p className="max-w-sm text-sm text-slate-500">Choose a conversation, start one with <b>New message</b>, or open a ride chat from Booking &amp; Trip Management.</p>
              </div>
            )}
      </div>
    </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
function Inbox({ activeId }) {
  const chat = useChat();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [typing, setTyping] = useState({});
  const [picker, setPicker] = useState(false);
  const reloadTimer = useRef(null);
  const typingTimers = useRef({});

  const load = useCallback(async () => {
    try { setItems((await chatApi.conversations()).data || []); setError(""); }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);
  const reloadSoon = useCallback(() => { clearTimeout(reloadTimer.current); reloadTimer.current = setTimeout(load, 250); }, [load]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const drop = (cid) => setTyping((t) => { if (!t[cid]) return t; const n = { ...t }; delete n[cid]; return n; });
    const offs = [
      chat.on("message", (p) => { reloadSoon(); if (!p.message?.mine) { clearTimeout(typingTimers.current[p.conversationId]); drop(p.conversationId); } }),
      chat.on("sent", reloadSoon),
      chat.on("status", (p) => setItems((l) => l.map((c) => (c.lastMessage?._id === p.messageId ? { ...c, lastMessage: { ...c.lastMessage, status: laterStatus(c.lastMessage.status, p.status) } } : c)))),
      chat.on("typing", (p) => {
        clearTimeout(typingTimers.current[p.conversationId]);
        if (!p.typing) { drop(p.conversationId); return; }
        setTyping((t) => ({ ...t, [p.conversationId]: p.name }));
        typingTimers.current[p.conversationId] = setTimeout(() => drop(p.conversationId), TYPING_SAFETY_MS);
      }),
      chat.on("presence", (p) => setItems((l) => l.map((c) => ({
        ...c,
        counterpart: String(c.counterpart?._id) === String(p.userId) ? { ...c.counterpart, online: !!p.online, lastSeen: p.lastSeen || null } : c.counterpart,
        members: (c.members || []).map((m) => (String(m._id) === String(p.userId) ? { ...m, online: !!p.online, lastSeen: p.lastSeen || null } : m)),
      })))),
      chat.on("connect", reloadSoon),
      chat.on("resume", reloadSoon),
    ];
    return () => { offs.forEach((o) => o()); clearTimeout(reloadTimer.current); Object.values(typingTimers.current).forEach(clearTimeout); };
  }, [chat, reloadSoon]);

  // A conversation opened from a booking or a profile is listed even before anyone wrote in it.
  useEffect(() => {
    if (!activeId || loading || items.some((c) => c._id === activeId)) return;
    chatApi.get(activeId).then((r) => setItems((l) => (l.some((c) => c._id === activeId) ? l : [{ ...r.data, unread: 0 }, ...l]))).catch(() => {});
  }, [activeId, loading, items]);

  // The open conversation was read: its unread count goes to zero right away.
  useEffect(() => { if (activeId) setItems((l) => l.map((c) => (c._id === activeId ? { ...c, unread: 0 } : c))); }, [activeId, items.length]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((c) => (filter === "unread" ? c.unread > 0 : filter === "ride" ? c.type === "ride" : filter === "support" ? c.type === "support" : true))
      .filter((c) => !q || [c.title, c.counterpart?.name, c.ride?.ref, ...(c.members || []).map((m) => m.name)].some((v) => String(v || "").toLowerCase().includes(q)))
      .sort((a, b) => new Date(b.lastMessageAt || 0) - new Date(a.lastMessageAt || 0));
  }, [items, search, filter]);
  const paged = usePaged(shown, { resetKey: `${search}|${filter}` });
  const unreadChats = items.filter((c) => c.unread > 0).length;

  return (
    <>
      <div className="space-y-2 border-b border-slate-200 p-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-extrabold text-slate-900">Messages</h1>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => chat.setAlerts(!chat.alerts)}
              title={chat.alerts ? (chat.permission === "denied" ? "Alerts on (browser notifications are blocked for this site)" : "Turn off message alerts") : "Turn on message alerts"}
              className={`rounded-lg p-2 ${chat.alerts ? "text-[#00566c] hover:bg-slate-100" : "text-slate-400 hover:bg-slate-100"}`}
            >
              <Icon name="bell" size={18} />
            </button>
            <Button size="sm" icon="plus" onClick={() => setPicker(true)}>New message</Button>
          </div>
        </div>
        <label className="flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5">
          <Icon name="search" size={16} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or booking" className="w-full bg-transparent text-sm outline-none" aria-label="Search conversations" />
          {search ? <button type="button" onClick={() => setSearch("")} aria-label="Clear search" className="text-slate-400"><Icon name="x" size={14} /></button> : null}
        </label>
        <div className="flex flex-wrap gap-1.5">
          {[["all", "All"], ["unread", `Unread${unreadChats ? ` (${unreadChats})` : ""}`], ["ride", "Rides"], ["support", "Support"]].map(([k, label]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} className={`rounded px-3 py-1 text-xs font-bold ${filter === k ? "bg-[#00566C] text-white" : "border border-[#00566C] text-[#00566C] hover:bg-[#E0F0F4]"}`}>{label}</button>
          ))}
        </div>
        {!chat.connected ? <p className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800">Connecting… live updates resume when the connection is back.</p> : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error ? <p className="p-3 text-xs text-red-600">{error}</p> : null}
        {loading ? <p className="p-6 text-center text-sm text-slate-400">Loading…</p> : null}
        {!loading && !shown.length ? <div className="p-4"><Empty icon="inbox">{filter === "unread" ? "No unread messages." : search ? "No conversation matches your search." : "No conversations yet."}</Empty></div> : null}
        {paged.rows.map((c) => {
          const unread = c.unread > 0;
          const lm = c.lastMessage;
          const t = typing[c._id];
          return (
            <button
              key={c._id}
              type="button"
              onClick={() => navigate(`/messages/${c._id}`)}
              className={`flex w-full items-center gap-3 border-b border-slate-100 px-3 py-2.5 text-left transition-colors ${c.type === "support" ? "border-l-4 border-l-red-600 " : ""}${activeId === c._id ? "bg-[#E0F0F4]" : unread ? "bg-[#F5F6F7] hover:bg-[#E0F0F4]/60" : "hover:bg-slate-50"}`}
            >
              {c.type === "ride" && c.members?.length > 1 ? (
                <div className="relative h-11 w-11 shrink-0">
                  <div className="absolute left-0 top-0"><Avatar person={c.members[0]} size={30} /></div>
                  <div className="absolute bottom-0 right-0 rounded-full ring-2 ring-white"><Avatar person={c.members[1]} size={30} /></div>
                </div>
              ) : <Avatar person={c.counterpart} size={44} status />}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className={`min-w-0 flex-1 truncate text-sm ${unread ? "font-extrabold text-slate-900" : "font-semibold text-slate-800"}`}>{c.title}</p>
                  <span className={`shrink-0 text-[11px] ${unread ? "font-bold text-[#00566C]" : "text-slate-400"}`}>{listTime(c.lastMessageAt)}</span>
                </div>
                {c.type === "ride" ? (
                  <p className="truncate text-[11px] font-semibold text-[#00566c]">{`Ride chat${c.ride?.ref ? ` · ${c.ride.ref}` : ""}`}</p>
                ) : (
                  <p className="truncate text-[11px] font-semibold text-red-600"><span className="mr-1 rounded bg-red-600 px-1.5 py-px text-[10px] font-black text-white">SUPPORT</span>{c.counterpart?.roleLabel || ""}</p>
                )}
                <div className="flex items-center gap-2">
                  {t ? (
                    <p className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-xs font-bold text-[#00566C]"><TypingDots small /> {t} is typing…</p>
                  ) : (
                    <p className={`flex min-w-0 flex-1 items-center gap-1 truncate text-xs ${unread ? "font-semibold text-slate-800" : "text-slate-500"}`}>
                      {lm?.mine ? <span className="shrink-0"><Ticks status={lm.status || "sent"} size={14} /></span> : null}
                      {lm?.kind === "image" ? <Icon name="image" size={13} /> : null}
                      <span className="truncate">{lm?.text || ""}</span>
                    </p>
                  )}
                  {unread ? <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#EBBD3D] px-1.5 text-[11px] font-black text-[#003D50]">{c.unread > 99 ? "99+" : c.unread}</span> : null}
                </div>
              </div>
            </button>
          );
        })}
        <div className="p-2"><Pager paged={paged} label="conversations" /></div>
      </div>
      {picker ? <UserPicker onClose={() => setPicker(false)} onPick={(u) => { setPicker(false); navigate(`/messages?user=${encodeURIComponent(u._id)}`); }} /> : null}
    </>
  );
}

function UserPicker({ onClose, onPick }) {
  const [users, setUsers] = useState(null);
  const [q, setQ] = useState("");
  useEffect(() => { getUsers().then((r) => setUsers((r.data || []).filter((u) => u.role === "passenger" || u.role === "driver"))).catch(() => setUsers([])); }, []);
  const list = (users || []).filter((u) => !q.trim() || [u.name, u.email, u.phone].some((v) => String(v || "").toLowerCase().includes(q.trim().toLowerCase())));
  const paged = usePaged(list, { resetKey: q });
  return (
    <Modal title="New message" subtitle="Message a passenger or driver as DIRECT RIDE Support" onClose={onClose}>
      <label className="mb-3 flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
        <Icon name="search" size={16} />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, email or phone" className="w-full text-sm outline-none" />
      </label>
      {users === null ? <p className="text-sm text-slate-400">Loading…</p> : null}
      <div className="divide-y divide-slate-100">
        {paged.rows.map((u) => (
          <button key={u._id} type="button" onClick={() => onPick(u)} className="flex w-full items-center gap-3 px-1 py-2 text-left hover:bg-slate-50">
            <Avatar person={{ _id: u._id, name: u.name, avatar: u.profileImage }} size={36} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{u.name || "User"}</p>
              <p className="truncate text-xs text-slate-500">{u.email || u.phone || ""}</p>
            </div>
            <Badge tone={u.role === "driver" ? "amber" : "blue"}>{u.role}</Badge>
          </button>
        ))}
        {users && !list.length ? <Empty>No passenger or driver found.</Empty> : null}
      </div>
      <Pager paged={paged} label="people" />
    </Modal>
  );
}

// ---------------------------------------------------------------------------------------------
function Room({ conversationId, onBack }) {
  const chat = useChat();
  const [conv, setConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [outbox, setOutbox] = useState([]);
  const [typers, setTypers] = useState({});
  const [text, setText] = useState("");
  const [emoji, setEmoji] = useState(false);
  const [info, setInfo] = useState(false);
  const [viewer, setViewer] = useState(null);
  const [failed, setFailed] = useState(null);
  const scroller = useRef(null);
  const stick = useRef(true); // keep the view at the newest message
  const typingTimers = useRef({});
  const myTyping = useRef({ on: false, last: 0, timer: null });
  const readSentFor = useRef(null);
  const fileInput = useRef(null);
  const inputRef = useRef(null);

  const loadConv = useCallback(async () => {
    try { setConv((await chatApi.get(conversationId)).data); setError(""); }
    catch (e) { setError(e.message || "Could not open this conversation"); setLoading(false); }
  }, [conversationId]);
  const loadLatest = useCallback(async () => {
    try {
      const r = await chatApi.messages(conversationId);
      setMessages((p) => mergeMessages(p, r.data || []));
      setHasMore(!!r.hasMore);
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, [conversationId]);
  const loadEarlier = async () => {
    if (!hasMore || loadingMore || !messages.length) return;
    setLoadingMore(true);
    const el = scroller.current;
    const before = el ? el.scrollHeight - el.scrollTop : 0;
    try {
      const r = await chatApi.messages(conversationId, messages[0].createdAt);
      stick.current = false;
      setMessages((p) => mergeMessages(p, r.data || []));
      setHasMore(!!r.hasMore);
      requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - before; });
    } finally { setLoadingMore(false); }
  };

  const clearTyper = useCallback((uid) => {
    clearTimeout(typingTimers.current[uid]);
    delete typingTimers.current[uid];
    setTypers((t) => { if (!(uid in t)) return t; const n = { ...t }; delete n[uid]; return n; });
  }, []);
  const updatePerson = useCallback((uid, patch) => setConv((c) => {
    if (!c) return c;
    const fix = (p) => (p && String(p._id) === String(uid) ? { ...p, ...patch } : p);
    return { ...c, counterpart: fix(c.counterpart), members: (c.members || []).map(fix) };
  }), []);

  useEffect(() => {
    loadConv();
    loadLatest();
    chat.join(conversationId);
    chat.setActive(conversationId);
    setOutbox(chat.pendingFor(conversationId));
    const offs = [
      chat.on("connect", () => { chat.join(conversationId); loadLatest(); loadConv(); }),
      chat.on("resume", () => { readSentFor.current = null; loadLatest(); }),
      chat.on("message", (p) => {
        if (p.conversationId !== conversationId) return;
        setMessages((prev) => mergeMessages(prev, [p.message]));
        if (!p.message.mine) clearTyper(String(p.message.sender?._id));
      }),
      chat.on("sent", (p) => {
        if (p.conversationId !== conversationId) return;
        if (p.message) setMessages((prev) => mergeMessages(prev, [p.message]));
        setOutbox(chat.pendingFor(conversationId));
      }),
      chat.on("outbox", (cid) => { if (cid === conversationId) setOutbox(chat.pendingFor(conversationId)); }),
      chat.on("status", (p) => {
        if (p.conversationId !== conversationId) return;
        setMessages((prev) => prev.map((m) => (m._id === p.messageId ? { ...m, status: laterStatus(m.status, p.status) } : m)));
      }),
      chat.on("typing", (p) => {
        if (p.conversationId !== conversationId) return;
        const uid = String(p.userId);
        if (!p.typing) { clearTyper(uid); return; }
        setTypers((t) => ({ ...t, [uid]: p.name || "Someone" }));
        clearTimeout(typingTimers.current[uid]);
        typingTimers.current[uid] = setTimeout(() => clearTyper(uid), TYPING_SAFETY_MS);
      }),
      chat.on("presence", (p) => updatePerson(p.userId, { online: !!p.online, lastSeen: p.online ? null : p.lastSeen })),
      chat.on("disconnect", () => Object.keys(typingTimers.current).forEach(clearTyper)),
    ];
    return () => {
      offs.forEach((o) => o());
      const st = myTyping.current;
      clearTimeout(st.timer);
      if (st.on) { st.on = false; chat.typing(conversationId, false); }
      Object.values(typingTimers.current).forEach(clearTimeout);
      chat.leave(conversationId);
      chat.setActive(null);
    };
  }, [conversationId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Read receipts: only while this conversation is open and the browser tab is visible.
  const lastIncoming = useMemo(() => [...messages].reverse().find((m) => !m.mine), [messages]);
  useEffect(() => {
    const tryRead = () => {
      if (!lastIncoming || document.visibilityState !== "visible" || readSentFor.current === lastIncoming._id) return;
      readSentFor.current = lastIncoming._id;
      chat.markRead(conversationId);
    };
    tryRead();
    document.addEventListener("visibilitychange", tryRead);
    return () => document.removeEventListener("visibilitychange", tryRead);
  }, [lastIncoming, conversationId, chat]);

  const stopTyping = useCallback(() => {
    const st = myTyping.current;
    clearTimeout(st.timer);
    if (st.on) { st.on = false; chat.typing(conversationId, false); }
  }, [chat, conversationId]);
  const onChange = (v) => {
    setText(v);
    const st = myTyping.current;
    if (!v.trim()) { stopTyping(); return; }
    const now = Date.now();
    if (!st.on || now - st.last > 3000) { chat.typing(conversationId, true); st.on = true; st.last = now; }
    clearTimeout(st.timer);
    st.timer = setTimeout(stopTyping, 2500);
  };
  const send = () => {
    const t = text.trim();
    if (!t) return;
    if (t.length > MAX_TEXT) { alert(`Messages can be up to ${MAX_TEXT} characters.`); return; }
    setText(""); setEmoji(false); stopTyping();
    stick.current = true;
    chat.send(conversationId, { text: t });
    setOutbox(chat.pendingFor(conversationId));
    inputRef.current?.focus();
  };
  const onFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) { alert("Choose a JPG, PNG, WEBP or GIF photo."); return; }
    stick.current = true;
    chat.send(conversationId, { file: f });
    setOutbox(chat.pendingFor(conversationId));
  };

  // Rows with day separators; outbox items appear until the server has them.
  const rows = useMemo(() => {
    const stored = new Set(messages.map((m) => m.clientId).filter(Boolean));
    const local = outbox.filter((o) => !stored.has(o.clientId)).map((o) => ({
      _id: `local-${o.clientId}`, clientId: o.clientId, mine: true, local: true, kind: o.preview || o.attachment ? "image" : "text",
      text: o.text, attachment: o.attachment || (o.preview ? { url: o.preview } : null), createdAt: new Date(o.createdAt).toISOString(), status: o.status, error: o.error,
    }));
    const all = [...messages, ...local];
    const out = [];
    let day = null;
    const key = (x) => (x ? `${x.mine}-${x.sender?._id}` : null);
    all.forEach((m, i) => {
      const d = dayLabel(m.createdAt);
      if (d !== day) { out.push({ _id: `day-${m.createdAt}`, separator: d }); day = d; }
      out.push({ ...m, first: key(all[i - 1]) !== key(m) || dayLabel(all[i - 1].createdAt) !== d, last: key(all[i + 1]) !== key(m) || (all[i + 1] && dayLabel(all[i + 1].createdAt) !== d) });
    });
    return out;
  }, [messages, outbox]);

  const typingNames = Object.values(typers);
  // Stay at the newest message when it arrives, unless the admin scrolled up to read older ones.
  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [rows.length, typingNames.length, loading]);
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (el.scrollTop < 40) loadEarlier();
  };

  const cp = conv?.counterpart;
  const group = conv?.type === "ride";
  const subtitle = typingNames.length ? `${typingNames[0]} is typing…`
    : group ? (conv.members || []).map((m) => `${m.roleLabel}: ${m.online ? "online" : lastSeenText(m).toLowerCase()}`).join(" · ") || "Waiting for a driver"
      : lastSeenText(cp);

  if (error && !conv) {
    return <div className="m-auto max-w-sm p-6 text-center"><p className="text-sm text-red-600">{error}</p><Button className="mt-3" variant="secondary" icon="chevronLeft" onClick={onBack}>Back to messages</Button></div>;
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
        <button type="button" onClick={onBack} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 md:hidden" aria-label="Back"><Icon name="chevronLeft" size={20} /></button>
        {conv ? (
          <>
            {group && conv.members?.length > 1 ? (
              <div className="flex -space-x-2">{conv.members.map((m) => <Avatar key={m._id} person={m} size={36} status onClick={m.avatar ? () => setViewer({ url: m.avatar, title: m.name }) : undefined} />)}</div>
            ) : <Avatar person={cp} size={40} status onClick={cp?.avatar ? () => setViewer({ url: cp.avatar, title: cp.name }) : undefined} />}
            <button type="button" onClick={() => setInfo((v) => !v)} className="min-w-0 flex-1 text-left">
              <p className="truncate text-sm font-extrabold text-slate-900">{conv.title}</p>
              <p className={`truncate text-xs ${typingNames.length ? "font-bold text-[#00566C]" : cp?.online && !group ? "text-green-700" : "text-slate-500"}`}>{subtitle}</p>
              <p className={`truncate text-[11px] font-bold ${group ? "text-[#00566c]" : "text-red-600"}`}>
                {[group ? "Ride chat" : `Support · ${cp?.roleLabel || ""}`, conv.ride?.ref, conv.ride?.category, conv.ride?.plate].filter(Boolean).join(" · ")}
              </p>
            </button>
            <button type="button" onClick={() => setInfo((v) => !v)} className={`rounded-lg p-2 hover:bg-slate-100 ${info ? "bg-slate-100 text-[#00566c]" : "text-slate-500"}`} aria-label="Contact details"><Icon name="user" size={18} /></button>
          </>
        ) : <p className="text-sm text-slate-400">Loading…</p>}
      </div>
      {!chat.connected ? <p className="bg-amber-50 px-3 py-1 text-[11px] text-amber-800">Connecting… messages you send now are delivered when the connection is back.</p> : null}

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div ref={scroller} onScroll={onScroll} className="dr-chat-wall min-h-0 flex-1 overflow-y-auto px-3 py-2">
            {loadingMore ? <p className="py-2 text-center text-xs text-slate-500">Loading earlier messages…</p> : null}
            {!loading && !rows.length ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                <span className="dr-pop-in relative flex h-24 w-24 items-center justify-center" aria-hidden="true">
                  <span className="dr-ring absolute inset-4 rounded-full border-2 border-[#00566C]" />
                  <span className="dr-ring dr-ring2 absolute inset-4 rounded-full border-2 border-[#EBBD3D]" />
                  <span className="dr-orbit absolute inset-0"><span className="absolute left-1/2 top-0.5 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-[#EBBD3D] shadow" /></span>
                  <span className="dr-orbit dr-orbit2 absolute inset-2"><span className="absolute bottom-0 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-[#16A34A]" /></span>
                  <span className="dr-float relative rounded-full ring-4 ring-[#FFE3A3]"><Avatar person={cp} size={56} /></span>
                </span>
                <p className="text-sm font-extrabold text-slate-800">No messages yet</p>
                <p className="max-w-xs text-xs text-slate-500">Messages are delivered instantly: ✓ sent, ✓✓ delivered, green ✓✓ read.</p>
              </div>
            ) : null}
            {rows.map((m) => {
              if (m.separator) return <div key={m._id} className="my-2 text-center"><span className="rounded-md bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-500 shadow-sm">{m.separator}</span></div>;
              const mine = m.mine;
              const showName = !mine && m.first && (group || String(m.sender?._id) !== String(cp?._id));
              const nameColor = m.sender?.role === "driver" ? "text-amber-700" : m.sender?.role === "admin" ? "text-[#00566c]" : "text-green-700";
              const isFailed = m.status === "failed";
              return (
                <div key={m._id} className={`flex items-end gap-1.5 ${mine ? "justify-end" : "justify-start"} ${m.last ? "mb-1.5" : "mb-0.5"}`}>
                  {!mine ? <div className="w-7 shrink-0">{m.last ? <Avatar person={m.sender} size={26} /> : null}</div> : null}
                  <div className={`flex max-w-[75%] flex-col ${mine ? "items-end" : "items-start"}`}>
                    <div
                      role={isFailed ? "button" : undefined}
                      onClick={isFailed ? () => setFailed(m) : undefined}
                      className={`rounded-2xl px-2.5 pb-1 pt-1.5 shadow-sm ${mine ? "bg-[#dcf5e7]" : "bg-white"} ${mine && m.last ? "rounded-br-md" : ""} ${!mine && m.last ? "rounded-bl-md" : ""} ${isFailed ? "cursor-pointer ring-1 ring-red-300" : ""}`}
                    >
                      {showName ? <p className={`mb-0.5 text-xs font-extrabold ${nameColor}`}>{m.sender?.name}</p> : null}
                      {m.kind === "image" && m.attachment?.url ? (
                        <button type="button" onClick={() => setViewer({ url: m.attachment.url, title: mine ? "You" : m.sender?.name })} className="relative mb-1 block">
                          <img src={m.attachment.url} alt="Photo" className="max-h-60 max-w-[240px] rounded-lg bg-slate-200 object-cover" />
                          {m.local && m.status === "pending" ? <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/25 text-xs font-bold text-white">Sending…</span> : null}
                        </button>
                      ) : null}
                      {m.text ? <p className="whitespace-pre-wrap break-words text-sm text-slate-900">{m.text}</p> : null}
                      <div className="flex items-center justify-end gap-1">
                        <span className="text-[10px] text-slate-500">{timeOf(m.createdAt)}</span>
                        {mine ? <Ticks status={m.status || "sent"} size={14} /> : null}
                      </div>
                    </div>
                    {isFailed ? <button type="button" onClick={() => setFailed(m)} className="mt-0.5 text-[11px] text-red-600 hover:underline">{m.error || "Not sent."} </button> : null}
                  </div>
                </div>
              );
            })}
            {typingNames.length ? (
              <div className="mb-1 flex items-center gap-2 pl-8">
                <span className="rounded-2xl rounded-bl-md bg-white px-3.5 py-2.5 text-slate-500 shadow-sm"><TypingDots /></span>
                <span className="text-[11px] italic text-slate-500">{typingNames[0]} is typing…</span>
              </div>
            ) : null}
          </div>

          {emoji ? (
            <div className="flex flex-wrap gap-0.5 border-t border-slate-200 bg-white px-2 py-1">
              {EMOJIS.map((e) => <button key={e} type="button" onClick={() => onChange(text + e)} className="rounded p-1 text-xl hover:bg-slate-100" aria-label={`Insert ${e}`}>{e}</button>)}
            </div>
          ) : null}
          <div className="flex items-end gap-2 border-t border-slate-200 bg-slate-50 px-2 py-2">
            <button type="button" onClick={() => setEmoji((v) => !v)} className={`rounded-full p-2 hover:bg-slate-200 ${emoji ? "text-[#00566c]" : "text-slate-500"}`} aria-label="Emoji" title="Emoji">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5c.9 1.2 2.1 1.8 3.5 1.8s2.6-.6 3.5-1.8" /><path d="M9 9.5h.01M15 9.5h.01" /></svg>
            </button>
            <button type="button" onClick={() => fileInput.current?.click()} className="rounded-full p-2 text-slate-500 hover:bg-slate-200" aria-label="Send a photo" title="Send a photo"><Icon name="image" size={20} /></button>
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={onFile} />
            <textarea
              ref={inputRef}
              rows={1}
              value={text}
              maxLength={MAX_TEXT}
              onChange={(e) => onChange(e.target.value)}
              onBlur={stopTyping}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
              placeholder="Write a message (Enter to send, Shift+Enter for a new line)"
              className="max-h-32 min-h-[40px] flex-1 resize-none rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#00566c]"
              aria-label="Message"
            />
            <button type="button" onClick={send} disabled={!text.trim()} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00566c] text-white disabled:opacity-40" aria-label="Send"><Icon name="send" size={18} /></button>
          </div>
        </div>

        {info && conv ? <InfoPanel conv={conv} onClose={() => setInfo(false)} onPhoto={(p) => p.avatar && setViewer({ url: p.avatar, title: p.name })} /> : null}
      </div>

      {viewer ? (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/90" onClick={() => setViewer(null)}>
          <div className="flex items-center justify-between p-3 text-white"><p className="font-semibold">{viewer.title}</p><button type="button" aria-label="Close" className="rounded p-1 hover:bg-white/10"><Icon name="x" size={22} /></button></div>
          <img src={viewer.url} alt={viewer.title || "Photo"} className="m-auto max-h-[85vh] max-w-[92vw] object-contain" onClick={(e) => e.stopPropagation()} />
        </div>
      ) : null}
      {failed ? (
        <Modal title="Message not sent" subtitle={failed.error || "The message could not be sent."} onClose={() => setFailed(null)} footer={(
          <>
            <Button variant="secondary" icon="trash" onClick={() => { chat.discard(failed.clientId); setFailed(null); }}>Delete</Button>
            <Button icon="refresh" onClick={() => { chat.retry(failed.clientId); setFailed(null); }}>Retry</Button>
          </>
        )}>
          <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{failed.text || "📷 Photo"}</p>
        </Modal>
      ) : null}
    </div>
  );
}

function Row({ label, value, href }) {
  if (!value) return null;
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
      {href ? <a href={href} className="text-sm font-medium text-[#00566c] hover:underline">{value}</a> : <p className="text-sm text-slate-800">{value}</p>}
    </div>
  );
}

function InfoPanel({ conv, onClose, onPhoto }) {
  const [emailTo, setEmailTo] = useState(null);
  const people = conv.type === "ride" ? conv.members || [] : [conv.counterpart];
  const ride = conv.ride;
  return (
    <aside className="hidden w-72 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-3 lg:block">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-extrabold">{conv.type === "ride" ? "Ride conversation" : "Support conversation"}</p>
        <button type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100" aria-label="Close details"><Icon name="x" size={16} /></button>
      </div>
      <div className="space-y-3">
        {people.filter(Boolean).map((p) => {
          const v = p.vehicle || {};
          return (
            <div key={p._id} className="space-y-2 rounded-lg border border-slate-200 p-3">
              <div className="flex items-center gap-3">
                <Avatar person={p} size={52} status onClick={p.avatar ? () => onPhoto(p) : undefined} />
                <div className="min-w-0">
                  <p className="truncate font-extrabold">{p.name}</p>
                  <Badge tone={p.role === "driver" ? "amber" : "blue"}>{p.roleLabel}</Badge>
                  <p className={`mt-0.5 text-xs ${p.online ? "text-green-700" : "text-slate-500"}`}>{lastSeenText(p)}</p>
                </div>
              </div>
              <Row label="Phone" value={p.phone} href={p.phone ? `tel:${p.phone}` : null} />
              <Row label="Email" value={p.email} href={p.email ? `mailto:${p.email}` : null} />
              {p.email ? <Button variant="secondary" icon="mail" onClick={() => setEmailTo(p)}>Send email</Button> : null}
              {p.role === "driver" ? (
                <>
                  <Row label="Vehicle" value={[v.category || v.type, v.model, v.color].filter(Boolean).map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join(" · ")} />
                  <Row label="Plate number" value={v.plate} />
                </>
              ) : null}
            </div>
          );
        })}
        {ride ? (
          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <p className="text-xs font-extrabold text-slate-700">Booking</p>
            <Row label="Reference" value={ride.ref} />
            <Row label="Status" value={ride.status?.replace(/_/g, " ")} />
            <Row label="Pickup" value={ride.pickup} />
            <Row label="Drop-off" value={ride.dropoff} />
            <Row label="Vehicle category" value={ride.category} />
            <Row label="Plate" value={ride.plate} />
          </div>
        ) : null}
      </div>
      {emailTo ? <EmailComposer to={emailTo} onClose={() => setEmailTo(null)} /> : null}
    </aside>
  );
}


// An email from DIRECT RIDE support to one user, sent by the server (as in the admin app).
function EmailComposer({ to, onClose }) {
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const send = async () => {
    if (!subject.trim() || !message.trim()) { setMsg("Write a subject and a message."); return; }
    setBusy(true); setMsg("");
    try { await chatApi.sendEmail(to._id, subject.trim(), message.trim()); setMsg(`Email sent to ${to.email}.`); setSubject(""); setMessage(""); }
    catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Email ${to.name}`} subtitle={to.email} onClose={onClose}
      footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Close</Button><Button icon="send" onClick={send} disabled={busy}>{busy ? "Sending…" : "Send email"}</Button></div>}>
      <div className="space-y-3">
        <label className="block text-sm"><span className="font-semibold">Subject</span>
          <input value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. About your trip on 25 December" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#00566C]" />
        </label>
        <label className="block text-sm"><span className="font-semibold">Message</span>
          <textarea value={message} maxLength={3000} rows={7} onChange={(e) => setMessage(e.target.value)} placeholder="e.g. Hello, we have looked into your request and…" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#00566C]" />
        </label>
        <p className="text-xs text-slate-500">Signed “DIRECT RIDE support”. Replies go to the support email set in Settings.</p>
        {msg ? <p className="text-sm text-slate-700" role="status">{msg}</p> : null}
      </div>
    </Modal>
  );
}
