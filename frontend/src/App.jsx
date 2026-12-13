import { useCallback, useEffect, useRef, useState } from "react";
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
import { SoundToggle, ThemeToggle, UserMenu } from "./Chrome.jsx";

const TABS = [["play", "🎮", "Play"], ["friends", "👥", "Friends"], ["wallet", "💰", "Wallet"], ["trophies", "🏅", "Trophies"], ["board", "🏆", "Leaders"]];

export default function App() {
  const [me, setMe] = useState(null);
  const [tab, setTab] = useState("play");
  const [duelId, setDuelId] = useState(null);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [loading, setLoading] = useState(hasToken());
  const [theme, setTheme] = useState(() =>
    localStorage.getItem("sb_theme") || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"));
  const prev = useRef(null);

  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem("sb_theme", theme); }, [theme]);
  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));

  const refresh = useCallback(() => api("GET", "/api/me").then(setMe).catch(() => {}), []);
  const notify = useCallback((text, kind = "info") => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4800);
  }, []);

  useEffect(() => onUnlock((list) => {
    list.forEach((a) => notify(`🏅 ${a.emoji} ${a.title} unlocked! +₦${a.reward.toLocaleString()}`, "gold"));
    sfx("win"); refresh();
  }), [notify, refresh]);

  useEffect(() => {
    if (!hasToken()) return;
    api("GET", "/api/me").then(setMe).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!me) return;
    const t = setInterval(refresh, 6000);
    return () => clearInterval(t);
  }, [Boolean(me), refresh]);
  useEffect(() => {  // gentle alerts when something new arrives
    if (!me) { prev.current = null; return; }
    const b = me.badges, p = prev.current;
    if (p && b.chat > p.chat) notify("💬 New message");
    if (p && b.friends > p.friends) notify("👥 New friend request or duel challenge");
    prev.current = b;
  }, [me]);

  const logout = () => { setToken(null); setMe(null); setDuelId(null); };
  const openDuel = (id) => { setDuelId(id); setTab("play"); };
  const leaveDuel = () => { setDuelId(null); refresh(); };

  if (loading) return <div className="center muted">Loading…</div>;
  if (!me) return <Auth onAuthed={(d) => { setMe(d); setTab("play"); }} tools={<ThemeToggle theme={theme} onToggle={toggleTheme} />} />;
  const user = me.user, social = me.badges.chat + me.badges.friends;

  return (
    <>
      <header className="top">
        <div className="top-in">
          <div className="logo-mark"><span className="dot">5</span><span>STREET BET</span></div>
          <nav className="pills" aria-label="Main">
            {TABS.map(([id, icon, label]) => (
              <button key={id} className={tab === id ? "on" : ""} onClick={() => setTab(id)} aria-label={label}>
                <span>{icon}</span><span className="lbl">{label}</span>
                {id === "friends" && social > 0 && <span className="badge">{social}</span>}
                {id === "play" && me.pvp?.status === "playing" && <span className="badge dotty" />}
              </button>
            ))}
          </nav>
          <div className="tools">
            <button className="chip gold" onClick={() => setTab("wallet")} title="Wallet">₦{user.wallet.toLocaleString()}</button>
            <SoundToggle />
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            <UserMenu user={user} onLogout={logout} onUpgrade={() => setShowUpgrade(true)} />
          </div>
        </div>
      </header>
      <main className="shell">
        {user.is_guest && (
          <div className={`guestbar ${user.wins > 0 ? "hot" : ""}`}>
            <span>{user.wins > 0 ? "🎉 You won! Save your progress:" : "👤 Playing as a guest."} keep your ₦{user.wallet.toLocaleString()} and trophies.</span>
            <button className="primary" onClick={() => setShowUpgrade(true)}>Create account</button>
          </div>
        )}
        {tab === "play" && (duelId
          ? <Pvp key={duelId} id={duelId} notify={notify} onExit={leaveDuel} onRefresh={refresh} openDuel={openDuel} />
          : <Game me={me} onStats={refresh} goto={setTab} openDuel={openDuel} />)}
        {tab === "friends" && (user.is_guest
          ? <div className="empty">🔒 Friends, chat, gifts, loans from friends and duels need a free account.<br /><br /><button className="primary" onClick={() => setShowUpgrade(true)}>Create account</button></div>
          : <Friends notify={notify} onRefresh={refresh} openDuel={openDuel} />)}
        {tab === "wallet" && <Wallet notify={notify} onRefresh={refresh} goto={setTab} />}
        {tab === "trophies" && <Trophies />}
        {tab === "board" && <Leaderboard me={user.username} />}
      </main>
      {showUpgrade && <Upgrade wallet={user.wallet} onClose={() => setShowUpgrade(false)}
        onDone={(d) => { setMe(d); setShowUpgrade(false); notify("🎉 Account created! Your money and trophies are saved."); }} />}
      <div className="toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>
    </>
  );
}
