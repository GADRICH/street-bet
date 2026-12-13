import { useEffect, useState } from "react";
import { api } from "./api.js";

export default function Trophies() {
  const [list, setList] = useState(null);
  useEffect(() => { api("GET", "/api/achievements").then(setList).catch(() => setList([])); }, []);
  if (!list) return <p className="muted">Loading…</p>;
  const got = list.filter((a) => a.unlocked).length;
  return (
    <div className="trophies">
      <h1>Trophies</h1>
      <p className="muted">{got} of {list.length} unlocked. Each one pays a reward into your wallet.</p>
      <div className="tbar"><span style={{ width: `${(got / list.length) * 100}%` }} /></div>
      <div className="tgrid">
        {list.map((a) => (
          <div key={a.key} className={`trophy ${a.unlocked ? "on" : ""}`}>
            <span className="ticon">{a.unlocked ? a.emoji : "🔒"}</span>
            <b>{a.title}</b>
            <small>{a.desc}</small>
            <span className="tag">{a.unlocked ? "Unlocked" : `+₦${a.reward.toLocaleString()}`}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
