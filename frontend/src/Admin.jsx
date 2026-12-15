import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";
import { Logo, ThemeToggle } from "./Chrome.jsx";
import Icon from "./Icon.jsx";
import { ChatImage } from "./ChatMedia.jsx";

const naira = (n) => `${n < 0 ? "−" : ""}₦${Math.abs(n).toLocaleString()}`;
const num = (n) => n.toLocaleString();
const when = (ts) => (ts ? new Date(ts * 1000).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Never");
const day = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString([], { day: "numeric", month: "short" });
const TABS = [["overview", "Overview"], ["players", "Players"], ["reports", "Reports"], ["settings", "Settings"], ["log", "Activity"]];

// ---- Shared bits ----
function Table({ head, rows, empty }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
}

function Pager({ page, pages, go }) {
  if (pages < 2) return null;
  return (
    <div className="pager">
      <button className="btn" disabled={page <= 1} onClick={() => go(page - 1)}>Previous</button>
      <span>Page {page} of {pages}</span>
      <button className="btn" disabled={page >= pages} onClick={() => go(page + 1)}>Next</button>
    </div>
  );
}

const Flags = ({ p }) => (
  <>
    {p.is_admin && <span className="flag good">Admin</span>}
    {p.is_guest && <span className="flag">Guest</span>}
    {p.banned && <span className="flag bad">Suspended</span>}
  </>
);

function Bars({ title, days, values }) {
  const [at, setAt] = useState(null);
  const max = Math.max(1, ...values);
  const shown = at ?? values.length - 1;
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        <span className="readout"><b>{num(values[shown])}</b> {shown === values.length - 1 ? "today" : day(days[shown])}</span>
      </div>
      <div className="bars" role="img" aria-label={`${title}, last 14 days. Highest day: ${max}.`} onMouseLeave={() => setAt(null)}>
        {values.map((v, i) => (
          <div key={days[i]} className={`bar ${at === i ? "on" : ""}`} onMouseEnter={() => setAt(i)} onClick={() => setAt(i)}>
            <i style={{ height: v ? `max(3px, ${(v / max) * 100}%)` : 0 }} />
          </div>
        ))}
      </div>
      <div className="bars-x"><span>{day(days[0])}</span><span>{day(days[days.length - 1])}</span></div>
      <details>
        <summary>Show as a table</summary>
        <Table head={["Day", "Count"]} rows={days.map((d, i) => <tr key={d}><td>{day(d)}</td><td>{num(values[i])}</td></tr>)} />
      </details>
    </section>
  );
}

// ---- Overview ----
function Overview({ data, go }) {
  if (!data) return <p className="muted">Loading…</p>;
  const stats = [
    ["Players", num(data.players), `${num(data.guests)} guests as well`],
    ["Online now", num(data.online), `Open matches: ${num(data.playing)}, duels: ${num(data.duels)}`],
    ["Active in 24 hours", num(data.active_day), `${num(data.active_week)} in 7 days`],
    ["Play money held", naira(data.wallets), `${naira(data.debt)} owed in loans`],
  ];
  return (
    <>
      <h1>Overview</h1>
      {data.open_reports > 0 && (
        <div className="notice">
          <span><Icon name="alert" /> {data.open_reports === 1 ? "1 player report is" : `${data.open_reports} player reports are`} waiting for you.</span>
          <button className="primary" onClick={() => go("reports")}>Review</button>
        </div>
      )}
      <dl className="stats">{stats.map(([k, v, note]) => <div key={k}><dt>{k}</dt><dd>{v}</dd><small>{note}</small></div>)}</dl>
      <div className="two">
        <Bars title="New accounts per day" days={data.days} values={data.signups} />
        <Bars title="AI matches started per day" days={data.days} values={data.matches} />
      </div>
      <p className="muted small">Days run midnight to midnight UTC. Guest accounts deleted after 14 days drop out of these counts.</p>
    </>
  );
}

// ---- Players ----
const FILTERS = [["all", "Everyone"], ["members", "Full accounts"], ["guests", "Guests"], ["online", "Online now"], ["banned", "Suspended"], ["admins", "Admins"]];
const SORTS = [["newest", "Newest"], ["seen", "Last seen"], ["wallet", "Richest"], ["rating", "Highest rating"], ["name", "Name"]];

function Players({ open }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      api("GET", `/api/admin/players?${new URLSearchParams({ q, filter, sort, page })}`)
        .then((d) => { if (live) { setData(d); setErr(""); } }).catch((e) => live && setErr(e.message));
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [q, filter, sort, page]);
  const set = (fn) => (e) => { fn(e.target.value); setPage(1); };
  return (
    <>
      <h1>Players</h1>
      <div className="filters">
        <input type="search" value={q} onChange={set(setQ)} placeholder="Search by username" aria-label="Search by username" />
        <select value={filter} onChange={set(setFilter)} aria-label="Show">{FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select value={sort} onChange={set(setSort)} aria-label="Sort by">{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        {data && <span className="muted">{num(data.total)} found</span>}
      </div>
      {err && <div className="alert" role="alert">{err}</div>}
      {data && (
        <>
          <Table empty="No players match." head={["Player", "Wallet", "Rating", "Won", "Joined", "Last seen"]}
            rows={data.rows.map((p) => (
              <tr key={p.id}>
                <td><button className="rowlink" onClick={() => open(p.id)}>{p.username}</button> <Flags p={p} /></td>
                <td>{naira(p.wallet)}</td><td>{p.rating}</td><td>{p.wins} of {p.matches}</td><td>{when(p.created)}</td><td>{when(p.last_seen)}</td>
              </tr>
            ))} />
          <Pager page={data.page} pages={data.pages} go={setPage} />
        </>
      )}
    </>
  );
}

const DUEL = { invited: "Waiting", playing: "In progress", settling: "Finishing", declined: "Declined", cancelled: "Cancelled" };

function Player({ id, me, back, notify }) {
  const [p, setP] = useState(null);
  const [action, setAction] = useState(null);
  const [f, setF] = useState({});
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [temp, setTemp] = useState("");
  const base = `/api/admin/players/${id}`;
  const load = useCallback(() => api("GET", base).then(setP).catch((e) => setErr(e.message)), [base]);
  useEffect(() => { load(); }, [load]);
  if (!p) return <><button className="link" onClick={back}>Back to players</button><p className="muted">{err || "Loading…"}</p></>;

  const self = p.username === me;
  const open = (a, start = {}) => { setAction(action === a ? null : a); setF(start); setErr(""); };
  async function send(path, body, msg, after) {
    setBusy(true); setErr("");
    try {
      const r = await api("POST", path, body);
      setAction(null); notify(msg, "check");
      if (after) after(r); else if (r.id) setP(r); else await load();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  const FORMS = {
    wallet: { title: "Add or remove money", go: "Update wallet", run: () => send(`${base}/wallet`, { amount: f.take ? -Number(f.amount) : Number(f.amount), reason: f.reason }, "Wallet updated") },
    rating: { title: "Set rating", go: "Save rating", run: () => send(`${base}/rating`, { rating: Number(f.rating) }, "Rating updated") },
    rename: { title: "Change username", go: "Rename", run: () => send(`${base}/rename`, { username: f.username }, "Username changed") },
    reset: { title: "Reset password", go: "Reset password", run: () => send(`${base}/reset-password`, {}, "Password reset", (r) => setTemp(r.password)) },
    ban: { title: "Suspend account", go: "Suspend", danger: true, run: () => send(`${base}/ban`, { banned: true, reason: f.reason }, "Account suspended") },
    admin: { title: p.is_admin ? "Remove admin access" : "Make admin", go: p.is_admin ? "Remove access" : "Make admin", danger: true, run: () => send(`${base}/admin`, { is_admin: !p.is_admin }, "Admin access changed") },
    delete: { title: "Delete account", go: "Delete forever", danger: true, run: () => send(`${base}/delete`, { confirm: f.confirm }, "Account deleted", back) },
  };
  const form = FORMS[action];
  const field = (k, props) => <input value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} required {...props} />;
  const btn = (a, label, start) => <button className={`btn ${action === a ? "on" : ""}`} onClick={() => open(a, start)}>{label}</button>;

  return (
    <>
      <button className="link with-ic" onClick={back}><Icon name="back" size={16} /> Players</button>
      <h1 className="player-name">{p.username} <Flags p={p} /></h1>
      {p.banned && <div className="alert">Suspended: {p.ban_reason}</div>}
      {temp && (
        <div className="notice"><span>New password: <code>{temp}</code> Send it to the player privately. It won't be shown again.</span>
          <button className="btn" onClick={() => setTemp("")}>Done</button></div>
      )}
      <dl className="stats small-stats">
        {[["Wallet", naira(p.wallet)], ["Debt", naira(p.debt)], ["Rating", p.rating], ["Won", `${p.wins} of ${p.matches}`], ["Trophies", p.trophies], ["Friends", p.friends],
          ["Messages sent", num(p.messages)], ["Times reported", p.reports], ["Joined", when(p.created)], ["Last seen", when(p.last_seen)]]
          .map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>

      <div className="btns">
        {btn("wallet", "Add or remove money", { amount: "", reason: "" })}
        {btn("rating", "Set rating", { rating: p.rating })}
        {!self && !p.is_admin && <>
          {btn("rename", "Rename", { username: p.username })}
          {!p.is_guest && btn("reset", "Reset password")}
          {p.banned ? <button className="btn" disabled={busy} onClick={() => send(`${base}/ban`, { banned: false }, "Suspension lifted")}>Lift suspension</button> : btn("ban", "Suspend")}
        </>}
        {!self && !p.is_guest && !p.banned && btn("admin", p.is_admin ? "Remove admin access" : "Make admin")}
        {!self && !p.is_admin && btn("delete", "Delete")}
      </div>
      {self && <p className="muted small">This is you. Change your own password from the account menu in the game.</p>}
      {!self && p.is_admin && <p className="muted small">Remove admin access before you suspend, rename, reset or delete this account.</p>}

      {form && (
        <form className="panel act" onSubmit={(e) => { e.preventDefault(); form.run(); }}>
          <h2>{form.title}</h2>
          {action === "wallet" && <>
            <div className="filters">
              <select value={f.take ? "take" : "add"} onChange={(e) => setF({ ...f, take: e.target.value === "take" })} aria-label="Add or remove"><option value="add">Add</option><option value="take">Remove</option></select>
              {field("amount", { type: "number", min: 1, max: 1000000, step: 1, placeholder: "Amount in naira", "aria-label": "Amount in naira" })}
            </div>
            <label>Reason (the player sees this){field("reason", { minLength: 3, maxLength: 120 })}</label>
          </>}
          {action === "rating" && <label>Rating, 0 to 5000{field("rating", { type: "number", min: 0, max: 5000, step: 1 })}</label>}
          {action === "rename" && <label>New username{field("username", { minLength: 3, maxLength: 20, pattern: "[A-Za-z0-9_]+" })}</label>}
          {action === "reset" && <p>This creates a new password and logs the player out everywhere.</p>}
          {action === "ban" && <label>Reason (shown when they try to log in){field("reason", { minLength: 3, maxLength: 200 })}</label>}
          {action === "admin" && <p>{p.is_admin ? `${p.username} will no longer be able to open this dashboard.` : `${p.username} will be able to do everything you can here, including changing money and deleting players.`}</p>}
          {action === "delete" && <>
            <p>This permanently removes the account, its money, messages, loans and match history. It can't be undone. Suspending is usually enough.</p>
            <label>Type {p.username} to confirm{field("confirm", { autoComplete: "off" })}</label>
          </>}
          {err && <div className="alert" role="alert">{err}</div>}
          <div className="actions"><button className={form.danger ? "danger" : "primary"} disabled={busy || (action === "delete" && f.confirm !== p.username)}>{busy ? "Saving…" : form.go}</button><button type="button" onClick={() => setAction(null)}>Cancel</button></div>
        </form>
      )}
      {!form && err && <div className="alert" role="alert">{err}</div>}

      <h2>Money history</h2>
      <Table empty="Nothing yet." head={["When", "Type", "Note", "Amount"]}
        rows={p.tx.map((t) => <tr key={t.id}><td>{when(t.ts)}</td><td className="cap">{t.kind.replace(/-/g, " ")}</td><td>{t.note}</td><td className={t.amount > 0 ? "up" : "down"}>{t.amount > 0 ? "+" : ""}{naira(t.amount)}</td></tr>)} />
      <h2>Matches against AI</h2>
      <Table empty="No matches yet." head={["Rival", "Buy-in", "Chips", "Result", ""]}
        rows={p.games.map((m) => <tr key={m.id}><td>{m.opponent}</td><td>{naira(m.buyin)}</td><td>{naira(m.chips)}</td>
          <td className="cap">{m.status === "playing" ? `Round ${m.round}` : m.status === "cashed" ? "Cashed out" : m.status}</td>
          <td>{m.status === "playing" && <button className="btn" disabled={busy} onClick={() => send(`/api/admin/matches/${m.id}/end`, {}, "Match ended and chips paid out")}>End and pay out</button>}</td></tr>)} />
      <h2>Duels</h2>
      <Table empty="No duels yet." head={["Opponent", "Buy-in", "Result", ""]}
        rows={p.duels.map((d) => <tr key={d.id}><td>{d.opponent}</td><td>{naira(d.buyin)}</td><td>{DUEL[d.status] || (d.won === null ? "Draw" : d.won ? "Won" : "Lost")}</td>
          <td>{["invited", "playing"].includes(d.status) && <button className="btn" disabled={busy} onClick={() => send(`/api/admin/duels/${d.id}/cancel`, {}, "Duel cancelled and buy-ins refunded")}>Cancel and refund</button>}</td></tr>)} />
      <h2>Loans</h2>
      <Table empty="No loans yet." head={["Lender", "Borrower", "Borrowed", "Still owed", "Status"]}
        rows={p.loans.map((l) => <tr key={l.id}><td>{l.lender}</td><td>{l.borrower}</td><td>{naira(l.principal)}</td><td>{naira(l.owed)}</td><td className="cap">{l.status}</td></tr>)} />
    </>
  );
}

// ---- Reports ----
function Reports({ open, notify, changed }) {
  const [status, setStatus] = useState("open");
  const [rows, setRows] = useState(null);
  const [notes, setNotes] = useState({});
  const [err, setErr] = useState("");
  const load = useCallback(() => api("GET", `/api/admin/reports?status=${status}`).then(setRows).catch((e) => setErr(e.message)), [status]);
  useEffect(() => { setRows(null); load(); }, [load]);
  async function close(r) {
    setErr("");
    try { await api("POST", `/api/admin/reports/${r.id}/close`, { note: notes[r.id] || "" }); notify("Report closed", "check"); load(); changed(); } catch (e) { setErr(e.message); }
  }
  return (
    <>
      <h1>Reports</h1>
      <div className="btns">{[["open", "Open"], ["closed", "Closed"]].map(([v, l]) => <button key={v} className={`btn ${status === v ? "on" : ""}`} onClick={() => setStatus(v)}>{l}</button>)}</div>
      {err && <div className="alert" role="alert">{err}</div>}
      {rows && !rows.length && <p className="muted">{status === "open" ? "No open reports. Players can report a friend from the chat screen." : "No closed reports yet."}</p>}
      {(rows || []).map((r) => (
        <article key={r.id} className="panel">
          <div className="panel-head"><h2>{r.reporter} reported {r.target} {r.banned && <span className="flag bad">Suspended</span>}</h2><small className="muted">{when(r.ts)}</small></div>
          <p>{r.reason}</p>
          <details><summary>Last messages between them ({r.evidence.length})</summary>
            <ul className="evidence">{r.evidence.map((m, i) => <li key={i}><b>{m.from}</b> {"image" in m ? <ChatImage id={m.image} /> : m.body} <small>{when(m.ts)}</small></li>)}</ul></details>
          {r.status === "closed" ? <p className="muted">Closed by {r.closed_by}{r.note ? `: ${r.note}` : ""}</p> : (
            <form className="filters" onSubmit={(e) => { e.preventDefault(); close(r); }}>
              <input value={notes[r.id] || ""} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} maxLength={300} placeholder="What you decided (optional)" aria-label="What you decided" />
              <button className="primary">Close report</button>
              {r.target_id ? <button type="button" className="btn" onClick={() => open(r.target_id)}>Open {r.target}</button> : <span className="muted">Account deleted</span>}
            </form>
          )}
        </article>
      ))}
    </>
  );
}

// ---- Settings ----
const SWITCHES = [
  ["registrations_open", "Allow new accounts", "Turn off to stop sign-ups. Existing players can still log in."],
  ["guests_open", "Allow guest play", "Turn off if guest accounts are being abused."],
  ["paused", "Pause new games", "Nobody can start a match or duel. Games already running can finish."],
];

function Settings({ notify }) {
  const [s, setS] = useState(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { api("GET", "/api/site").then((d) => { setS(d); setText(d.announcement); }).catch((e) => setErr(e.message)); }, []);
  async function save(change, msg) {
    setErr("");
    try { const d = await api("POST", "/api/admin/settings", change); setS(d); notify(msg, "check"); return d; } catch (e) { setErr(e.message); return null; }
  }
  if (!s) return <p className="muted">{err || "Loading…"}</p>;
  return (
    <>
      <h1>Settings</h1>
      {err && <div className="alert" role="alert">{err}</div>}
      <form className="panel act" onSubmit={async (e) => { e.preventDefault(); const d = await save({ announcement: text }, text.trim() ? "Announcement published" : "Announcement removed"); if (d) setText(d.announcement); }}>
        <h2>Announcement</h2>
        <label>Shown at the top of the site to everyone. Leave empty to hide it.
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={200} rows={2} /></label>
        <div className="actions"><button className="primary" disabled={text.trim() === s.announcement}>{text.trim() ? "Publish" : "Remove"}</button></div>
      </form>
      <section className="panel">
        {SWITCHES.map(([k, label, note]) => (
          <label key={k} className="switch">
            <input type="checkbox" role="switch" checked={s[k]} onChange={(e) => save({ [k]: e.target.checked }, "Setting saved")} />
            <span><b>{label}</b><small>{note}</small></span>
          </label>
        ))}
      </section>
    </>
  );
}

// ---- Activity log ----
function Log() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { api("GET", `/api/admin/log?page=${page}`).then(setData).catch((e) => setErr(e.message)); }, [page]);
  return (
    <>
      <h1>Activity</h1>
      <p className="muted">Everything admins have changed, newest first.</p>
      {err && <div className="alert" role="alert">{err}</div>}
      {data && <>
        <Table empty="Nothing yet." head={["When", "Admin", "Action", "Target", "Details"]}
          rows={data.rows.map((r) => <tr key={r.id}><td>{when(r.ts)}</td><td>{r.admin}</td><td className="cap">{r.action}</td><td>{r.target}</td><td className="wrap">{r.detail}</td></tr>)} />
        <Pager page={data.page} pages={data.pages} go={setPage} />
      </>}
    </>
  );
}

export default function Admin({ me, notify, theme, toggleTheme }) {
  const [tab, setTab] = useState("overview");
  const [player, setPlayer] = useState(null);
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => api("GET", "/api/admin/overview").then((d) => { setData(d); setErr(""); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { document.title = "Admin | Street Bet"; load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  const go = (t) => { setTab(t); setPlayer(null); window.scrollTo(0, 0); };
  const open = (id) => { setTab("players"); setPlayer(id); window.scrollTo(0, 0); };
  return (
    <>
      <header className="top on-green">
        <div className="top-in">
          <Logo />
          <nav className="admin-nav" aria-label="Admin">
            {TABS.map(([id, label]) => (
              <button key={id} className={tab === id ? "on" : ""} aria-current={tab === id ? "page" : undefined} onClick={() => go(id)}>{label}
                {id === "reports" && data?.open_reports > 0 && <span className="badge">{data.open_reports}</span>}</button>
            ))}
          </nav>
          <div className="tools"><ThemeToggle theme={theme} onToggle={toggleTheme} /><a className="btn" href="/">Back to game</a></div>
        </div>
      </header>
      <main className="admin">
        {err && <div className="alert" role="alert">{err}</div>}
        {tab === "overview" && <Overview data={data} go={go} />}
        {tab === "players" && (player ? <Player key={player} id={player} me={me} back={() => setPlayer(null)} notify={notify} /> : <Players open={open} />)}
        {tab === "reports" && <Reports open={open} notify={notify} changed={load} />}
        {tab === "settings" && <Settings notify={notify} />}
        {tab === "log" && <Log />}
      </main>
    </>
  );
}
