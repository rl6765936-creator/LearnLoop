"""A small project from ALL of a subject's material (2026-12).

Flow: she picks a topic (or asks for 3 short suggestions) -> the brain writes ONE small project:
code + the idea + a note for every line/block (activity contract, code_parts.line_notes) -> she
reads it and asks in the side chat -> a short comprehension quiz (at most MAX_QUESTIONS).

It is a regular activity (type "project", purpose "mini_project"), so the quiz uses the same
answer / finish machinery: ONLY her answers become evidence and feed mastery. The code is written
by AI and is never evidence of her ability (spec §7, §23).
"""

from __future__ import annotations

import difflib

from brain import chat
from brain.i18n import msg

MAX_QUESTIONS = 6          # at most 10 by the decision; 6 keeps it short
MAX_TOPICS = 12            # topics named to the model (names only)
MATERIAL = 6               # excerpts from the subject's material


def allowed(app, subject_id: str) -> tuple[bool, str | None]:
    """app.project_allowed (year-A rule, owned elsewhere) when it exists; otherwise allowed."""
    fn = getattr(app, "project_allowed", None)
    if fn is None:
        return True, None
    ok, reason = fn(subject_id)
    return bool(ok), reason


def _check(app, subject_id: str):
    subject = app.repo.subjects[subject_id]                 # KeyError -> 404
    ok, reason = allowed(app, subject_id)
    if not ok:
        raise ValueError(reason or "אי אפשר לפתוח פרויקט במקצוע הזה כרגע.")
    topics = sorted((t for t in app.repo.topics.values() if t.subject_id == subject_id), key=lambda t: t.name)
    if not topics:
        raise ValueError("עוד אין נושאים במקצוע הזה, אז אין ממה לבנות פרויקט.")
    return subject, topics


def _material(app, topics) -> list[str]:
    return chat.topic_material(app, [t.id for t in topics], limit=MATERIAL, size=400)


def suggest(app, subject_id: str, messages=None) -> dict:
    """Three short ideas for SMALL projects, from the subject's topics and material."""
    subject, topics = _check(app, subject_id)
    msgs = [m for m in (messages or []) if isinstance(m, dict)]
    spec = {"mode": "suggest_projects", "messages": chat.clean_messages(msgs) if msgs else [],
            "context": {"kind": "subject", "subject": subject.name, "topics": [t.name for t in topics][:MAX_TOPICS]},
            "material": _material(app, topics)}
    out = chat.ask_model(app, spec)
    if out is None:
        return {"reply": chat.AI_NOT_READY, "suggestions": []}
    return {"reply": out["reply"], "suggestions": out.get("suggestions", [])[:3]}


def _order(topics, wanted: str):
    """The topic she named first (fuzzy), then the others."""
    names = {t.name.casefold(): t for t in topics}
    w = wanted.casefold()
    hit = next((t for n, t in names.items() if n and (n in w or w in n)), None)
    if hit is None:
        close = difflib.get_close_matches(w, list(names), n=1, cutoff=0.5)
        hit = names[close[0]] if close else None
    return ([hit] if hit else []) + [t for t in topics if t is not hit]


def create(app, subject_id: str, topic: str) -> dict:
    subject, topics = _check(app, subject_id)
    wanted = str(topic or "").strip()[:120]
    if not wanted:
        raise ValueError("כתבי נושא לפרויקט, או בקשי הצעות.")
    ordered = _order(topics, wanted)[:MAX_TOPICS]
    extra = {"subject_project": True, "mini_project": True, "project_topic": wanted,
             "max_items": MAX_QUESTIONS, "context": _material(app, ordered)}
    a = app.activities._create([t.id for t in ordered], "project", "mini_project", extra)
    app.repo.record("activity", a.id, "project_from_subject", None, {"subject_id": subject.id},
                    msg("h.project_created"), "user")
    return app.activities.view(a)


def latest(app, subject_id: str) -> dict | None:
    """The newest subject project that is still open (to come back to it)."""
    app.repo.subjects[subject_id]
    open_ = [a for a in app.repo.activities.values() if a.subject_id == subject_id and a.type == "project"
             and a.purpose == "mini_project" and a.status in ("created", "in_progress")]
    if not open_:
        return None
    return app.activities.view(max(open_, key=lambda a: a.created_at))
