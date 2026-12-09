"""Deterministic answers for the think.py games (explain_back / find_bug) – tests and the demo.
Synthetic; the explain feedback depends only on the words she wrote, never on anything else."""

from __future__ import annotations

import re

_SNIPPETS = {
    "Python": (["# {topic}", "def average(nums):", "    total = 0", "    for i in range(1, len(nums)):",
                "        total += nums[i]", "    return total / len(nums)", "", "print(average([4, 8, 6]))"],
               3, "    for i in range(len(nums)):",
               "הלולאה מתחילה מ-1, אז האיבר הראשון ברשימה לא נספר והממוצע יוצא קטן מדי. "
               "range(len(nums)) עובר על כל האינדקסים, מ-0 ועד הסוף."),
    "C#": (["// {topic}", "static int Max(int[] items)", "{", "    int best = items[0];",
            "    for (int i = 1; i <= items.Length; i++)", "    {", "        if (items[i] > best) best = items[i];",
            "    }", "    return best;", "}"],
           4, "    for (int i = 1; i < items.Length; i++)",
           "האינדקס האחרון במערך הוא Length - 1. עם ‎<=‎ הלולאה מגיעה ל-items[Length] ונזרקת חריגה. "
           "מספיק להחליף ל-‎<‎."),
    "Java": (["// {topic}", "static int countPositive(int[] values) {", "    int count = 0;",
              "    for (int v : values) {", "        if (v >= 0) {", "            count++;", "        }", "    }",
              "    return count;", "}"],
             4, "        if (v > 0) {",
             "אפס הוא לא מספר חיובי, אבל התנאי ‎>=‎ סופר גם אותו. התנאי ‎>‎ סופר רק מספרים גדולים מאפס."),
    "JavaScript": (["// {topic}", "function lastItem(list) {", "  if (list.length === 0) {", "    return null;",
                    "  }", "  return list[list.length];", "}", "", "console.log(lastItem([1, 2, 3]));"],
                   5, "  return list[list.length - 1];",
                   "האינדקסים מתחילים מ-0, אז האיבר האחרון נמצא ב-length - 1. list[list.length] מחזיר undefined."),
}
_SNIPPETS["TypeScript"] = _SNIPPETS["JavaScript"]


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[\w#+]+", (text or "").casefold()) if len(w) > 2}


def fake_explain(spec: dict) -> dict:
    ctx = spec.get("context") or {}
    concept = ctx.get("concept") or "המושג"
    text = next((m["text"] for m in reversed(spec.get("messages", [])) if m.get("role") == "user"), "")
    said = _words(text)
    known = _words(concept + " " + " ".join(spec.get("material") or []))
    overlap = sum(1 for w in said if any(w.startswith(k) or k.startswith(w) for k in known))
    if len(said) >= 6 and overlap >= 1:
        return {"reply": f"הסבר יפה וברור של {concept}.", "level": "solid",
                "right": "תפסת את הרעיון המרכזי ותיארת אותו במילים שלך.", "missing": "",
                "tip": "נסי להוסיף דוגמה קטנה אחת, וזה יהיה מושלם.", "intent": "none"}
    if len(said) >= 3:
        return {"reply": f"את בכיוון הנכון עם {concept}.", "level": "almost",
                "right": "יש כאן חלק מהרעיון.", "missing": f"חסר להגיד מה {concept} עושה ולמה הוא חשוב.",
                "tip": "כתבי משפט אחד: מה זה, ולמה צריך את זה.", "intent": "none"}
    return {"reply": f"כדאי לחזור רגע על {concept} ולנסות שוב.", "level": "revisit",
            "right": "טוב שניסית לנסח במילים שלך.", "missing": "ההסבר קצר מכדי לראות את הרעיון המרכזי.",
            "tip": "התחילי מ\"זה כלי ש…\" או \"זה רעיון ש…\", והוסיפי דוגמה.", "intent": "none"}


def fake_find_bug(spec: dict) -> dict:
    ctx = spec.get("context") or {}
    lang = ctx.get("code_language") if ctx.get("code_language") in _SNIPPETS else "Python"
    lines, bug, fixed, why = _SNIPPETS[lang]
    topic = re.sub(r"[\r\n]", " ", str(ctx.get("topic") or "practice"))[:60]
    return {"reply": why, "code": [line.format(topic=topic) if "{topic}" in line else line for line in lines],
            "bug_line": bug, "fixed_line": fixed, "code_language": lang, "intent": "none"}


def fake_think(spec: dict) -> dict:
    return fake_find_bug(spec) if spec.get("mode") == "find_bug" else fake_explain(spec)
