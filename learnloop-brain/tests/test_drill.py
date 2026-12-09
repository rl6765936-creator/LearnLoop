"""Quick practice per subject (2026-12-09): concepts for the race and the flashcards, a glossary on
request, and her personal best. For fun only – nothing here changes mastery. Synthetic data only."""

import unittest

from brain.api.routes import handle
from brain.demo import build_demo_app


class TestDrill(unittest.TestCase):
    def setUp(self):
        self.app = build_demo_app(clock=lambda: "2026-12-09T10:00:00+00:00")
        for r in self.app.pending_approvals():
            self.app.decide(r["id"], "approve")
        self.sid = next(s.id for s in self.app.repo.subjects.values() if s.name == "Python")

    def call(self, method, path, body=None):
        return handle(self.app, method, path, body or {})

    def scores(self):
        return {t.id: (t.state, t.score) for t in self.app.repo.topics.values()}

    def test_concepts_from_games_and_enrichment(self):
        status, out = self.call("GET", f"/api/subjects/{self.sid}/concepts")
        self.assertEqual(status, 200)
        self.assertEqual(out["subject"], "Python")
        self.assertIn("Lists", out["topics"])
        topic = next(t for t in self.app.repo.topics.values() if t.subject_id == self.sid)
        self.call("POST", "/api/activities", {"topic_id": topic.id, "activity_type": "game", "purpose": "learn",
                                              "game_style": "memory"})
        self.app.enrichment.setdefault("subjects", {})[self.sid] = {"items": [
            {"title": "Generators", "explanation": "פונקציה שמחזירה ערכים אחד-אחד. עוד משפט."}]}
        out = self.call("GET", f"/api/subjects/{self.sid}/concepts")[1]
        sources = {c["source"] for c in out["concepts"]}
        self.assertEqual(sources, {"games", "enrichment"})
        gen = next(c for c in out["concepts"] if c["term"] == "Generators")
        self.assertEqual(gen["meaning"], "פונקציה שמחזירה ערכים אחד-אחד.")      # first sentence only
        games = [c for c in out["concepts"] if c["source"] == "games"]
        self.assertTrue(all(c["topic"] == topic.name for c in games))
        self.assertTrue(out["race_ready"])
        terms = [c["term"].casefold() for c in out["concepts"]]
        self.assertEqual(len(terms), len(set(terms)))                         # no duplicates

    def test_glossary_build_is_additive_and_sends_names_only(self):
        before = self.scores()
        self.app.enrichment["liked"] = ["Something"]                          # older enrichment state
        status, out = self.call("POST", f"/api/subjects/{self.sid}/concepts")
        self.assertEqual(status, 200)
        self.assertGreaterEqual(out["added"], 4)
        self.assertTrue(out["race_ready"])
        self.assertTrue(all(c["source"] == "glossary" for c in out["concepts"]))
        again = self.call("POST", f"/api/subjects/{self.sid}/concepts")[1]
        terms = [c["term"] for c in again["concepts"]]
        self.assertEqual(len(terms), len(set(terms)))                         # nothing twice
        self.assertEqual(len(terms), len(out["concepts"]) + again["added"])
        self.assertTrue(set(c["term"] for c in out["concepts"]) <= set(terms))   # the first pairs are kept
        self.assertEqual(self.scores(), before)                               # mastery untouched
        self.assertEqual(self.app.enrichment["liked"], ["Something"])         # other enrichment state kept
        self.assertEqual(self.call("GET", "/api/enrichment")[0], 200)

    def test_glossary_without_ai(self):
        class Hold:                                                           # like HoldModel: no enrich method
            pass
        self.app.supervisor.deps.model = Hold()
        status, out = self.call("POST", f"/api/subjects/{self.sid}/concepts")
        self.assertEqual((status, out["error"]), (400, "ai_not_ready"))
        self.assertFalse(self.call("GET", f"/api/subjects/{self.sid}/concepts")[1]["ai"])

    def test_race_best_and_no_mastery_change(self):
        before = self.scores()
        r = self.call("POST", f"/api/subjects/{self.sid}/race", {"score": 7})[1]
        self.assertEqual((r["best"], r["new_record"], r["previous"]), (7, True, 0))
        r = self.call("POST", f"/api/subjects/{self.sid}/race", {"score": 5})[1]
        self.assertEqual((r["best"], r["new_record"]), (7, False))
        self.assertEqual(self.call("GET", f"/api/subjects/{self.sid}/concepts")[1]["best"], 7)
        self.assertEqual(self.call("POST", f"/api/subjects/{self.sid}/race", {"score": "x"})[0], 400)
        self.assertEqual(self.call("POST", f"/api/subjects/{self.sid}/race", {"score": -1})[0], 400)
        self.assertEqual(self.scores(), before)

    def test_unknown_subject(self):
        self.assertEqual(self.call("GET", "/api/subjects/nope/concepts")[0], 404)
        self.assertEqual(self.call("POST", "/api/subjects/nope/race", {"score": 3})[0], 404)


if __name__ == "__main__":
    unittest.main()
