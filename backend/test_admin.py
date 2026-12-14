"""Admin dashboard checks. Run with the rest:  python -m unittest -v"""
import re
import unittest

from test_smoke import Smoke, a  # sets up a throwaway database first

import make_admin

signup = Smoke.signup
del Smoke  # don't run those tests twice


class Admin(unittest.TestCase):
    signup = signup

    def setUp(self):
        self.c = a.app.test_client()

    def uid(self, name):
        with a.app.app_context():
            return a.user_by_name(name)["id"]

    def boss(self, name):
        h = self.signup(name)
        self.assertEqual(make_admin.main([name]), 0)
        return h

    def post(self, h, path, **body):
        return self.c.post(path, json=body, headers=h)

    def wallet(self, h):
        return self.c.get("/api/wallet", headers=h).json["wallet"]

    def friends(self, n1, n2):
        h1, h2 = self.signup(n1), self.signup(n2)
        self.post(h1, "/api/friends", username=n2)
        self.post(h2, "/api/friends", username=n1)
        self.c.get("/api/me", headers=h1)
        self.post(h1, "/api/transfer", to=n2, amount=50)  # settles the "first friend" trophies before we compare wallets
        self.post(h2, "/api/transfer", to=n1, amount=50)
        return h1, h2

    def test_every_admin_route_refuses_players(self):
        h = self.signup("Nosy")
        rules = [r for r in a.app.url_map.iter_rules() if r.rule.startswith("/api/admin/")]
        self.assertGreater(len(rules), 12)
        for r in rules:
            path, method = re.sub(r"<int:\w+>", "1", r.rule), "POST" if "POST" in r.methods else "GET"
            self.assertEqual(self.c.open(path, method=method, json={}).status_code, 401, path)
            self.assertEqual(self.c.open(path, method=method, json={}, headers=h).status_code, 403, path)

    def test_wallet_adjustment_is_logged_and_never_negative(self):
        h, p = self.boss("Boss1"), self.signup("Payee")
        path = f"/api/admin/players/{self.uid('Payee')}/wallet"
        self.assertEqual(self.post(h, path, amount=500, reason="refund").json["wallet"], 5500)
        self.assertEqual(self.post(h, path, amount=-6000, reason="too much").status_code, 422)
        self.assertEqual(self.wallet(p), 5500)
        self.assertEqual(self.c.get("/api/admin/log", headers=h).json["rows"][0]["target"], "Payee")

    def test_suspend_blocks_session_and_login(self):
        h, p = self.boss("Boss2"), self.signup("Rowdy")
        path = f"/api/admin/players/{self.uid('Rowdy')}/ban"
        self.assertEqual(self.post(h, path, banned=True, reason="abuse").status_code, 200)
        self.assertEqual(self.c.get("/api/me", headers=p).status_code, 401)
        r = self.post({}, "/api/login", username="Rowdy", password="secret1")
        self.assertEqual(r.status_code, 403)
        self.assertIn("abuse", r.json["error"])
        self.post(h, path, banned=False)
        self.assertEqual(self.c.get("/api/me", headers=p).status_code, 200)

    def test_password_reset_and_change_end_old_sessions(self):
        h, p = self.boss("Boss3"), self.signup("Forgetful")
        temp = self.post(h, f"/api/admin/players/{self.uid('Forgetful')}/reset-password").json["password"]
        self.assertEqual(self.c.get("/api/me", headers=p).status_code, 401)
        tok = {"Authorization": "Bearer " + self.post({}, "/api/login", username="Forgetful", password=temp).json["token"]}
        self.assertEqual(self.post(tok, "/api/password", current="nope", password="newsecret").status_code, 403)
        new = self.post(tok, "/api/password", current=temp, password="newsecret").json["token"]
        self.assertEqual(self.c.get("/api/me", headers=tok).status_code, 401)
        self.assertEqual(self.c.get("/api/me", headers={"Authorization": "Bearer " + new}).status_code, 200)

    def test_logins_from_before_this_version_still_work(self):
        self.signup("OldTimer")
        old = a.signer.dumps({"uid": self.uid("OldTimer")})
        self.assertEqual(self.c.get("/api/me", headers={"Authorization": "Bearer " + old}).status_code, 200)

    def test_admins_are_protected(self):
        h, _ = self.boss("Boss4"), self.boss("Boss5")
        me, other = self.uid("Boss4"), self.uid("Boss5")
        self.assertEqual(self.post(h, f"/api/admin/players/{me}/admin", is_admin=False).status_code, 409)
        for act in ("ban", "delete", "reset-password", "rename"):
            self.assertEqual(self.post(h, f"/api/admin/players/{other}/{act}").status_code, 409)

    def test_delete_refunds_the_other_duelist(self):
        h = self.boss("Boss6")
        p1, p2 = self.friends("Goner", "Stayer")
        before = self.wallet(p2)
        pid = self.post(p1, "/api/pvp", friend="Stayer", buyin=500).json["id"]
        self.post(p2, f"/api/pvp/{pid}/respond", accept=True)
        self.assertEqual(self.wallet(p2), before - 500)
        path = f"/api/admin/players/{self.uid('Goner')}/delete"
        self.assertEqual(self.post(h, path, confirm="goner").status_code, 422)
        self.assertEqual(self.post(h, path, confirm="Goner").status_code, 200)
        self.assertEqual(self.wallet(p2), before)
        self.assertIsNone(self.c.get("/api/me", headers=p2).json["pvp"])
        self.assertEqual(self.c.get("/api/friends", headers=p2).json["friends"], [])

    def test_cancel_duel_and_end_match_pay_once(self):
        h = self.boss("Boss7")
        p1, p2 = self.friends("DuelA", "DuelB")
        wa, wb = self.wallet(p1), self.wallet(p2)
        pid = self.post(p1, "/api/pvp", friend="DuelB", buyin=500).json["id"]
        self.assertEqual(self.post(h, f"/api/admin/duels/{pid}/cancel").status_code, 200)
        self.assertEqual(self.post(h, f"/api/admin/duels/{pid}/cancel").status_code, 404)
        self.assertEqual((self.wallet(p1), self.wallet(p2)), (wa, wb))  # the invited player never paid, so gets nothing
        mid = self.post(p1, "/api/matches", opponent="mama", buyin=500).json["id"]
        self.assertEqual(self.post(h, f"/api/admin/matches/{mid}/end").status_code, 200)
        self.assertEqual(self.post(h, f"/api/admin/matches/{mid}/end").status_code, 404)
        self.assertEqual(self.wallet(p1), wa)

    def test_report_shows_the_conversation(self):
        h = self.boss("Boss8")
        p1, p2 = self.friends("Victim", "Bully")
        self.post(p2, "/api/chat/Victim", body="something rude")
        self.assertEqual(self.post(p1, "/api/reports", username="Bully", reason="He is rude").status_code, 201)
        self.assertEqual(self.post(p1, "/api/reports", username="Bully", reason="He is rude").status_code, 409)
        r = self.c.get("/api/admin/reports", headers=h).json[0]
        self.assertEqual(r["evidence"][-1]["body"], "something rude")
        self.assertEqual(self.post(h, f"/api/admin/reports/{r['id']}/close", note="warned").status_code, 200)

    def test_settings_are_enforced(self):
        h = self.boss("Boss9")
        try:
            self.assertEqual(self.post(h, "/api/admin/settings", paused="yes").status_code, 422)
            self.post(h, "/api/admin/settings", paused=True, registrations_open=False, guests_open=False, announcement="Back soon")
            self.assertEqual(self.c.get("/api/site").json["announcement"], "Back soon")
            self.assertEqual(self.post({}, "/api/register", username="TooLate", password="secret1").status_code, 403)
            self.assertEqual(self.post({}, "/api/guest").status_code, 403)
            self.assertEqual(self.post(h, "/api/matches", opponent="mama", buyin=500).status_code, 503)
        finally:
            self.post(h, "/api/admin/settings", paused=False, registrations_open=True, guests_open=True, announcement="")

    def test_overview_and_player_search(self):
        h = self.boss("Boss10")
        o = self.c.get("/api/admin/overview", headers=h).json
        self.assertEqual(len(o["days"]), 14)
        self.assertGreater(o["signups"][-1], 0)
        found = self.c.get("/api/admin/players?q=boss10&filter=admins&sort=wallet", headers=h).json
        self.assertEqual([r["username"] for r in found["rows"]], ["Boss10"])
        self.assertEqual(self.c.get("/api/admin/players?q=%25", headers=h).json["total"], 0)
        self.assertEqual(self.c.get(f"/api/admin/players/{found['rows'][0]['id']}", headers=h).status_code, 200)


if __name__ == "__main__":
    unittest.main()
