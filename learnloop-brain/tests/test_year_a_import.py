"""'Fully imported' check (Collector manifest) and the year-A comprehensive quiz (year_a.py).
Synthetic data only."""

import json
import os
import tempfile
import unittest
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from brain.api.routes import handle
from brain.app import LearnLoopApp
from brain.model_gateway import FakeModel
from helpers import SOURCE, envelope

YEAR_A, YEAR_B = "שנה א'", "שנה ב'"
NOW = "2026-12-01T10:00:00+00:00"


def script(chunks, known):
    """Topics = the words of the file; subject = the folder (decided by the folder anyway)."""
    names = chunks[0]["text"].split()
    return {"subject": {"name": "S", "matched_subject_id": None, "confidence": 0.9},
            "topics": [{"name": n, "confidence": 0.9, "chunk_ids": ["c0"], "prerequisites": []} for n in names],
            "evidence": [{"topic": n, "type": "exposure", "authorship": "unknown", "chunk_id": "c0"} for n in names]}


class Base(unittest.TestCase):
    def setUp(self):
        self.now = [NOW]
        self.app = LearnLoopApp(FakeModel(script), clock=lambda: self.now[0], engine="plain")
        self.app.settings.policy.folder_subjects = True      # live mode: subject = her folder
        self.app.set_transfer_permission(SOURCE, True)

    def ingest(self, *envs, run=True):
        for e in envs:
            self.assertTrue(self.app.receive(e)["accepted"])
        if run:
            self.app.run_cycle()
            for p in self.app.pending_approvals():
                self.app.decide(p["id"], "approve")

    def manifest(self, *envs, extra=()):
        files = [{"rel_path": e["file"]["rel_path"], "sha256": e["file"]["sha256"]} for e in envs]
        files += [{"rel_path": r, "sha256": s} for r, s in extra]
        return self.app.receive_manifest(json.dumps({"source_id": SOURCE, "grant_id": "g1", "files": files}))

    def subject(self, name):
        return next(s.id for s in self.app.repo.subjects.values() if s.name == name)


class ImportStatus(Base):
    def test_complete_only_when_every_manifest_file_was_received_and_processed(self):
        a = envelope(["Stack Queue"], rel_path=f"{YEAR_A}/CS/a.md")
        b = envelope(["Heap"], rel_path=f"{YEAR_A}/CS/b.md")
        other = envelope(["Loops"], rel_path=f"{YEAR_B}/Python/x.py")
        self.ingest(a, other)
        sid = self.subject("CS")
        st = self.app.import_status(sid)
        self.assertEqual((st["complete"], st["total"]), (False, None))      # no manifest yet
        self.assertEqual(st["imported"], 1)
        self.assertIsNotNone(st["last_import_at"])
        self.assertEqual(self.manifest(a, b, other), {"accepted": True, "files": 3})
        st = self.app.import_status(sid)
        self.assertEqual((st["complete"], st["imported"], st["total"]), (False, 1, 2))
        self.ingest(b, run=False)                                          # received, still in the inbox
        self.assertEqual(self.app.import_status(sid)["imported"], 1)
        self.ingest()
        self.assertEqual(self.app.import_status(sid), {"complete": True, "imported": 2, "total": 2,
                                                       "last_import_at": NOW})
        self.assertTrue(self.app.import_status(self.subject("Python"))["complete"])

    def test_a_new_or_changed_file_makes_it_incomplete_again(self):
        a = envelope(["Stack"], rel_path=f"{YEAR_A}/CS/a.md")
        self.ingest(a)
        self.manifest(a)
        sid = self.subject("CS")
        self.assertTrue(self.app.import_status(sid)["complete"])
        self.manifest(a, extra=[(f"{YEAR_A}/CS/new.md", "f" * 64)])
        self.assertEqual(self.app.import_status(sid)["total"], 2)
        self.assertFalse(self.app.import_status(sid)["complete"])
        changed = envelope(["Stack Heap"], rel_path=f"{YEAR_A}/CS/a.md", change="modified")
        self.manifest(changed)
        self.assertFalse(self.app.import_status(sid)["complete"])          # old version only
        self.ingest(changed)
        self.assertTrue(self.app.import_status(sid)["complete"])

    def test_manifest_is_checked_and_needs_the_transfer_permission(self):
        self.assertFalse(self.app.receive_manifest(b"not json")["accepted"])
        self.assertFalse(self.app.receive_manifest({"source_id": SOURCE, "files": [{"rel_path": 3}]})["accepted"])
        self.assertFalse(self.app.receive_manifest({"source_id": "folder-x", "files": []})["accepted"])
        self.manifest()
        self.app.revoke_from_collector(SOURCE)
        self.assertEqual(self.app.import_manifests, {})

    def test_imported_list_and_persistence(self):
        from brain.storage.crypto import AesGcmCipher
        from brain.storage.db import SqliteDatabase
        from brain.storage.store import Store
        a = envelope(["Stack"], rel_path=f"{YEAR_A}/CS/a.md")
        self.ingest(a)
        self.manifest(a)
        rows = self.app.imported_subjects()
        self.assertEqual([(r["name"], r["year"], r["year_a"], r["complete"], r["imported"], r["total"])
                          for r in rows], [("CS", YEAR_A, True, True, 1, 1)])
        self.assertEqual(handle(self.app, "GET", "/api/imported")[1]["subjects"], rows)
        with tempfile.TemporaryDirectory() as tmp:
            key = os.urandom(32)
            store = Store(SqliteDatabase(str(Path(tmp) / "t.db")), AesGcmCipher(key))
            store.save(self.app)
            raw = Path(tmp, "t.db").read_bytes()
            self.assertNotIn("CS/a.md".encode(), raw)                        # file names encrypted
            again = LearnLoopApp(FakeModel(script), clock=lambda: NOW, engine="plain",
                                 store=Store(SqliteDatabase(str(Path(tmp) / "t.db")), AesGcmCipher(key)))
            self.assertEqual(again.import_manifests, self.app.import_manifests)
            self.assertTrue(again.import_status(self.subject("CS"))["complete"])


class YearA(Base):
    def setUp(self):
        super().setUp()
        self.topics = [f"T{i:02d}" for i in range(12)]
        self.files = [envelope([" ".join(self.topics[:6])], rel_path=f"{YEAR_A}/CS/a.md"),
                      envelope([" ".join(self.topics[6:])], rel_path=f"{YEAR_A}/CS/b.md")]
        self.ingest(self.files[0])
        self.sid = self.subject("CS")

    def complete(self):
        self.ingest(self.files[1])
        self.manifest(*self.files)

    def answer_all(self, act, correct_topics):
        for item in act["items"]:
            topic = next(t for t in self.topics if t in item["prompt"])
            self.app.answer(act["id"], item["id"], 1 if topic in correct_topics else 0)
        return self.app.finish_activity(act["id"])

    def test_locked_until_fully_imported(self):
        d = self.app.dashboard(self.sid)
        self.assertTrue(d["year_a"])
        self.assertFalse(d["import_status"]["complete"])
        self.assertEqual(d["year_a_quiz"]["available"], False)
        self.assertTrue(d["year_a_quiz"]["locked_reason"])
        status, body = handle(self.app, "POST", f"/api/subjects/{self.sid}/comprehensive-quiz", {"kind": "full"})
        self.assertEqual(status, 400)
        self.assertIn("ייובא", body["error"])
        self.assertEqual(self.app.project_allowed(self.sid)[0], False)
        self.assertIsNone(self.app.next_step(self.sid))                     # no per-topic quiz meanwhile
        self.complete()
        self.assertEqual(self.app.project_allowed(self.sid), (True, None))
        self.assertTrue(self.app.dashboard(self.sid)["year_a_quiz"]["available"])

    def test_comprehensive_then_weak_topics_then_again(self):
        self.complete()
        rec = self.app.next_step(self.sid)
        self.assertEqual((rec["action"], rec["kind"], rec["subject_id"]), ("start_comprehensive", "full", self.sid))
        status, act = handle(self.app, "POST", f"/api/subjects/{self.sid}/comprehensive-quiz", {"kind": "full"})
        self.assertEqual(status, 200)
        self.assertEqual((act["type"], act["purpose"], act["status"]), ("quiz", "comprehensive", "in_progress"))
        self.assertLessEqual(len(act["items"]), 20)
        covered = {t for item in act["items"] for t in self.topics if t in item["prompt"]}
        self.assertEqual(covered, set(self.topics))                         # spread over ALL topics
        weak = set(self.topics[:3])
        before = len(self.app.repo.evidence)
        result = self.answer_all(act, set(self.topics) - weak)
        self.assertEqual(len(self.app.repo.evidence) - before, len(act["items"]))     # feeds mastery
        self.assertTrue(result["mastery_changes"])
        q = self.app.dashboard(self.sid)["year_a_quiz"]
        names = {self.app.repo.topics[i].name for i in q["weak_topic_ids"]}
        self.assertEqual(names, weak)
        self.assertTrue(q["can_request_weak"])
        self.assertAlmostEqual(q["last_score"], 0.75)
        self.assertEqual(self.app.next_step(self.sid)["kind"], "weak")
        focused = self.app.start_comprehensive(self.sid, "weak")
        self.assertEqual(focused["purpose"], "comprehensive_weak")
        asked = {t for item in focused["items"] for t in self.topics if t in item["prompt"]}
        self.assertEqual(asked, weak)                                      # ONLY the weak topics
        self.answer_all(focused, weak)
        q = self.app.dashboard(self.sid)["year_a_quiz"]
        self.assertEqual((q["weak_topic_ids"], q["can_request_weak"]), ([], False))
        self.assertIsNone(self.app.next_step(self.sid))                     # nothing pushed meanwhile
        status, _ = handle(self.app, "POST", f"/api/subjects/{self.sid}/comprehensive-quiz", {"kind": "weak"})
        self.assertEqual(status, 400)
        again = self.app.start_comprehensive(self.sid, "full")              # always possible, even at 100%
        self.answer_all(again, set(self.topics))
        self.assertEqual(self.app.dashboard(self.sid)["year_a_quiz"]["last_score"], 1.0)
        self.assertIsNone(self.app.next_step(self.sid))                     # done recently: not pushed
        extra = self.app.start_comprehensive(self.sid, "full")                # but always available
        self.app.skip_activity(extra["id"])
        self.now[0] = "2026-12-20T10:00:00+00:00"                           # weeks later: offered again
        self.assertEqual(self.app.next_step(self.sid)["kind"], "full")

    def test_year_b_keeps_the_per_topic_flow(self):
        self.ingest(envelope(["Loops"], rel_path=f"{YEAR_B}/Python/x.py"))
        sid = self.subject("Python")
        self.assertFalse(self.app.dashboard(sid)["year_a"])
        rec = self.app.next_step(sid)
        self.assertEqual((rec["action"], self.app.repo.topics[rec["topic_id"]].name), ("start", "Loops"))
        self.assertEqual(self.app.project_allowed(sid), (True, None))
        rec = self.app.next_step(None)                                      # globally: never a year-A topic
        self.assertEqual(self.app.repo.topics[rec["topic_id"]].subject_id, sid)


class Endpoint(unittest.TestCase):
    def test_manifest_endpoint_needs_the_local_token(self):
        from brain.api.server import make_handler
        app = LearnLoopApp(FakeModel(script), clock=lambda: NOW, engine="plain")
        app.set_transfer_permission(SOURCE, True)
        token = "t" * 32
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(app, ingest_token=token))
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            body = json.dumps({"source_id": SOURCE, "files": [{"rel_path": f"{YEAR_A}/CS/a.md", "sha256": "a" * 64}]})

            def post(headers):
                c = HTTPConnection("127.0.0.1", server.server_address[1])
                c.request("POST", "/api/ingest/manifest", body, dict({"X-LearnLoop": "1"}, **headers))
                r = c.getresponse()
                return r.status, json.loads(r.read())
            self.assertEqual(post({})[0], 403)
            self.assertEqual(post({"X-LearnLoop-Token": token}), (200, {"accepted": True, "files": 1}))
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    unittest.main()
