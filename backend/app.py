"""STREET BET: bet play-naira on a number against an AI rival or a friend. Built by Richard Ozoeze.
Wallet, bank and friend loans, chat, achievements, daily bonus and online duels."""
import json
import math
import os
import random
import re
import secrets
import sqlite3
import string
import sys
import time
from datetime import datetime, timedelta, timezone
from functools import wraps

from flask import Flask, g, jsonify, request
from flask_cors import CORS
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from werkzeug.security import check_password_hash, generate_password_hash

import admin
import images
import lines

DB_PATH = os.environ.get("DB_PATH") or os.path.join(os.path.dirname(__file__), "streetbet.db")
SECRET = os.environ.get("SECRET_KEY", "dev-secret-change-me")
PRODUCTION = os.environ.get("STREETBET_ENV") == "production"
if PRODUCTION and (SECRET == "dev-secret-change-me" or len(SECRET) < 32):  # refuse to run with a guessable signing key
    raise RuntimeError("Set a strong SECRET_KEY (32+ characters) before running in production.")
GUEST_LIMIT = int(os.environ.get("GUEST_LIMIT_PER_HOUR", "20"))
USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,20}$")
START_WALLET, BUYINS = 5000, [500, 1000, 2500, 5000]
ROUNDS, NUMBERS = 5, 5
HIT_MULT, JUJU_MULT = 4, 2.5  # a 1-in-5 guess pays 4x (fair odds); Juju makes it 1-in-3 and pays 2.5x
LOSS_PENALTY, DRAW_BONUS, PVP_WIN, PVP_LOSS = 10, 5, 20, 10
PURSE_PCT, BANK_RATE = 0.10, 0.20  # winner's purse is paid by the house; the bank charges 20% interest
ONLINE_SECS, PVP_TURN_SECS = 45, 45
ADMIN_SESSION_SECS = 12 * 3600  # admins log in again at least this often
PAUSED = "New games are paused for maintenance. Please try again soon."
CORE = sys.modules[__name__]  # admin.py reuses the helpers in this file

OPPONENTS = {
    # "mama" is Guy Man. The key keeps its old name so saved matches and stats still load.
    "mama": {"name": "Guy Man", "level": 1, "win": 15, "blurb": "Plays safe and small. Cool head, sharp ear."},
    "area": {"name": "Area Boy", "level": 2, "win": 25, "blurb": "Wild stakes and a big mouth. Anything can happen."},
    "chairman": {"name": "Oga Chairman", "level": 3, "win": 40, "blurb": "Reads the scoreboard. Gambles when behind, hides when ahead."},
}
EVENTS = {
    "jackpot": {"title": "Jackpot Round", "desc": "Every hit pays one extra multiple this round."},
    "owambe": {"title": "Owambe Time", "desc": "Everybody gets a 10% party bonus on their bankroll."},
    "nepa": {"title": "NEPA Don Take Light", "desc": "The rival's stake is hidden this round."},
}
ACHIEVEMENTS = [  # key, title, description, wallet reward
    ("first_bet", "First Bet", "Finish your first match.", 200),
    ("winner", "Winner Winner", "Win a match.", 300),
    ("hat_trick", "Hat-trick", "Win 3 matches in a row.", 500),
    ("sharp", "Sharp Shooter", "Hit the number 3 times in one match.", 500),
    ("all_in", "All-In Hero", "Hit the number on an all-in bet.", 500),
    ("giant_killer", "Giant Killer", "Beat Oga Chairman.", 600),
    ("juju", "Juju Master", "Hit the number with Juju active.", 300),
    ("shield", "Safe Hands", "Get saved by your Shield.", 200),
    ("comeback", "Comeback King", "Win a match after trailing.", 500),
    ("moneybags", "Moneybags", "Hold ₦10,000 in your wallet.", 500),
    ("dangote", "Dangote Jr.", "Hold ₦50,000 in your wallet.", 2000),
    ("friend", "Social Butterfly", "Make your first friend.", 200),
    ("gossip", "Gossip", "Send 10 messages.", 200),
    ("samaritan", "Good Samaritan", "Send money to a friend.", 200),
    ("lender", "Generous Lender", "Lend money to a friend.", 300),
    ("debt_free", "Debt Free", "Fully repay a loan.", 300),
    ("banked", "Bank Customer", "Take a bank loan.", 100),
    ("duel", "Head to Head", "Finish a match against a friend.", 300),
    ("duelist", "Friend Slayer", "Beat a friend online.", 500),
    ("regular", "Regular", "Claim the daily bonus 3 days running.", 300),
]

app = Flask(__name__)
CORS(app, origins=os.environ.get("CORS_ORIGINS", "*").split(","))  # in production Nginx serves site and API from one origin
if os.environ.get("BEHIND_PROXY") == "1":  # trust Nginx's X-Forwarded-* headers so each visitor's real IP is seen
    from werkzeug.middleware.proxy_fix import ProxyFix
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)
signer = URLSafeTimedSerializer(SECRET)


# ---- Database --------------------------------------------------------------
def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH, timeout=10)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    conn = g.pop("db", None)
    if conn:
        conn.close()


def q1(sql, *a): return db().execute(sql, a).fetchone()
def qa(sql, *a): return db().execute(sql, a).fetchall()
def qv(sql, *a): return db().execute(sql, a).fetchone()[0]
def run(sql, *a): return db().execute(sql, a)


def init_db():
    os.makedirs(os.path.dirname(os.path.abspath(DB_PATH)), exist_ok=True)
    with sqlite3.connect(DB_PATH) as c:
        c.execute("PRAGMA journal_mode=WAL")  # readers and writers don't block each other
        c.executescript("""
        CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
            pw_hash TEXT NOT NULL, rating INTEGER NOT NULL DEFAULT 1000, matches INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
            win_streak INTEGER NOT NULL DEFAULT 0, best_streak INTEGER NOT NULL DEFAULT 0, best_chips INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS matches (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
            opponent TEXT NOT NULL, round INTEGER NOT NULL DEFAULT 1, chips INTEGER NOT NULL, ai_chips INTEGER NOT NULL,
            status TEXT NOT NULL DEFAULT 'playing', juju_left INTEGER NOT NULL DEFAULT 1, shield_left INTEGER NOT NULL DEFAULT 1,
            hidden INTEGER, ai_guess INTEGER, ai_stake INTEGER, intro TEXT, elim TEXT NOT NULL DEFAULT '[]',
            juju_active INTEGER NOT NULL DEFAULT 0, log TEXT NOT NULL DEFAULT '[]', rating_delta INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS tx (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, amount INTEGER NOT NULL, kind TEXT NOT NULL, note TEXT, ts REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS friends (id INTEGER PRIMARY KEY AUTOINCREMENT, a INTEGER NOT NULL, b INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', UNIQUE(a, b));
        CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, from_id INTEGER NOT NULL, to_id INTEGER NOT NULL, body TEXT NOT NULL,
            kind TEXT NOT NULL DEFAULT 'text', ref INTEGER, ts REAL NOT NULL, read INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS loans (id INTEGER PRIMARY KEY AUTOINCREMENT, lender_id INTEGER, borrower_id INTEGER NOT NULL, principal INTEGER NOT NULL,
            owed INTEGER NOT NULL, status TEXT NOT NULL, ts REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS achievements (user_id INTEGER NOT NULL, key TEXT NOT NULL, ts REAL NOT NULL, PRIMARY KEY (user_id, key));
        CREATE TABLE IF NOT EXISTS pvp (id INTEGER PRIMARY KEY AUTOINCREMENT, a_id INTEGER NOT NULL, b_id INTEGER NOT NULL, buyin INTEGER NOT NULL,
            status TEXT NOT NULL DEFAULT 'invited', round INTEGER NOT NULL DEFAULT 1, chips_a INTEGER NOT NULL, chips_b INTEGER NOT NULL,
            hidden INTEGER, a_pick INTEGER, a_stake INTEGER, b_pick INTEGER, b_stake INTEGER, log TEXT NOT NULL DEFAULT '[]',
            deadline REAL, winner INTEGER, ra INTEGER NOT NULL DEFAULT 0, rb INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS pvp_react (id INTEGER PRIMARY KEY AUTOINCREMENT, pvp_id INTEGER NOT NULL, from_id INTEGER NOT NULL, emoji TEXT NOT NULL, ts REAL NOT NULL);""")
        for table, col in [("matches", "event TEXT"), ("matches", "used TEXT NOT NULL DEFAULT '[]'"), ("matches", "buyin INTEGER NOT NULL DEFAULT 1000"),
                           ("users", f"wallet INTEGER NOT NULL DEFAULT {START_WALLET}"), ("users", "last_seen REAL"), ("users", "last_daily TEXT"),
                           ("users", "daily_streak INTEGER NOT NULL DEFAULT 0"), ("users", "is_guest INTEGER NOT NULL DEFAULT 0"), ("users", "created REAL"), ("users", "msgs_sent INTEGER NOT NULL DEFAULT 0"),
                           ("users", "is_admin INTEGER NOT NULL DEFAULT 0"), ("users", "banned INTEGER NOT NULL DEFAULT 0"), ("users", "ban_reason TEXT"),
                           ("users", "token_ver INTEGER NOT NULL DEFAULT 0")]:
            try:  # upgrade older databases in place
                c.execute(f"ALTER TABLE {table} ADD COLUMN {col}")
            except sqlite3.OperationalError:
                pass
        c.executescript(admin.SCHEMA)
        # older versions didn't save a join date for full accounts: use their first history entry
        c.execute("UPDATE users SET created=(SELECT MIN(ts) FROM tx WHERE user_id=users.id) WHERE created IS NULL")


# ---- Helpers ---------------------------------------------------------------
def error(message, status):
    return jsonify({"error": message}), status


def is_int(x):
    return isinstance(x, int) and not isinstance(x, bool)


def unit_for(buyin):
    return max(10, buyin // 20)  # smallest stake allowed at a table


def name_of(uid):
    return qv("SELECT username FROM users WHERE id=?", uid)


def add_money(uid, amount, kind, note=""):
    """Every wallet change goes through here so it shows up in the history."""
    run("UPDATE users SET wallet = wallet + ? WHERE id=?", amount, uid)
    run("INSERT INTO tx (user_id, amount, kind, note, ts) VALUES (?, ?, ?, ?, ?)", uid, amount, kind, note, time.time())


def debt_of(uid):
    return qv("SELECT COALESCE(SUM(owed), 0) FROM loans WHERE borrower_id=? AND status='active'", uid)


def today():
    return datetime.now(timezone.utc).date().isoformat()


def daily_info(u):
    t, y = today(), (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()
    ready = u["last_daily"] != t
    streak = u["daily_streak"] if u["last_daily"] in (t, y) else 0
    return {"ready": ready, "streak": streak, "amount": 500 + 100 * min(streak if ready else streak + 1 - 1, 10)}


def user_view(u):
    v = {k: u[k] for k in ("username", "rating", "matches", "wins", "win_streak", "best_streak", "best_chips", "wallet", "is_guest")}
    v["debt"] = debt_of(u["id"])
    v["is_admin"] = bool(u["is_admin"])
    return v


def suspended(u):
    return f"This account is suspended. Reason: {u['ban_reason']}"


def members_only():
    return error("Create a free account to use friends, chat, gifts and duels.", 403)


def friend_ids(uid):
    return [r["b"] if r["a"] == uid else r["a"] for r in qa("SELECT a, b FROM friends WHERE status='accepted' AND (a=? OR b=?)", uid, uid)]


def user_by_name(name):
    return q1("SELECT * FROM users WHERE username=?", str(name or "").strip())


def friend_or_error(name):
    f = user_by_name(name)
    if not f:
        return None, error("No player with that username.", 404)
    if f["id"] not in friend_ids(g.user["id"]):
        return None, error("You can only do that with friends.", 403)
    return f, None


def post(from_id, to_id, body, kind="text", ref=None):
    run("INSERT INTO messages (from_id, to_id, body, kind, ref, ts) VALUES (?, ?, ?, ?, ?, ?)", from_id, to_id, body, kind, ref, time.time())


def me_payload(uid, status=200, with_token=False):
    u = q1("SELECT * FROM users WHERE id=?", uid)
    a = q1("SELECT id, opponent, round FROM matches WHERE user_id=? AND status='playing'", uid)
    p = q1("SELECT * FROM pvp WHERE (a_id=? OR b_id=?) AND status IN ('invited','playing')", uid, uid)
    body = {
        "user": user_view(u),
        "active": {"id": a["id"], "opponent": OPPONENTS[a["opponent"]]["name"], "round": a["round"]} if a else None,
        "pvp": {"id": p["id"], "status": p["status"], "opponent": name_of(p["b_id"] if p["a_id"] == uid else p["a_id"]), "mine": p["a_id"] == uid} if p else None,
        "badges": {"chat": qv("SELECT COUNT(*) FROM messages WHERE to_id=? AND read=0", uid),
                   "friends": qv("SELECT COUNT(*) FROM friends WHERE b=? AND status='pending'", uid) + qv("SELECT COUNT(*) FROM pvp WHERE b_id=? AND status='invited'", uid)},
        "daily": daily_info(u),
    }
    if with_token:
        body["token"] = signer.dumps({"uid": uid, "v": u["token_ver"]})
    return jsonify(body), status


def auth_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return error("Missing Authorization header. Log in first.", 401)
        try:
            token, issued = signer.loads(header[7:], max_age=7 * 86400, return_timestamp=True)
            uid = token["uid"]
        except SignatureExpired:
            return error("Your session expired. Log in again.", 401)
        except BadSignature:
            return error("Invalid token.", 401)
        user = q1("SELECT * FROM users WHERE id=?", uid)
        if not user:
            return error("Account not found.", 401)
        if token.get("v", 0) != user["token_ver"]:  # the password changed since this login
            return error("Your password was changed. Log in again.", 401)
        if user["banned"]:
            return error(suspended(user), 401)
        if user["is_admin"] and time.time() - issued.timestamp() > ADMIN_SESSION_SECS:
            return error("For safety, admins log in again every 12 hours.", 401)
        run("UPDATE users SET last_seen=? WHERE id=?", time.time(), uid)
        db().commit()
        g.user = user
        return fn(*args, **kwargs)
    return wrapper


def check_achievements(uid):
    """Unlock anything newly earned, pay the reward into the wallet and return what unlocked."""
    u = q1("SELECT * FROM users WHERE id=?", uid)
    have = {r["key"] for r in qa("SELECT key FROM achievements WHERE user_id=?", uid)}
    finished = [(r, json.loads(r["log"])) for r in qa("SELECT opponent, status, log FROM matches WHERE user_id=? AND status IN ('won','lost','draw')", uid)]
    entries = [e for _, lg in finished for e in lg]
    pvp_done = qv("SELECT COUNT(*) FROM pvp WHERE status='done' AND (a_id=? OR b_id=?)", uid, uid)
    earned = {
        "first_bet": bool(finished) or pvp_done > 0, "winner": u["wins"] > 0, "hat_trick": u["best_streak"] >= 3,
        "sharp": any(sum(e["pick"] == e["hidden"] for e in lg) >= 3 for _, lg in finished),
        "all_in": any(e.get("allin") and e["pick"] == e["hidden"] for e in entries),
        "giant_killer": any(r["status"] == "won" and r["opponent"] == "chairman" for r, _ in finished),
        "juju": any(e.get("juju") and e["delta"] > 0 for e in entries), "shield": any(e.get("shielded") for e in entries),
        "comeback": any(r["status"] == "won" and any(e.get("chips", 1) < e.get("ai_chips", 0) for e in lg[:-1]) for r, lg in finished),
        "moneybags": u["wallet"] >= 10000, "dangote": u["wallet"] >= 50000,
        "friend": bool(friend_ids(uid)), "gossip": u["msgs_sent"] >= 10,
        "samaritan": qv("SELECT COUNT(*) FROM tx WHERE user_id=? AND kind='gift-sent'", uid) > 0,
        "lender": qv("SELECT COUNT(*) FROM loans WHERE lender_id=? AND status IN ('active','paid')", uid) > 0,
        "debt_free": qv("SELECT COUNT(*) FROM loans WHERE borrower_id=? AND status='paid'", uid) > 0,
        "banked": qv("SELECT COUNT(*) FROM loans WHERE borrower_id=? AND lender_id IS NULL", uid) > 0,
        "duel": pvp_done > 0, "duelist": qv("SELECT COUNT(*) FROM pvp WHERE status='done' AND winner=?", uid) > 0,
        "regular": u["daily_streak"] >= 3,
    }
    new = []
    for key, title, _desc, reward in ACHIEVEMENTS:
        if earned.get(key) and key not in have:
            run("INSERT INTO achievements (user_id, key, ts) VALUES (?, ?, ?)", uid, key, time.time())
            add_money(uid, reward, "achievement", title)
            new.append({"key": key, "title": title, "reward": reward})
    return new


def done(body, uid, status=200):
    body["unlocked"] = check_achievements(uid)
    db().commit()
    return jsonify(body), status


def settle_user(uid, status, chips, rating_delta, note, purse=0):
    """A finished match: chips are cashed out into the wallet, then stats and rating update."""
    u = q1("SELECT * FROM users WHERE id=?", uid)
    if chips > 0:
        add_money(uid, chips, "cash-out", note)
    if purse:
        add_money(uid, purse, "winner's purse", note)
    won = status == "won"
    streak = u["win_streak"] + 1 if won else u["win_streak"] if status == "draw" else 0
    rating = max(0, u["rating"] + rating_delta)
    run("UPDATE users SET rating=?, matches=matches+1, wins=wins+?, win_streak=?, best_streak=?, best_chips=? WHERE id=?",
        rating, int(won), streak, max(u["best_streak"], streak), max(u["best_chips"], chips), uid)
    return rating - u["rating"]


# ---- Accounts --------------------------------------------------------------
@app.get("/api/username-available")
def username_available():
    name = request.args.get("name", "").strip()
    if not USERNAME_RE.match(name):
        return error("Invalid username.", 422)
    return jsonify({"available": not user_by_name(name)})


@app.post("/api/register")
def register():
    data = request.get_json(silent=True) or {}
    username, password = str(data.get("username", "")).strip(), str(data.get("password", ""))
    if not USERNAME_RE.match(username):
        return error("Username must be 3 to 20 letters, numbers or underscores.", 422)
    if len(password) < 6:
        return error("Password must be at least 6 characters.", 422)
    if not admin.settings(CORE)["registrations_open"]:
        return error("New accounts are closed right now. Please check back later.", 403)
    try:
        cur = run("INSERT INTO users (username, pw_hash, wallet, created) VALUES (?, ?, ?, ?)", username, generate_password_hash(password), START_WALLET, time.time())
        db().commit()
    except sqlite3.IntegrityError:  # UNIQUE constraint, case-insensitive
        return error("That username is taken. Try another.", 409)
    add_money(cur.lastrowid, 0, "welcome", "Welcome to Street Bet")
    db().commit()
    return me_payload(cur.lastrowid, 201, with_token=True)


@app.post("/api/login")
def login():
    data = request.get_json(silent=True) or {}
    user = user_by_name(data.get("username"))
    if not user or not check_password_hash(user["pw_hash"], str(data.get("password", ""))):
        return error("Wrong username or password.", 401)
    if user["banned"]:
        return error(suspended(user), 403)
    return me_payload(user["id"], with_token=True)


@app.post("/api/password")
@auth_required
def change_password():
    """Logs out every other device and returns a fresh token for this one."""
    if g.user["is_guest"]:
        return error("Create an account first to set a password.", 403)
    d = request.get_json(silent=True) or {}
    if not check_password_hash(g.user["pw_hash"], str(d.get("current", ""))):
        return error("Your current password is wrong.", 403)
    if len(str(d.get("password", ""))) < 6:
        return error("Password must be at least 6 characters.", 422)
    run("UPDATE users SET pw_hash=?, token_ver=token_ver+1 WHERE id=?", generate_password_hash(str(d["password"])), g.user["id"])
    db().commit()
    return me_payload(g.user["id"], with_token=True)


@app.get("/api/me")
@auth_required
def me():
    return me_payload(g.user["id"])


@app.get("/api/health")
def health():
    """For uptime checks and load balancers."""
    return jsonify({"ok": qv("SELECT 1") == 1, "time": int(time.time())})


# ---- Guests ----------------------------------------------------------------
GUEST_HITS = {}  # simple per-device limit so guest accounts can't be mass-produced


def valid_credentials(username, password):
    if not USERNAME_RE.match(username):
        return "Username must be 3 to 20 letters, numbers or underscores."
    if len(password) < 6:
        return "Password must be at least 6 characters."


@app.post("/api/guest")
def guest():
    if not admin.settings(CORE)["guests_open"]:
        return error("Guest play is closed right now. Please create a free account.", 403)
    ip, now = request.remote_addr or "?", time.time()
    recent = [t for t in GUEST_HITS.get(ip, []) if now - t < 3600]
    if len(recent) >= GUEST_LIMIT:
        return error("Too many guest accounts from this device. Please create a free account.", 429)
    GUEST_HITS[ip] = recent + [now]
    for old in qa("SELECT id FROM users WHERE is_guest=1 AND created < ?", now - 14 * 86400):  # tidy up abandoned guests
        for table, col in (("matches", "user_id"), ("tx", "user_id"), ("achievements", "user_id"), ("loans", "borrower_id")):
            run(f"DELETE FROM {table} WHERE {col}=?", old["id"])
        run("DELETE FROM users WHERE id=?", old["id"])
    for _ in range(10):
        name = "Guest" + "".join(random.choices(string.ascii_lowercase + string.digits, k=5))
        try:
            cur = run("INSERT INTO users (username, pw_hash, wallet, is_guest, created) VALUES (?, ?, ?, 1, ?)",
                      name, generate_password_hash(secrets.token_urlsafe(16)), START_WALLET, now)
            break
        except sqlite3.IntegrityError:
            continue
    add_money(cur.lastrowid, 0, "welcome", "Guest account")
    db().commit()
    return me_payload(cur.lastrowid, 201, with_token=True)


@app.post("/api/guest/upgrade")
@auth_required
def guest_upgrade():
    """Turn a guest into a full account. Money, trophies and stats stay."""
    if not g.user["is_guest"]:
        return error("You already have a full account.", 409)
    data = request.get_json(silent=True) or {}
    username, password = str(data.get("username", "")).strip(), str(data.get("password", ""))
    problem = valid_credentials(username, password)
    if problem:
        return error(problem, 422)
    try:
        run("UPDATE users SET username=?, pw_hash=?, is_guest=0 WHERE id=?", username, generate_password_hash(password), g.user["id"])
        db().commit()
    except sqlite3.IntegrityError:
        return error("That username is taken. Try another.", 409)
    return me_payload(g.user["id"])


# ---- Match against the AI --------------------------------------------------
def match_view(m):
    o = OPPONENTS[m["opponent"]]
    over = m["status"] != "playing"
    return {
        "id": m["id"], "opponent": {"key": m["opponent"], "name": o["name"]},
        "round": min(m["round"], ROUNDS), "rounds": ROUNDS, "chips": m["chips"], "ai_chips": m["ai_chips"],
        "ai_stake": None if over or m["event"] == "nepa" else m["ai_stake"], "status": m["status"],
        "event": {"key": m["event"], **EVENTS[m["event"]]} if m["event"] else None,
        "juju_left": m["juju_left"], "shield_left": m["shield_left"], "juju_active": bool(m["juju_active"]),
        "eliminated": json.loads(m["elim"]), "intro": m["intro"], "buyin": m["buyin"], "min_stake": unit_for(m["buyin"]),
        "purse": int(m["buyin"] * PURSE_PCT), "log": json.loads(m["log"]), "rating_delta": m["rating_delta"],
    }  # the hidden number and the AI's guess are never sent until the round is played


def my_match(mid):
    return q1("SELECT * FROM matches WHERE id=? AND user_id=?", mid, g.user["id"])


def update(table, rid, fields):
    run(f"UPDATE {table} SET {', '.join(f'{k}=?' for k in fields)} WHERE id=?", *fields.values(), rid)


def pick_ai_stake(opp, ai_chips, chips, rnd, unit):
    """Each rival has a style. Stakes are whole multiples of the table unit (or everything left)."""
    if ai_chips <= unit:
        return ai_chips
    if opp == "mama":
        frac = random.uniform(0.05, 0.15)
    elif opp == "area":
        frac = 1.0 if random.random() < 0.12 else random.choice([0.1, 0.2, 0.3, 0.5])
    else:  # chairman reads the scoreboard
        frac = (random.uniform(0.3, 0.6) if rnd < ROUNDS else 1.0) if ai_chips < chips else random.uniform(0.04, 0.12)
    return min(ai_chips, max(unit, int(round(ai_chips * frac / unit)) * unit))


def round_fields(opp, rnd, chips, ai_chips, user, used, buyin):
    event = random.choice(list(EVENTS)) if rnd >= 2 and random.random() < 0.4 else None
    if event == "owambe":
        chips, ai_chips = chips + buyin // 10, ai_chips + buyin // 10
    stake = pick_ai_stake(opp, ai_chips, chips, rnd, unit_for(buyin))
    return {"round": rnd, "chips": chips, "ai_chips": ai_chips, "hidden": random.randint(1, NUMBERS),
            "ai_guess": random.randint(1, NUMBERS), "ai_stake": stake, "event": event, "elim": "[]", "juju_active": 0,
            "intro": lines.intro(opp, rnd, ROUNDS, chips, ai_chips, stake, event, {"user": user}, used)}


@app.get("/api/opponents")
def opponents():
    return jsonify([{"key": k, **v} for k, v in OPPONENTS.items()])


@app.post("/api/matches")
@auth_required
def start_match():
    body = request.get_json(silent=True) or {}
    opp, buyin = body.get("opponent"), body.get("buyin", 1000)
    if opp not in OPPONENTS:
        return error("opponent must be 'mama', 'area' or 'chairman'.", 422)
    if buyin not in BUYINS:
        return error(f"buyin must be one of {BUYINS}.", 422)
    active = q1("SELECT * FROM matches WHERE user_id=? AND status='playing'", g.user["id"])
    if active:  # resume instead of starting a second match
        return jsonify(match_view(active))
    if admin.settings(CORE)["paused"]:
        return error(PAUSED, 503)
    if g.user["wallet"] < buyin:
        return error("Not enough money in your wallet. Claim your daily bonus or borrow from the bank or a friend.", 402)
    add_money(g.user["id"], -buyin, "buy-in", f"vs {OPPONENTS[opp]['name']}")
    cur = run("INSERT INTO matches (user_id, opponent, chips, ai_chips, buyin) VALUES (?, ?, ?, ?, ?)", g.user["id"], opp, buyin, buyin, buyin)
    used = []
    update("matches", cur.lastrowid, {**round_fields(opp, 1, buyin, buyin, g.user["username"], used, buyin), "used": json.dumps(used)})
    db().commit()
    return jsonify(match_view(my_match(cur.lastrowid))), 201


@app.post("/api/matches/<int:mid>/juju")
@auth_required
def juju(mid):
    m = my_match(mid)
    if not m:
        return error("Match not found.", 404)
    if m["status"] != "playing":
        return error("This match is over.", 409)
    if m["juju_left"] < 1:
        return error("You already used your Juju this match.", 409)
    wrong = [n for n in range(1, NUMBERS + 1) if n != m["hidden"]]
    update("matches", mid, {"juju_left": 0, "juju_active": 1, "elim": json.dumps(random.sample(wrong, 2))})
    db().commit()
    return jsonify(match_view(my_match(mid)))


@app.post("/api/matches/<int:mid>/play")
@auth_required
def play(mid):
    m = my_match(mid)
    if not m:
        return error("Match not found.", 404)
    if m["status"] != "playing":
        return error("This match is over.", 409)
    d = request.get_json(silent=True) or {}
    pick, stake, shield = d.get("pick"), d.get("stake"), bool(d.get("shield"))
    unit = unit_for(m["buyin"])
    if not is_int(pick) or not 1 <= pick <= NUMBERS:
        return error(f"pick must be a whole number from 1 to {NUMBERS}.", 422)
    if pick in json.loads(m["elim"]):
        return error("You crossed that number out with Juju.", 422)
    low = min(unit, m["chips"])
    if not is_int(stake) or not low <= stake <= m["chips"]:
        return error(f"stake must be a whole number from {low} to {m['chips']}.", 422)
    if shield and m["shield_left"] < 1:
        return error("You already used your Shield this match.", 409)

    jackpot = m["event"] == "jackpot"
    hit, ai_hit = pick == m["hidden"], m["ai_guess"] == m["hidden"]
    base = HIT_MULT + int(jackpot)
    mult = JUJU_MULT + int(jackpot) if m["juju_active"] else base
    delta = round(stake * mult) if hit else (0 if shield else -stake)
    ai_delta = round(m["ai_stake"] * base) if ai_hit else -m["ai_stake"]
    chips, ai_chips = m["chips"] + delta, m["ai_chips"] + ai_delta
    outcome = "both" if hit and ai_hit else "you" if hit else "ai" if ai_hit else "none"
    result = {"round": m["round"], "pick": pick, "stake": stake, "shield": shield, "shielded": shield and not hit,
              "hidden": m["hidden"], "ai_guess": m["ai_guess"], "ai_stake": m["ai_stake"], "delta": delta,
              "ai_delta": ai_delta, "outcome": outcome, "mult": mult, "event": m["event"],
              "chips": chips, "ai_chips": ai_chips, "allin": stake == m["chips"], "juju": bool(m["juju_active"])}
    prev = json.loads(m["log"])
    fields = {"chips": chips, "ai_chips": ai_chips, "log": json.dumps(prev + [result]), "shield_left": m["shield_left"] - int(shield)}

    # Banter: built from many parts and never repeated within a match.
    used, name = json.loads(m["used"]), g.user["username"]
    last_hit = bool(prev) and prev[-1]["pick"] == prev[-1]["hidden"]
    state = {"allin": stake == m["chips"], "big": m["chips"] > stake >= m["chips"] / 2, "small": stake <= max(unit, m["chips"] * 0.1),
             "shielded": shield and not hit, "juju": bool(m["juju_active"]), "near": not hit and abs(pick - m["hidden"]) == 1,
             "same": pick == m["ai_guess"], "cold": bool(prev) and not hit and not last_hit, "hot": hit and last_hit,
             "lead_me": chips > ai_chips + unit * 2, "lead_ai": ai_chips > chips + unit * 2, "close": abs(chips - ai_chips) <= unit * 2,
             "final": m["round"] == ROUNDS, "bust_me": chips <= 0, "bust_ai": ai_chips <= 0}
    ctx = {"user": name, "pick": pick, "hidden": m["hidden"], "stake": f"₦{stake:,}"}
    result["taunt"] = lines.outcome(outcome, m["opponent"], used, ctx, [k for k, on in state.items() if on])
    result["think"] = lines.think(used, ctx)

    if m["round"] >= ROUNDS or chips <= 0 or ai_chips <= 0:  # match over: most naira wins, and you cash out your chips
        status = "won" if chips > ai_chips else "lost" if chips < ai_chips else "draw"
        o = OPPONENTS[m["opponent"]]
        rd = settle_user(g.user["id"], status, chips, o["win"] if status == "won" else DRAW_BONUS if status == "draw" else -LOSS_PENALTY,
                         f"vs {o['name']}", int(m["buyin"] * PURSE_PCT) if status == "won" else 0)
        fields.update(status=status, rating_delta=rd, ai_stake=None)
    else:
        fields.update(round_fields(m["opponent"], m["round"] + 1, chips, ai_chips, name, used, m["buyin"]))
    fields["used"] = json.dumps(used[-150:])
    update("matches", mid, fields)
    return done({"match": match_view(my_match(mid)), "result": result}, g.user["id"])


@app.post("/api/matches/<int:mid>/gist")
@auth_required
def gist(mid):
    """Trash-talk the rival and get a reply. Pure fun, no effect on the game."""
    m = my_match(mid)
    if not m:
        return error("Match not found.", 404)
    if m["status"] != "playing":
        return error("This match is over.", 409)
    kind = (request.get_json(silent=True) or {}).get("kind")
    if kind not in lines.GIST:
        return error("kind must be 'tease', 'beg', 'boast' or 'respect'.", 422)
    used = json.loads(m["used"])
    reply = lines.gist(kind, m["opponent"], used, {"user": g.user["username"]})
    update("matches", mid, {"used": json.dumps(used[-150:])})
    db().commit()
    return jsonify({"reply": reply})


@app.post("/api/matches/<int:mid>/cashout")
@auth_required
def cashout(mid):
    """Leave between rounds and keep the chips you have. No rating change, no winner's purse."""
    m = my_match(mid)
    if not m:
        return error("Match not found.", 404)
    if m["status"] != "playing":
        return error("This match is over.", 409)
    add_money(g.user["id"], m["chips"], "cash-out", f"left match vs {OPPONENTS[m['opponent']]['name']}")
    update("matches", mid, {"status": "cashed", "ai_stake": None})
    return done(match_view(my_match(mid)), g.user["id"])


# ---- Friends and chat ------------------------------------------------------
@app.get("/api/users/search")
@auth_required
def search_users():
    if g.user["is_guest"]:
        return members_only()
    term = request.args.get("q", "").strip()
    if len(term) < 2:
        return jsonify([])
    rows = qa("SELECT username FROM users WHERE username LIKE ? AND id != ? ORDER BY username LIMIT 5", re.sub(r"[%_]", "", term) + "%", g.user["id"])
    return jsonify([r["username"] for r in rows])


@app.get("/api/friends")
@auth_required
def friends():
    uid, cutoff = g.user["id"], time.time() - ONLINE_SECS
    out = []
    for fid in friend_ids(uid):
        f = q1("SELECT * FROM users WHERE id=?", fid)
        out.append({"username": f["username"], "online": (f["last_seen"] or 0) > cutoff, "rating": f["rating"],
                    "unread": qv("SELECT COUNT(*) FROM messages WHERE from_id=? AND to_id=? AND read=0", fid, uid)})
    out.sort(key=lambda f: (not f["online"], f["username"].lower()))
    return jsonify({
        "friends": out,
        "incoming": [{"id": r["id"], "username": r["username"]} for r in qa("SELECT f.id, u.username FROM friends f JOIN users u ON u.id=f.a WHERE f.b=? AND f.status='pending'", uid)],
        "outgoing": [r["username"] for r in qa("SELECT u.username FROM friends f JOIN users u ON u.id=f.b WHERE f.a=? AND f.status='pending'", uid)],
    })


@app.post("/api/friends")
@auth_required
def add_friend():
    if g.user["is_guest"]:
        return members_only()
    uid = g.user["id"]
    other = user_by_name((request.get_json(silent=True) or {}).get("username"))
    if not other:
        return error("No player with that username.", 404)
    if other["id"] == uid:
        return error("You can't add yourself.", 422)
    ex = q1("SELECT * FROM friends WHERE (a=? AND b=?) OR (a=? AND b=?)", uid, other["id"], other["id"], uid)
    if ex and ex["status"] == "accepted":
        return error("You are already friends.", 409)
    if ex and ex["a"] == uid:
        return error("You already sent this player a request.", 409)
    if ex:  # they already asked us: accept
        run("UPDATE friends SET status='accepted' WHERE id=?", ex["id"])
        return done({"status": "accepted"}, uid)
    run("INSERT INTO friends (a, b) VALUES (?, ?)", uid, other["id"])
    return done({"status": "sent"}, uid, 201)


@app.post("/api/friends/<int:rid>/respond")
@auth_required
def respond_friend(rid):
    r = q1("SELECT * FROM friends WHERE id=? AND b=? AND status='pending'", rid, g.user["id"])
    if not r:
        return error("Request not found.", 404)
    if (request.get_json(silent=True) or {}).get("accept"):
        run("UPDATE friends SET status='accepted' WHERE id=?", rid)
    else:
        run("DELETE FROM friends WHERE id=?", rid)
    return done({"ok": True}, g.user["id"])


def msg_view(m, uid):
    card = None
    if m["kind"] == "loan":
        l = q1("SELECT * FROM loans WHERE id=?", m["ref"])
        if l:
            card = {"type": "loan", "id": l["id"], "amount": l["principal"], "status": l["status"], "can_respond": l["lender_id"] == uid and l["status"] == "requested"}
    elif m["kind"] == "challenge":
        p = q1("SELECT * FROM pvp WHERE id=?", m["ref"])
        if p:
            card = {"type": "challenge", "id": p["id"], "buyin": p["buyin"], "status": p["status"], "can_respond": p["b_id"] == uid and p["status"] == "invited"}
    if m["kind"] == "image":  # the body is the picture id, or empty once it has expired
        return {"id": m["id"], "mine": m["from_id"] == uid, "body": "", "kind": "image", "image": m["body"] or None, "card": None, "ts": m["ts"]}
    return {"id": m["id"], "mine": m["from_id"] == uid, "body": m["body"], "kind": m["kind"], "card": card, "ts": m["ts"]}


@app.get("/api/chat/<username>")
@auth_required
def chat_get(username):
    f, err = friend_or_error(username)
    if err:
        return err
    uid, after = g.user["id"], request.args.get("after", 0, type=int)
    run("UPDATE messages SET read=1 WHERE to_id=? AND from_id=?", uid, f["id"])
    rows = qa("SELECT * FROM messages WHERE id > ? AND ((from_id=? AND to_id=?) OR (from_id=? AND to_id=?)) ORDER BY id LIMIT 200", after, uid, f["id"], f["id"], uid)
    db().commit()
    return jsonify([msg_view(m, uid) for m in rows])


@app.post("/api/chat/<username>")
@auth_required
def chat_post(username):
    if g.user["is_guest"]:
        return members_only()
    f, err = friend_or_error(username)
    if err:
        return err
    text = str((request.get_json(silent=True) or {}).get("body", "")).strip()
    if not 1 <= len(text) <= 300:
        return error("Message must be 1 to 300 characters.", 422)
    post(g.user["id"], f["id"], text)
    run("UPDATE users SET msgs_sent = msgs_sent + 1 WHERE id=?", g.user["id"])
    return done({"ok": True}, g.user["id"], 201)


# ---- Wallet, gifts, loans, daily bonus -------------------------------------
@app.get("/api/wallet")
@auth_required
def wallet():
    uid, u = g.user["id"], q1("SELECT * FROM users WHERE id=?", g.user["id"])
    loans = []
    for l in qa("SELECT l.*, b.username AS bname, e.username AS lname FROM loans l JOIN users b ON b.id=l.borrower_id LEFT JOIN users e ON e.id=l.lender_id "
                "WHERE (l.borrower_id=? OR l.lender_id=?) AND l.status IN ('active','requested') ORDER BY l.id DESC", uid, uid):
        owe = l["borrower_id"] == uid
        loans.append({"id": l["id"], "kind": "bank" if l["lender_id"] is None else "friend", "owe": owe,
                      "who": (l["lname"] or "Street Bank") if owe else l["bname"], "principal": l["principal"], "owed": l["owed"], "status": l["status"]})
    return jsonify({
        "wallet": u["wallet"], "debt": debt_of(uid), "loans": loans, "daily": daily_info(u), "buyins": BUYINS,
        "bank": {"limit": min(10000, 2000 + max(0, u["rating"] - 1000) * 5), "rate": BANK_RATE,
                 "has_loan": qv("SELECT COUNT(*) FROM loans WHERE borrower_id=? AND lender_id IS NULL AND status='active'", uid) > 0},
        "tx": [dict(r) for r in qa("SELECT amount, kind, note, ts FROM tx WHERE user_id=? AND NOT (amount = 0) ORDER BY id DESC LIMIT 15", uid)],
    })


@app.post("/api/daily/claim")
@auth_required
def claim_daily():
    u = g.user
    info = daily_info(u)
    if not info["ready"]:
        return error("You already claimed today's bonus. Come back tomorrow.", 409)
    streak = info["streak"] + 1
    amount = 500 + 100 * min(streak - 1, 10)
    add_money(u["id"], amount, "daily", f"Day {streak} bonus")
    run("UPDATE users SET last_daily=?, daily_streak=? WHERE id=?", today(), streak, u["id"])
    return done({"amount": amount, "streak": streak}, u["id"])


@app.post("/api/transfer")
@auth_required
def transfer():
    if g.user["is_guest"]:
        return members_only()
    d = request.get_json(silent=True) or {}
    f, err = friend_or_error(d.get("to"))
    if err:
        return err
    amount, uid = d.get("amount"), g.user["id"]
    if not is_int(amount) or amount < 50:
        return error("amount must be a whole number of at least 50.", 422)
    if amount > g.user["wallet"]:
        return error("You don't have that much in your wallet.", 402)
    add_money(uid, -amount, "gift-sent", f"to {f['username']}")
    add_money(f["id"], amount, "gift-received", f"from {g.user['username']}")
    post(uid, f["id"], f"sent a gift of ₦{amount:,}", "system")
    return done({"ok": True}, uid)


@app.post("/api/loans/bank")
@auth_required
def bank_loan():
    amount, u = (request.get_json(silent=True) or {}).get("amount"), g.user
    limit = min(10000, 2000 + max(0, u["rating"] - 1000) * 5)
    if not is_int(amount) or not 500 <= amount <= limit:
        return error(f"amount must be a whole number from 500 to {limit}. Raise your rating for a bigger limit.", 422)
    if qv("SELECT COUNT(*) FROM loans WHERE borrower_id=? AND lender_id IS NULL AND status='active'", u["id"]):
        return error("Repay your current bank loan first.", 409)
    run("INSERT INTO loans (lender_id, borrower_id, principal, owed, status, ts) VALUES (NULL, ?, ?, ?, 'active', ?)",
        u["id"], amount, math.ceil(amount * (1 + BANK_RATE)), time.time())
    add_money(u["id"], amount, "bank-loan", f"owe ₦{math.ceil(amount * (1 + BANK_RATE)):,}")
    return done({"ok": True}, u["id"], 201)


@app.post("/api/loans/friend")
@auth_required
def friend_loan():
    if g.user["is_guest"]:
        return members_only()
    d = request.get_json(silent=True) or {}
    f, err = friend_or_error(d.get("to"))
    if err:
        return err
    amount, uid = d.get("amount"), g.user["id"]
    if not is_int(amount) or not 100 <= amount <= 5000:
        return error("amount must be a whole number from 100 to 5000.", 422)
    if qv("SELECT COUNT(*) FROM loans WHERE lender_id=? AND borrower_id=? AND status='requested'", f["id"], uid):
        return error("You already have a pending request with this friend.", 409)
    cur = run("INSERT INTO loans (lender_id, borrower_id, principal, owed, status, ts) VALUES (?, ?, ?, ?, 'requested', ?)", f["id"], uid, amount, amount, time.time())
    post(uid, f["id"], f"asks to borrow ₦{amount:,} (no interest)", "loan", cur.lastrowid)
    return done({"id": cur.lastrowid}, uid, 201)


@app.post("/api/loans/<int:lid>/respond")
@auth_required
def respond_loan(lid):
    l = q1("SELECT * FROM loans WHERE id=? AND lender_id=?", lid, g.user["id"])
    if not l:
        return error("Loan request not found.", 404)
    if l["status"] != "requested":
        return error("This request was already answered.", 409)
    if (request.get_json(silent=True) or {}).get("accept"):
        if g.user["wallet"] < l["principal"]:
            return error("You don't have enough in your wallet to lend that.", 402)
        add_money(l["lender_id"], -l["principal"], "loan-given", f"to {name_of(l['borrower_id'])}")
        add_money(l["borrower_id"], l["principal"], "loan-received", f"from {g.user['username']}")
        run("UPDATE loans SET status='active' WHERE id=?", lid)
        post(l["lender_id"], l["borrower_id"], f"approved the ₦{l['principal']:,} loan. Repay when you can.", "system")
    else:
        run("UPDATE loans SET status='declined' WHERE id=?", lid)
        post(l["lender_id"], l["borrower_id"], "declined the loan request.", "system")
    return done({"ok": True}, g.user["id"])


@app.post("/api/loans/<int:lid>/repay")
@auth_required
def repay_loan(lid):
    l = q1("SELECT * FROM loans WHERE id=? AND borrower_id=? AND status='active'", lid, g.user["id"])
    if not l:
        return error("Active loan not found.", 404)
    amount = (request.get_json(silent=True) or {}).get("amount")
    if not is_int(amount) or not 1 <= amount <= l["owed"]:
        return error(f"amount must be a whole number from 1 to {l['owed']}.", 422)
    if amount > g.user["wallet"]:
        return error("You don't have that much in your wallet.", 402)
    add_money(g.user["id"], -amount, "repayment", "Street Bank" if l["lender_id"] is None else f"to {name_of(l['lender_id'])}")
    if l["lender_id"]:
        add_money(l["lender_id"], amount, "loan-repaid", f"from {g.user['username']}")
        post(g.user["id"], l["lender_id"], f"repaid ₦{amount:,}", "system")
    left = l["owed"] - amount
    run("UPDATE loans SET owed=?, status=? WHERE id=?", left, "paid" if left == 0 else "active", lid)
    return done({"owed": left}, g.user["id"])


@app.get("/api/achievements")
@auth_required
def achievements():
    got = {r["key"]: r["ts"] for r in qa("SELECT key, ts FROM achievements WHERE user_id=?", g.user["id"])}
    return jsonify([{"key": k, "title": t, "desc": d, "reward": r, "unlocked": k in got, "ts": got.get(k)} for k, t, d, r in ACHIEVEMENTS])


# ---- Online duel against a friend ------------------------------------------
def pvp_for(pid):
    return q1("SELECT * FROM pvp WHERE id=? AND (a_id=? OR b_id=?)", pid, g.user["id"], g.user["id"])


def finish_pvp(pid, conceded_by=None):
    """Both players cash out their chips. More chips wins (or the player who didn't concede)."""
    p = q1("SELECT * FROM pvp WHERE id=?", pid)
    ca, cb = p["chips_a"], p["chips_b"]
    winner = (p["b_id"] if conceded_by == p["a_id"] else p["a_id"]) if conceded_by else (p["a_id"] if ca > cb else p["b_id"] if cb > ca else None)
    deltas = {}
    for uid, chips in ((p["a_id"], ca), (p["b_id"], cb)):
        status = "draw" if winner is None else "won" if winner == uid else "lost"
        deltas[uid] = settle_user(uid, status, chips, PVP_WIN if status == "won" else DRAW_BONUS if status == "draw" else -PVP_LOSS,
                                  f"duel vs {name_of(p['b_id'] if uid == p['a_id'] else p['a_id'])}", int(p["buyin"] * PURSE_PCT) if status == "won" else 0)
    run("UPDATE pvp SET status='done', winner=?, ra=?, rb=? WHERE id=?", winner, deltas[p["a_id"]], deltas[p["b_id"]], pid)


def resolve_pvp(p):
    h, out, chips, entry = p["hidden"], {}, {}, {"round": p["round"], "hidden": p["hidden"]}
    for s in "ab":
        pick, stake = p[f"{s}_pick"], p[f"{s}_stake"]
        delta = stake * HIT_MULT if pick == h else -stake
        chips[s] = p[f"chips_{s}"] + delta
        entry[s] = {"pick": pick, "stake": stake, "delta": delta}
    over = p["round"] >= ROUNDS or chips["a"] <= 0 or chips["b"] <= 0
    cur = run("UPDATE pvp SET chips_a=?, chips_b=?, log=?, round=?, hidden=?, a_pick=NULL, a_stake=NULL, b_pick=NULL, b_stake=NULL, deadline=?, status=? "
              "WHERE id=? AND round=? AND a_pick IS NOT NULL AND b_pick IS NOT NULL",
              chips["a"], chips["b"], json.dumps(json.loads(p["log"]) + [entry]), p["round"] + (0 if over else 1), random.randint(1, NUMBERS),
              time.time() + PVP_TURN_SECS, "playing" if not over else "settling", p["id"], p["round"])
    if cur.rowcount == 1 and over:  # only one request wins this guarded update, so money is paid once
        finish_pvp(p["id"])


def advance_pvp(pid):
    p = q1("SELECT * FROM pvp WHERE id=?", pid)
    if p["status"] == "playing" and time.time() > p["deadline"]:  # idle player gets an automatic minimum bet
        for s in "ab":
            if p[f"{s}_pick"] is None:
                run(f"UPDATE pvp SET {s}_pick=?, {s}_stake=? WHERE id=? AND {s}_pick IS NULL", random.randint(1, NUMBERS), min(unit_for(p["buyin"]), p[f"chips_{s}"]), pid)
        p = q1("SELECT * FROM pvp WHERE id=?", pid)
    if p["status"] == "playing" and p["a_pick"] is not None and p["b_pick"] is not None:
        resolve_pvp(p)
    db().commit()
    return q1("SELECT * FROM pvp WHERE id=?", pid)


def pvp_view(p, uid):
    me = "a" if p["a_id"] == uid else "b"
    op = "b" if me == "a" else "a"
    oid = p["b_id"] if me == "a" else p["a_id"]
    status = "playing" if p["status"] == "settling" else p["status"]
    v = {"id": p["id"], "host": me == "a", "status": status, "buyin": p["buyin"], "min_stake": unit_for(p["buyin"]), "round": p["round"], "rounds": ROUNDS,
         "me": {"name": name_of(uid), "chips": p[f"chips_{me}"], "locked": p[f"{me}_pick"] is not None},
         "opp": {"name": name_of(oid), "chips": p[f"chips_{op}"], "locked": p[f"{op}_pick"] is not None},
         "seconds_left": max(0, int((p["deadline"] or 0) - time.time())) if status == "playing" else None,
         "log": [{"round": l["round"], "hidden": l["hidden"], "me": l[me], "opp": l[op]} for l in json.loads(p["log"])]}
    v["reactions"] = [{"id": r["id"], "emoji": r["emoji"], "mine": r["from_id"] == uid}
                      for r in qa("SELECT * FROM pvp_react WHERE pvp_id=? AND ts>? ORDER BY id", p["id"], time.time() - REACT_KEEP_SECS)]
    if status == "done":
        v["result"] = {"winner": "draw" if p["winner"] is None else "me" if p["winner"] == uid else "opp",
                       "rating_delta": p["ra" if me == "a" else "rb"], "purse": int(p["buyin"] * PURSE_PCT) if p["winner"] == uid else 0}
    return v


@app.post("/api/pvp")
@auth_required
def pvp_challenge():
    if g.user["is_guest"]:
        return members_only()
    d = request.get_json(silent=True) or {}
    f, err = friend_or_error(d.get("friend"))
    if err:
        return err
    buyin, uid = d.get("buyin"), g.user["id"]
    if buyin not in BUYINS:
        return error(f"buyin must be one of {BUYINS}.", 422)
    if admin.settings(CORE)["paused"]:
        return error(PAUSED, 503)
    if qv("SELECT COUNT(*) FROM pvp WHERE status IN ('invited','playing','settling') AND (a_id IN (?, ?) OR b_id IN (?, ?))", uid, f["id"], uid, f["id"]):
        return error("You or your friend already has a duel going.", 409)
    if g.user["wallet"] < buyin:
        return error("Not enough money in your wallet for that buy-in.", 402)
    add_money(uid, -buyin, "duel-buy-in", f"vs {f['username']}")
    cur = run("INSERT INTO pvp (a_id, b_id, buyin, chips_a, chips_b) VALUES (?, ?, ?, ?, ?)", uid, f["id"], buyin, buyin, buyin)
    post(uid, f["id"], f"challenged you to a ₦{buyin:,} duel", "challenge", cur.lastrowid)
    return done({"id": cur.lastrowid}, uid, 201)


@app.post("/api/pvp/<int:pid>/respond")
@auth_required
def pvp_respond(pid):
    p = q1("SELECT * FROM pvp WHERE id=? AND b_id=?", pid, g.user["id"])
    if not p:
        return error("Challenge not found.", 404)
    if p["status"] != "invited":
        return error("This challenge is no longer open.", 409)
    if (request.get_json(silent=True) or {}).get("accept"):
        if admin.settings(CORE)["paused"]:
            return error(PAUSED, 503)
        if g.user["wallet"] < p["buyin"]:
            return error("Not enough money in your wallet for that buy-in.", 402)
        add_money(g.user["id"], -p["buyin"], "duel-buy-in", f"vs {name_of(p['a_id'])}")
        update("pvp", pid, {"status": "playing", "hidden": random.randint(1, NUMBERS), "deadline": time.time() + PVP_TURN_SECS})
    else:
        add_money(p["a_id"], p["buyin"], "duel-refund", "challenge declined")
        update("pvp", pid, {"status": "declined"})
        post(g.user["id"], p["a_id"], "declined the duel", "system")
    return done({"ok": True}, g.user["id"])


@app.post("/api/pvp/<int:pid>/cancel")
@auth_required
def pvp_cancel(pid):
    p = q1("SELECT * FROM pvp WHERE id=? AND a_id=? AND status='invited'", pid, g.user["id"])
    if not p:
        return error("Open challenge not found.", 404)
    add_money(p["a_id"], p["buyin"], "duel-refund", "challenge cancelled")
    update("pvp", pid, {"status": "cancelled"})
    db().commit()
    return jsonify({"ok": True})


@app.get("/api/pvp/<int:pid>")
@auth_required
def pvp_get(pid):
    if not pvp_for(pid):
        return error("Duel not found.", 404)
    return done(pvp_view(advance_pvp(pid), g.user["id"]), g.user["id"])


@app.post("/api/pvp/<int:pid>/play")
@auth_required
def pvp_play(pid):
    p = pvp_for(pid)
    if not p:
        return error("Duel not found.", 404)
    p = advance_pvp(pid)
    s = "a" if p["a_id"] == g.user["id"] else "b"
    d = request.get_json(silent=True) or {}
    pick, stake = d.get("pick"), d.get("stake")
    if p["status"] != "playing":
        return error("This duel is not in progress.", 409)
    if p[f"{s}_pick"] is not None:
        return error("You already locked in this round. Wait for your friend.", 409)
    if not is_int(pick) or not 1 <= pick <= NUMBERS:
        return error(f"pick must be a whole number from 1 to {NUMBERS}.", 422)
    chips, low = p[f"chips_{s}"], min(unit_for(p["buyin"]), p[f"chips_{s}"])
    if not is_int(stake) or not low <= stake <= chips:
        return error(f"stake must be a whole number from {low} to {chips}.", 422)
    run(f"UPDATE pvp SET {s}_pick=?, {s}_stake=? WHERE id=? AND round=? AND {s}_pick IS NULL", pick, stake, pid, p["round"])
    db().commit()
    return done(pvp_view(advance_pvp(pid), g.user["id"]), g.user["id"])


# Quick reactions during a duel, like the ones that float up in a video call. Only a fixed set, so nothing can be written in them.
REACTIONS = ("👏", "🔥", "😮", "😂", "🤯", "💯", "🙌", "😭")
REACT_KEEP_SECS = 15
REACT_GAP_SECS = 0.2  # stops floods; the app itself spaces taps 0.45 s apart, and the network can bunch those up


@app.post("/api/pvp/<int:pid>/react")
@auth_required
def pvp_react(pid):
    p = pvp_for(pid)
    if not p or p["status"] not in ("playing", "settling", "done"):
        return jsonify(error="Reactions only work during a duel."), 404
    emoji = str((request.get_json(silent=True) or {}).get("emoji", ""))
    if emoji not in REACTIONS:
        return jsonify(error="Pick one of the reactions."), 400
    uid, now = g.user["id"], time.time()
    last = qv("SELECT MAX(ts) FROM pvp_react WHERE pvp_id=? AND from_id=?", pid, uid)
    if last and now - last < REACT_GAP_SECS:
        return jsonify(error="Slow down a little."), 429
    run("DELETE FROM pvp_react WHERE ts<?", now - 120)
    cur = run("INSERT INTO pvp_react (pvp_id, from_id, emoji, ts) VALUES (?, ?, ?, ?)", pid, uid, emoji, now)
    db().commit()
    return jsonify(id=cur.lastrowid), 201


@app.post("/api/pvp/<int:pid>/leave")
@auth_required
def pvp_leave(pid):
    p = pvp_for(pid)
    if not p:
        return error("Duel not found.", 404)
    if run("UPDATE pvp SET status='settling' WHERE id=? AND status='playing'", pid).rowcount != 1:
        return error("This duel is not in progress.", 409)
    finish_pvp(pid, conceded_by=g.user["id"])
    return done(pvp_view(q1("SELECT * FROM pvp WHERE id=?", pid), g.user["id"]), g.user["id"])


# ---- Leaderboards ----------------------------------------------------------
@app.get("/api/leaderboard")
def leaderboard():
    board = request.args.get("board", "rating")
    queries = {
        "rating": "SELECT username, rating, wins, matches FROM users WHERE matches>0 AND is_guest=0 AND banned=0 ORDER BY rating DESC, wins DESC LIMIT 10",
        "bankroll": "SELECT username, best_chips, wins, matches FROM users WHERE matches>0 AND is_guest=0 AND banned=0 ORDER BY best_chips DESC LIMIT 10",
        "richest": "SELECT username, wallet - COALESCE((SELECT SUM(owed) FROM loans WHERE borrower_id=users.id AND status='active'), 0) AS worth, wins, matches "
                   "FROM users WHERE is_guest=0 AND banned=0 ORDER BY worth DESC LIMIT 10",
    }
    if board not in queries:
        return error("board must be 'rating', 'bankroll' or 'richest'.", 422)
    return jsonify([{"rank": i + 1, **dict(r)} for i, r in enumerate(db().execute(queries[board]).fetchall())])


admin.setup(app, CORE)
images.setup(app, CORE)
init_db()
if __name__ == "__main__":
    app.run(port=5000, debug=not PRODUCTION)
