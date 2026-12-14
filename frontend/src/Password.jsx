import { useEffect, useState } from "react";
import { api, setToken } from "./api.js";

export default function Password({ onClose, onDone }) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try { const d = await api("POST", "/api/password", { current, password }); setToken(d.token); onDone(); }
    catch (err) { setError(err.message); setBusy(false); }
  }
  return (
    <div className="modal-back" onMouseDown={onClose}>
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="pw-title" onMouseDown={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2 id="pw-title">Change password</h2>
        <p className="muted">Your other devices will be logged out.</p>
        <label>Current password<input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" autoFocus required /></label>
        <label>New password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={6} required /><small>At least 6 characters</small></label>
        {error && <div className="alert" role="alert">{error}</div>}
        <div className="actions"><button className="primary" disabled={busy}>{busy ? "Saving…" : "Change password"}</button><button type="button" onClick={onClose}>Cancel</button></div>
      </form>
    </div>
  );
}
