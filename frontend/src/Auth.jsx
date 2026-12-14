import { useEffect, useState } from "react";
import { api, setToken } from "./api.js";
import { Credit, Logo } from "./Chrome.jsx";
import AdSlot from "./AdSlot.jsx";
import Icon from "./Icon.jsx";
import Portrait from "./Portrait.jsx";

const VALID = /^[A-Za-z0-9_]{3,20}$/;
const RIVALS = [
  ["mama", "Mama Put", "Plays safe and small. Warm heart, sharp ear."],
  ["area", "Area Boy", "Wild stakes and a big mouth. Anything can happen."],
  ["chairman", "Oga Chairman", "Gambles when he's behind, hides when he's ahead."],
];
const STEPS = [
  ["Pick a rival", "Choose an AI or a friend, then a buy-in."],
  ["Guess and stake", "Pick a number from 1 to 5. Hit it and win 4× your stake."],
  ["Cash out", "Your chips go into your wallet, ready for the next table."],
];
const FEATURES = [
  ["duel", "Online duels", "Challenge a friend, pick at the same time and chat while you play."],
  ["wallet", "Your own wallet", "Buy in, cash out and keep what you win. Claim a bonus every day."],
  ["bank", "Bank and friend loans", "Broke? Borrow from the bank or ask a friend, then pay it back."],
  ["trophies", "20 trophies", "Unlock achievements that pay rewards into your wallet."],
];

async function checkName(username) {
  try {
    return (
      await api(
        "GET",
        `/api/username-available?name=${encodeURIComponent(username)}`,
      )
    ).available;
  } catch {
    return null;
  }
}

export function useAvailability(username, enabled) {
  const [available, setAvailable] = useState(null);
  useEffect(() => {
    if (!enabled || !VALID.test(username)) {
      setAvailable(null);
      return;
    }
    const t = setTimeout(
      async () => setAvailable(await checkName(username)),
      350,
    );
    return () => clearTimeout(t);
  }, [username, enabled]);
  return available;
}

export function nameHint(username, available) {
  if (!username) return "";
  if (!VALID.test(username)) return "3 to 20 letters, numbers or underscores";
  return available === true
    ? "Username is available"
    : available === false
      ? "Username is taken"
      : "Checking…";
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
    setBusy(true);
    setError("");
    try {
      const data = await api("POST", path, body);
      setToken(data.token);
      onAuthed(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const submit = (e) => {
    e.preventDefault();
    enter(mode === "login" ? "/api/login" : "/api/register", {
      username: username.trim(),
      password,
    });
  };
  const bad =
    mode === "register" &&
    username &&
    (!VALID.test(username) || available === false);

  return (
    <div className="landing">
      <div className="hero-band on-green">
        <header className="land-top">
          <Logo />
          {tools}
        </header>
        <div className="auth">
          <section className="pitch">
            <h1>
              <span>Guess the number.</span> <span>Beat the street.</span>
            </h1>
            <p>
              Back your number with play naira, out-guess three loud-mouthed AI
              rivals, or challenge your friends to a duel.
            </p>
            <div className="fan" aria-hidden="true">
              {[1, 2, 3, 4, 5].map((n) => (
                <span key={n} className={`ball ${n === 4 ? "sel" : ""}`}>
                  {n}
                </span>
              ))}
            </div>
            <p className="play-money">Play money only. No real betting.</p>
          </section>

        <form className="auth-card" onSubmit={submit}>
          <div className="tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              className={mode === "login" ? "on" : ""}
              onClick={() => {
                setMode("login");
                setError("");
              }}
            >
              Log in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              className={mode === "register" ? "on" : ""}
              onClick={() => {
                setMode("register");
                setError("");
              }}
            >
              Create account
            </button>
          </div>
          <label>
            Username
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
            <small className={bad ? "bad" : available ? "good" : ""}>
              {mode === "register" ? nameHint(username, available) : ""}
            </small>
          </label>
          <label>
            Password
            <div className="pw">
              <input
                type={show ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                required
                minLength={mode === "register" ? 6 : undefined}
              />
              <button
                type="button"
                className="link"
                onClick={() => setShow(!show)}
              >
                {show ? "Hide" : "Show"}
              </button>
            </div>
            {mode === "register" && <small>At least 6 characters</small>}
          </label>
          {error && (
            <div className="alert" role="alert">
              {error}
            </div>
          )}
          <button className="primary" disabled={busy || bad}>
            {busy
              ? "Please wait…"
              : mode === "login"
                ? "Log in"
                : "Create account"}
          </button>
          <div className="or">
            <span>or</span>
          </div>
          <button
            type="button"
            className="guest"
            disabled={busy}
            onClick={() => enter("/api/guest")}
          >
            Play as a guest, no sign-up
          </button>
          <small className="muted">
            Play right away with ₦5,000. Create an account later to keep your
            money and trophies.
          </small>
        </form>
        </div>
      </div>

      <main className="land-body">
        <section>
          <h2>How it works</h2>
          <ol className="steps">
            {STEPS.map(([title, text], i) => (
              <li key={title}>
                <span className="ball">{i + 1}</span>
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="more">
            <a href="/how-to-play.html">Read the full rules and payouts</a>
          </p>
        </section>

        <section>
          <h2>Meet your rivals</h2>
          <div className="rivals">
            {RIVALS.map(([key, name, text]) => (
              <div key={key}>
                <Portrait who={key} size={112} />
                <h3>{name}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </section>

        <AdSlot place="landing" />

        <section>
          <h2>More than one round</h2>
          <div className="features">
            {FEATURES.map(([icon, title, text]) => (
              <div key={title} className="feat">
                <Icon name={icon} size={24} />
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="foot">
        <p>
          Street Bet is a game for fun. All money in it is pretend, and nothing
          can be bought or cashed out for real.
        </p>
        <p>
          <a href="/how-to-play.html">How to play</a> ·{" "}
          <a href="/privacy.html">Privacy</a> · <Credit />
        </p>
      </footer>
    </div>
  );
}
