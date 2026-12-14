import { useEffect, useState } from "react";
import { api } from "./api.js";
import Icon from "./Icon.jsx";
import ChatBox from "./Chat.jsx";

export default function Friends({ notify, onRefresh, openDuel }) {
  const [data, setData] = useState({ friends: [], incoming: [], outgoing: [] });
  const [sel, setSel] = useState(null);
  const [name, setName] = useState("");
  const [hits, setHits] = useState([]);
  const [err, setErr] = useState("");

  const load = () => api("GET", "/api/friends").then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (name.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(() => api("GET", `/api/users/search?q=${encodeURIComponent(name.trim())}`).then(setHits).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [name]);

  async function add(n) {
    setErr("");
    try {
      const r = await api("POST", "/api/friends", { username: n });
      notify(r.status === "accepted" ? `You and ${n} are now friends!` : `Request sent to ${n}`);
      setName(""); setHits([]); load(); onRefresh();
    } catch (e) { setErr(e.message); }
  }
  async function respond(id, accept) {
    try { await api("POST", `/api/friends/${id}/respond`, { accept }); load(); onRefresh(); } catch (e) { setErr(e.message); }
  }
  const friend = data.friends.find((f) => f.username === sel);

  return (
    <div className={`fr-grid ${sel ? "has-sel" : ""}`}>
      <aside className="fr-list">
        <h1>Friends</h1>
        <div className="addbox">
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && add(name.trim())} placeholder="Add a friend by username" aria-label="Friend username" />
          <button className="primary" disabled={!name.trim()} onClick={() => add(name.trim())}>Add</button>
        </div>
        {hits.length > 0 && <ul className="hits">{hits.map((h) => <li key={h}><span>{h}</span><button onClick={() => add(h)}>Add</button></li>)}</ul>}
        {err && <div className="alert">{err}</div>}
        {data.incoming.length > 0 && (
          <>
            <h3>Requests</h3>
            <ul className="hits">{data.incoming.map((r) => (
              <li key={r.id}><span>{r.username}</span>
                <span><button onClick={() => respond(r.id, true)}>Accept</button> <button onClick={() => respond(r.id, false)}>Decline</button></span></li>
            ))}</ul>
          </>
        )}
        <h3>Your friends ({data.friends.length})</h3>
        {!data.friends.length && <p className="muted">No friends yet. Add someone to chat, lend money and play duels.</p>}
        <ul className="flist">
          {data.friends.map((f) => (
            <li key={f.username}>
              <button className={sel === f.username ? "on" : ""} onClick={() => setSel(f.username)}>
                <i className={`dot ${f.online ? "on" : ""}`} /><b>{f.username}</b><small><Icon name="star" size={13} /> {f.rating}</small>
                {f.unread > 0 && <span className="badge">{f.unread}</span>}
              </button>
            </li>
          ))}
        </ul>
        {data.outgoing.length > 0 && <p className="muted small">Waiting for: {data.outgoing.join(", ")}</p>}
      </aside>
      <section className="fr-chat">
        {friend
          ? <ChatBox key={friend.username} friend={friend} notify={notify} onRefresh={onRefresh} openDuel={openDuel} onBack={() => setSel(null)} />
          : <div className="empty">Pick a friend to chat, send money, ask for a loan or challenge them to a duel.</div>}
      </section>
    </div>
  );
}
