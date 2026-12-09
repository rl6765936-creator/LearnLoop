"""Home-page help bot: navigation answers only, no AI call. Synthetic data only."""

import unittest

from brain.api.routes import handle
from brain.app import LearnLoopApp
from brain.domain.models import Subject
from brain.model_gateway import FakeModel
from helpers import analysis


def ask(app, text):
    status, out = handle(app, "POST", "/api/chat", {"context": {"kind": "help"}, "messages": [{"role": "user", "text": text}]})
    assert status == 200, out
    return out


class TestHelpBot(unittest.TestCase):
    def setUp(self):
        self.app = LearnLoopApp(FakeModel(analysis()), engine="plain")
        self.app.repo.subjects["s1"] = Subject("s1", "Python", None)
        self.app.repo.subjects["s2"] = Subject("s2", "Databases", None)

    def test_points_to_the_right_tab(self):
        for text, view in (("איפה הבחנים?", "activities"), ("איך יוצרים פרויקט?", "projects"),
                           ("איך מוסיפים קובץ", "add"), ("מה זה הוי ליד מקצוע? מה יובא", "changes"),
                           ("איך עושים בוחן מקיף בשנה א'", "subjects")):
            self.assertEqual(ask(self.app, text)["action"], {"type": "go", "view": view, "label": unittest.mock.ANY}, text)

    def test_opens_a_named_subject(self):
        out = ask(self.app, "תפתחי לי את Python")
        self.assertEqual(out["action"]["type"], "open_subject")
        self.assertEqual(out["action"]["subject_id"], "s1")

    def test_unknown_question_gets_a_friendly_hint(self):
        out = ask(self.app, "שלום")
        self.assertNotIn("action", out)
        self.assertIn("לעזור", out["reply"])


import unittest.mock  # noqa: E402

if __name__ == "__main__":
    unittest.main()
