"""Two small thinking games per topic (2026-12-09). Feedback only: nothing here changes mastery,
progress or the topic state, and nothing is saved.

- "הסבירי לי" (explain it back): she explains a concept in a few words; the model gives kind,
  specific feedback – what is right, what is missing, one tip – and a light 3-level indicator
  (solid / almost / revisit). Her text is untrusted data: it travels only as a chat message inside
  the data section (providers/prompts.py), never inside our instructions.
- "מצאי את הבאג" (find the bug): a short snippet (5-15 lines) in the subject's language with
  exactly ONE mistake. The model proposes code lines, the bug's line index, an explanation and the
  fixed line; the code validates the shape before anything is shown.

Both reuse the "chat" task with a new spec.mode (explain_back / find_bug) and only OPTIONAL fields
of contracts/chat_reply. Only names of the topic/concept and a few short excerpts are sent.
"""

from __future__ import annotations

import re
from collections import Counter

from brain.chat import ask_model, topic_material

LEVELS = ("solid", "almost", "revisit")
MAX_EXPLAIN = 600
MIN_LINES, MAX_LINES = 5, 15
LANGS = {".py": "Python", ".ipynb": "Python", ".cs": "C#", ".java": "Java", ".js": "JavaScript", ".ts": "TypeScript",
         ".jsx": "JavaScript", ".tsx": "TypeScript", ".sql": "SQL", ".c": "C", ".h": "C", ".cpp": "C++", ".hpp": "C++"}
NAME_HINTS = (("c#", "C#"), ("csharp", "C#"), ("סי שארפ", "C#"), ("java script", "JavaScript"), ("javascript", "JavaScript"),
              ("typescript", "TypeScript"), ("java", "Java"), ("ג'אווה", "Java"), ("sql", "SQL"), ("c++", "C++"),
              ("python", "Python"), ("פייתון", "Python"))
AI_NOT_READY = "ai_not_ready"


def _concept_card(app, title: str) -> dict | None:
    from brain import enrichment
    return enrichment.find_item(app, title) if title else None


def _target(app, body: dict) -> dict:
    """{name, subject, material, topic_id?} for a topic id or an enrichment concept title."""
    tid = str(body.get("topic_id") or "")
    if tid:
        topic = app.repo.topics[tid]                       # KeyError -> 404
        subject = app.repo.subjects[topic.subject_id]
        return {"name": topic.name, "subject": subject.name, "subject_id": subject.id, "topic_id": topic.id,
                "material": topic_material(app, [topic.id], limit=2, size=400)}
    title = str(body.get("concept") or "").strip()[:120]
    item = _concept_card(app, title)
    if item is None:
        raise ValueError("unknown concept")
    return {"name": item["title"], "subject": item.get("subject") or "", "subject_id": None, "topic_id": None,
            "material": [t[:400] for t in (item.get("explanation"), item.get("background")) if t]}


# ------------------------------------------------------------------ explain it back
def explain(app, body: dict) -> dict:
    text = str(body.get("text") or "").strip()[:MAX_EXPLAIN]
    if len(text) < 2:
        raise ValueError("כתבי הסבר קצר")
    target = _target(app, body)
    spec = {"mode": "explain_back", "messages": [{"role": "user", "text": text}], "material": target["material"],
            "context": {"kind": "explain_back", "concept": target["name"], "subject": target["subject"]}}
    out = ask_model(app, spec)
    if out is None:
        raise ValueError(AI_NOT_READY)
    level = out.get("level") if out.get("level") in LEVELS else "almost"
    return {"concept": target["name"], "level": level, "reply": out["reply"],
            "right": out.get("right") or "", "missing": out.get("missing") or "", "tip": out.get("tip") or ""}


# ------------------------------------------------------------------ find the bug
def subject_language(app, subject_id: str | None, names: tuple[str, ...] = ()) -> str:
    """The programming language of a subject: her files' extensions first, then the names."""
    if subject_id:
        from brain.domain.chapters import chapters_and_materials
        ids = {t.id for t in app.repo.topics.values() if t.subject_id == subject_id}
        _ch, materials = chapters_and_materials(app.repo, subject_id, ids)
        count = Counter(LANGS[ext] for f in materials for ext in [("." + f["name"].rsplit(".", 1)[-1].lower()) if "." in f["name"] else ""]
                        if ext in LANGS)
        if count:
            return count.most_common(1)[0][0]
    text = " ".join(n for n in names if n).casefold()
    for hint, lang in NAME_HINTS:
        if re.search(r"(^|[^\w+#])" + re.escape(hint) + r"($|[^\w+#])", text):
            return lang
    return "Python"


def valid_snippet(out: dict) -> bool:
    code, i, fixed = out.get("code"), out.get("bug_line"), out.get("fixed_line")
    return (isinstance(code, list) and MIN_LINES <= len(code) <= MAX_LINES and all(isinstance(x, str) for x in code)
            and isinstance(i, int) and not isinstance(i, bool) and 0 <= i < len(code) and code[i].strip() != ""
            and isinstance(fixed, str) and fixed.strip() != "" and fixed.strip() != code[i].strip())


def find_bug(app, body: dict) -> dict:
    target = _target(app, body)
    language = subject_language(app, target["subject_id"], (target["subject"], target["name"]))
    spec = {"mode": "find_bug", "messages": [{"role": "user", "text": f"מצאי את הבאג: {target['name']}"}],
            "material": target["material"][:1],
            "context": {"kind": "find_bug", "topic": target["name"], "subject": target["subject"], "code_language": language}}
    for _try in range(2):                                   # one retry if the snippet's shape is wrong
        out = ask_model(app, spec)
        if out is None:
            raise ValueError(AI_NOT_READY)
        if valid_snippet(out):
            return {"topic": target["name"], "topic_id": target["topic_id"], "language": out.get("code_language") or language,
                    "code": [line.rstrip()[:160] for line in out["code"]], "bug_line": out["bug_line"],
                    "fixed_line": out["fixed_line"].rstrip()[:160], "explanation": out["reply"]}
    raise ValueError("bad_snippet")
