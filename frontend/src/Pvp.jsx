import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { sfx } from "./sound.js";
import Icon from "./Icon.jsx";
import ChatBox from "./Chat.jsx";
import { Confetti } from "./Game.jsx";
import { SHARE_NOTE, shareResult } from "./share.js";
import { ChipTray, NumberRow, RoundSplash, Stack, naira, useCountUp } from "./Table.jsx";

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

  const myBank = useCountUp(v?.me.chips ?? 0), oppBank = useCountUp(v?.opp.chips ?? 0);
  if (!v) return <p className="muted">{err || "Loading…"}</p>;
  const playing = v.status === "playing";
  const low = Math.min(v.min_stake, v.me.chips);  // the stake may be 0 in the tray, but Lock in needs at least this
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
      <div className="arena table-zone">
      {last && v.status === "playing" && last.me.delta > 0 && <Confetti key={last.round} n={24} />}
      {r?.winner === "me" && <Confetti n={70} />}
      {v.status === "playing" && <RoundSplash round={v.round} rounds={v.rounds} sub={`Duel with ${v.opp.name}`} />}
      <div className="topbar">
        <button className="link" onClick={onExit}><Icon name="back" size={16} /> Back</button>
        <div className="pips">{Array.from({ length: v.rounds }, (_, i) => { const l = v.log[i]; return <i key={i} className={l ? (l.me.delta > 0 ? "w" : "l") : i === v.round - 1 && v.status === "playing" ? "now" : ""} />; })}</div>
        <span className="rnd">Duel · Round {Math.min(v.round, v.rounds)}/{v.rounds}<span className="rnd-x"> · {naira(v.buyin)}</span></span>
      </div>
      <div className="table-body">
      {/* The friend's seat */}
      <section className="seat">
        <div className="seat-face"><Icon name="duel" size={40} /></div>
        <div className="plate">
          <span className="name">{v.opp.name} {playing && v.opp.locked && <span className="token"><Icon name="check" size={12} /> LOCKED</span>}</span>
          <span className="bankroll">{naira(oppBank)}</span>
        </div>
      </section>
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

      {playing && (
        <section className="felt">
          <NumberRow mode={v.me.locked ? "wait" : "bet"} pick={pick} onPick={setPick} markers={pick ? { [pick]: <span className="token">YOU</span> } : {}} />
          <div className="pot">
            <Stack key={`o${v.round}`} hidden label={v.opp.name} className={v.opp.locked ? "" : "ghost"} />
            <Stack key={`m${v.round}`} amount={stake} unit={v.min_stake} label="You" className={v.me.locked ? "" : "ghost"} />
          </div>
        </section>
      )}

      {/* Your side of the table */}
      {playing && (
        <section className="hand">
          <div className="me-row">
            <span className="who"><Icon name="user" size={18} /> YOU</span>
            <span className="bankroll">{naira(myBank)}</span>
          </div>
          <div className="tug" aria-hidden="true"><span style={{ width: `${Math.round((v.me.chips / Math.max(1, v.me.chips + v.opp.chips)) * 100)}%` }} /></div>
          <div className="stake-read"><small>Time to lock in</small><small>{v.seconds_left ?? 0}s</small></div>
          <div className="timer" aria-label="Time left"><span style={{ width: `${((v.seconds_left ?? 0) / TURN) * 100}%` }} /></div>
          {v.me.locked ? <p className="waiting">Locked in. Waiting for {v.opp.name}… ({v.seconds_left}s, then an automatic minimum bet)</p> : (
            <>
              <div className="stake-read"><span>Your stake</span><output>{naira(stake)}</output></div>
              <ChipTray unit={v.min_stake} stake={stake} setStake={setStake} max={v.me.chips} min={low} />
              <p className="payout">Hit it: <b className="pos">+{naira(stake * 4)}</b> · Miss: <b className="neg">{naira(-stake)}</b></p>
              {err && <div className="alert" role="alert">{err}</div>}
              <button className="primary big press" disabled={busy || !pick || stake < low} onClick={() => call("play", { pick, stake }, (d) => { sfx("lock"); setV(d); })}>
                {!pick ? "Pick a number first" : stake < low ? `Add chips (min ${naira(low)})` : `Lock in ${naira(stake)} on ${pick}`}
              </button>
            </>
          )}
          {sure ? <button className="link" onClick={() => call("leave")}>Really concede? You lose rating but keep your chips.</button> : <button className="link" onClick={() => setSure(true)}>Concede the duel</button>}
        </section>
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
      </div>
      </div>
      <ChatBox friend={friend} notify={notify} onRefresh={onRefresh} openDuel={openDuel} compact />
    </div>
  );
}
