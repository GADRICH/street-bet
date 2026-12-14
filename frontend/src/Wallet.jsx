import { useEffect, useState } from "react";
import { api } from "./api.js";
import Icon from "./Icon.jsx";

const naira = (n) => `${n < 0 ? "−" : ""}₦${Math.abs(n).toLocaleString()}`;
const when = (ts) => new Date(ts * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export default function Wallet({ notify, onRefresh, goto }) {
  const [w, setW] = useState(null);
  const [amt, setAmt] = useState(1000);
  const [err, setErr] = useState("");
  const load = () => api("GET", "/api/wallet").then(setW).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  if (!w) return <p className="muted">{err || "Loading…"}</p>;

  async function act(fn, msg, icon) {
    setErr("");
    try { const r = await fn(); notify(typeof msg === "function" ? msg(r) : msg, icon); await load(); onRefresh(); } catch (e) { setErr(e.message); }
  }
  const options = [...new Set([500, 1000, 2000, 5000, w.bank.limit].filter((o) => o <= w.bank.limit))].sort((a, b) => a - b);
  const owe = Math.ceil(amt * (1 + w.bank.rate));

  return (
    <div className="wallet">
      <h1>Wallet</h1>
      <div className="hero">
        <small>Balance</small><b>{naira(w.wallet)}</b>
        {w.debt > 0 ? <span className="debt">You owe {naira(w.debt)} · net worth {naira(w.wallet - w.debt)}</span> : <span className="muted">No debt. Play money only.</span>}
      </div>
      {w.wallet < 500 && <div className="alert"><Icon name="alert" /> You're broke! Claim your daily bonus, borrow from the bank, or ask a friend. You need ₦500 to play.</div>}
      {err && <div className="alert" role="alert">{err}</div>}

      <div className="wcards">
        <section className="wcard">
          <h3><Icon name="calendar" /> Daily bonus</h3>
          <p>{w.daily.ready ? <>Claim <b>{naira(w.daily.amount)}</b> now.</> : "Claimed today. Come back tomorrow."} Streak: {w.daily.streak} {w.daily.streak === 1 ? "day" : "days"}. Each day in a row pays ₦100 more (up to ₦1,500).</p>
          <button className="primary" disabled={!w.daily.ready} onClick={() => act(() => api("POST", "/api/daily/claim"), (r) => `+${naira(r.amount)} daily bonus (day ${r.streak})`, "calendar")}>
            {w.daily.ready ? `Claim ${naira(w.daily.amount)}` : "Already claimed"}
          </button>
        </section>

        <section className="wcard">
          <h3><Icon name="bank" /> Street Bank</h3>
          {w.bank.has_loan ? <p>You have a bank loan. Repay it below before borrowing again.</p> : (
            <>
              <p>Borrow up to <b>{naira(w.bank.limit)}</b> at {Math.round(w.bank.rate * 100)}% interest. A higher rating raises your limit.</p>
              <div className="chips">{options.map((o) => <button key={o} className={amt === o ? "on" : ""} onClick={() => setAmt(o)}>{naira(o)}</button>)}</div>
              <button className="primary" onClick={() => act(() => api("POST", "/api/loans/bank", { amount: amt }), `Borrowed ${naira(amt)}. You owe ${naira(owe)}.`, "cash")}>Borrow {naira(amt)} · repay {naira(owe)}</button>
            </>
          )}
        </section>

        <section className="wcard">
          <h3><Icon name="loan" /> Borrow from a friend</h3>
          <p>No interest. Open a friend's chat and tap <b>Ask loan</b>. They get a request card with Lend and Decline buttons.</p>
          <button onClick={() => goto("friends")}>Go to Friends</button>
        </section>
      </div>

      <h3 className="sec">Loans</h3>
      {!w.loans.length && <p className="muted">No active loans.</p>}
      <ul className="loans">
        {w.loans.map((l) => (
          <li key={l.id}>
            <div><b>{l.owe ? `You owe ${l.who}` : `${l.who} owes you`}</b><small>{l.kind === "bank" ? "bank loan" : "friend loan"}{l.status === "requested" ? " · waiting for answer" : ""}</small></div>
            <span className="amt">{naira(l.owed)}</span>
            {l.owe && l.status === "active" && (
              <button className="primary" disabled={w.wallet < 1}
                onClick={() => act(() => api("POST", `/api/loans/${l.id}/repay`, { amount: Math.min(l.owed, w.wallet) }), (r) => (r.owed ? `Paid part. ${naira(r.owed)} left.` : "Loan fully repaid!"), "check")}>
                Repay {naira(Math.min(l.owed, w.wallet))}
              </button>
            )}
          </li>
        ))}
      </ul>

      <h3 className="sec">History</h3>
      <ul className="tx">
        {w.tx.map((t, i) => (
          <li key={i}><div><b>{t.kind.replace(/-/g, " ")}</b><small>{t.note} · {when(t.ts)}</small></div><span className={t.amount > 0 ? "up" : "down"}>{t.amount > 0 ? "+" : ""}{naira(t.amount)}</span></li>
        ))}
      </ul>
    </div>
  );
}
