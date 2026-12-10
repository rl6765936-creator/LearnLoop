"""Concepts page (2026-12-10): her own list of concepts, each with 3 understanding questions.

- She can add concepts herself (one per line, optionally "מושג – הגדרה"), or ask for a concept
  on a topic she types. Adding her own list costs nothing: no AI call until she opens a concept.
- Opening a concept asks the model ONCE for exactly 3 multiple-choice understanding questions and
  1 written question (enrich task, scope 'concept_quiz', same gateway and budget as everything else).
  Only the concept's name and her short definition are sent, never her files.
- The written answer gets kind feedback (grade_answer). Feedback only: nothing here changes
  mastery, evidence or progress, and her written answers are not stored.

Kept in the (encrypted) enrichment state under "concepts", additively (setdefault).
"""

from __future__ import annotations

import hashlib
import re

KEEP = 200
MAX_ADD = 30                    # concepts per paste / file
TITLE_MAX, DEF_MAX = 120, 400
MC_COUNT = 3
MAX_WRITTEN = 1200
AI_NOT_READY = "ai_not_ready"
_SPLIT = re.compile(r"\s+[–—-]\s+|\s*[:：]\s+")


def _state(app) -> dict:
    c = app.enrichment.setdefault("concepts", {})
    c.setdefault("items", [])           # newest first: {id, title, definition?, topic?, source, at, quiz?, written?}
    return c


def _id(title: str) -> str:
    return "c" + hashlib.sha256(title.casefold().encode("utf-8")).hexdigest()[:10]


def _clean(text, size: int) -> str:
    return " ".join(str(text or "").split())[:size]


def _find(app, cid: str) -> dict:
    for i in _state(app)["items"]:
        if i["id"] == cid:
            return i
    raise KeyError(cid)


def parse_lines(text: str) -> list[tuple[str, str]]:
    """One concept per line. "מושג – הגדרה" / "מושג: הגדרה" keeps her definition. Bullets and
    numbering at the start of a line are dropped."""
    out, seen = [], set()
    for raw in str(text or "").splitlines():
        line = re.sub(r"^\s*(?:[-*•·]|\d+[.)])\s*", "", raw).strip()
        if not line:
            continue
        parts = _SPLIT.split(line, maxsplit=1)
        title = _clean(parts[0], TITLE_MAX)
        definition = _clean(parts[1], DEF_MAX) if len(parts) > 1 else ""
        if title and title.casefold() not in seen:
            seen.add(title.casefold())
            out.append((title, definition))
    return out[:MAX_ADD]


def add_mine(app, text: str) -> dict:
    """Her own concepts. No AI call here – the questions come when she opens a concept."""
    pairs = parse_lines(text)
    if not pairs:
        raise ValueError("empty_concepts")
    state, stamp = _state(app), app.repo.clock()
    have = {i["id"]: i for i in state["items"]}
    added = 0
    fresh = []
    for title, definition in pairs:
        cid = _id(title)
        if cid in have:                             # already there: a new definition replaces the old one
            if definition and definition != have[cid].get("definition"):
                have[cid].update(definition=definition)
                have[cid].pop("quiz", None)
                have[cid].pop("written", None)
            continue
        fresh.append({"id": cid, "title": title, "definition": definition, "source": "mine", "at": stamp})
        added += 1
    state["items"] = (fresh + state["items"])[:KEEP]
    return {"added": added, "ids": [i["id"] for i in fresh]}


def _valid_mc(q) -> bool:
    opts = q.get("options") if isinstance(q, dict) else None
    return (isinstance(opts, list) and 3 <= len(opts) <= 4 and isinstance(q.get("answer_index"), int)
            and 0 <= q["answer_index"] < len(opts) and bool(str(q.get("prompt") or "").strip()))


def _ask(app, spec: dict) -> dict | None:
    model = app.supervisor.deps.model
    if not hasattr(model, "enrich"):
        raise ValueError(AI_NOT_READY)
    spec = dict(spec, scope="concept_quiz", max_items=1, language=app.lang,
                already_shown=[i["title"] for i in _state(app)["items"]][:40])
    for _try in range(2):                           # one retry if the shape is not 3 + 1
        items = model.enrich(spec).get("items") or []
        if not items:
            continue
        item = items[0]
        quiz = [q for q in item.get("quiz") or [] if _valid_mc(q)]
        written = item.get("written") or {}
        if len(quiz) >= MC_COUNT and str(written.get("prompt") or "").strip():
            return {"title": _clean(item.get("title"), TITLE_MAX), "explanation": item.get("explanation") or "",
                    "quiz": quiz[:MC_COUNT],
                    "written": {"prompt": written["prompt"], "reference": written.get("reference") or ""}}
    return None


def ask_topic(app, topic: str) -> dict:
    """"מושג בנושא…": the model picks ONE concept in the topic she typed, with its questions."""
    topic = _clean(topic, TITLE_MAX)
    if not topic:
        raise ValueError("empty_topic")
    out = _ask(app, {"focus": topic, "focus_kind": "topic"})
    if out is None:
        raise ValueError("no_answer")
    title = out["title"] or topic
    state, cid = _state(app), _id(title)
    state["items"] = [i for i in state["items"] if i["id"] != cid]
    item = {"id": cid, "title": title, "definition": "", "topic": topic, "source": "asked", "at": app.repo.clock(),
            "explanation": out["explanation"], "quiz": out["quiz"], "written": out["written"]}
    state["items"] = ([item] + state["items"])[:KEEP]
    return item


def questions(app, cid: str, fresh: bool = False) -> dict:
    """The 3 + 1 questions of a concept: made once, on her first click (or again with fresh=True)."""
    item = _find(app, cid)
    if item.get("quiz") and not fresh:
        return item
    spec = {"focus": item["title"], "focus_kind": "concept"}
    if item.get("definition"):
        spec["definition"] = item["definition"]     # her own text: untrusted data, inside the data section only
    if fresh and item.get("quiz"):
        spec["previous_prompts"] = [q["prompt"] for q in item["quiz"]] + [item["written"]["prompt"]]
    out = _ask(app, spec)
    if out is None:
        raise ValueError("no_answer")
    item.update(quiz=out["quiz"], written=out["written"], explanation=item.get("explanation") or out["explanation"])
    return item


def check_written(app, cid: str, answer: str) -> dict:
    """Kind feedback on her written answer. Not saved, no mastery."""
    item = _find(app, cid)
    answer = str(answer or "").strip()[:MAX_WRITTEN]
    if len(answer) < 2:
        raise ValueError("כתבי תשובה קצרה")
    written = item.get("written")
    if not written:
        raise ValueError("no_questions")
    model = app.supervisor.deps.model
    if not hasattr(model, "grade_answer"):
        raise ValueError(AI_NOT_READY)
    reference = written.get("reference") or item.get("definition") or item.get("explanation") or item["title"]
    out = model.grade_answer({"id": cid, "kind": "open", "prompt": written["prompt"], "reference_answer": reference,
                              "topic": item["title"]}, answer, app.lang)
    score = float(out.get("score") or 0)
    level = "solid" if score >= 0.75 else "almost" if score >= 0.4 else "revisit"
    return {"level": level, "feedback": out.get("feedback") or "", "reference": written.get("reference") or ""}


def remove(app, cid: str) -> dict:
    state = _state(app)
    _find(app, cid)
    state["items"] = [i for i in state["items"] if i["id"] != cid]
    return {"removed": True}


def overview(app) -> dict:
    return {"items": _state(app)["items"], "ai": hasattr(app.supervisor.deps.model, "enrich")}
