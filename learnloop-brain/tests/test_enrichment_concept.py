"""A concept she types (e.g. A2A) gives one deep card: explanation, background, facts and a quiz,
and the concept chat answers from that card (2026-12-09). Synthetic data only."""

import unittest

from brain.api.routes import handle
from brain.demo import build_demo_app


class TestEnrichmentConcept(unittest.TestCase):
    def setUp(self):
        self.app = build_demo_app(clock=lambda: "2026-12-09T10:00:00+00:00")

    def call(self, method, path, body=None):
        return handle(self.app, method, path, body or {})

    def test_concept_card_and_history(self):
        status, out = self.call("POST", "/api/enrichment/concept", {"concept": "A2A"})
        item = out["item"]
        self.assertEqual((item["title"], item["concept"]), ("A2A", "A2A"))
        self.assertTrue(item["background"])
        self.assertGreaterEqual(len(item["facts"]), 3)
        self.assertGreaterEqual(len(item["quiz"]), 3)
        self.assertEqual(self.call("GET", "/api/enrichment")[1]["general"][0]["title"], "A2A")
        self.call("POST", "/api/enrichment/learned", {"title": "A2A"})
        page = self.call("GET", "/api/enrichment")[1]
        self.assertNotIn("A2A", [i["title"] for i in page["general"]])
        self.assertEqual(page["history"][0]["title"], "A2A")
        self.call("POST", "/api/enrichment/concept", {"concept": "A2A"})   # asked again: back, not twice
        page = self.call("GET", "/api/enrichment")[1]
        self.assertEqual([i["title"] for i in page["general"]].count("A2A"), 1)
        self.assertEqual(page["history"], [])

    def test_empty_concept_is_refused(self):
        self.assertNotEqual(self.call("POST", "/api/enrichment/concept", {"concept": "  "})[0], 200)

    def test_concept_chat(self):
        self.call("POST", "/api/enrichment/concept", {"concept": "A2A"})
        status, out = self.call("POST", "/api/chat", {"context": {"kind": "concept", "title": "A2A"},
                                                      "messages": [{"role": "user", "text": "תני דוגמה"}]})
        self.assertEqual(status, 200)
        self.assertIn("A2A", out["reply"])
        status, _ = self.call("POST", "/api/chat", {"context": {"kind": "concept", "title": "לא קיים"},
                                                    "messages": [{"role": "user", "text": "מה זה?"}]})
        self.assertNotEqual(status, 200)


if __name__ == "__main__":
    unittest.main()
