"""'הועשרתי' moves a concept to the history (2026-12-09). Synthetic data only."""

import unittest

from brain.api.routes import handle
from brain.demo import build_demo_app


class TestEnrichmentHistory(unittest.TestCase):
    def test_learned_concept_moves_to_history_and_back(self):
        app = build_demo_app(clock=lambda: "2026-12-09T10:00:00+00:00")
        items = handle(app, "POST", "/api/enrichment/general", {})[1]["items"]
        title = items[0]["title"]
        self.assertEqual(handle(app, "POST", "/api/enrichment/learned", {"title": title})[1], {"learned": True})
        page = handle(app, "GET", "/api/enrichment")[1]
        self.assertNotIn(title, [i["title"] for i in page["general"]])
        self.assertEqual([i["title"] for i in page["history"]], [title])
        handle(app, "POST", "/api/enrichment/learned", {"title": title})
        page = handle(app, "GET", "/api/enrichment")[1]
        self.assertIn(title, [i["title"] for i in page["general"]])
        self.assertEqual(page["history"], [])


if __name__ == "__main__":
    unittest.main()
