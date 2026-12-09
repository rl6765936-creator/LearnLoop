"""'Fully imported' manifest (brain: year_a.py). Synthetic files only; no content is sent."""

import json
import tempfile
import unittest
from pathlib import Path

from collector.monitor.monitor import Monitor
from collector.permissions import folder_access
from collector.transfer.client import TransferClient
from collector.transfer.transports import TransportUnavailable


class Brain:
    """Plays the local brain: acknowledges envelopes, keeps the last manifest."""

    def __init__(self, offline_manifest=False):
        self.got, self.manifests, self.offline = [], [], offline_manifest
    name, sends_data = "simulation", True

    def send(self, data: bytes) -> dict:
        self.got.append(json.loads(data))
        return {"accepted": True}

    def send_manifest(self, manifest: dict) -> dict:
        if self.offline:
            raise TransportUnavailable("down")
        self.manifests.append(json.loads(json.dumps(manifest)))         # JSON only
        return {"accepted": True}


class TestManifest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        base = self.base = Path(self._tmp.name).resolve()
        self.root = base / "study"
        (self.root / "y1" / "cs").mkdir(parents=True)
        self.cfg = base / "settings.json"
        self.outbox = base / "outbox"
        self.assertTrue(folder_access.grant_folder(str(self.root), self.cfg, home=base / "nohome").ok)
        self.monitor = Monitor(self.cfg, base / "state.json", settle_seconds=0, outbox_dir=self.outbox,
                               review_path=base / "review.json", manual_path=base / "manual.json")

    def tearDown(self):
        self._tmp.cleanup()

    def run_client(self, brain):
        return TransferClient(brain, self.cfg, self.outbox, self.base / "transfer.json",
                              monitor_state_path=self.base / "state.json").run()

    def test_manifest_lists_exactly_the_sendable_files_without_content(self):
        (self.root / "y1" / "cs" / "a.txt").write_text("lesson one", encoding="utf-8")
        (self.root / "y1" / "cs" / "b.txt").write_text("lesson two", encoding="utf-8")
        (self.root / "y1" / "cs" / "photo.xyz").write_bytes(b"\x00\x01")       # unsupported: skipped
        self.monitor.run_once()
        folder_access.set_transfer_permission(True, self.cfg)
        brain = Brain()
        report = self.run_client(brain)
        self.assertEqual(report["manifest_files"], 2)
        m = brain.manifests[-1]
        self.assertEqual(m["source_id"], brain.got[0]["source"]["source_id"])
        self.assertEqual(sorted(f["rel_path"] for f in m["files"]), ["y1/cs/a.txt", "y1/cs/b.txt"])
        self.assertEqual({f["sha256"] for f in m["files"]}, {e["file"]["sha256"] for e in brain.got})
        self.assertNotIn("lesson", json.dumps(m))
        # a new file shows up in the next manifest, already-sent files stay listed
        (self.root / "y1" / "cs" / "c.txt").write_text("lesson three", encoding="utf-8")
        self.monitor.run_once()
        self.run_client(brain)
        self.assertEqual(len(brain.manifests[-1]["files"]), 3)

    def test_no_manifest_without_transfer_permission_and_offline_is_harmless(self):
        (self.root / "y1" / "cs" / "a.txt").write_text("lesson one", encoding="utf-8")
        self.monitor.run_once()
        brain = Brain()
        self.run_client(brain)
        self.assertEqual(brain.manifests, [])
        folder_access.set_transfer_permission(True, self.cfg)
        report = self.run_client(Brain(offline_manifest=True))
        self.assertIsNone(report["manifest_files"])


if __name__ == "__main__":
    unittest.main()
