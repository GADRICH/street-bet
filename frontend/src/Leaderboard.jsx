import { useEffect, useState } from "react";
import { api } from "./api.js";

const TABS = [["rating", "Rating"], ["richest", "Richest"], ["bankroll", "Biggest bankroll"]];

export default function Leaderboard({ me }) {
  const [board, setBoard] = useState("rating");
  const [data, setData] = useState({ board: null, rows: null });
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setError("");
    api("GET", `/api/leaderboard?board=${board}`)
      .then((rows) => { if (!cancelled) setData({ board, rows }); })
      .catch((e) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [board]);

  // Only show rows that belong to the selected tab (old rows have different fields).
  const rows = data.board === board ? data.rows : null;
  const value = (r) => (board === "rating" ? r.rating : board === "richest" ? `₦${(r.worth ?? 0).toLocaleString()}` : `₦${(r.best_chips ?? 0).toLocaleString()}`);

  return (
    <div className="board">
      <h1>Leaderboard</h1>
      <div className="tabs">
        {TABS.map(([id, label]) => <button key={id} className={board === id ? "on" : ""} onClick={() => setBoard(id)}>{label}</button>)}
      </div>
      {error && <div className="alert">{error}</div>}
      {!rows && !error && <p className="muted">Loading…</p>}
      {rows && !rows.length && <p className="muted">Nobody here yet. Finish a match to get on the board.</p>}
      <ol>
        {(rows || []).map((r) => (
          <li key={r.username} className={r.username.toLowerCase() === me.toLowerCase() ? "me" : ""}>
            <span className="rank">{r.rank}</span><span className="name">{r.username}</span>
            <span className="rec">{r.wins}W / {r.matches} played</span>
            <span className="pts">{value(r)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
