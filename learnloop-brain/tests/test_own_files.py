"""9.12.2026: LearnLoop's own program files are never study material. Synthetic data only."""

import unittest

from brain import own_files
from brain.app import LearnLoopApp
from brain.model_gateway import FakeModel
from helpers import SOURCE, analysis, envelope

CLOCK = lambda: "2026-12-09T00:00:00+00:00"   # noqa: E731
OWN = "שנה ב/AI-HITL/LearnLoop"


def topic_from_text(chunks, known):
    name = chunks[0]["text"].split("|")[0]
    return analysis(subject="x", topics=((name, 0.9),))


def make_app():
    app = LearnLoopApp(FakeModel(topic_from_text), engine="plain", clock=CLOCK)
    app.settings.policy.folder_subjects = True
    app.set_transfer_permission(SOURCE, True)
    return app


def learn_as_before(app, rel_path, topic):
    """How it happened before the fix: the envelope went straight into the inbox."""
    app.ingestion.inbox.append(envelope([topic + "|" + rel_path], rel_path=rel_path))
    app.run_cycle()


class TestRecognise(unittest.TestCase):
    def test_program_paths(self):
        self.assertTrue(own_files.is_own(OWN + "/learnloop-brain/src/brain/app.py"))
        self.assertTrue(own_files.is_own(OWN + "/LearnLoop-Collector/local_data/outbox/a.json"))
        self.assertFalse(own_files.is_own("שנה ב/AI-HITL/lecture 1.pdf"))
        self.assertFalse(own_files.is_own("שנה ב/AI-HITL/learnloop-brain"))   # a file with that name

    def test_top_level_files_once_folder_is_known(self):
        prefixes = {own_files.program_prefix(OWN + "/learnloop-brain/x.py")}
        self.assertTrue(own_files.is_own(OWN + "/README.md", prefixes))
        self.assertFalse(own_files.is_own("שנה ב/AI-HITL/README.md", prefixes))


class TestRemoveLearned(unittest.TestCase):
    def test_mixed_course_keeps_real_material(self):
        app = make_app()
        learn_as_before(app, "שנה ב/AI-HITL/lecture.txt", "HITL")
        learn_as_before(app, OWN + "/learnloop-brain/src/guard.py", "PathGuard")
        learn_as_before(app, OWN + "/README.md", "Readme")
        report = own_files.remove_learned(app)
        self.assertEqual(report["files"], 2)
        self.assertEqual(report["topics_removed"], 2)
        self.assertEqual(report["subjects_removed"], 0)
        self.assertEqual({t.name for t in app.repo.topics.values()}, {"HITL"})
        self.assertTrue(all(e.topic_id in app.repo.topics for e in app.repo.evidence.values()))
        active = {rel for (_s, rel), i in app.repo.content.items() if i.status == "active"}
        self.assertEqual(active, {"שנה ב/AI-HITL/lecture.txt"})

    def test_subject_made_only_of_program_files_leaves_the_list(self):
        app = make_app()
        learn_as_before(app, "שנה א/java/A.java", "Loops")
        learn_as_before(app, OWN + "/learnloop-collector/src/main.py", "Collector")
        report = own_files.remove_learned(app)
        self.assertEqual(report["subjects_removed"], 1)
        self.assertEqual([s.name for s in app.repo.subjects.values()], ["java"])
        self.assertEqual(len(app.repo.subject_folders), 1)

    def test_waiting_program_files_are_dropped(self):
        app = make_app()
        learn_as_before(app, OWN + "/learnloop-brain/a.py", "A")
        app.ingestion.inbox.append(envelope(["B|x"], rel_path=OWN + "/learnloop-brain/b.py"))
        app.ingestion.inbox.append(envelope(["C|y"], rel_path="שנה ב/git/c.txt"))
        report = own_files.remove_learned(app)
        self.assertEqual(report["waiting_dropped"], 1)
        self.assertEqual([e["file"]["rel_path"] for e in app.ingestion.inbox], ["שנה ב/git/c.txt"])

    def test_runs_once_and_no_ai_call(self):
        app = make_app()
        learn_as_before(app, OWN + "/learnloop-brain/a.py", "A")
        calls = len(app.supervisor.deps.model.calls)
        own_files.remove_learned(app)
        self.assertEqual(own_files.remove_learned(app), {"already_done": True})
        self.assertEqual(len(app.supervisor.deps.model.calls), calls)

    def test_history_has_no_file_path(self):
        app = make_app()
        learn_as_before(app, OWN + "/learnloop-brain/secret_name.py", "A")
        own_files.remove_learned(app)
        self.assertFalse(any("secret_name" in r.entity_id for r in app.repo.history))


class TestReceive(unittest.TestCase):
    def test_program_file_is_acknowledged_but_not_stored(self):
        app = make_app()
        ack = app.receive(envelope(["x"], rel_path=OWN + "/learnloop-brain/local_data/logs/brain.log"))
        self.assertTrue(ack["accepted"])
        self.assertEqual(app.ingestion.inbox, [])

    def test_real_file_still_received(self):
        app = make_app()
        self.assertTrue(app.receive(envelope(["x"], rel_path="שנה ב/AI-HITL/lecture.txt"))["accepted"])
        self.assertEqual(len(app.ingestion.inbox), 1)


if __name__ == "__main__":
    unittest.main()
