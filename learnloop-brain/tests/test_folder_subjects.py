"""Decision 2026-11-27: subject = the user's folder <year>/<subject>; regrouping of old data.
Synthetic data only."""

import unittest

from brain.app import LearnLoopApp
from brain.domain.folders import folder_of, folder_of_path
from brain.model_gateway import FakeModel
from brain.regroup import regroup
from helpers import SOURCE, analysis, envelope

CLOCK = lambda: "2026-11-27T00:00:00+00:00"   # noqa: E731


def make_app(answer=None, folder_mode=True):
    app = LearnLoopApp(FakeModel(lambda chunks, known: answer or analysis(subject="משהו אחר")),
                       engine="plain", clock=CLOCK)
    app.settings.policy.folder_subjects = folder_mode
    app.set_transfer_permission(SOURCE, True)
    return app


def feed(app, rel_path, text="x"):
    app.receive(envelope([text + rel_path], rel_path=rel_path))
    return app.run_cycle()


class TestFolderOf(unittest.TestCase):
    def test_year_and_subject(self):
        f = folder_of_path("שנה ב/פייתון/תרגיל 1/a.py")
        self.assertEqual(f, {"key": "שנה ב/פייתון", "year": "שנה ב", "name": "פייתון"})

    def test_backslashes(self):
        self.assertEqual(folder_of_path("שנה א\\c#\\x.cs")["name"], "c#")

    def test_no_subject_folder(self):
        self.assertIsNone(folder_of_path("שנה ב/notes.txt"))
        self.assertIsNone(folder_of_path("notes.txt"))

    def test_only_folder_sources(self):
        env = envelope(["t"], rel_path="שנה א/java/A.java")
        env["source"]["type"] = "manual"
        self.assertIsNone(folder_of(env))


class TestRouting(unittest.TestCase):
    def test_subject_comes_from_folder_without_question(self):
        app = make_app()
        feed(app, "שנה ב/פייתון/lists.py")
        self.assertEqual(app.pending_approvals(), [])
        [s] = app.repo.subjects.values()
        self.assertEqual(s.name, "פייתון")
        self.assertEqual(app.repo.year_of(s.id), "שנה ב")
        self.assertTrue(all(t.subject_id == s.id for t in app.repo.topics.values()))

    def test_same_name_in_two_years_is_two_subjects(self):
        app = make_app()
        feed(app, "שנה א/אלגוריתמים/a.txt")
        feed(app, "שנה ב/אלגוריתמים/b.txt", text="y")
        years = sorted(app.repo.year_of(s) for s in app.repo.subjects)
        self.assertEqual(years, ["שנה א", "שנה ב"])

    def test_second_file_same_folder_reuses_subject(self):
        app = make_app()
        feed(app, "שנה א/java/A.java")
        feed(app, "שנה א/java/sub/B.java", text="z")
        self.assertEqual(len(app.repo.subjects), 1)

    def test_unsure_topic_is_skipped_not_asked(self):
        app = make_app(answer=analysis(topics=(("Lists", 0.9), ("Maybe", 0.2))))
        feed(app, "שנה ב/פייתון/l.py")
        self.assertEqual(app.pending_approvals(), [])
        self.assertEqual(sorted(t.name for t in app.repo.topics.values()), ["Lists"])

    def test_file_without_folder_asks_once_and_can_use_existing(self):
        app = make_app()
        feed(app, "שנה ב/פייתון/l.py")
        python = next(iter(app.repo.subjects.values()))
        feed(app, "שנה ב/loose.txt", text="q")
        [req] = app.pending_approvals()
        self.assertEqual(req["kind"], "new_subject")
        app.decide(req["id"], "correct", {"use_existing_id": python.id})
        self.assertEqual(app.pending_approvals(), [])
        self.assertEqual(len(app.repo.subjects), 1)

    def test_file_without_folder_new_subject_by_name(self):
        app = make_app()
        feed(app, "loose.txt")
        [req] = app.pending_approvals()
        app.decide(req["id"], "correct", {"name": "מקצוע חדש"})
        self.assertEqual([s.name for s in app.repo.subjects.values()], ["מקצוע חדש"])

    def test_old_behaviour_without_the_setting(self):
        app = make_app(folder_mode=False)
        feed(app, "שנה ב/פייתון/l.py")
        self.assertEqual(app.pending_approvals()[0]["kind"], "new_subject")


class TestRegroup(unittest.TestCase):
    def old_app(self):
        """State as before the decision: AI-named subjects, some files still waiting."""
        app = make_app(answer=analysis(subject="תכנות ב-C#"), folder_mode=False)
        feed(app, "שנה א/c#/a.cs")
        [req] = app.pending_approvals()
        app.decide(req["id"], "approve")                     # subject "תכנות ב-C#" created
        app.supervisor.deps.model.script = lambda c, k: analysis(subject="תכנות ב-C#",
                                                                 topics=(("Records", 0.9),))
        feed(app, "שנה ב/דוטנט/b.cs", text="r")               # topic Records under the same AI subject
        app.supervisor.deps.model.script = lambda c, k: analysis(subject="ג'אווה", topics=(("Loops", 0.9),))
        feed(app, "שנה א/java/c.java", text="j")              # waits: new subject question
        self.assertEqual(len(app.pending_approvals()), 1)
        app.settings.policy.folder_subjects = True
        return app

    def test_topics_move_to_their_folders_and_waiting_files_apply(self):
        app = self.old_app()
        report = regroup(app)
        names = {(s.name, app.repo.year_of(s.id)) for s in app.repo.subjects.values()}
        self.assertEqual(names, {("c#", "שנה א"), ("דוטנט", "שנה ב"), ("java", "שנה א")})
        self.assertEqual(app.pending_approvals(), [])
        self.assertEqual(report["waiting_files_applied"], 1)
        self.assertEqual(report["old_subjects_removed"], 1)
        by_name = {t.name: app.repo.subjects[t.subject_id].name for t in app.repo.topics.values()}
        self.assertEqual(by_name, {"Lists": "c#", "Records": "דוטנט", "Loops": "java"})

    def test_evidence_is_kept(self):
        app = self.old_app()
        before = len(app.repo.evidence)
        regroup(app)
        self.assertGreaterEqual(len(app.repo.evidence), before)
        self.assertTrue(all(e.topic_id in app.repo.topics for e in app.repo.evidence.values()))

    def test_runs_once(self):
        app = self.old_app()
        regroup(app)
        self.assertEqual(regroup(app), {"already_done": True})

    def test_no_ai_call_during_regroup(self):
        app = self.old_app()
        calls = len(app.supervisor.deps.model.calls)
        regroup(app)
        self.assertEqual(len(app.supervisor.deps.model.calls), calls)


if __name__ == "__main__":
    unittest.main()


class TestPersisted(unittest.TestCase):
    def test_folder_map_and_flag_survive_restart(self):
        import tempfile
        from pathlib import Path
        from brain.storage.crypto import AesGcmCipher
        from brain.storage.db import SqliteDatabase
        from brain.storage.store import Store
        from helpers import close_databases_after
        close_databases_after(self)
        d = Path(tempfile.mkdtemp())
        key = b"k" * 32

        def open_app():
            store = Store(SqliteDatabase(str(d / "x.db")), AesGcmCipher(key))
            app = LearnLoopApp(FakeModel(lambda c, k: analysis()), engine="plain", clock=CLOCK, store=store)
            app.settings.policy.folder_subjects = True
            app.set_transfer_permission(SOURCE, True)
            return app
        app = open_app()
        feed(app, "שנה ב/פייתון/l.py")
        regroup(app)
        app.commit()
        again = open_app()
        [sid] = again.repo.subjects
        self.assertEqual(again.repo.subject_folders[sid], "שנה ב/פייתון")
        self.assertTrue(again.flags.get("regrouped_by_folder"))


class TestEnrichment(unittest.TestCase):
    def test_weekly_once_per_week_for_active_subjects(self):
        from brain import enrichment
        app = make_app()
        feed(app, "שנה ב/פייתון/l.py")
        self.assertEqual(enrichment.run_weekly(app)["ran"], True)
        self.assertEqual(enrichment.run_weekly(app), {"ran": False})       # same week
        ov = enrichment.overview(app)
        self.assertEqual(ov["subjects"][0]["name"], "פייתון")
        self.assertEqual(ov["subjects"][0]["year"], "שנה ב")
        self.assertEqual(len(ov["subjects"][0]["items"]), enrichment.ITEMS_PER_CALL)

    def test_general_button_avoids_repeats(self):
        from brain import enrichment
        app = make_app()
        first = {i["title"] for i in enrichment.run_general(app)}
        second = {i["title"] for i in enrichment.run_general(app)}
        self.assertFalse(first & second)
        self.assertEqual(len(enrichment.overview(app)["general"]), 6)

    def test_only_names_are_sent(self):
        from brain.providers import prompts
        payload = prompts.enrichment_payload({"scope": "subject", "subject": "x", "topics": ["a"],
                                              "already_shown": [], "max_items": 3, "context": "SECRET"})
        self.assertNotIn("SECRET", str(payload))

    def test_contract(self):
        from brain import contracts
        from brain.model_gateway import fake_enrichment
        contracts.validate(contracts.ENRICHMENT, fake_enrichment({"subject": "x", "max_items": 3}))

    def test_api(self):
        from brain.api.routes import handle
        app = make_app()
        code, body = handle(app, "POST", "/api/enrichment/general", {})
        self.assertEqual(code, 200)
        self.assertEqual(handle(app, "GET", "/api/enrichment")[1]["general"], body["items"])


class TestUploadsAndTopics(unittest.TestCase):
    def upload(self, app, **choice):
        import base64
        from brain import uploads
        return uploads.add_file(app, {"name": "notes.txt", "data_b64": base64.b64encode(b"hello").decode(), **choice})

    def collector_sends(self, app, up):
        from brain import uploads
        [item] = uploads.for_collector(app)
        env = envelope(["text of " + item["name"]], rel_path=f"uploads/{item['id']}__{item['name']}", source="manual")
        env["source"]["type"] = "manual"
        app.set_transfer_permission("manual", True)
        app.receive(env)
        uploads.collector_done(app, item["id"], "sent")
        return app.run_cycle()

    def test_file_with_existing_subject_needs_no_question(self):
        app = make_app()
        feed(app, "שנה ב/פייתון/l.py")
        sid = next(iter(app.repo.subjects))
        up = self.upload(app, subject_id=sid)
        self.collector_sends(app, up)
        self.assertEqual(app.pending_approvals(), [])
        self.assertEqual(len(app.repo.subjects), 1)
        self.assertEqual(app.upload_queue, {})

    def test_file_with_new_subject(self):
        app = make_app()
        self.collector_sends(app, self.upload(app, new_subject="מקצוע מהאתר"))
        self.assertEqual([s.name for s in app.repo.subjects.values()], ["מקצוע מהאתר"])
        self.assertEqual(app.pending_approvals(), [])

    def test_refusals(self):
        import base64
        from brain import uploads
        app = make_app()
        bad = [{"name": "x.exe", "data_b64": "aGk=", "new_subject": "a"},
               {"name": "../x.txt", "data_b64": "", "new_subject": "a"},
               {"name": "x.txt", "data_b64": "aGk="}]
        for body in bad:
            with self.assertRaises(uploads.UploadError):
                uploads.add_file(app, body)
        big = base64.b64encode(b"x" * (uploads.MAX_FILE_BYTES + 1)).decode()
        with self.assertRaises(uploads.UploadError):
            uploads.add_file(app, {"name": "x.txt", "data_b64": big, "new_subject": "a"})

    def test_name_is_only_the_file_name(self):
        from brain import uploads
        self.assertEqual(uploads._clean_name("C:\\a\\b\\שיעור.docx"), "שיעור.docx")

    def test_refused_by_collector_drops_bytes(self):
        from brain import uploads
        app = make_app()
        up = self.upload(app, new_subject="a")
        uploads.collector_done(app, up["id"], "refused", "possible secret")
        self.assertEqual(app.upload_queue, {})
        self.assertEqual(uploads.status(app)["done"][0]["status"], "refused")

    def test_typed_topic(self):
        from brain.api.routes import handle
        app = make_app()
        feed(app, "שנה ב/פייתון/l.py")
        sid = next(iter(app.repo.subjects))
        code, out = handle(app, "POST", "/api/topics", {"name": "רקורסיה", "subject_id": sid})
        self.assertEqual((code, out["created"]), (200, True))
        self.assertEqual(handle(app, "POST", "/api/topics", {"name": "רקורסיה", "subject_id": sid})[1]["created"], False)
        self.assertEqual(handle(app, "POST", "/api/topics", {"name": "x"})[0], 400)


class TestLeftovers(unittest.TestCase):
    def test_ai_subject_with_only_evidence_free_topics_leaves_the_list(self):
        from brain.regroup import cleanup_leftovers
        app = make_app()
        feed(app, "שנה ב/פייתון/l.py")
        old = app.repo.add_subject("תכנות ב-Java", "req_1", "test")
        t = app.repo.add_topic(old.id, "מחסן", "test", "autonomous")
        mine = app.repo.add_subject("שלי", "user", "test")
        app.repo.add_topic(mine.id, "רקורסיה", "test", "user")
        report = cleanup_leftovers(app)
        self.assertEqual(report, {"topics_removed": 1, "subjects_removed": 1})
        self.assertNotIn(old.id, app.repo.subjects)
        self.assertNotIn(t.id, app.repo.topics)
        self.assertIn(mine.id, app.repo.subjects)                 # her own subject stays
        self.assertEqual(len([s for s in app.repo.subjects.values() if app.repo.year_of(s.id)]), 1)
        self.assertEqual(cleanup_leftovers(app), {"already_done": True})


class TestEnrichmentExtras(unittest.TestCase):
    def test_focus_like_and_question(self):
        from brain import contracts, enrichment
        from brain.api.routes import handle
        app = make_app()
        code, out = handle(app, "POST", "/api/enrichment/general", {"focus": "Docker"})
        self.assertEqual(code, 200)
        self.assertTrue(all(i["focus"] == "Docker" and "Docker" in i["title"] for i in out["items"]))
        self.assertIn("question", out["items"][0])
        self.assertEqual(handle(app, "POST", "/api/enrichment/like", {"title": out["items"][0]["title"]})[1], {"liked": True})
        calls = []
        model = app.supervisor.deps.model
        orig = model.enrich
        model.enrich = lambda spec: (calls.append(spec), orig(spec))[1]
        enrichment.run_general(app)
        self.assertEqual(calls[0]["liked"], [out["items"][0]["title"]])
        self.assertEqual(handle(app, "POST", "/api/enrichment/like", {"title": out["items"][0]["title"]})[1], {"liked": False})

    def test_bad_question_index_dropped(self):
        from brain import enrichment
        app = make_app()
        app.supervisor.deps.model.enrich = lambda spec: {"items": [{"title": "t", "explanation": "e",
            "question": {"prompt": "p", "options": ["a", "b"], "answer_index": 3}}]}
        self.assertNotIn("question", enrichment.run_general(app)[0])

    def test_payload_has_focus_and_liked(self):
        from brain.providers import prompts
        p = prompts.enrichment_payload({"scope": "focus", "focus": "x", "liked": ["a"], "max_items": 3})
        self.assertEqual((p["spec"]["focus"], p["spec"]["liked"]), ("x", ["a"]))


class TestMiniProject(unittest.TestCase):
    def test_mini_project_has_explained_parts_and_three_questions(self):
        from brain.api.routes import handle
        app = make_app()
        feed(app, "שנה א/python/l.py")
        topic = next(iter(app.repo.topics.values()))
        calls = []
        model = app.supervisor.deps.model
        orig = model.generate_activity
        model.generate_activity = lambda spec: (calls.append(spec), orig(spec))[1]
        code, view = handle(app, "POST", "/api/activities",
                            {"topic_id": topic.id, "activity_type": "project", "purpose": "mini_project"})
        self.assertEqual(code, 200, view)
        self.assertTrue(calls[0]["mini_project"])
        self.assertNotIn("previous_project", calls[0])
        self.assertLessEqual(len(view["items"]), 3)
        self.assertEqual(view["code_author"], "ai")
        self.assertEqual([p["title"] for p in view["code_parts"]], ["רשימה", "מיון והדפסה"])
