"""Subject page: chapters and study files are display only, deterministic and fast."""
import hashlib
import time
import unittest

from brain.domain.chapters import GENERAL, chapters_and_materials
from brain.domain.models import Chunk, ContentItem, Evidence, Subject, Topic
from brain.domain.repository import InMemoryRepository


def _file(r, rel, status="active"):
    sha = hashlib.sha256(rel.encode()).hexdigest()
    r.content[("src", rel)] = ContentItem("src", rel, sha, status)
    r.chunks[sha[:16] + ":c0"] = Chunk(sha[:16] + ":c0", sha, "lines 1-9", "x")
    return sha[:16] + ":c0"


def _topic(r, tid, sid, chunk_ids):
    r.topics[tid] = Topic(tid, sid, tid)
    for i, c in enumerate(chunk_ids):
        r.evidence[f"{tid}_{i}"] = Evidence(f"{tid}_{i}", tid, "exposure", "unknown", c, False)


class TestChapters(unittest.TestCase):
    def test_folder_subject_groups_by_subfolder_and_lists_files(self):
        r = InMemoryRepository()
        r.subjects["s"] = Subject("s", ".NET", None)
        r.subject_folders["s"] = "שנה ב/NET"
        a = _file(r, "שנה ב/NET/01_Basics/intro.cs")
        b = _file(r, "שנה ב/NET/02_ef_core/db.cs")
        _file(r, "שנה ב/NET/notes.md", "source_removed")        # no topic yet, still her file
        _topic(r, "t1", "s", [a, a, b])                           # most evidence wins
        _topic(r, "t2", "s", [b])
        r.topics["t3"] = Topic("t3", "s", "loose")
        chapter, files = chapters_and_materials(r, "s", {"t1", "t2", "t3"})
        self.assertEqual(chapter, {"t1": "Basics", "t2": "Ef core", "t3": GENERAL})
        self.assertEqual([f["name"] for f in files], ["intro.cs", "db.cs", "notes.md"])
        self.assertEqual(files[2]["status"], "source_removed")
        self.assertEqual(files[0]["chapter"], "Basics")
        self.assertEqual(len(r.topics), 3)                        # nothing merged or changed

    def test_flat_files_become_chapters_by_file_name(self):
        r = InMemoryRepository()
        r.subjects["s"] = Subject("s", "SQL", None)
        _topic(r, "t1", "s", [_file(r, "sql/joins.sql")])
        _topic(r, "t2", "s", [_file(r, "sql/select.sql")])
        chapter, _ = chapters_and_materials(r, "s", {"t1", "t2"})
        self.assertEqual(chapter, {"t1": "Joins", "t2": "Select"})


class TestDashboardFields(unittest.TestCase):
    def test_big_subject(self):
        from test_responsiveness import big_app
        app = big_app()
        start = time.perf_counter()
        d = app.dashboard("s1")
        self.assertLess(time.perf_counter() - start, 2.0)
        self.assertTrue(all(t["chapter"] == GENERAL for t in d["topics"]))   # chunk 'c0' is unknown
        self.assertEqual(d["materials"], [])


if __name__ == "__main__":
    unittest.main()
