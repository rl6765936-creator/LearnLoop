"""Subjects open quickly and a long processing queue never blocks the website.
Synthetic data only."""

import time
import unittest

from brain.api.routes import handle
from brain.app import LearnLoopApp
from brain.domain.models import Evidence, Subject, Topic
from brain.model_gateway import FakeModel
from brain.scheduler import CycleScheduler
from helpers import SOURCE, analysis, envelope

NOW = "2026-11-24T10:00:00+00:00"


def big_app(topics=400, evidence=20000):
    app = LearnLoopApp(FakeModel(analysis()), clock=lambda: NOW, engine="plain")
    r = app.repo
    r.subjects["s1"] = Subject("s1", "Synthetic", None)
    for i in range(topics):
        r.topics[f"t{i}"] = Topic(f"t{i}", "s1", f"topic {i:03}")
    for i in range(evidence):
        r.evidence[f"e{i}"] = Evidence(f"e{i}", f"t{i % topics}", "exposure", "unknown", "c0", False)
    return app


class TestFastPages(unittest.TestCase):
    def test_big_subject_dashboard_and_next_are_fast(self):
        app = big_app()
        start = time.perf_counter()
        status, dash = handle(app, "GET", "/api/subjects/s1/dashboard")
        handle(app, "GET", "/api/subjects/s1/next")
        self.assertEqual(status, 200)
        self.assertEqual(len(dash["topics"]), 400)
        self.assertEqual(dash["topics"][0]["evidence"], 50)
        self.assertLess(time.perf_counter() - start, 2.0)

    def test_overview_is_one_light_call(self):
        app = big_app(topics=10, evidence=30)
        app.repo.evidence["x"] = Evidence("x", "t1", "explain", "user", "c0", True, score=0.8,
                                          occurred_at="2026-11-20T09:00:00+00:00", source="activity")
        subjects = handle(app, "GET", "/api/overview")[1]["subjects"]
        self.assertEqual(subjects[0]["id"], "s1")
        self.assertEqual(len(subjects[0]["topics"]), 10)
        self.assertEqual(subjects[0]["learning_days"], ["2026-11-20"])   # material that was read does not count


class TestQueueInSteps(unittest.TestCase):
    def test_cycle_continues_in_small_steps_until_the_queue_is_empty(self):
        app = LearnLoopApp(FakeModel(analysis()), clock=lambda: NOW, engine="plain")
        app.set_transfer_permission(SOURCE, True)
        for i in range(7):
            app.receive(envelope([f"text {i}"], rel_path=f"python/f{i}.py"))
        sched = CycleScheduler(app)
        app.scheduler = sched
        first = handle(app, "POST", "/api/cycle")[1]
        self.assertEqual(first["processed"], 3)
        self.assertEqual(len(app.ingestion.inbox), 4)
        steps = 0
        while sched.drain_left and steps < 10:
            sched.tick(batch=3)
            steps += 1
        self.assertEqual(app.ingestion.inbox, [])
        self.assertEqual(steps, 2)


if __name__ == "__main__":
    unittest.main()
