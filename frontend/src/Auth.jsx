import { useEffect, useState } from "react";
import { api, setToken } from "./api.js";
import { Credit } from "./Chrome.jsx";

const VALID = /^[A-Za-z0-9_]{3,20}$/;
const FEATURES = [
  ["🤖", "Three AI rivals", "Mama Put, Area Boy and Oga Chairman each bet their own way and talk plenty Pidgin."],
  ["⚔️", "Online duels", "Challenge a friend, pick at the same time and chat while you play."],
  ["💰", "Your own wallet", "Buy in, cash out and keep what you win. Claim a daily bonus."],
  ["🏦", "Bank and friend loans", "Broke? Borrow from the bank or ask a friend, then pay it back."],
  ["🏅", "20 trophies", "Unlock achievements that pay rewards into your wallet."],
  ["🌗", "Light and dark", "Pick the look you like. Works on phone and desktop."],
];
const STEPS = [
  ["1", "Pick a rival", "Choose an AI or a friend, then a buy-in."],
  ["2", "Guess and stake", "Pick a number from 1 to 5. Hit it and win 4× your stake."],
  ["3", "Cash out", "Your chips go into your wallet, ready for the next table."],
];

async function checkName(username) {
  try { return (await api("GET", `/api/username-available?name=${encodeURIComponent(username)}`)).available; } catch { return null; }
}

export function useAvailability(username, enabled) {
  const [available, setAvailable] = useState(null);
  useEffect(() => {
    if (!enabled || !VALID.test(username)) { setAvailable(null); return; }
    const t = setTimeout(async () => setAvailable(await checkName(username)), 350);
    return () => clearTimeout(t);
  }, [username, enabled]);
  return available;
}

export function nameHint(username, available) {
  if (!username) return "";
  if (!VALID.test(username)) return "3 to 20 letters, numbers or underscores";
  return available === true ? "Username is available" : available === false ? "Username is taken" : "Checking…";
}

export default function Auth({ onAuthed, tools }) {
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const available = useAvailability(username, mode === "register");

  async function enter(path, body) {
    setBusy(true); setError("");
    try {
      const data = await api("POST", path, body);
      setToken(data.token);
      onAuthed(data);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  const submit = (e) => { e.preventDefault(); enter(mode === "login" ? "/api/login" : "/api/register", { username: username.trim(), password }); };
  const bad = mode === "register" && username && (!VALID.test(username) || available === false);

  return (
    <div className="landing">
      <div className="floaty">{tools}</div>
      <div className="auth">
        <section className="pitch">
          <div className="logo">STREET<br />BET</div>
          <p>Pick a number, back it with your naira and out-guess the AI. Win, cash out, and challenge your friends.</p>
          <span className="play-money">🎲 Play money only. No real betting.</span>
          <div className="fan" aria-hidden="true">
            {[3, 1, 5, 2].map((n, i) => <span key={n} className={`ball big c${i + 1}`}>{n}</span>)}
          </div>
        </section>

        <form className="auth-card" onSubmit={submit}>
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "on" : ""} onClick={() => { setMode("login"); setError(""); }}>Log in</button>
            <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "on" : ""} onClick={() => { setMode("register"); setError(""); }}>Create account</button>
          </div>
          <label>Username
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
            <small className={bad ? "bad" : available ? "good" : ""}>{mode === "register" ? nameHint(username, available) : ""}</small>
          </label>
          <label>Password
            <div className="pw">
              <input type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "register" ? 6 : undefined} />
              <button type="button" className="link" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
            </div>
            {mode === "register" && <small>At least 6 characters</small>}
          </label>
          {error && <div className="alert" role="alert">{error}</div>}
          <button className="primary" disabled={busy || bad}>{busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}</button>
          <div className="or"><span>or</span></div>
          <button type="button" className="guest" disabled={busy} onClick={() => enter("/api/guest")}>👤 Try as guest · no sign-up</button>
          <small className="muted">Play right away with ₦5,000. Create an account later to keep your money and trophies.</small>
        </form>
      </div>

      <section className="features" aria-label="Features">
        {FEATURES.map(([icon, title, text]) => (
          <div key={title} className="feat"><span>{icon}</span><b>{title}</b><p>{text}</p></div>
        ))}
      </section>

      <section className="steps" aria-label="How it works">
        <h2>How it works</h2>
        <ol>{STEPS.map(([n, title, text]) => <li key={n}><span className="ball">{n}</span><div><b>{title}</b><p>{text}</p></div></li>)}</ol>
      </section>

      <footer className="foot">
        <p>🎲 Street Bet is a game for fun. All money in it is pretend, and nothing can be bought or cashed out for real.</p>
        <p><Credit /></p>
      </footer>
    </div>
  );
}
