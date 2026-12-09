""""מושג היום" (one concept a day, from her enrichment items) and the short weekly summary
(only from her own answers, no AI call) – 2026-12-09. Synthetic data only."""

import unittest

from brain import today_weekly
from brain.api.routes import handle
from brain.demo import build_demo_app
from brain.domain.models import Evidence


class Clock:
    def __init__(self, at):
        self.at = at

    def __call__(self):
        return self.at


class TestConceptOfDay(unittest.TestCase):
    def setUp(self):
        self.clock = Clock("2026-12-09T10:00:00+00:00")
        self.app = build_demo_app(clock=self.clock)
        self.model = self.app.supervisor.deps.model

    def call(self, method, path, body=None):
        return handle(self.app, method, path, body or {})

    def enrich_calls(self):
        return [c for c in self.model.calls if isinstance(c, dict) and "enrich" in c]

    def test_asks_once_per_day_when_nothing_stored(self):
        status, out = self.call("GET", "/api/enrichment/today")
        self.assertEqual(status, 200)
        item = out["item"]
        self.assertTrue(item["title"] and item["teaser"] and item["explanation"])
        self.assertEqual(out["date"], "2026-12-09")
        self.assertEqual(len(self.enrich_calls()), 1)
        # stored additively with the general items, so the enrichment page knows it too
        self.assertIn(item["title"], [i["title"] for i in self.call("GET", "/api/enrichment")[1]["general"]])
        again = self.call("GET", "/api/enrichment/today")[1]
        self.assertEqual(again["item"]["title"], item["title"])
        self.assertEqual(len(self.enrich_calls()), 1)

    def test_picks_from_stored_items_without_a_call(self):
        self.call("POST", "/api/enrichment/general")
        self.call("POST", "/api/enrichment/concept", {"concept": "A2A"})
        calls = len(self.enrich_calls())
        first = self.call("GET", "/api/enrichment/today")[1]["item"]
        self.assertEqual(len(self.enrich_calls()), calls)
        self.assertEqual(self.call("GET", "/api/enrichment/today")[1]["item"]["title"], first["title"])
        self.clock.at = "2026-12-10T08:00:00+00:00"           # a new day: a different concept
        second = self.call("GET", "/api/enrichment/today")[1]["item"]
        self.assertNotEqual(second["title"], first["title"])
        self.assertEqual(len(self.enrich_calls()), calls)

    def test_learned_items_are_not_chosen(self):
        self.call("POST", "/api/enrichment/general")
        titles = [i["title"] for i in self.call("GET", "/api/enrichment")[1]["general"]]
        for t in titles[1:]:
            self.call("POST", "/api/enrichment/learned", {"title": t})
        self.assertEqual(self.call("GET", "/api/enrichment/today")[1]["item"]["title"], titles[0])

    def test_no_ai_means_no_card_and_no_error(self):
        class Hold:
            pass
        self.app.supervisor.deps.model = Hold()
        status, out = self.call("GET", "/api/enrichment/today")
        self.assertEqual((status, out["item"]), (200, None))

    def test_existing_state_is_kept(self):
        self.app.enrichment = {"general": [{"title": "ישן", "explanation": "הסבר. עוד משפט."}], "liked": ["ישן"]}
        out = self.call("GET", "/api/enrichment/today")[1]
        self.assertEqual(out["item"]["title"], "ישן")
        self.assertEqual(out["item"]["teaser"], "הסבר.")
        self.assertEqual(self.app.enrichment["liked"], ["ישן"])


class TestWeeklySummary(unittest.TestCase):
    def setUp(self):
        self.clock = Clock("2026-12-09T10:00:00+00:00")
        self.app = build_demo_app(clock=self.clock)
        for r in self.app.pending_approvals():
            self.app.decide(r["id"], "approve")
        self.calls_before = len(self.app.supervisor.deps.model.calls)
        repo = self.app.repo
        sid = next(iter(repo.subjects))
        self.t1 = repo.add_topic(sid, "רקורסיה", "test", "autonomous")
        self.t2 = repo.add_topic(sid, "מחסנית", "test", "autonomous")

    def answer(self, topic, score, at, mine=True):
        e = Evidence(self.app.repo.new_id("ev"), topic.id, "quiz", "user" if mine else "ai", "c",
                     counts_as_user_ability=mine, independence="independent", score=score,
                     occurred_at=at, source="activity")
        self.app.repo.evidence[e.id] = e
        return e.id

    def test_empty_week_is_kind_and_honest(self):
        status, out = handle(self.app, "GET", "/api/weekly", {})
        self.assertEqual(status, 200)
        self.assertEqual(out["numbers"]["answers"], 0)
        self.assertEqual(out["learned"], [])
        self.assertEqual(out["stronger"], [])       # material she read never counts as "stronger"
        self.assertIn("עוד לא היו תשובות", out["headline"])

    def test_counts_only_her_answers_in_the_window(self):
        self.answer(self.t1, 1.0, "2026-12-08T09:00:00+00:00")
        self.answer(self.t1, 0.5, "2026-12-07T09:00:00+00:00")
        self.answer(self.t2, 0.0, "2026-12-05T09:00:00+00:00")
        self.answer(self.t2, 1.0, "2026-11-20T09:00:00+00:00")          # older than 7 days
        self.answer(self.t2, 1.0, "2026-12-08T09:00:00+00:00", mine=False)   # AI work never counts
        out = today_weekly.weekly_summary(self.app)
        self.assertEqual(out["numbers"]["answers"], 3)
        self.assertEqual(out["numbers"]["days"], 3)
        self.assertEqual(out["learned"][0]["topic"], "רקורסיה")
        self.assertEqual(out["learned"][0]["average"], 0.75)
        self.assertEqual(len(self.app.supervisor.deps.model.calls), self.calls_before)   # no AI call

    def test_stronger_and_recommended(self):
        repo = self.app.repo
        self.clock.at = "2026-12-07T09:00:00+00:00"
        e1, e2 = self.answer(self.t1, 1.0, self.clock.at), self.answer(self.t2, 0.0, self.clock.at)
        repo.record("topic", self.t1.id, "mastery_updated", {"state": "reinforce", "score": 0.4},
                    {"state": "understood", "score": 0.85}, "t", "autonomous", evidence_ids=[e1])
        repo.record("topic", self.t2.id, "mastery_updated", {"state": "learning", "score": 0.5},
                    {"state": "reinforce", "score": 0.3}, "t", "autonomous", evidence_ids=[e2])
        self.t1.state, self.t2.state, self.t2.score = "understood", "reinforce", 0.3
        self.clock.at = "2026-12-09T10:00:00+00:00"
        out = today_weekly.weekly_summary(self.app)
        self.assertEqual([s["topic"] for s in out["stronger"]], ["רקורסיה"])
        self.assertEqual(out["recommended"][0]["topic"], "מחסנית")

    def test_old_changes_are_not_this_week(self):
        self.clock.at = "2026-11-01T09:00:00+00:00"
        e = self.answer(self.t1, 1.0, self.clock.at)
        self.app.repo.record("topic", self.t1.id, "mastery_updated", {"state": "learning", "score": 0.4},
                             {"state": "understood", "score": 0.9}, "t", "autonomous", evidence_ids=[e])
        self.clock.at = "2026-12-09T10:00:00+00:00"
        self.assertEqual(today_weekly.weekly_summary(self.app)["stronger"], [])


if __name__ == "__main__":
    unittest.main()
