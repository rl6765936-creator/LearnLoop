"""Card games from a topic (2026-12): memory / Dobble-style on match pairs. Synthetic data only."""

import unittest

from brain.activities import ActivityError
from brain.api.routes import handle
from brain.demo import build_demo_app

NOW = "2026-11-24T10:00:00+00:00"


class TestGames(unittest.TestCase):
    def setUp(self):
        self.app = build_demo_app(clock=lambda: NOW)
        for r in self.app.pending_approvals():
            self.app.decide(r["id"], "approve")
        self.topic = next(iter(self.app.repo.topics.values()))

    def start(self, style):
        return handle(self.app, "POST", "/api/activities",
                      {"topic_id": self.topic.id, "activity_type": "game", "purpose": "learn", "game_style": style})

    def test_memory_and_dobble_are_one_match_item_with_short_pairs(self):
        for style in ("memory", "dobble"):
            status, view = self.start(style)
            self.assertEqual(status, 200, view)
            self.assertEqual(view["game_style"], style)
            self.assertEqual(len(view["items"]), 1)
            self.assertEqual(view["items"][0]["kind"], "match")
            self.assertGreaterEqual(len(view["items"][0]["left"]), 6)

    def test_first_choices_are_graded_like_a_match(self):
        status, view = self.start("memory")
        item = view["items"][0]
        act = self.app.repo.activities[view["id"]]
        pairs = dict(act.content["items"][0]["pairs"])
        answer = [[left, pairs[left]] for left in item["left"]]
        answer[0][1] = pairs[item["left"][1]]            # one wrong first choice
        status, out = handle(self.app, "POST", f"/api/activities/{view['id']}/answer", {"item_id": item["id"], "answer": answer})
        self.assertEqual(status, 200, out)
        self.assertLess(act.answers[item["id"]]["score"], 1)

    def test_pair_check_says_match_without_saving(self):
        status, view = self.start("dobble")
        item = view["items"][0]
        pairs = dict(self.app.repo.activities[view["id"]].content["items"][0]["pairs"])
        left = item["left"][0]
        ok = handle(self.app, "POST", f"/api/activities/{view['id']}/pair", {"item_id": item["id"], "left": left, "right": pairs[left]})[1]
        bad = handle(self.app, "POST", f"/api/activities/{view['id']}/pair", {"item_id": item["id"], "left": left, "right": pairs[item["left"][1]]})[1]
        self.assertEqual((ok, bad), ({"match": True}, {"match": False}))
        self.assertEqual(self.app.repo.activities[view["id"]].answers, {})

    def test_unknown_style_is_refused(self):
        self.assertEqual(self.start("poker")[0], 400)
        with self.assertRaises(ActivityError):
            self.app.activities.create(self.topic.id, "quiz", "learn", "memory")



class TestLearnedSentence(unittest.TestCase):
    def test_one_sentence_adds_the_topic(self):
        app = build_demo_app(clock=lambda: NOW)
        for r in app.pending_approvals():
            app.decide(r["id"], "approve")
        out = handle(app, "POST", "/api/chat", {"context": {"kind": "add"},
                                                "messages": [{"role": "user", "text": "היום למדתי נושא Generators ב-Python"}]})[1]
        self.assertEqual(out["action"]["type"], "topic_added")
        self.assertEqual(app.repo.topics[out["action"]["topic_id"]].name, "Generators")


if __name__ == "__main__":
    unittest.main()
