"""A question that talks about code must show that code (2026-12-09). Synthetic data only."""

import unittest

from brain.code_check import ensure_code, missing_code


def item(prompt, kind="short_answer", code=None):
    it = {"id": "q1", "kind": kind, "prompt": prompt, "evidence_type": "quiz", "topic": "Recursion", "reference_answer": "x"}
    if code:
        it["code"] = code
    return it


class TestMissingCode(unittest.TestCase):
    def test_detects_a_function_that_is_not_shown(self):
        self.assertTrue(missing_code(item("מה מחזירה פונקציה A עבור 3?")))
        self.assertTrue(missing_code(item("What does function fact return for 3?")))
        self.assertTrue(missing_code(item("מה הקוד עושה?", kind="explain_code")))

    def test_fine_when_the_code_is_there(self):
        self.assertFalse(missing_code(item("מה מחזירה פונקציה A עבור 3?", code="def A(n):\n    return 1 if n == 0 else n * A(n - 1)")))
        self.assertFalse(missing_code(item("מה הקוד עושה?\n```\nprint(1)\n```", kind="explain_code")))
        self.assertFalse(missing_code(item("מה הקוד עושה?", kind="explain_code"), activity_code="print(1)"))
        self.assertFalse(missing_code(item("מהי רקורסיה?")))


class TestEnsureCode(unittest.TestCase):
    def test_regenerates_once_with_the_code(self):
        calls = []

        def gen(spec):
            calls.append(spec)
            if len(calls) == 1:
                return {"items": [item("מה מחזירה פונקציה A?")]}
            return {"items": [item("מה מחזירה פונקציה A?", code="def A(n): return n")]}
        out = ensure_code(gen, {"type": "quiz"}, lambda c: None)
        self.assertEqual(len(calls), 2)
        self.assertIn("missing_code_in", calls[1])
        self.assertEqual(out["items"][0]["code"], "def A(n): return n")

    def test_drops_questions_that_still_miss_their_code(self):
        def gen(spec):
            return {"items": [item("מה מחזירה פונקציה A?"), dict(item("מהי רקורסיה?"), id="q2")]}
        out = ensure_code(gen, {"type": "quiz"}, lambda c: None)
        self.assertEqual([i["id"] for i in out["items"]], ["q2"])


if __name__ == "__main__":
    unittest.main()
