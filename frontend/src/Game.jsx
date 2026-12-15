import { useEffect, useMemo, useState } from "react";
import { api } from "./api.js";
import { sfx } from "./sound.js";
import Icon, { EVENT_ICON } from "./Icon.jsx";
import Portrait from "./Portrait.jsx";
import AdSlot from "./AdSlot.jsx";
import { SHARE_NOTE, shareResult } from "./share.js";

const naira = (n) => `${n < 0 ? "−" : ""}₦${Math.abs(n).toLocaleString()}`;
const signed = (n) => (n > 0 ? `+${naira(n)}` : naira(n));
const GIST = [["tease", "Tease"], ["beg", "Beg"], ["boast", "Boast"], ["respect", "Respect"]];

function useTypewriter(text) {
  const [out, setOut] = useState("");
  useEffect(() => {
    setOut("");
    if (!text) return;
    let i = 0;
    const t = setInterval(() => { i++; setOut(text.slice(0, i)); if (i >= text.length) clearInterval(t); }, 20);
    return () => clearInterval(t);
  }, [text]);
  return out;
}

export function Confetti({ n = 36 }) {
  const bits = useMemo(() => Array.from({ length: n }, (_, i) => ({
    l: Math.random() * 100, d: Math.random() * 0.6, c: ["var(--accent)", "var(--green)", "var(--ball)", "var(--ink)"][i % 4],
  })), [n]);
  return <div className="confetti" aria-hidden="true">{bits.map((b, i) => <i key={i} style={{ left: `${b.l}%`, background: b.c, animationDelay: `${b.d}s` }} />)}</div>;
}

const BUYINS = [500, 1000, 2500, 5000];

function Lobby({ me, onStart, onResume, onCashout, onOpenDuel, goto, busy, error }) {
  const [opps, setOpps] = useState([]);
  const wallet = me.user.wallet;
  const affordable = BUYINS.filter((b) => b <= wallet);
  const [buyin, setBuyin] = useState(affordable.includes(1000) ? 1000 : affordable[affordable.length - 1] || 500);
  useEffect(() => { api("GET", "/api/opponents").then(setOpps).catch(() => {}); }, []);
  return (
    <div className="lobby">
      <h1>Pick your rival</h1>
      {me.pvp && (
        <div className="resume">
          <p><Icon name="duel" /> Duel with <b>{me.pvp.opponent}</b> {me.pvp.status === "invited" ? "(waiting for an answer)" : "is in progress"}.</p>
          <button className="primary" onClick={() => onOpenDuel(me.pvp.id)}>Open duel</button>
        </div>
      )}
      {me.active ? (
        <div className="resume">
          <p>Match in progress against <b>{me.active.opponent}</b> (round {me.active.round} of 5).</p>
          <div className="actions"><button className="primary" onClick={onResume}>Resume match</button><button onClick={onCashout}>Cash out</button></div>
        </div>
      ) : wallet < 500 ? (
        <div className="resume broke">
          <p><Icon name="alert" /> You're broke! You need at least ₦500 to sit at a table.</p>
          <button className="primary" onClick={() => goto("wallet")}>Get money: daily bonus, bank or a friend</button>
        </div>
      ) : (
        <>
          <div className="buyins"><span>Buy-in</span>
            {BUYINS.map((b) => <button key={b} className={buyin === b ? "on" : ""} disabled={b > wallet} onClick={() => setBuyin(b)}>{naira(b)}</button>)}
          </div>
          <div className="opps">
            {opps.map((o) => (
              <button key={o.key} className="opp" disabled={busy} onClick={() => onStart(o.key, buyin)}>
                <Portrait who={o.key} size={88} />
                <strong>{o.name}</strong>
                <p>{o.blurb}</p>
                <span className="tag"><span className="level" role="img" aria-label={`Difficulty ${o.level} of 3`}>{[1, 2, 3].map((n) => <i key={n} className={n <= o.level ? "on" : ""} />)}</span> Win = +{o.win} rating</span>
              </button>
            ))}
          </div>
        </>
      )}
      {error && <div className="alert">{error}</div>}
      <ul className="rules">
        <li><b>1.</b> Your buy-in leaves your wallet and becomes your bankroll. The rival matches it.</li>
        <li><b>2.</b> Pick a number from 1 to 5 and stake chips. Hit it and win <b>4×</b>. Miss and you lose the stake.</li>
        <li><b>3.</b> After 5 rounds you <b>cash out</b> your chips into your wallet. Win the match for a 10% purse. Cash out early any time.</li>
        <li><b>4.</b> Once per match: <b>Juju</b> crosses out 2 wrong numbers, <b>Shield</b> saves you if you miss.</li>
        <li><b>5.</b> Twists: <b>Jackpot</b> pays more, <b>Owambe</b> adds a 10% bonus, <b>NEPA</b> hides the rival's stake. Challenge a friend to a duel from the Friends tab.</li>
      </ul>
      <p className="fine">Play money only. No real betting.</p>
      <AdSlot place="app" />
    </div>
  );
}

function Tile({ label, value, hit }) {
  return <div className={`tile ${hit ? "hit" : ""}`}><small>{label}</small><b key={String(value)}>{value}</b></div>;
}

function Match({ initial, onExit, onStats, onRematch, notify }) {
  const [match, setMatch] = useState(initial);
  const [pending, setPending] = useState(null);
  const [result, setResult] = useState(null);
  const [phase, setPhase] = useState(initial.status === "playing" ? "bet" : "final");
  const [pick, setPick] = useState(null);
  const [stake, setStake] = useState(Math.min(initial.min_stake * 2, initial.chips));
  const [shield, setShield] = useState(false);
  const [line, setLine] = useState(initial.intro);
  const [spin, setSpin] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const cur = phase === "result" && pending ? pending : match;
  const opp = match.opponent;
  const typed = useTypewriter(line);
  const mult = (match.juju_active ? 2.5 : 4) + (match.event?.key === "jackpot" ? 1 : 0);
  const pct = Math.round((cur.chips / Math.max(1, cur.chips + cur.ai_chips)) * 100);

  useEffect(() => { setStake((s) => Math.max(Math.min(match.min_stake, match.chips), Math.min(s, match.chips))); }, [match.chips]);

  useEffect(() => {
    if (phase === "think") {
      setLine(result.think);
      const t = setTimeout(() => setPhase("reveal"), 1900);
      return () => clearTimeout(t);
    }
    if (phase === "reveal") {
      let k = 0;
      const iv = setInterval(() => { setSpin(1 + Math.floor(Math.random() * 5)); if (k++ % 3 === 0) sfx("tick"); }, 80);
      const t = setTimeout(() => {
        clearInterval(iv); setPhase("result"); setLine(result.taunt);
        sfx(result.delta > 0 ? "hit" : result.delta < 0 ? "miss" : "click");
      }, 1600);
      return () => { clearInterval(iv); clearTimeout(t); };
    }
  }, [phase]);

  async function lockIn() {
    setBusy(true); setError("");
    try {
      const d = await api("POST", `/api/matches/${match.id}/play`, { pick, stake, shield });
      setResult(d.result); setPending(d.match); setPhase("think");
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  async function useJuju() {
    setError("");
    try {
      const m = await api("POST", `/api/matches/${match.id}/juju`);
      setMatch(m); sfx("click");
      if (m.eliminated.includes(pick)) setPick(null);
    } catch (e) { setError(e.message); }
  }

  async function gist(kind) {
    setBusy(true); setError("");
    try { setLine((await api("POST", `/api/matches/${match.id}/gist`, { kind })).reply); sfx("click"); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  function next() {
    const m = pending;
    setMatch(m); setPending(null); setResult(null); setPick(null); setShield(false); setError("");
    setLine(m.intro);
    if (m.status === "playing") setPhase("bet");
    else { setPhase("final"); onStats(); sfx(m.status === "won" ? "win" : m.status === "lost" ? "lose" : "click"); }
  }

  async function share() {
    const s = match.status, o = opp.name, last = match.log[match.log.length - 1];
    const headline = s === "won" ? `I beat ${o}!` : s === "lost" ? `${o} beat me this time` : s === "draw" ? `I drew with ${o}` : `I cashed out against ${o}`;
    const message = s === "won" ? `I just beat ${o} on Street Bet 🎉 ${naira(match.chips)} vs ${naira(match.ai_chips)}. Can you do better?`
      : `I just played ${o} on Street Bet. It's a free number guessing game with play naira. Can you beat ${o}?`;
    const res = await shareResult({ headline, score: `${naira(match.chips)} vs ${naira(match.ai_chips)}`, pick: last?.hidden,
      detail: s === "won" ? `Won ${naira(match.chips + match.purse)} in play money` : "Free game with play naira" }, message);
    if (SHARE_NOTE[res]) notify(SHARE_NOTE[res], "share");
  }

  async function cashOut() {
    setError("");
    try { setMatch(await api("POST", `/api/matches/${match.id}/cashout`)); setPhase("final"); setLine(`Cashed out ${naira(match.chips)}. Wise or scared? Time go tell.`); onStats(); sfx("click"); }
    catch (e) { setError(e.message); }
  }

  const bank = (who, amount, icon, me) => (
    <div className={`bank ${me ? "me" : ""}`}><span className="who">{icon} {who}</span><b>{naira(amount)}</b></div>
  );
  const quick = [...new Set([0.1, 0.25, 0.5].map((p) => Math.round((match.buyin * p) / match.min_stake) * match.min_stake))].filter((q) => q >= match.min_stake && q < match.chips);

  return (
    <div className="arena">
      {phase === "result" && result.delta > 0 && <Confetti key={result.round} />}
      {phase === "final" && match.status === "won" && <Confetti n={70} />}

      <div className="topbar">
        <button className="link" onClick={onExit}><Icon name="back" size={16} /> Lobby</button>
        <div className="pips" aria-label="Round progress">
          {Array.from({ length: cur.rounds }, (_, i) => {
            const l = cur.log[i];
            return <i key={i} className={l ? (l.delta > 0 ? "w" : l.delta < 0 ? "l" : "d") : i === cur.round - 1 && phase !== "final" ? "now" : ""} />;
          })}
        </div>
        <span className="rnd">Round {cur.round}/{cur.rounds} · Buy-in {naira(match.buyin)}</span>
      </div>

      <div className="scores">
        {bank("YOU", cur.chips, <Icon name="user" size={16} />, true)}
        <div className="vs">VS</div>
        {bank(opp.name, cur.ai_chips, <Portrait who={opp.key} size={24} />, false)}
      </div>
      <div className="tug" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>

      {match.event && phase === "bet" && (
        <div className="event"><span><Icon of={EVENT_ICON[match.event.key]} size={26} /></span><div><b>{match.event.title}</b><small>{match.event.desc}</small></div></div>
      )}

      <div className="bubble">
        <Portrait who={opp.key} size={60} />
        <p>{typed}<b className="caret" /></p>
        {phase === "bet" && <span className="aibet">betting {match.ai_stake == null ? "₦???" : naira(match.ai_stake)}</span>}
      </div>

      {phase === "bet" && (
        <div className="gist">
          <span>Gist the rival:</span>
          {GIST.map(([k, label]) => <button key={k} onClick={() => gist(k)} disabled={busy}><Icon name={k} size={15} /> {label}</button>)}
        </div>
      )}

      {phase === "bet" && (
        <div className="picker">
          <h3>Pick your number</h3>
          <div className="balls">
            {[1, 2, 3, 4, 5].map((n) => {
              const out = match.eliminated.includes(n);
              return <button key={n} disabled={out} className={`ball ${pick === n ? "sel" : ""} ${out ? "out" : ""}`} onClick={() => { setPick(n); sfx("click"); }}>{out ? <Icon name="close" size={24} /> : n}</button>;
            })}
          </div>
          <div className="stake">
            <div className="line"><span>Your stake</span><output>{naira(stake)}</output></div>
            <input type="range" min={Math.min(match.min_stake, match.chips)} max={match.chips} step="5" value={stake} onChange={(e) => setStake(+e.target.value)} aria-label="Stake" />
            <div className="chips">
              {quick.map((q) => <button key={q} onClick={() => setStake(q)}>{naira(q)}</button>)}
              <button onClick={() => setStake(match.chips)}>All in</button>
            </div>
            <p className="payout">Hit it: <b>+{naira(Math.round(stake * mult))}</b> · Miss: <b>{shield ? "₦0 (shield)" : naira(-stake)}</b></p>
          </div>
          <div className="powers">
            <button className="power" onClick={useJuju} disabled={match.juju_left < 1 || match.juju_active}>
              <span><Icon name="juju" /> Juju</span> <small>{match.juju_active ? "active: cheaper odds, lower payout" : match.juju_left ? "cross out 2 wrong numbers" : "used"}</small>
            </button>
            <button className={`power ${shield ? "on" : ""}`} onClick={() => setShield(!shield)} disabled={match.shield_left < 1}>
              <span><Icon name="shield" /> Shield</span> <small>{match.shield_left < 1 ? "used" : shield ? "armed: lose nothing on a miss" : "tap to arm"}</small>
            </button>
          </div>
          {error && <div className="alert" role="alert">{error}</div>}
          <button className="primary big" disabled={busy || !pick} onClick={lockIn}>{pick ? `Lock in ${naira(stake)} on ${pick}` : "Pick a number first"}</button>
          <button className="link" onClick={cashOut}>Cash out {naira(match.chips)} and leave the table</button>
        </div>
      )}

      {["think", "reveal", "result"].includes(phase) && result && (
        <div className="stage">
          <div className="tiles">
            <Tile label="You" value={result.pick} hit={phase === "result" && result.pick === result.hidden} />
            <Tile label={opp.name} value={phase === "think" ? "?" : result.ai_guess} hit={phase === "result" && result.ai_guess === result.hidden} />
            <Tile label="The number" value={phase === "think" ? "?" : phase === "reveal" ? spin : result.hidden} />
          </div>
          {phase === "think" && <p className="muted center">Locked in {naira(result.stake)}. Wait for am…</p>}
          {phase === "result" && (
            <>
              <div className={`banner ${result.delta > 0 ? "won" : result.delta < 0 ? "lost" : "even"}`}>
                <b>{result.shielded ? "Shield saved you! ₦0" : signed(result.delta)}</b>
                <span>{opp.name}: {signed(result.ai_delta)}</span>
              </div>
              <button className="primary big" onClick={next}>{pending.status === "playing" ? <>Next round <Icon name="next" /></> : "See final result"}</button>
            </>
          )}
        </div>
      )}

      {phase === "final" && (
        <div className={`final ${match.status}`}>
          <h2>{match.status === "cashed" ? "You cashed out" : match.status === "won" ? "You win the match!" : match.status === "lost" ? `${opp.name} wins` : "It's a draw!"}</h2>
          <p className="big">{naira(match.chips)} <span>vs</span> {naira(match.ai_chips)}</p>
          {match.status !== "cashed" && <p className="rating">{match.rating_delta >= 0 ? "+" : "−"}{Math.abs(match.rating_delta)} rating</p>}
          <p className="rating">{match.status === "won" ? `Winner's purse +${naira(match.purse)} · ${naira(match.chips + match.purse)} paid into your wallet` : `${naira(match.chips)} paid into your wallet`}</p>
          <ul className="log">
            {match.log.map((l) => (
              <li key={l.round} className={l.delta > 0 ? "w" : l.delta < 0 ? "l" : ""}>
                <span>R{l.round}</span><span>picked {l.pick}, number {l.hidden}</span><b>{signed(l.delta)}</b>
              </li>
            ))}
          </ul>
          <div className="actions"><button onClick={onExit}>Lobby</button><button onClick={share}><Icon name="share" size={16} /> Share my result</button><button className="primary" onClick={() => onRematch(opp.key, match.buyin)}>Rematch</button></div>
        </div>
      )}
    </div>
  );
}

export default function Game({ me, onStats, goto, openDuel, notify }) {
  const [match, setMatch] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function start(opponent, buyin) {
    setBusy(true); setError("");
    try { setMatch(await api("POST", "/api/matches", { opponent, buyin })); onStats(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function cashout() {
    try { await api("POST", `/api/matches/${me.active.id}/cashout`); onStats(); }
    catch (e) { setError(e.message); }
  }
  const exit = () => { setMatch(null); onStats(); };

  if (!match) return <Lobby me={me} busy={busy} error={error} goto={goto} onStart={start} onResume={() => start("mama", 500)} onCashout={cashout} onOpenDuel={openDuel} />;
  return <Match key={match.id} initial={match} onExit={exit} onStats={onStats} notify={notify} onRematch={(k, b) => { setMatch(null); start(k, b); }} />;
}
