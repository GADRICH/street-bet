"""Quick end-to-end checks that run in CI:  python -m unittest -v"""
import os
import tempfile
import unittest

os.environ["DB_PATH"] = os.path.join(tempfile.mkdtemp(), "test.db")
import app as a  # noqa: E402


class Smoke(unittest.TestCase):
    def setUp(self):
        self.c = a.app.test_client()

    def signup(self, name):
        r = self.c.post("/api/register", json={"username": name, "password": "secret1"})
        self.assertEqual(r.status_code, 201)
        return {"Authorization": "Bearer " + r.json["token"]}

    def test_health(self):
        self.assertTrue(self.c.get("/api/health").json["ok"])

    def test_usernames_are_unique_ignoring_case(self):
        self.signup("UniqueUser")
        r = self.c.post("/api/register", json={"username": "uniqueuser", "password": "secret1"})
        self.assertEqual(r.status_code, 409)

    def test_protected_routes_need_a_token(self):
        self.assertEqual(self.c.get("/api/me").status_code, 401)

    def test_guest_is_limited_then_can_upgrade(self):
        r = self.c.post("/api/guest")
        self.assertEqual(r.status_code, 201)
        h = {"Authorization": "Bearer " + r.json["token"]}
        self.assertEqual(self.c.post("/api/friends", json={"username": "x"}, headers=h).status_code, 403)
        up = self.c.post("/api/guest/upgrade", json={"username": "WasGuest", "password": "secret1"}, headers=h)
        self.assertEqual(up.status_code, 200)
        self.assertEqual(up.json["user"]["is_guest"], 0)

    def test_full_match_pays_out_to_wallet(self):
        h = self.signup("Player1")
        m = self.c.post("/api/matches", json={"opponent": "mama", "buyin": 1000}, headers=h).json
        self.assertEqual(self.c.get("/api/wallet", headers=h).json["wallet"], 4000)  # buy-in left the wallet
        status = "playing"
        while status == "playing":
            status = self.c.post(f"/api/matches/{m['id']}/play", json={"pick": 3, "stake": 100}, headers=h).json["match"]["status"]
        kinds = [t["kind"] for t in self.c.get("/api/wallet", headers=h).json["tx"]]
        self.assertIn("cash-out", kinds)

    def test_friends_gift_and_duel(self):
        h1, h2 = self.signup("Alice"), self.signup("Bob")
        self.c.post("/api/friends", json={"username": "Bob"}, headers=h1)
        rid = self.c.get("/api/friends", headers=h2).json["incoming"][0]["id"]
        self.c.post(f"/api/friends/{rid}/respond", json={"accept": True}, headers=h2)
        self.assertEqual(self.c.post("/api/transfer", json={"to": "Bob", "amount": 500}, headers=h1).status_code, 200)
        pid = self.c.post("/api/pvp", json={"friend": "Bob", "buyin": 500}, headers=h1).json["id"]
        self.c.post(f"/api/pvp/{pid}/respond", json={"accept": True}, headers=h2)
        for _ in range(5):
            self.c.post(f"/api/pvp/{pid}/play", json={"pick": 1, "stake": 25}, headers=h1)
            self.c.post(f"/api/pvp/{pid}/play", json={"pick": 2, "stake": 25}, headers=h2)
        self.assertEqual(self.c.get(f"/api/pvp/{pid}", headers=h1).json["status"], "done")


if __name__ == "__main__":
    unittest.main()
