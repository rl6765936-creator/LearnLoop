"""Files uploaded on the website: read and filtered by the Collector (decision 2026-11-27). Synthetic."""

import base64
import tempfile
import unittest
from pathlib import Path

from collector.sources.web_uploads import collect


class FakeBrain:
    def __init__(self, items):
        self.items, self.sent, self.done = items, [], []

    def pending_uploads(self):
        return self.items

    def send(self, data):
        self.sent.append(data)
        return {"accepted": True}

    def upload_done(self, uid, status, message=""):
        self.done.append((uid, status))


def item(text: bytes, name="notes.txt", uid="up_0123456789abcdef"):
    return {"id": uid, "name": name, "data_b64": base64.b64encode(text).decode()}


class TestWebUploads(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())

    def test_clean_file_is_sent_and_temp_copy_removed(self):
        brain = FakeBrain([item(b"lists and loops in python")])
        report = collect(brain, self.dir)
        self.assertEqual(report, {"sent": 1, "refused": 0})
        self.assertEqual(brain.done, [("up_0123456789abcdef", "sent")])
        self.assertIn(b"uploads/up_0123456789abcdef__notes.txt", brain.sent[0])
        self.assertEqual(list(self.dir.iterdir()), [])

    def test_file_with_a_possible_secret_is_not_sent(self):
        brain = FakeBrain([item(b"x")])
        report = collect(brain, self.dir, prepare_fn=lambda p: (None, "possible sensitive data"))
        self.assertEqual(report["refused"], 1)
        self.assertEqual(brain.sent, [])
        self.assertEqual(brain.done[0][1], "refused")

    def test_bad_id_and_path_in_name_are_ignored(self):
        brain = FakeBrain([item(b"x", uid="../../evil"), item(b"text", name="..\\..\\a.txt")])
        collect(brain, self.dir)
        self.assertEqual([d[0] for d in brain.done], ["up_0123456789abcdef"])
        self.assertEqual(list(self.dir.iterdir()), [])


if __name__ == "__main__":
    unittest.main()


class TestBackfillOrder(unittest.TestCase):
    """Decision 2026-11-27: active studies first, one file per subject folder in turn."""

    def test_active_first_and_round_robin(self):
        from collector.transfer.client import _backfill_key

        def w(rel, status):
            return (None, {"file": {"rel_path": rel}, "context": {"study_status": status},
                           "chunks": [{"index": 0}]})
        items = [w("שנה א/c/1.c", "completed"), w("שנה ב/AI/1.md", "active"), w("שנה ב/AI/2.md", "active"),
                 w("שנה ב/פייתון/1.py", "active")]
        items.sort(key=_backfill_key(items))
        self.assertEqual([i[1]["file"]["rel_path"] for i in items],
                         ["שנה ב/AI/1.md", "שנה ב/פייתון/1.py", "שנה ב/AI/2.md", "שנה א/c/1.c"])
