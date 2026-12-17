import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api.js";
import { sfx } from "./sound.js";
import Icon, { EVENT_ICON } from "./Icon.jsx";
import Portrait from "./Portrait.jsx";
import AdSlot from "./AdSlot.jsx";
import { SHARE_NOTE, shareResult } from "./share.js";
import { ChipTray, CoinBurst, NumberRow, RoundSplash, Stack, reduceMotion, useCountUp } from "./Table.jsx";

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
    l: Math.random() * 100, d: Math.random() * 0.6, c: ["#ffc531", "var(--green)", "var(--ball)", "var(--accent)"][i % 4],
  })), [n]);
  return <div className="confetti" aria-hidden="true">{bits.map((b, i) => <i key={i} style={{ left: `${b.l}%`, background: b.c, animationDelay: `${b.d}s` }} />)}</div>;
}

const BUYINS = [500, 1000, 2500, 5000];
const short = (n) => `₦${n >= 1000 ? `${n / 1000}K` : n}`;
const LEVEL = { 1: "Easy", 2: "Wild", 3: "Boss" };

function Lobby({ me, onStart, onResume, onCashout, onOpenDuel, goto, busy, error, onStats, notify }) {
  const [opps, setOpps] = useState([]);
  const wallet = me.user.wallet;
  const affordable = BUYINS.filter((b) => b <= wallet);
  const [buyin, setBuyin] = useState(affordable.includes(1000) ? 1000 : affordable[affordable.length - 1] || 500);
  useEffect(() => { api("GET", "/api/opponents").then(setOpps).catch(() => {}); }, []);
  const [claiming, setClaiming] = useState(false);
  async function claim() {
    setClaiming(true);
    try { const r = await api("POST", "/api/daily/claim"); sfx("win"); notify?.(`+${naira(r.amount)} daily bonus (day ${r.streak})`, "calendar"); onStats?.(); }
    catch (e) { notify?.(e.message, "alert"); } finally { setClaiming(false); }
  }
  return (
    <div className="lobby">
      {me.daily?.ready && !me.user.is_guest && (
        <button className="bonus" disabled={claiming} onClick={claim}><Icon name="gift" /> Daily bonus ready: claim {naira(me.daily.amount)}</button>
      )}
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
          <div className="buyins" role="group" aria-label="Buy-in"><span>Buy-in</span>
            <div className="buyin-chips">
              {BUYINS.map((b, i) => <button key={b} className={`chip-btn t${[1, 2, 5, 10][i]} ${buyin === b ? "on" : ""}`} aria-pressed={buyin === b} aria-label={`Buy-in ${naira(b)}`}
                disabled={b > wallet} onClick={() => { setBuyin(b); sfx("chip"); }}>{short(b)}</button>)}
            </div>
          </div>
          <div className="opps">
            {opps.map((o) => (
              <button key={o.key} className={`opp rival-${o.key}`} disabled={busy} onClick={() => onStart(o.key, buyin)}>
                <Portrait who={o.key} size={92} />
                <span className="opp-text">
                  <small>Level {o.level} · {LEVEL[o.level]}</small>
                  <strong>{o.name}</strong>
                  <span className="blurb">{o.blurb}</span>
                  <span className="opp-foot"><span className="reward"><Icon name="star" size={15} /> +{o.win} rating</span><span className="play-tag">Play</span></span>
                </span>
              </button>
            ))}
          </div>
          <button className="duel-cta" onClick={() => goto("friends")}><Icon name="duel" /> Duel a friend</button>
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

const tone = (d) => (d > 0 ? "pos" : d < 0 ? "neg" : "");

function Match({ initial, onExit, onStats, onRematch, notify }) {
  const [match, setMatch] = useState(initial);
  const [pending, setPending] = useState(null);
  const [result, setResult] = useState(null);
  const [phase, setPhase] = useState(initial.status === "playing" ? "bet" : "final");
  const [pick, setPick] = useState(null);
  const [stake, setStake] = useState(Math.min(initial.min_stake * 2, initial.chips));
  const [shield, setShield] = useState(false);
  const [line, setLine] = useState(initial.intro);
  const [spin, setSpin] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fx, setFx] = useState(null);  // "hit" or "hurt" for the round just played

  const cur = phase === "result" && pending ? pending : match;
  const opp = match.opponent;
  const typed = useTypewriter(line);
  const said = useRef(null);  // on phones the bubble shows two lines, so follow the text as it types
  useEffect(() => { const el = said.current; if (el) el.scrollTop = el.scrollHeight; }, [typed]);
  const myBank = useCountUp(cur.chips), aiBank = useCountUp(cur.ai_chips);
  const mult = (match.juju_active ? 2.5 : 4) + (match.event?.key === "jackpot" ? 1 : 0);
  const low = Math.min(match.min_stake, match.chips);
  const pct = Math.round((cur.chips / Math.max(1, cur.chips + cur.ai_chips)) * 100);

  useEffect(() => { setStake((s) => Math.min(s, match.chips)); }, [match.chips]);

  useEffect(() => {
    if (phase === "think") {
      setLine(result.think);
      const t = setTimeout(() => setPhase("reveal"), 1700);
      return () => clearTimeout(t);
    }
    if (phase === "reveal") {
      // A light runs along the balls, slows down and lands on the hidden number.
      let k = 0, delay = 50, alive = true, t;
      const land = () => {
        setSpin(result.hidden); setPhase("result"); setLine(result.taunt);
        setFx(result.delta > 0 ? "hit" : result.delta < 0 ? "hurt" : null);
        sfx(result.delta > 0 ? "hit" : result.delta < 0 ? "miss" : "click");
      };
      const step = () => {
        if (!alive) return;
        setSpin((k++ % 5) + 1); sfx("tick");
        delay *= 1.18;
        t = setTimeout(delay < 360 ? step : land, delay);
      };
      if (reduceMotion()) land(); else step();
      return () => { alive = false; clearTimeout(t); };
    }
  }, [phase]);

  async function lockIn() {
    setBusy(true); setError("");
    try {
      const d = await api("POST", `/api/matches/${match.id}/play`, { pick, stake, shield });
      sfx("lock");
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
    setMatch(m); setPending(null); setResult(null); setPick(null); setShield(false); setError(""); setFx(null); setSpin(0);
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

  // How the rival looks right now.
  const mood = phase === "think" || phase === "reveal" ? "thinking"
    : phase === "final" ? (match.status === "won" ? "vexed" : match.status === "lost" ? "smug" : "")
    : phase !== "result" ? ""
    : result.ai_delta > 0 && result.delta <= 0 ? "smug"
    : result.delta > 0 && result.ai_delta <= 0 ? "vexed" : result.delta > 0 ? "shock" : "";

  const mode = phase === "bet" ? "bet" : phase === "think" ? "wait" : phase === "reveal" ? "spin" : "show";
  const shownPick = phase === "bet" ? pick : result?.pick;
  const markers = {};
  if (shownPick) markers[shownPick] = <span className="token">YOU</span>;
  if (phase === "result") {
    const mine = markers[result.ai_guess];
    markers[result.ai_guess] = <>{mine}<span className="token ai" title={opp.name}><Portrait who={opp.key} size={22} /></span></>;
  }
  const myStackCls = phase === "bet" ? "ghost" : phase !== "result" ? "" : result.delta > 0 || result.shielded ? "to-me" : "lose";
  const aiStackCls = phase !== "result" ? "" : result.ai_delta > 0 ? "to-ai" : "lose";

  return (
    <div className={`arena table-zone rival-${opp.key}`}>
      {phase === "final" && match.status === "won" && <Confetti n={70} />}
      {phase === "bet" && <RoundSplash round={match.round} rounds={match.rounds} sub={match.event?.title} />}
      {fx === "hurt" && <div className="hurt-flash" key={`f${result.round}`} aria-hidden="true" />}

      <div className="topbar">
        <button className="link" onClick={onExit}><Icon name="back" size={16} /> Lobby</button>
        <div className="pips" aria-label="Round progress">
          {Array.from({ length: cur.rounds }, (_, i) => {
            const l = cur.log[i];
            return <i key={i} className={l ? (l.delta > 0 ? "w" : l.delta < 0 ? "l" : "d") : i === cur.round - 1 && phase !== "final" ? "now" : ""} />;
          })}
        </div>
        <span className="rnd">Round {cur.round}/{cur.rounds}<span className="rnd-x"> · Buy-in {naira(match.buyin)}</span></span>
        {phase === "bet" && <button className="link cashout-top" onClick={cashOut} title={`Cash out ${naira(match.chips)} and leave the table`}>Cash out</button>}
      </div>

      <div className={`table-body ${fx === "hurt" ? "shake" : ""}`}>
        {/* The rival's seat */}
        <section className="seat">
          <div className={`seat-face ${mood}`}><Portrait who={opp.key} size={84} /></div>
          <div className="plate">
            <span className="name">{opp.name}</span>
            <span className="bankroll">{naira(aiBank)}</span>
          </div>
          <div className="speech">
            <p ref={said}>{typed}<b className="caret" /></p>
            {phase === "bet" && (
              <div className="gist" role="group" aria-label="Gist the rival">
                {GIST.map(([k, label]) => <button key={k} onClick={() => gist(k)} disabled={busy} aria-label={label} title={label}><Icon name={k} size={15} /> <span className="gl">{label}</span></button>)}
              </div>
            )}
          </div>
        </section>

        {phase !== "final" && (
          <section className="felt">
            {match.event && phase === "bet" && (
              <div className="ribbon"><Icon of={EVENT_ICON[match.event.key]} size={18} /><span><b>{match.event.title}</b><small>{match.event.desc}</small></span></div>
            )}
            <NumberRow mode={mode} pick={shownPick} onPick={setPick} eliminated={match.eliminated} spin={spin} hidden={result?.hidden} markers={markers} />
            <div className="pot">
              <Stack key={`a${match.round}`} amount={phase === "bet" ? match.ai_stake : result?.ai_stake} unit={match.min_stake}
                hidden={phase === "bet" && match.ai_stake == null} label={opp.name} className={aiStackCls} />
              <Stack key={`m${match.round}`} amount={phase === "bet" ? stake : result?.stake} unit={match.min_stake} label="You" className={myStackCls} />
            </div>
            {phase === "result" && fx === "hit" && <CoinBurst key={result.round} />}
            {phase === "result" && (
              <div key={result.round} className={`win-float ${result.delta > 0 ? "won" : result.delta < 0 ? "lost" : "even"}`}>
                {result.shielded ? "Shielded!" : result.delta === 0 ? "No wahala" : signed(result.delta)}
              </div>
            )}
          </section>
        )}

        {/* Your side of the table */}
        {phase !== "final" && (
          <section className="hand">
            <div className="me-row">
              <span className="who"><Icon name="user" size={18} /> YOU</span>
              <span className="bankroll">{naira(myBank)}</span>
            </div>
            <div className="tug" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>

            {phase === "bet" && (
              <>
                <div className="stake-read"><span>Your stake</span><output>{naira(stake)}</output></div>
                <ChipTray unit={match.min_stake} stake={stake} setStake={setStake} max={match.chips} min={low} />
                <p className="payout">Hit it: <b className="pos">+{naira(Math.round(stake * mult))}</b> · Miss: <b className={shield ? "" : "neg"}>{shield ? "₦0 (shield)" : naira(-stake)}</b></p>
                <div className="powers">
                  <button className={`power juju ${match.juju_active ? "on" : ""}`} title="Juju: cross out 2 wrong numbers. Cheaper odds, lower payout." onClick={useJuju} disabled={match.juju_left < 1 || match.juju_active}>
                    <span><Icon name="juju" /> Juju</span> <small>{match.juju_active ? "active: cheaper odds, lower payout" : match.juju_left ? "cross out 2 wrong numbers" : "used"}</small>
                  </button>
                  <button className={`power shield ${shield ? "on" : ""}`} title="Shield: lose nothing if you miss this round." aria-pressed={shield} onClick={() => { setShield(!shield); sfx("click"); }} disabled={match.shield_left < 1}>
                    <span><Icon name="shield" /> Shield</span> <small>{match.shield_left < 1 ? "used" : shield ? "armed: lose nothing on a miss" : "tap to arm"}</small>
                  </button>
                </div>
                {error && <div className="alert" role="alert">{error}</div>}
                <button className="primary big press" disabled={busy || !pick || stake < low} onClick={lockIn}>
                  {!pick ? "Pick a number first" : stake < low ? `Add chips (min ${naira(low)})` : `Lock in ${naira(stake)} on ${pick}`}
                </button>
                <button className="link cashout" onClick={cashOut}>Cash out {naira(match.chips)} and leave the table</button>
              </>
            )}

            {(phase === "think" || phase === "reveal") && (
              <p className="waiting">{phase === "think" ? `Locked in ${naira(result.stake)}. Wait for am…` : "Rolling…"}</p>
            )}

            {phase === "result" && (
              <>
                <div className="result-line">
                  <span className={tone(result.delta)}>You {result.shielded ? "₦0 (shield saved you)" : signed(result.delta)}</span>
                  <span className={tone(result.ai_delta)}>{opp.name} {signed(result.ai_delta)}</span>
                </div>
                <button className="primary big press" onClick={next}>{pending.status === "playing" ? <>Next round <Icon name="next" /></> : "See final result"}</button>
              </>
            )}
          </section>
        )}

        {phase === "final" && (
          <div className={`final ${match.status}`}>
            <h2 className="stamp">{match.status === "cashed" ? "You cashed out" : match.status === "won" ? "You win the match!" : match.status === "lost" ? `${opp.name} wins` : "It's a draw!"}</h2>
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

  if (!match) return <Lobby me={me} busy={busy} error={error} goto={goto} onStats={onStats} notify={notify} onStart={start} onResume={() => start("mama", 500)} onCashout={cashout} onOpenDuel={openDuel} />;
  return <Match key={match.id} initial={match} onExit={exit} onStats={onStats} notify={notify} onRematch={(k, b) => { setMatch(null); start(k, b); }} />;
}
