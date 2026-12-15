import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { sfx } from "./sound.js";
import Icon from "./Icon.jsx";
import ChatBox from "./Chat.jsx";
import { Confetti } from "./Game.jsx";
import { SHARE_NOTE, shareResult } from "./share.js";

const naira = (n) => `${n < 0 ? "−" : ""}₦${Math.abs(n).toLocaleString()}`;
const signed = (n) => (n > 0 ? `+${naira(n)}` : naira(n));
const TURN = 45;
const REACTIONS = [["👏", "Clap"], ["🔥", "Fire"], ["😮", "Wow"], ["😂", "Laugh"], ["🤯", "Mind blown"], ["💯", "Hundred"], ["🙌", "Praise"], ["😭", "Crying"]];

// Reactions float up the screen like in a video call. Each player sees their own at once and the other's on the next update.
function useReactions(id, v, opp) {
  const [floats, setFloats] = useState([]);
  const seen = useRef(null), lastTap = useRef(0);
  const show = (emoji, who) => {
    const key = Math.random();
    setFloats((f) => [...f.slice(-11), { key, emoji, who, left: 8 + Math.random() * 30, drift: Math.round(Math.random() * 40 - 20) }]);
    setTimeout(() => setFloats((f) => f.filter((x) => x.key !== key)), 3200);
  };
  useEffect(() => {
    const list = v?.reactions;
    if (!list) return;
    if (!seen.current) { seen.current = new Set(list.map((r) => r.id)); return; }  // older ones from before the page opened
    list.forEach((r) => { if (!seen.current.has(r.id)) { seen.current.add(r.id); if (!r.mine) show(r.emoji, opp); } });
  }, [v]);
  const send = (emoji) => {
    const now = Date.now();
    if (now - lastTap.current < 450) return;
    lastTap.current = now;
    show(emoji, "You");
    api("POST", `/api/pvp/${id}/react`, { emoji }).catch(() => {});  // a lost reaction isn't worth an error message
  };
  return { floats, send };
}

export default function Pvp({ id, notify, onExit, onRefresh, openDuel }) {
  const [v, setV] = useState(null);
  const [pick, setPick] = useState(null);
  const [stake, setStake] = useState(0);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const ref = useRef(null);
  ref.current = v;
  const { floats, send: react } = useReactions(id, v, v?.opp.name);

  useEffect(() => {
    let alive = true;
    const tick = () => api("GET", `/api/pvp/${id}`).then((d) => { if (alive) setV(d); }).catch((e) => alive && setErr(e.message));
    tick();
    const t = setInterval(() => { if (!["declined", "cancelled"].includes(ref.current?.status)) tick(); }, 1500);  // "done" too, for reactions on the final screen
    return () => { alive = false; clearInterval(t); };
  }, [id]);

  useEffect(() => { if (v?.status === "done") { onRefresh(); sfx(v.result.winner === "me" ? "win" : "lose"); } }, [v?.status]);
  useEffect(() => { setPick(null); if (v) setStake((s) => Math.min(Math.max(s || v.min_stake * 2, v.min_stake), v.me.chips)); }, [v?.round]);
  const last = v?.log.at(-1);
  useEffect(() => { if (last) sfx(last.me.delta > 0 ? "hit" : "miss"); }, [v?.log.length]);

  async function call(path, body, setter = setV) {
    setBusy(true); setErr("");
    try { setter(await api("POST", `/api/pvp/${id}/${path}`, body)); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  if (!v) return <p className="muted">{err || "Loading…"}</p>;
  const quick = [...new Set([0.1, 0.25, 0.5].map((p) => Math.round((v.buyin * p) / v.min_stake) * v.min_stake))].filter((q) => q >= v.min_stake && q < v.me.chips);
  const friend = { username: v.opp.name, online: true };

  if (["declined", "cancelled"].includes(v.status)) {
    return <div className="final"><h2>Duel {v.status}</h2><p className="muted">Your buy-in was refunded.</p><button className="primary" onClick={onExit}>Back</button></div>;
  }
  if (v.status === "invited") {
    return (
      <div className="final">
        <h2>Waiting for {v.opp.name}…</h2>
        <p className="muted">{naira(v.buyin)} buy-in. They'll see your challenge in chat. Your money is held until they answer.</p>
        <div className="actions"><button onClick={onExit}>Back</button>{v.host && <button onClick={async () => { await call("cancel", null, () => {}); onExit(); }}>Cancel challenge</button>}</div>
      </div>
    );
  }

  const r = v.result;
  return (
    <div className="arena">
      {last && v.status === "playing" && last.me.delta > 0 && <Confetti key={last.round} n={24} />}
      {r?.winner === "me" && <Confetti n={70} />}
      <div className="topbar">
        <button className="link" onClick={onExit}><Icon name="back" size={16} /> Back</button>
        <div className="pips">{Array.from({ length: v.rounds }, (_, i) => { const l = v.log[i]; return <i key={i} className={l ? (l.me.delta > 0 ? "w" : "l") : i === v.round - 1 && v.status === "playing" ? "now" : ""} />; })}</div>
        <span className="rnd">Duel · Round {Math.min(v.round, v.rounds)}/{v.rounds} · {naira(v.buyin)}</span>
      </div>
      <div className="scores">
        <div className="bank me"><span className="who"><Icon name="user" size={16} /> YOU {v.me.locked && v.status === "playing" ? <><Icon name="check" size={14} /> locked</> : ""}</span><b>{naira(v.me.chips)}</b></div>
        <div className="vs">VS</div>
        <div className="bank"><span className="who"><Icon name="duel" size={16} /> {v.opp.name} {v.opp.locked && v.status === "playing" ? <><Icon name="check" size={14} /> locked</> : ""}</span><b>{naira(v.opp.chips)}</b></div>
      </div>
      <div className="tug"><span style={{ width: `${Math.round((v.me.chips / Math.max(1, v.me.chips + v.opp.chips)) * 100)}%` }} /></div>
      <div className="react-bar" role="group" aria-label={`React to ${v.opp.name}`}>
        {REACTIONS.map(([e, label]) => <button key={e} onClick={() => react(e)} title={label} aria-label={label}>{e}</button>)}
      </div>
      <div className="floats" aria-live="polite">
        {floats.map((f) => (
          <div key={f.key} className="float" style={{ left: `${f.left}%`, "--drift": `${f.drift}px` }}>
            <span className="e">{f.emoji}</span><span className="who">{f.who}</span>
          </div>
        ))}
      </div>

      {last && (
        <div className={`banner ${last.me.delta > 0 ? "won" : "lost"}`}>
          <b>{signed(last.me.delta)}</b>
          <span>Round {last.round}: number was {last.hidden}. You picked {last.me.pick} ({naira(last.me.stake)}). {v.opp.name} picked {last.opp.pick} ({signed(last.opp.delta)}).</span>
        </div>
      )}

      {v.status === "playing" && (
        <div className="picker">
          <div className="timer" aria-label="Time left"><span style={{ width: `${((v.seconds_left ?? 0) / TURN) * 100}%` }} /></div>
          {v.me.locked ? <p className="center muted">Locked in. Waiting for {v.opp.name}… ({v.seconds_left}s, then an automatic minimum bet)</p> : (
            <>
              <h3>Pick your number</h3>
              <div className="balls">{[1, 2, 3, 4, 5].map((n) => <button key={n} className={`ball ${pick === n ? "sel" : ""}`} onClick={() => { setPick(n); sfx("click"); }}>{n}</button>)}</div>
              <div className="stake">
                <div className="line"><span>Your stake</span><output>{naira(stake)}</output></div>
                <input type="range" min={Math.min(v.min_stake, v.me.chips)} max={v.me.chips} step="5" value={stake} onChange={(e) => setStake(+e.target.value)} aria-label="Stake" />
                <div className="chips">{quick.map((q) => <button key={q} onClick={() => setStake(q)}>{naira(q)}</button>)}<button onClick={() => setStake(v.me.chips)}>All in</button></div>
                <p className="payout">Hit it: <b>+{naira(stake * 4)}</b> · Miss: <b>{naira(-stake)}</b></p>
              </div>
              {err && <div className="alert" role="alert">{err}</div>}
              <button className="primary big" disabled={busy || !pick} onClick={() => call("play", { pick, stake })}>{pick ? `Lock in ${naira(stake)} on ${pick}` : "Pick a number first"}</button>
            </>
          )}
          {sure ? <button className="link" onClick={() => call("leave")}>Really concede? You lose rating but keep your chips.</button> : <button className="link" onClick={() => setSure(true)}>Concede the duel</button>}
        </div>
      )}

      {v.status === "done" && (
        <div className={`final ${r.winner === "me" ? "won" : r.winner === "opp" ? "lost" : ""}`}>
          <h2>{r.winner === "me" ? "You win the duel!" : r.winner === "opp" ? `${v.opp.name} wins` : "It's a draw!"}</h2>
          <p className="big">{naira(v.me.chips)} <span>vs</span> {naira(v.opp.chips)}</p>
          <p className="rating">{r.rating_delta >= 0 ? "+" : "−"}{Math.abs(r.rating_delta)} rating{r.purse ? ` · purse +${naira(r.purse)}` : ""}</p>
          <p className="muted">Your chips were paid into your wallet.</p>
          <div className="actions">
            <button onClick={async () => {
              const o = v.opp.name, won = r.winner === "me", score = `${naira(v.me.chips)} vs ${naira(v.opp.chips)}`;
              const res = await shareResult({ headline: won ? `I beat ${o} in a duel!` : r.winner === "opp" ? `${o} won our duel` : `Our duel was a draw`, score,
                detail: "Duel on Street Bet", pick: v.log.at(-1)?.hidden }, won ? `I just beat ${o} in a Street Bet duel 🎉 ${score}. Who's next?` : `I just played a duel on Street Bet. Add me and challenge me!`);
              if (SHARE_NOTE[res]) notify(SHARE_NOTE[res], "share");
            }}><Icon name="share" size={16} /> Share my result</button>
            <button className="primary" onClick={onExit}>Back to lobby</button>
          </div>
        </div>
      )}
      {err && v.status !== "playing" && <div className="alert">{err}</div>}
      <ChatBox friend={friend} notify={notify} onRefresh={onRefresh} openDuel={openDuel} compact />
    </div>
  );
}
