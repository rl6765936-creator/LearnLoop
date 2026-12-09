"""Badges (2026-12-09): honest, deterministic, from her own answers, quizzes, mastery history and
study days. Earned badges stay earned; "seen" is stored additively. Synthetic data only."""

import unittest

from brain import badges
from brain.api.routes import handle
from brain.demo import build_demo_app


class Clock:
    def __init__(self):
        self.day = 1

    def __call__(self):
        return f"2026-12-{self.day:02d}T10:00:00+00:00"


class TestBadges(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.app = build_demo_app(clock=self.clock)
        for r in self.app.pending_approvals():
            self.app.decide(r["id"], "approve")
        self.topic = next(iter(self.app.repo.topics.values()))

    def call(self, method, path, body=None):
        return handle(self.app, method, path, body or {})

    def quiz(self, perfect=True, topic=None):
        status, view = self.call("POST", "/api/activities", {"topic_id": (topic or self.topic).id, "activity_type": "quiz"})
        self.assertEqual(status, 200, view)
        act = self.app.repo.activities[view["id"]]
        for item in act.content["items"]:
            if item["kind"] == "multiple_choice":
                ans = item["answer_index"] if perfect else (item["answer_index"] + 1) % len(item["options"])
            else:
                ans = item.get("reference_answer", "") if perfect else "לא יודעת"
            self.call("POST", f"/api/activities/{view['id']}/answer", {"item_id": item["id"], "answer": ans})
        return self.call("POST", f"/api/activities/{view['id']}/finish")[1]

    def by_id(self):
        status, out = self.call("GET", "/api/badges")
        self.assertEqual(status, 200)
        return {b["id"]: b for b in out["badges"]}, out

    def test_nothing_earned_without_her_answers(self):
        b, out = self.by_id()
        self.assertEqual(out["earned"], 0)
        self.assertGreaterEqual(out["total"], 10)
        self.assertLessEqual(out["total"], 14)
        self.assertEqual(b["perfect_streak_5"]["progress"], {"value": 0, "target": 5})
        for x in b.values():
            self.assertFalse(x["earned"])
            self.assertIsNone(x["earned_at"])
            self.assertTrue(x["title"] and x["text"] and x["icon"])

    def test_first_quiz_perfect_and_progress(self):
        self.quiz(perfect=True)
        b, _ = self.by_id()
        self.assertTrue(b["first_quiz"]["earned"])
        self.assertEqual(b["first_quiz"]["earned_at"], "2026-12-01")
        self.assertTrue(b["perfect_quiz"]["earned"])
        self.assertEqual(b["perfect_streak_5"]["progress"], {"value": 1, "target": 5})
        self.assertEqual(b["quizzes_10"]["progress"], {"value": 1, "target": 10})
        self.assertFalse(b["days_3_row"]["earned"])
        self.assertEqual(b["days_3_row"]["progress"]["value"], 1)

    def test_streak_of_five_perfect_quizzes_and_days_in_a_row(self):
        for day in range(1, 6):
            self.clock.day = day
            self.quiz(perfect=True)
        b, _ = self.by_id()
        self.assertTrue(b["perfect_streak_5"]["earned"])
        self.assertEqual(b["perfect_streak_5"]["earned_at"], "2026-12-05")
        self.assertTrue(b["days_3_row"]["earned"])
        self.assertEqual(b["days_3_row"]["earned_at"], "2026-12-03")
        self.assertFalse(b["week_row"]["earned"])
        self.assertEqual(b["week_row"]["progress"], {"value": 5, "target": 7})

    def test_a_mistake_breaks_the_streak(self):
        for i in range(6):
            self.quiz(perfect=(i != 2))
        b, _ = self.by_id()
        self.assertFalse(b["perfect_streak_5"]["earned"])
        self.assertEqual(b["perfect_streak_5"]["progress"]["value"], 3)

    def test_mastery_badge_names_the_topic(self):
        for day in (1, 2, 3):
            self.clock.day = day
            self.quiz(perfect=True)
        self.assertEqual(self.topic.state, "understood")
        b, _ = self.by_id()
        self.assertTrue(b["first_mastery"]["earned"])
        self.assertEqual(b["first_mastery"]["title"], f"שליטה מלאה ב־{self.topic.name}")
        self.assertEqual(b["mastery_5"]["progress"], {"value": 1, "target": 5})

    def test_seen_is_additive_and_earned_stays(self):
        self.quiz(perfect=True)
        b, _ = self.by_id()
        self.assertTrue(b["first_quiz"]["new"])
        self.app.flags["other"] = {"keep": True}
        status, out = self.call("POST", "/api/badges/seen")
        self.assertEqual(status, 200)
        self.assertIn("first_quiz", out["seen"])
        self.assertEqual(self.app.flags["other"], {"keep": True})
        b, _ = self.by_id()
        self.assertFalse(b["first_quiz"]["new"])
        # a badge she saw stays earned even if the underlying data later looks different
        self.app.flags[badges.SEEN_KEY]["week_row"] = "2026-11-01"
        b, _ = self.by_id()
        self.assertTrue(b["week_row"]["earned"])
        self.assertEqual(b["week_row"]["earned_at"], "2026-11-01")
        self.call("POST", "/api/badges/seen", {"ids": ["perfect_quiz"]})
        self.assertIn("week_row", self.app.flags[badges.SEEN_KEY])       # never removed

    def test_games_do_not_count_as_quizzes(self):
        status, view = self.call("POST", "/api/activities", {"topic_id": self.topic.id, "activity_type": "game",
                                                             "game_style": "memory"})
        self.assertEqual(status, 200)
        self.call("POST", f"/api/activities/{view['id']}/finish")
        b, _ = self.by_id()
        self.assertFalse(b["first_quiz"]["earned"])


if __name__ == "__main__":
    unittest.main()
