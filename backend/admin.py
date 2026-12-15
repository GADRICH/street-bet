"""Admin dashboard API, site settings and player reports.

Make the first admin on the server with make_admin.py; admins can then promote others from the dashboard.
Every change an admin makes is written to admin_log. Private chats are only visible when a player reports them."""
import json
import secrets
import time
from datetime import datetime, timedelta, timezone
from functools import wraps

from flask import g, jsonify, request
from werkzeug.security import generate_password_hash

PAGE = 25
DEFAULTS = {"announcement": "", "registrations_open": True, "guests_open": True, "paused": False}
MAX_MONEY = 1_000_000

SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS admin_log (id INTEGER PRIMARY KEY AUTOINCREMENT, admin TEXT NOT NULL, action TEXT NOT NULL, target TEXT, detail TEXT, ts REAL NOT NULL);
CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, reporter_id INTEGER NOT NULL, reporter TEXT NOT NULL, target_id INTEGER NOT NULL,
    target TEXT NOT NULL, reason TEXT NOT NULL, evidence TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', closed_by TEXT, note TEXT, ts REAL NOT NULL);
CREATE INDEX IF NOT EXISTS tx_user ON tx (user_id);
CREATE INDEX IF NOT EXISTS tx_kind_ts ON tx (kind, ts);
CREATE INDEX IF NOT EXISTS matches_user ON matches (user_id);
"""


def settings(core):
    return {**DEFAULTS, **{r["key"]: json.loads(r["value"]) for r in core.qa("SELECT key, value FROM settings")}}


def setup(app, core):
    """core is the app module; its database helpers are reused here."""
    q1, qa, qv, run, error, is_int = core.q1, core.qa, core.qv, core.run, core.error, core.is_int

    def body():
        d = request.get_json(silent=True)
        return d if isinstance(d, dict) else {}

    def commit(payload=None):
        core.db().commit()
        return jsonify(payload or {"ok": True})

    def log(action, target="", detail=""):
        run("INSERT INTO admin_log (admin, action, target, detail, ts) VALUES (?, ?, ?, ?, ?)", g.user["username"], action, target, detail, time.time())

    def admin_required(fn):
        @wraps(fn)
        @core.auth_required
        def wrapper(*args, **kwargs):
            if not g.user["is_admin"]:
                return error("Admins only.", 403)
            return fn(*args, **kwargs)
        return wrapper

    def on_player(protect=True):
        """Look the player up. With protect, refuse to touch yourself or another admin."""
        def deco(fn):
            @wraps(fn)
            @admin_required
            def wrapper(uid, *args, **kwargs):
                u = q1("SELECT * FROM users WHERE id=?", uid)
                if not u:
                    return error("Player not found.", 404)
                if protect and u["id"] == g.user["id"]:
                    return error("You can't do that to your own account.", 409)
                if protect and u["is_admin"]:
                    return error("This player is an admin. Remove their admin access first.", 409)
                return fn(u, *args, **kwargs)
            return wrapper
        return deco

    def page_arg():
        return max(1, min(request.args.get("page", 1, type=int), 100000))

    # ---- Public --------------------------------------------------------------
    @app.get("/api/site")
    def site():
        return jsonify(settings(core))

    @app.post("/api/reports")
    @core.auth_required
    def report_player():
        d, uid = body(), g.user["id"]
        f, err = core.friend_or_error(d.get("username"))
        if err:
            return err
        reason = str(d.get("reason", "")).strip()
        if not 5 <= len(reason) <= 500:
            return error("Tell us what happened in 5 to 500 characters.", 422)
        if qv("SELECT COUNT(*) FROM reports WHERE reporter_id=? AND target_id=? AND status='open'", uid, f["id"]):
            return error("You already reported this player. An admin will look at it.", 409)
        chat = qa("SELECT from_id, body, kind, ts FROM messages WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?) ORDER BY id DESC LIMIT 20", uid, f["id"], f["id"], uid)
        evidence = [{"from": g.user["username"] if m["from_id"] == uid else f["username"], "ts": m["ts"],
                     **({"body": "", "image": m["body"] or None} if m["kind"] == "image" else {"body": m["body"]})} for m in reversed(chat)]
        run("INSERT INTO reports (reporter_id, reporter, target_id, target, reason, evidence, ts) VALUES (?, ?, ?, ?, ?, ?, ?)",
            uid, g.user["username"], f["id"], f["username"], reason, json.dumps(evidence), time.time())
        return commit(), 201

    # ---- Overview ------------------------------------------------------------
    @app.get("/api/admin/overview")
    @admin_required
    def admin_overview():
        now = time.time()
        today = datetime.now(timezone.utc).date()
        days = [(today - timedelta(days=i)).isoformat() for i in range(13, -1, -1)]
        start = datetime.fromisoformat(days[0]).replace(tzinfo=timezone.utc).timestamp()

        def daily(sql):
            got = {r["d"]: r["n"] for r in qa(sql, start)}
            return [got.get(d, 0) for d in days]
        return jsonify({
            "players": qv("SELECT COUNT(*) FROM users WHERE is_guest=0"), "guests": qv("SELECT COUNT(*) FROM users WHERE is_guest=1"),
            "online": qv("SELECT COUNT(*) FROM users WHERE last_seen>?", now - core.ONLINE_SECS),
            "active_day": qv("SELECT COUNT(*) FROM users WHERE last_seen>?", now - 86400),
            "active_week": qv("SELECT COUNT(*) FROM users WHERE last_seen>?", now - 7 * 86400),
            "banned": qv("SELECT COUNT(*) FROM users WHERE banned=1"), "open_reports": qv("SELECT COUNT(*) FROM reports WHERE status='open'"),
            "wallets": qv("SELECT COALESCE(SUM(wallet), 0) FROM users"), "debt": qv("SELECT COALESCE(SUM(owed), 0) FROM loans WHERE status='active'"),
            "playing": qv("SELECT COUNT(*) FROM matches WHERE status='playing'"), "duels": qv("SELECT COUNT(*) FROM pvp WHERE status='playing'"),
            "days": days,
            "signups": daily("SELECT date(created, 'unixepoch') AS d, COUNT(*) AS n FROM users WHERE created>=? GROUP BY d"),
            "matches": daily("SELECT date(ts, 'unixepoch') AS d, COUNT(*) AS n FROM tx WHERE kind='buy-in' AND ts>=? GROUP BY d"),
        })

    # ---- Players -------------------------------------------------------------
    FILTERS = {"all": "1=1", "members": "is_guest=0", "guests": "is_guest=1", "online": "last_seen > :cutoff", "banned": "banned=1", "admins": "is_admin=1"}
    SORTS = {"newest": "created DESC, id DESC", "seen": "last_seen DESC", "wallet": "wallet DESC", "rating": "rating DESC", "name": "username COLLATE NOCASE"}

    def row(u):
        return {**{k: u[k] for k in ("id", "username", "wallet", "rating", "matches", "wins", "created", "last_seen")},
                "is_guest": bool(u["is_guest"]), "is_admin": bool(u["is_admin"]), "banned": bool(u["banned"])}

    @app.get("/api/admin/players")
    @admin_required
    def admin_players():
        where, order = FILTERS.get(request.args.get("filter", "all")), SORTS.get(request.args.get("sort", "newest"))
        if not where or not order:
            return error("Unknown filter or sort.", 422)
        term = request.args.get("q", "").strip()
        for ch in "\\%_":
            term = term.replace(ch, "\\" + ch)
        page = page_arg()
        args = {"q": f"%{term}%", "cutoff": time.time() - core.ONLINE_SECS, "off": (page - 1) * PAGE, "n": PAGE}
        cond = f"username LIKE :q ESCAPE '\\' AND {where}"
        rows = core.db().execute(f"SELECT * FROM users WHERE {cond} ORDER BY {order} LIMIT :n OFFSET :off", args).fetchall()
        total = core.db().execute(f"SELECT COUNT(*) FROM users WHERE {cond}", args).fetchone()[0]
        return jsonify({"rows": [row(u) for u in rows], "total": total, "page": page, "pages": max(1, -(-total // PAGE))})

    def player_view(uid):
        u = q1("SELECT * FROM users WHERE id=?", uid)
        duels = qa("SELECT p.id, p.status, p.buyin, p.winner, p.a_id, a.username AS a, b.username AS b FROM pvp p JOIN users a ON a.id=p.a_id JOIN users b ON b.id=p.b_id "
                   "WHERE p.a_id=? OR p.b_id=? ORDER BY p.id DESC LIMIT 15", uid, uid)
        loans = qa("SELECT l.id, l.principal, l.owed, l.status, e.username AS lender, b.username AS borrower FROM loans l "
                   "JOIN users b ON b.id=l.borrower_id LEFT JOIN users e ON e.id=l.lender_id WHERE l.borrower_id=? OR l.lender_id=? ORDER BY l.id DESC LIMIT 15", uid, uid)
        return {
            **row(u), "ban_reason": u["ban_reason"], "debt": core.debt_of(uid),
            "friends": len(core.friend_ids(uid)), "trophies": qv("SELECT COUNT(*) FROM achievements WHERE user_id=?", uid), "messages": u["msgs_sent"],
            "reports": qv("SELECT COUNT(*) FROM reports WHERE target_id=?", uid),
            "tx": [dict(r) for r in qa("SELECT id, amount, kind, note, ts FROM tx WHERE user_id=? AND amount!=0 ORDER BY id DESC LIMIT 50", uid)],
            "games": [{"id": m["id"], "opponent": core.OPPONENTS[m["opponent"]]["name"], "status": m["status"], "buyin": m["buyin"], "chips": m["chips"], "round": m["round"]}
                      for m in qa("SELECT * FROM matches WHERE user_id=? ORDER BY id DESC LIMIT 15", uid)],
            "duels": [{"id": p["id"], "opponent": p["b"] if p["a_id"] == uid else p["a"], "buyin": p["buyin"], "status": p["status"],
                       "won": None if p["winner"] is None else p["winner"] == uid} for p in duels],
            "loans": [{**dict(l), "lender": l["lender"] or "Street Bank"} for l in loans],
        }

    @app.get("/api/admin/players/<int:uid>")
    @on_player(protect=False)
    def admin_player(u):
        return jsonify(player_view(u["id"]))

    @app.post("/api/admin/players/<int:uid>/wallet")
    @on_player(protect=False)
    def admin_wallet(u):
        d = body()
        amount, reason = d.get("amount"), str(d.get("reason", "")).strip()
        if not is_int(amount) or amount == 0 or abs(amount) > MAX_MONEY:
            return error(f"amount must be a whole number, not zero, up to {MAX_MONEY:,} either way.", 422)
        if not 3 <= len(reason) <= 120:
            return error("Give a reason (3 to 120 characters). The player sees it in their history.", 422)
        core.add_money(u["id"], amount, "admin-adjustment", reason)
        if qv("SELECT wallet FROM users WHERE id=?", u["id"]) < 0:
            core.db().rollback()
            return error("That would take the wallet below zero.", 422)
        log("wallet", u["username"], f"{amount:+,} naira: {reason}")
        return commit(player_view(u["id"]))

    @app.post("/api/admin/players/<int:uid>/rating")
    @on_player(protect=False)
    def admin_rating(u):
        rating = body().get("rating")
        if not is_int(rating) or not 0 <= rating <= 5000:
            return error("rating must be a whole number from 0 to 5000.", 422)
        run("UPDATE users SET rating=? WHERE id=?", rating, u["id"])
        log("rating", u["username"], f"{u['rating']} to {rating}")
        return commit(player_view(u["id"]))

    @app.post("/api/admin/players/<int:uid>/rename")
    @on_player()
    def admin_rename(u):
        name = str(body().get("username", "")).strip()
        if not core.USERNAME_RE.match(name):
            return error("Username must be 3 to 20 letters, numbers or underscores.", 422)
        other = core.user_by_name(name)
        if other and other["id"] != u["id"]:
            return error("That username is taken.", 409)
        run("UPDATE users SET username=? WHERE id=?", name, u["id"])
        log("rename", name, f"was {u['username']}")
        return commit(player_view(u["id"]))

    @app.post("/api/admin/players/<int:uid>/ban")
    @on_player()
    def admin_ban(u):
        d = body()
        if d.get("banned"):
            reason = str(d.get("reason", "")).strip()
            if not 3 <= len(reason) <= 200:
                return error("Give a reason (3 to 200 characters). The player sees it when they try to log in.", 422)
            run("UPDATE users SET banned=1, ban_reason=? WHERE id=?", reason, u["id"])
            log("suspend", u["username"], reason)
        else:
            run("UPDATE users SET banned=0, ban_reason=NULL WHERE id=?", u["id"])
            log("lift suspension", u["username"])
        return commit(player_view(u["id"]))

    @app.post("/api/admin/players/<int:uid>/reset-password")
    @on_player()
    def admin_reset(u):
        if u["is_guest"]:
            return error("Guests don't have a password.", 409)
        password = secrets.token_urlsafe(9)
        run("UPDATE users SET pw_hash=?, token_ver=token_ver+1 WHERE id=?", generate_password_hash(password), u["id"])
        log("reset password", u["username"])
        return commit({"password": password})  # shown once, never stored or logged

    @app.post("/api/admin/players/<int:uid>/admin")
    @on_player(protect=False)
    def admin_role(u):
        on = bool(body().get("is_admin"))
        if u["id"] == g.user["id"]:
            return error("You can't change your own admin access.", 409)
        if on and (u["is_guest"] or u["banned"]):
            return error("Only active, full accounts can be admins.", 409)
        run("UPDATE users SET is_admin=? WHERE id=?", int(on), u["id"])
        log("make admin" if on else "remove admin", u["username"])
        return commit(player_view(u["id"]))

    @app.post("/api/admin/players/<int:uid>/delete")
    @on_player()
    def admin_delete(u):
        uid = u["id"]
        if body().get("confirm") != u["username"]:
            return error("Type the username exactly to confirm.", 422)
        for p in qa("SELECT * FROM pvp WHERE status IN ('invited','playing') AND (a_id=? OR b_id=?)", uid, uid):
            other = p["b_id"] if p["a_id"] == uid else p["a_id"]
            if p["status"] == "playing" or other == p["a_id"]:  # only people who paid a buy-in get it back
                core.add_money(other, p["buyin"], "duel-refund", "opponent's account was removed")
        core.forget_images(uid)
        for table, cols in (("pvp", ("a_id", "b_id")), ("loans", ("lender_id", "borrower_id")), ("messages", ("from_id", "to_id")), ("friends", ("a", "b")),
                            ("matches", ("user_id",)), ("tx", ("user_id",)), ("achievements", ("user_id",))):
            for col in cols:
                run(f"DELETE FROM {table} WHERE {col}=?", uid)
        run("DELETE FROM users WHERE id=?", uid)
        log("delete account", u["username"], f"wallet was {u['wallet']:,} naira")
        return commit()

    @app.post("/api/admin/matches/<int:mid>/end")
    @admin_required
    def admin_end_match(mid):
        if run("UPDATE matches SET status='cashed', ai_stake=NULL WHERE id=? AND status='playing'", mid).rowcount != 1:
            return error("No match in progress with that id.", 404)
        m = q1("SELECT * FROM matches WHERE id=?", mid)
        core.add_money(m["user_id"], m["chips"], "cash-out", "match ended by an admin")
        log("end match", core.name_of(m["user_id"]), f"paid out {m['chips']:,} naira")
        return commit()

    @app.post("/api/admin/duels/<int:pid>/cancel")
    @admin_required
    def admin_cancel_duel(pid):
        p = q1("SELECT * FROM pvp WHERE id=?", pid)
        if not p or p["status"] not in ("invited", "playing") or run("UPDATE pvp SET status='cancelled' WHERE id=? AND status=?", pid, p["status"]).rowcount != 1:
            return error("No open duel with that id.", 404)
        for uid in (p["a_id"], p["b_id"]) if p["status"] == "playing" else (p["a_id"],):
            core.add_money(uid, p["buyin"], "duel-refund", "duel cancelled by an admin")
        log("cancel duel", f"{core.name_of(p['a_id'])} vs {core.name_of(p['b_id'])}", f"refunded {p['buyin']:,} naira buy-in")
        return commit()

    # ---- Reports -------------------------------------------------------------
    @app.get("/api/admin/reports")
    @admin_required
    def admin_reports():
        status = "closed" if request.args.get("status") == "closed" else "open"
        rows = qa("SELECT r.*, u.id AS live, u.banned FROM reports r LEFT JOIN users u ON u.id=r.target_id WHERE r.status=? ORDER BY r.id DESC LIMIT 100", status)
        return jsonify([{**{k: r[k] for k in ("id", "reporter", "target", "reason", "status", "closed_by", "note", "ts")}, "target_id": r["live"],
                         "banned": bool(r["banned"]), "evidence": json.loads(r["evidence"])} for r in rows])

    @app.post("/api/admin/reports/<int:rid>/close")
    @admin_required
    def admin_close_report(rid):
        note = str(body().get("note", "")).strip()[:300]
        if run("UPDATE reports SET status='closed', closed_by=?, note=? WHERE id=? AND status='open'", g.user["username"], note, rid).rowcount != 1:
            return error("Open report not found.", 404)
        log("close report", qv("SELECT target FROM reports WHERE id=?", rid), note)
        return commit()

    # ---- Settings and log ----------------------------------------------------
    @app.post("/api/admin/settings")
    @admin_required
    def admin_settings():
        d, now = body(), settings(core)
        changes = {k: d[k] for k in DEFAULTS if k in d}
        for k, v in changes.items():
            if type(v) is not type(DEFAULTS[k]):
                return error(f"{k} has the wrong type.", 422)
        if "announcement" in changes:
            changes["announcement"] = changes["announcement"].strip()
            if len(changes["announcement"]) > 200:
                return error("Keep the announcement to 200 characters.", 422)
        for k, v in changes.items():
            if v != now[k]:
                run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", k, json.dumps(v))
                log("setting", k.replace("_", " "), ("on" if v else "off") if isinstance(v, bool) else v or "cleared")
        return commit(settings(core))

    @app.get("/api/admin/log")
    @admin_required
    def admin_activity():
        page, total = page_arg(), qv("SELECT COUNT(*) FROM admin_log")
        rows = qa("SELECT id, admin, action, target, detail, ts FROM admin_log ORDER BY id DESC LIMIT ? OFFSET ?", PAGE, (page - 1) * PAGE)
        return jsonify({"rows": [dict(r) for r in rows], "page": page, "pages": max(1, -(-total // PAGE))})
