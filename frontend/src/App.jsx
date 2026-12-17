import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { api, hasToken, onUnlock, setToken } from "./api.js";
import { sfx } from "./sound.js";
import Auth from "./Auth.jsx";
import Game from "./Game.jsx";
import Leaderboard from "./Leaderboard.jsx";
import Friends from "./Friends.jsx";
import Wallet from "./Wallet.jsx";
import Trophies from "./Trophies.jsx";
import Pvp from "./Pvp.jsx";
import Upgrade from "./Upgrade.jsx";
import Password from "./Password.jsx";
import Icon, { TROPHY_ICON } from "./Icon.jsx";
import AdSlot from "./AdSlot.jsx";
import { Logo, SoundToggle, ThemeToggle, UserMenu } from "./Chrome.jsx";

const Admin = lazy(() => import("./Admin.jsx"));  // players never download the dashboard
const ADMIN_PAGE = /^\/admin\/?$/.test(window.location.pathname);
const TABS = [["play", "Play"], ["friends", "Friends"], ["wallet", "Wallet"], ["trophies", "Trophies"], ["board", "Leaders"]];

export default function App() {
  const [me, setMe] = useState(null);
  const [tab, setTab] = useState("play");
  const [duelId, setDuelId] = useState(null);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [toasts, setToasts] = useState([]);
  const [loading, setLoading] = useState(hasToken());
  // Dark is the game look. sb_look is saved only when a player switches, so everyone else gets dark.
  const [theme, setTheme] = useState(() => (localStorage.getItem("sb_look") === "light" ? "light" : "dark"));
  const prev = useRef(null);

  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const toggleTheme = () => setTheme((t) => {
    const next = t === "dark" ? "light" : "dark";
    try { localStorage.setItem("sb_look", next); } catch { /* still switches for this visit */ }
    return next;
  });

  const notify = useCallback((text, icon = "info", kind = "") => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, icon, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4800);
  }, []);

  const logout = useCallback(() => { setToken(null); setMe(null); setDuelId(null); setShowPassword(false); }, []);
  // 401 means the session ended: expired, password changed or account suspended. Anything else is a passing glitch.
  const refresh = useCallback(() => api("GET", "/api/me").then(setMe)
    .catch((e) => { if (e.status === 401) { logout(); notify(e.message, "alert"); } }), [logout, notify]);

  useEffect(() => {
    document.documentElement.removeAttribute("data-boot");  // set in index.html to hide the static landing page from logged-in players
    try {  // a logout reason left by the page before a reload
      const note = sessionStorage.getItem("sb_note");
      if (note) { sessionStorage.removeItem("sb_note"); notify(note, "lock"); }
    } catch { /* fine */ }
    const load = () => api("GET", "/api/site").then((s) => setAnnouncement(s.announcement)).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);

  // Admins are logged out after 30 minutes without using the page. The server also ends admin logins after 12 hours.
  const isAdmin = Boolean(me?.user.is_admin);
  useEffect(() => {
    if (!isAdmin) return;
    const IDLE = 30 * 60 * 1000, KEY = "sb_admin_active";
    const read = () => { try { return Number(localStorage.getItem(KEY)) || Date.now(); } catch { return Date.now(); } };
    let last = 0;
    const mark = () => { const now = Date.now(); if (now - last > 10000) { last = now; try { localStorage.setItem(KEY, String(now)); } catch { /* still works in this tab */ } } };
    const check = () => {
      if (Date.now() - read() <= IDLE) return;
      // A reload counts as hiding the page, so this can run as the old page unloads and its toast would be lost.
      // Keep the reason until the next page has had time to show it.
      const msg = "You were logged out after 30 minutes without activity.";
      try { sessionStorage.setItem("sb_note", msg); } catch { /* fine */ }
      logout(); notify(msg, "lock");
      setTimeout(() => { try { sessionStorage.removeItem("sb_note"); } catch { /* fine */ } }, 1000);
    };
    check();  // also catches coming back to a tab left open
    mark();
    const events = ["pointerdown", "keydown", "scroll", "touchstart"];
    events.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    const t = setInterval(check, 30000);
    document.addEventListener("visibilitychange", check);
    return () => { events.forEach((e) => window.removeEventListener(e, mark)); clearInterval(t); document.removeEventListener("visibilitychange", check); };
  }, [isAdmin, logout, notify]);

  useEffect(() => onUnlock((list) => {
    list.forEach((a) => notify(`${a.title} unlocked! +₦${a.reward.toLocaleString()}`, TROPHY_ICON[a.key] || "trophies", "award"));
    sfx("win"); refresh();
  }), [notify, refresh]);

  useEffect(() => {
    if (!hasToken()) return;
    refresh().finally(() => setLoading(false));
  }, [refresh]);
  useEffect(() => {
    if (!me) return;
    const t = setInterval(refresh, 6000);
    return () => clearInterval(t);
  }, [Boolean(me), refresh]);
  useEffect(() => {  // gentle alerts when something new arrives
    if (!me) { prev.current = null; return; }
    const b = me.badges, p = prev.current;
    if (p && b.chat > p.chat) notify("New message", "chat");
    if (p && b.friends > p.friends) notify("New friend request or duel challenge", "friends");
    prev.current = b;
  }, [me]);

  const openDuel = (id) => { setDuelId(id); setTab("play"); };
  const leaveDuel = () => { setDuelId(null); refresh(); };

  const toastList = <div className="toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{typeof t.icon === "string" ? <Icon name={t.icon} /> : <Icon of={t.icon} />}<span>{t.text}</span></div>)}</div>;
  const news = announcement && <div className="news" role="status">{announcement}</div>;

  if (loading) return <div className="center muted">Loading…</div>;
  if (!me) return <>{news}<Auth onAuthed={(d) => { try { localStorage.setItem("sb_admin_active", String(Date.now())); } catch { /* fine */ } setMe(d); setTab("play"); }} tools={<ThemeToggle theme={theme} onToggle={toggleTheme} />} />{toastList}</>;
  if (ADMIN_PAGE && me.user.is_admin) {
    return <><Suspense fallback={<div className="center muted">Loading…</div>}><Admin me={me.user.username} notify={notify} theme={theme} toggleTheme={toggleTheme} /></Suspense>{toastList}</>;
  }
  const user = me.user, social = me.badges.chat + me.badges.friends;

  return (
    <>
      {news}
      <header className="top on-green">
        <div className="top-in">
          <Logo />
          <nav className="pills" aria-label="Main">
            {TABS.map(([id, label]) => (
              <button key={id} className={tab === id ? "on" : ""} onClick={() => setTab(id)} aria-label={label}>
                <Icon name={id} /><span className="lbl">{label}</span>
                {id === "friends" && social > 0 && <span className="badge">{social}</span>}
                {id === "play" && me.pvp?.status === "playing" && <span className="badge dotty" />}
              </button>
            ))}
          </nav>
          <div className="tools">
            <span className="chip rate" title={`Rating ${user.rating}`}><Icon name="star" size={15} />{user.rating.toLocaleString()}</span>
            <button className="chip money" onClick={() => setTab("wallet")} title="Wallet"><span className="coin" aria-hidden="true" />₦{user.wallet.toLocaleString()}</button>
            <SoundToggle />
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            <UserMenu user={user} onLogout={logout} onUpgrade={() => setShowUpgrade(true)} onPassword={() => setShowPassword(true)} />
          </div>
        </div>
      </header>
      <main className="shell">
        {Boolean(user.is_guest) && (
          <div className={`guestbar ${user.wins > 0 ? "hot" : ""}`}>
            <span><Icon name={user.wins > 0 ? "party" : "user"} /> {user.wins > 0 ? "You won! Create an account to" : "You're playing as a guest. Create an account to"} keep your ₦{user.wallet.toLocaleString()} and trophies.</span>
            <button className="primary" onClick={() => setShowUpgrade(true)}>Create account</button>
          </div>
        )}
        {tab === "play" && (duelId
          ? <Pvp key={duelId} id={duelId} notify={notify} onExit={leaveDuel} onRefresh={refresh} openDuel={openDuel} />
          : <Game me={me} onStats={refresh} goto={setTab} openDuel={openDuel} notify={notify} />)}
        {tab === "friends" && (user.is_guest
          ? <div className="empty"><Icon name="lock" size={28} /><br />Friends, chat, gifts, loans from friends and duels need a free account.<br /><br /><button className="primary" onClick={() => setShowUpgrade(true)}>Create account</button></div>
          : <Friends notify={notify} onRefresh={refresh} openDuel={openDuel} />)}
        {tab === "wallet" && <Wallet notify={notify} onRefresh={refresh} goto={setTab} />}
        {tab === "trophies" && <Trophies />}
        {tab === "board" && <Leaderboard me={user.username} />}
        {["wallet", "trophies", "board"].includes(tab) && <AdSlot key={tab} place="app" />}
      </main>
      {showUpgrade && <Upgrade wallet={user.wallet} onClose={() => setShowUpgrade(false)}
        onDone={(d) => { setMe(d); setShowUpgrade(false); notify("Account created! Your money and trophies are saved.", "check"); }} />}
      {showPassword && <Password onClose={() => setShowPassword(false)} onDone={() => { setShowPassword(false); notify("Password changed", "check"); }} />}
      {toastList}
    </>
  );
}
