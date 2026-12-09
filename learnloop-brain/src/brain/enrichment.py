"""Enrichment page (decision 2026-11-27, APPROVED by the user).

- Once a week: a few new concepts for the subjects she is studying NOW (active), at most
  WEEKLY_SUBJECTS subjects per week, so the monthly budget is barely touched.
- On request (a button): general enrichment – skills, good prompts, tools – not tied to a subject.

Only names of the subject and its topics are sent (no file text). Every call goes through the
same gateway as everything else: budget checked before sending, store=false, no training.
Nothing here asks the user to do anything (learning without additional burden, spec §1).
"""

from __future__ import annotations

from datetime import datetime, timedelta

WEEK = timedelta(days=7)
WEEKLY_SUBJECTS = 4          # [ASSUMPTION] cost guard – about 4 short calls a week
ITEMS_PER_CALL = 3
KEEP = 40                    # items kept per subject / for general


def _parse(at: str | None):
    try:
        return datetime.fromisoformat(at) if at else None
    except ValueError:
        return None


def _state(app) -> dict:
    e = app.enrichment
    e.setdefault("subjects", {})
    e.setdefault("general", [])
    e.setdefault("liked", [])             # titles she marked with a heart (newest first)
    e.setdefault("learned", {})           # title -> when she marked "הועשרתי" (moves it to the history)
    return e


def _ask(app, spec: dict) -> list[dict]:
    model = app.supervisor.deps.model
    if not hasattr(model, "enrich"):
        raise ValueError("ai_not_ready")
    spec = dict(spec, max_items=ITEMS_PER_CALL, language=app.lang, liked=_state(app)["liked"][:15])
    items = model.enrich(spec)["items"]
    for i in items:                       # a question whose answer index is out of range is dropped
        q = i.get("question")
        if q and not 0 <= q.get("answer_index", -1) < len(q.get("options", [])):
            i.pop("question")
    return items


def _active_subjects(app) -> list[str]:
    """Subjects studied now first (study status 'active'), then the ones with the most topics."""
    repo = app.repo
    active = {c.subject_id for c in repo.study_contexts.values() if c.study_status == "active"}
    count = {sid: sum(1 for t in repo.topics.values() if t.subject_id == sid) for sid in repo.subjects}
    ranked = sorted((sid for sid in repo.subjects if count[sid]),
                    key=lambda sid: (sid not in active, -count[sid]))
    return ranked[:WEEKLY_SUBJECTS]


def weekly_due(app) -> bool:
    last = _parse(_state(app).get("weekly_at"))
    now = _parse(app.repo.clock())
    return last is None or now is None or now - last >= WEEK


def run_weekly(app) -> dict:
    """Called after a processing cycle. Does nothing if this week's enrichment exists."""
    state = _state(app)
    if not weekly_due(app):
        return {"ran": False}
    made = 0
    for sid in _active_subjects(app):
        subject = app.repo.subjects[sid]
        entry = state["subjects"].setdefault(sid, {"items": []})
        topics = sorted(t.name for t in app.repo.topics.values() if t.subject_id == sid)[:30]
        items = _ask(app, {"scope": "subject", "subject": subject.name, "topics": topics,
                           "already_shown": [i["title"] for i in entry["items"]]})
        stamp = app.repo.clock()
        entry["items"] = ([dict(i, at=stamp) for i in items] + entry["items"])[:KEEP]
        made += len(items)
    state["weekly_at"] = app.repo.clock()
    return {"ran": True, "items": made}


def run_general(app, focus: str | None = None) -> list[dict]:
    """The button: a few general enrichment items now – or about a subject she typed (focus)."""
    state = _state(app)
    focus = (focus or "").strip()[:120] or None
    spec = {"scope": "focus" if focus else "general", "already_shown": [i["title"] for i in state["general"]]}
    if focus:
        spec["focus"] = focus
    items = _ask(app, spec)
    stamp = app.repo.clock()
    fresh = [dict(i, at=stamp, **({"focus": focus} if focus else {})) for i in items]
    state["general"] = (fresh + state["general"])[:KEEP]
    return fresh


def toggle_like(app, title: str) -> dict:
    """The heart: more items like this one next time. Only the title is kept."""
    title = str(title or "").strip()[:120]
    if not title:
        raise ValueError("empty_title")
    liked = _state(app)["liked"]
    if title in liked:
        liked.remove(title)
        return {"liked": False}
    liked.insert(0, title)
    del liked[30:]
    return {"liked": True}


def toggle_learned(app, title: str) -> dict:
    """"הועשרתי": the concept leaves the page and goes to the history (a second press brings it back)."""
    title = str(title or "").strip()[:120]
    if not title:
        raise ValueError("empty_title")
    learned = _state(app)["learned"]
    if title in learned:
        learned.pop(title)
        return {"learned": False}
    learned[title] = app.repo.clock()
    return {"learned": True}


def overview(app) -> dict:
    state, repo = _state(app), app.repo
    learned = state["learned"]
    history: list[dict] = []
    subjects = []
    for sid, entry in state["subjects"].items():
        if sid in repo.subjects and entry["items"]:
            name = repo.subjects[sid].name
            history += [dict(i, subject=name, learned_at=learned[i["title"]]) for i in entry["items"] if i["title"] in learned]
            fresh = [i for i in entry["items"] if i["title"] not in learned]
            if fresh:
                subjects.append({"id": sid, "name": name, "year": repo.year_of(sid), "items": fresh})
    history += [dict(i, learned_at=learned[i["title"]]) for i in state["general"] if i["title"] in learned]
    history.sort(key=lambda i: i["learned_at"], reverse=True)
    return {"weekly_at": state.get("weekly_at"), "general": [i for i in state["general"] if i["title"] not in learned],
            "subjects": subjects, "liked": state["liked"], "history": history}
