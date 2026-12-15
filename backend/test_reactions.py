"""Duel reactions. Run with the rest:  python -m unittest -v"""
import time
import unittest

from test_smoke import Smoke, a  # sets up a throwaway database first

signup = Smoke.signup
del Smoke  # don't run those tests twice


class Reactions(unittest.TestCase):
    signup = signup

    def setUp(self):
        self.c = a.app.test_client()

    def duel(self, n1, n2, accept=True):
        h1, h2 = self.signup(n1), self.signup(n2)
        self.c.post("/api/friends", json={"username": n2}, headers=h1)
        self.c.post("/api/friends", json={"username": n1}, headers=h2)
        pid = self.c.post("/api/pvp", json={"friend": n2, "buyin": 500}, headers=h1).json["id"]
        if accept:
            self.c.post(f"/api/pvp/{pid}/respond", json={"accept": True}, headers=h2)
        return pid, h1, h2

    def react(self, pid, h, emoji):
        return self.c.post(f"/api/pvp/{pid}/react", json={"emoji": emoji}, headers=h)

    def test_both_players_see_a_reaction(self):
        pid, h1, h2 = self.duel("ReactA", "ReactB")
        self.assertEqual(self.react(pid, h1, "🔥").status_code, 201)
        mine = self.c.get(f"/api/pvp/{pid}", headers=h1).json["reactions"]
        theirs = self.c.get(f"/api/pvp/{pid}", headers=h2).json["reactions"]
        self.assertEqual([(r["emoji"], r["mine"]) for r in mine], [("🔥", True)])
        self.assertEqual([(r["emoji"], r["mine"]) for r in theirs], [("🔥", False)])

    def test_only_the_fixed_set_and_not_too_fast(self):
        pid, h1, _ = self.duel("ReactC", "ReactD")
        self.assertEqual(self.react(pid, h1, "you are bad").status_code, 400)
        self.assertEqual(self.react(pid, h1, "👏").status_code, 201)
        self.assertEqual(self.react(pid, h1, "👏").status_code, 429)
        time.sleep(a.REACT_GAP_SECS + 0.05)
        self.assertEqual(self.react(pid, h1, "😂").status_code, 201)

    def test_outsiders_and_unstarted_duels(self):
        pid, h1, _ = self.duel("ReactE", "ReactF", accept=False)
        self.assertEqual(self.react(pid, h1, "🔥").status_code, 404)  # still waiting for an answer
        pid2, _, _ = self.duel("ReactG", "ReactH")
        self.assertEqual(self.react(pid2, h1, "🔥").status_code, 404)  # not their duel

    def test_old_reactions_drop_off(self):
        pid, h1, h2 = self.duel("ReactI", "ReactJ")
        self.react(pid, h1, "💯")
        with a.app.app_context():
            a.run("UPDATE pvp_react SET ts=ts-? WHERE pvp_id=?", a.REACT_KEEP_SECS + 1, pid)
            a.db().commit()
        self.assertEqual(self.c.get(f"/api/pvp/{pid}", headers=h2).json["reactions"], [])


if __name__ == "__main__":
    unittest.main()
