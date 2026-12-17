import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { sfx } from "./sound.js";
import Icon from "./Icon.jsx";
import { ChatImage, EmojiPicker, preparePicture } from "./ChatMedia.jsx";

const naira = (n) => `₦${n.toLocaleString()}`;
const BUYINS = [500, 1000, 2500, 5000];
const QUICK = ["Nice one!", "Omo!", "Too easy", "Well played"];
// Cards and system notes saved by older versions start with an emoji.
const plain = (s) => s.replace(/^[^\p{L}\p{N}₦]+/u, "");
// Send times. The server gives each message's time in seconds (ts).
const timeFmt = new Intl.DateTimeFormat([], { hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat([], { weekday: "short", day: "numeric", month: "short" });
const fullFmt = new Intl.DateTimeFormat([], { dateStyle: "medium", timeStyle: "short" });
const when = (ts) => (ts ? new Date(ts * 1000) : null);
function dayLabel(d) {
  const today = new Date(), yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  return d.toDateString() === today.toDateString() ? "Today" : d.toDateString() === yesterday.toDateString() ? "Yesterday" : dayFmt.format(d);
}
function Sent({ ts }) {
  const d = when(ts);
  return d ? <time className="msg-time" dateTime={d.toISOString()} title={fullFmt.format(d)}>{timeFmt.format(d)}</time> : null;
}
const STATUS = { requested: "waiting", active: "approved", declined: "declined", paid: "repaid", invited: "waiting", playing: "in progress", done: "finished", cancelled: "cancelled" };

export default function ChatBox({ friend, notify, onRefresh, openDuel, onBack, compact }) {
  const name = friend.username;
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState("");
  const [action, setAction] = useState(null);
  const [amount, setAmount] = useState(500);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const list = useRef(null);
  const input = useRef(null);
  const picker = useRef(null);
  const sig = useRef("");

  const load = () => api("GET", `/api/chat/${encodeURIComponent(name)}`).then((m) => {
    const s = JSON.stringify(m);
    if (s !== sig.current) { sig.current = s; setMsgs(m); }
  }).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 2500); return () => clearInterval(t); }, [name]);
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [msgs.length]);

  async function send(body) {
    setErr("");
    try { await api("POST", `/api/chat/${encodeURIComponent(name)}`, { body }); sfx("click"); load(); }
    catch (e) { setErr(e.message); }
  }
  async function sendPicture(file) {
    setErr(""); setSending(true);
    try {
      const form = new FormData();
      form.append("image", await preparePicture(file), "picture.jpg");
      await api("POST", `/api/chat/${encodeURIComponent(name)}/image`, form);
      sfx("click"); load();
    } catch (e) { setErr(e.status === 413 ? "That picture is too big. Try a smaller one." : e.message); }
    finally { setSending(false); }
  }
  function addEmoji(e) {  // insert at the cursor, not just at the end
    const el = input.current, at = el ? el.selectionStart ?? text.length : text.length, end = el ? el.selectionEnd ?? at : at;
    const next = (text.slice(0, at) + e + text.slice(end)).slice(0, 300);
    setText(next);
    requestAnimationFrame(() => { if (el) { el.focus(); el.setSelectionRange(at + e.length, at + e.length); } });
  }
  async function submitAction() {
    setErr("");
    try {
      if (action === "gift") { await api("POST", "/api/transfer", { to: name, amount }); notify(`Sent ${naira(amount)} to ${name}`, "gift"); }
      if (action === "loan") { await api("POST", "/api/loans/friend", { to: name, amount }); notify(`Asked ${name} for ${naira(amount)}`, "loan"); }
      if (action === "duel") { const r = await api("POST", "/api/pvp", { friend: name, buyin: amount }); notify(`Challenge sent to ${name}`, "duel"); openDuel(r.id); }
      if (action === "report") { await api("POST", "/api/reports", { username: name, reason }); setReason(""); notify("Report sent. An admin will look at it.", "check"); }
      setAction(null); load(); onRefresh();
    } catch (e) { setErr(e.message); }
  }
  async function reply(path, accept, after) {
    setErr("");
    try { await api("POST", path, { accept }); load(); onRefresh(); after?.(); } catch (e) { setErr(e.message); }
  }
  const pick = (a) => { setAction(action === a ? null : a); setAmount(a === "duel" ? 1000 : 500); setErr(""); };

  return (
    <div className={`chat ${compact ? "compact" : ""}`}>
      {!compact && (
        <div className="chat-head">
          <button className="link back" onClick={onBack}><Icon name="back" size={16} /> Friends</button>
          <i className={`dot ${friend.online ? "on" : ""}`} /><b>{name}</b><small>{friend.online ? "online" : "offline"}</small>
          <div className="chat-actions">
            <button onClick={() => pick("gift")} className={action === "gift" ? "on" : ""}><Icon name="gift" size={15} /> Send money</button>
            <button onClick={() => pick("loan")} className={action === "loan" ? "on" : ""}><Icon name="loan" size={15} /> Ask loan</button>
            <button onClick={() => pick("duel")} className={action === "duel" ? "on" : ""}><Icon name="duel" size={15} /> Duel</button>
            <button onClick={() => pick("report")} className={action === "report" ? "on" : ""}><Icon name="alert" size={15} /> Report</button>
          </div>
        </div>
      )}
      {action && (
        <div className="action-form">
          {action === "report" ? <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="What happened?" aria-label="What happened?" />
            : action === "duel" ? <select value={amount} onChange={(e) => setAmount(+e.target.value)}>{BUYINS.map((b) => <option key={b} value={b}>Buy-in {naira(b)}</option>)}</select>
            : <input type="number" min={action === "loan" ? 100 : 50} step="50" value={amount} onChange={(e) => setAmount(+e.target.value)} aria-label="Amount" />}
          <button className="primary" onClick={submitAction}>{action === "gift" ? "Send gift" : action === "loan" ? "Send request" : action === "report" ? "Send report" : "Challenge"}</button>
          <small className="muted">{action === "report" ? "Admins will see your last 20 messages with this player, including pictures." : action === "loan" ? "No interest. You repay from your Wallet." : action === "gift" ? "A gift. You can't take it back." : "Both of you pay the buy-in. Cash out your chips at the end."}</small>
        </div>
      )}
      <div className="msgs" ref={list}>
        {!msgs.length && <p className="muted center">Say hi to {name}</p>}
        {msgs.map((m, i) => {
          // A date line ("Today", "Yesterday", "Mon 14 Dec") wherever the day changes.
          const d = when(m.ts), prev = i > 0 ? when(msgs[i - 1].ts) : null;
          const day = d && (!prev || prev.toDateString() !== d.toDateString()) && <div className="day-sep" key={`day-${m.id}`}><span>{dayLabel(d)}</span></div>;
          return [day, m.kind === "system" ? (
          <div key={m.id} className="sys">{m.mine ? "You" : name}: {plain(m.body)} <Sent ts={m.ts} /></div>
        ) : m.card ? (
          <div key={m.id} className={`mcard ${m.mine ? "mine" : ""}`}>
            <p>{m.mine ? "You: " : `${name}: `}{plain(m.body)}</p>
            <Sent ts={m.ts} />
            <span className={`pill ${m.card.status}`}>{STATUS[m.card.status] || m.card.status}</span>
            {m.card.can_respond && m.card.type === "loan" && (
              <div className="actions"><button className="primary" onClick={() => reply(`/api/loans/${m.card.id}/respond`, true, () => notify("Loan sent", "loan"))}>Lend {naira(m.card.amount)}</button>
                <button onClick={() => reply(`/api/loans/${m.card.id}/respond`, false)}>Decline</button></div>)}
            {m.card.can_respond && m.card.type === "challenge" && (
              <div className="actions"><button className="primary" onClick={() => reply(`/api/pvp/${m.card.id}/respond`, true, () => openDuel(m.card.id))}>Accept {naira(m.card.buyin)} duel</button>
                <button onClick={() => reply(`/api/pvp/${m.card.id}/respond`, false)}>Decline</button></div>)}
            {m.card.type === "challenge" && ["invited", "playing"].includes(m.card.status) && !m.card.can_respond && (
              <div className="actions"><button onClick={() => openDuel(m.card.id)}>Open duel</button></div>)}
          </div>
        ) : m.kind === "image" ? (
          <div key={m.id} className={`msg pic-msg ${m.mine ? "mine" : ""}`}><ChatImage id={m.image} /><Sent ts={m.ts} /></div>
        ) : (
          <div key={m.id} className={`msg ${m.mine ? "mine" : ""}`}>{m.body}<Sent ts={m.ts} /></div>
        )];
        })}
        {sending && <div className="msg pic-msg mine"><span className="pic loading" aria-label="Sending picture" /></div>}
      </div>
      {err && <div className="alert" role="alert">{err}</div>}
      {compact && <div className="quick">{QUICK.map((e) => <button key={e} onClick={() => send(e)}>{e}</button>)}</div>}
      <form className="composer" onSubmit={(e) => { e.preventDefault(); const b = text.trim(); if (b) { setText(""); send(b); } }}>
        <EmojiPicker onPick={addEmoji} />
        <button type="button" className="icon-btn" aria-label="Send a picture" title="Send a picture" disabled={sending} onClick={() => picker.current.click()}><Icon name="attach" size={20} /></button>
        <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ""; if (f) sendPicture(f); }} />
        <input ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${name}…`} maxLength={300} aria-label="Message" />
        <button className="primary" disabled={!text.trim()}>Send</button>
      </form>
    </div>
  );
}
