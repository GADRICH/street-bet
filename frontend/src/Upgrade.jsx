import { useEffect, useState } from "react";
import { api } from "./api.js";
import { nameHint, useAvailability } from "./Auth.jsx";

export default function Upgrade({ onClose, onDone, wallet }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const available = useAvailability(username, true);

  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try { onDone(await api("POST", "/api/guest/upgrade", { username: username.trim(), password })); }
    catch (err) { setError(err.message); setBusy(false); }
  }

  return (
    <div className="modal-back" onMouseDown={onClose}>
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="up-title" onMouseDown={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2 id="up-title">Save your progress</h2>
        <p className="muted">Choose a username and password. You keep your ₦{wallet.toLocaleString()}, trophies and stats, and you unlock friends, chat, gifts and duels.</p>
        <label>Username
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus required />
          <small className={available === false || (username && !/^[A-Za-z0-9_]{3,20}$/.test(username)) ? "bad" : available ? "good" : ""}>{nameHint(username, available)}</small>
        </label>
        <label>Password
          <div className="pw">
            <input type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required minLength={6} />
            <button type="button" className="link" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
          </div>
          <small>At least 6 characters</small>
        </label>
        {error && <div className="alert" role="alert">{error}</div>}
        <div className="actions"><button className="primary" disabled={busy || available === false}>{busy ? "Saving…" : "Create my account"}</button><button type="button" onClick={onClose}>Not now</button></div>
      </form>
    </div>
  );
}
