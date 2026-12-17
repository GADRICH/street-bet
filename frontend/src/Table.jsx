// Pieces of the game table, shared by AI matches (Game.jsx) and duels (Pvp.jsx).
import { useEffect, useMemo, useRef, useState } from "react";
import { sfx } from "./sound.js";
import Icon from "./Icon.jsx";

export const naira = (n) => `${n < 0 ? "−" : ""}₦${Math.abs(n).toLocaleString()}`;
export const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Animates a number from its previous value to the new one, so bankrolls tick up and down.
export function useCountUp(value, ms = 750) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current, diff = value - start;
    if (!diff || reduceMotion()) { from.current = value; setShown(value); return; }
    let raf;
    const t0 = performance.now();
    const step = (t) => {
      const p = Math.min(1, (t - t0) / ms);
      const v = Math.round(start + diff * (1 - (1 - p) ** 3));
      from.current = v; setShown(v);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return shown;
}

// Chip values for a table: 1, 2, 5 and 10 times its smallest stake (5% of the buy-in).
export const chipValues = (unit) => [unit, unit * 2, unit * 5, unit * 10];
const TONES = ["t1", "t2", "t5", "t10"];

// A stack of chips on the table. Bigger chips first, at most 10 discs.
export function Stack({ amount, unit, hidden, label, className = "" }) {
  const discs = useMemo(() => {
    if (hidden) return ["t1", "t2", "t5"];
    const out = [];
    let a = amount || 0;
    chipValues(unit).map((v, i) => [v, TONES[i]]).reverse().forEach(([v, t]) => { while (a >= v && out.length < 10) { out.push(t); a -= v; } });
    if (a > 0 && out.length < 10) out.push("t1");
    return out;
  }, [amount, unit, hidden]);
  return (
    <div className={`stack ${className}`}>
      <div className="discs" aria-hidden="true">{discs.map((t, i) => <i key={i} className={`disc ${t}`} style={{ "--i": i }} />)}</div>
      <span>{hidden ? "₦???" : naira(amount || 0)}</span>
      {label && <small>{label}</small>}
    </div>
  );
}

// Tap chips to build a stake. A slider below fine-tunes it.
export function ChipTray({ unit, stake, setStake, max, min }) {
  const add = (v) => { setStake((s) => Math.min(max, s + v)); sfx("chip"); };
  return (
    <div className="tray-wrap">
      <div className="tray">
        {chipValues(unit).map((v, i) => (
          <button key={v} className={`chip-btn ${TONES[i]}`} onClick={() => add(v)} disabled={stake >= max} aria-label={`Add ${naira(v)}`} title={`Add ${naira(v)}`}>
            {v >= 1000 ? `${v / 1000}k` : v}
          </button>
        ))}
        <button className="mini" onClick={() => { setStake(max); sfx("chip"); }} disabled={stake >= max}>All in</button>
        <button className="mini" onClick={() => setStake(0)} disabled={stake === 0}>Clear</button>
      </div>
      <input type="range" min={0} max={max} step={Math.min(5, max) || 1} value={stake} onChange={(e) => setStake(+e.target.value)} aria-label="Stake" />
      {stake > 0 && stake < min && <small className="bad">The smallest stake here is {naira(min)}.</small>}
    </div>
  );
}

// The five numbers on the table, with markers under the picks.
// mode: "bet" (pick one), "wait" (wobble), "spin" (a light runs over them), "show" (the hidden number glows).
export function NumberRow({ mode, pick, onPick, eliminated = [], spin, hidden, markers = {} }) {
  return (
    <div className={`numbers ${mode === "wait" ? "wobble" : ""}`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const out = eliminated.includes(n);
        const cls = ["ball",
          out && "out",
          mode === "bet" && pick === n && "sel",
          mode !== "bet" && pick === n && "mine",
          mode === "spin" && spin === n && "lit",
          mode === "show" && (hidden === n ? "win" : "dim"),
        ].filter(Boolean).join(" ");
        return (
          <div className="slot" key={n}>
            <button className={cls} style={{ "--n": n }} disabled={out || mode !== "bet"} aria-pressed={pick === n}
              onClick={() => { onPick?.(n); sfx("click"); }}>{out ? <Icon name="close" size={22} /> : n}</button>
            <div className="tokens">{markers[n]}</div>
          </div>
        );
      })}
    </div>
  );
}

// "ROUND 3" across the screen when a round starts.
export function RoundSplash({ round, rounds, sub }) {
  const [show, setShow] = useState(() => !reduceMotion());
  useEffect(() => {
    if (reduceMotion()) { setShow(false); return; }  // no splash, so no sound either
    setShow(true); sfx("whoosh");
    const t = setTimeout(() => setShow(false), 1500);
    return () => clearTimeout(t);
  }, [round]);
  if (!show) return null;
  return (
    <div className="splash" key={round} aria-hidden="true">
      <b>{round >= rounds ? "Final round" : `Round ${round}`}</b>
      {sub && <span>{sub}</span>}
    </div>
  );
}

export function CoinBurst() {
  const coins = useMemo(() => Array.from({ length: 20 }, (_, i) => {
    const a = (i / 20) * Math.PI * 2 + Math.random() * 0.3, r = 90 + Math.random() * 100;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r - 40, d: Math.random() * 0.12 };
  }), []);
  return <div className="burst" aria-hidden="true">{coins.map((c, i) => <i key={i} style={{ "--x": `${c.x}px`, "--y": `${c.y}px`, animationDelay: `${c.d}s` }} />)}</div>;
}
