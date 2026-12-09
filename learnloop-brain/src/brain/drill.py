"""Quick practice per subject (2026-12-09): "מרוץ נגד השעון" and "כרטיסיות לפני מבחן".

A subject's concepts are collected deterministically from what the app already has:
- the term/meaning pairs of the subject's card games and match questions (activities),
- the subject's weekly enrichment concepts (title + the first sentence of the explanation),
- a short glossary she asked for with a button (one AI call through the same gateway as
  everything else; only the subject's and topics' NAMES are sent, never her files).

Both drills are for fun: nothing here touches mastery, evidence or progress. The only thing
stored is the glossary and her personal best in the race per subject – kept in the (encrypted)
enrichment state, additively (setdefault), so nothing older is ever wiped.
"""

from __future__ import annotations

import re

GLOSSARY_PER_CALL = 6        # the enrichment contract allows up to 6 items per call
GLOSSARY_KEEP = 60
TERM_MAX, MEANING_MAX = 80, 200
RACE_MIN = 4                 # enough different meanings for 3-4 options


def _state(app) -> dict:
    d = app.enrichment.setdefault("drill", {})
    d.setdefault("glossary", {})          # subject id -> [{term, meaning, at}]
    d.setdefault("best", {})              # subject id -> {"score": n, "at": iso}
    return d


def _first_sentence(text: str) -> str:
    text = " ".join(str(text or "").split())
    m = re.match(r"(.+?[.!?])(\s|$)", text)
    return (m.group(1) if m else text)[:MEANING_MAX]


def _subject_topics(app, sid: str):
    return [t for t in app.repo.topics.values() if t.subject_id == sid]


def concepts(app, sid: str) -> dict:
    subject = app.repo.subjects[sid]                  # KeyError -> 404
    state = _state(app)
    topics = _subject_topics(app, sid)
    names = {t.id: t.name for t in topics}
    out, seen = [], set()

    def add(term, meaning, topic, source):
        term, meaning = " ".join(str(term or "").split())[:TERM_MAX], " ".join(str(meaning or "").split())[:MEANING_MAX]
        key = term.casefold()
        if not term or not meaning or key in seen or meaning.casefold() == key:
            return
        seen.add(key)
        out.append({"term": term, "meaning": meaning, "topic": topic, "source": source})

    for c in state["glossary"].get(sid, []):
        add(c.get("term"), c.get("meaning"), c.get("topic"), "glossary")
    acts = sorted((a for a in app.repo.activities.values() if a.subject_id == sid), key=lambda a: a.created_at or "")
    for a in acts:
        topic = names.get(a.topic_ids[0]) if a.topic_ids else None
        for item in (a.content or {}).get("items", []):
            if item.get("kind") == "match":
                for pair in item.get("pairs") or []:
                    if isinstance(pair, (list, tuple)) and len(pair) == 2:
                        add(pair[0], pair[1], topic, "games")
    for i in app.enrichment.get("subjects", {}).get(sid, {}).get("items", []):
        add(i.get("title"), _first_sentence(i.get("explanation")), None, "enrichment")
    best = state["best"].get(sid) or {}
    meanings = {c["meaning"].casefold() for c in out}
    return {"subject_id": sid, "subject": subject.name, "concepts": out,
            "topics": sorted(t.name for t in topics),
            "race_ready": len(out) >= RACE_MIN and len(meanings) >= 3,
            "best": best.get("score", 0), "ai": hasattr(app.supervisor.deps.model, "enrich")}


def build_glossary(app, sid: str) -> dict:
    """The button "להכין מושגים": a few short term/meaning pairs for the subject's topics."""
    subject = app.repo.subjects[sid]
    model = app.supervisor.deps.model
    if not hasattr(model, "enrich"):
        raise ValueError("ai_not_ready")
    topics = sorted(t.name for t in _subject_topics(app, sid))[:30]
    have = [c["term"] for c in concepts(app, sid)["concepts"]][:60]
    items = model.enrich({"scope": "glossary", "subject": subject.name, "topics": topics, "already_shown": have,
                          "max_items": GLOSSARY_PER_CALL, "language": app.lang})["items"][:GLOSSARY_PER_CALL]
    state = _state(app)
    stamp = app.repo.clock()
    known = {x.casefold() for x in have}
    fresh = []
    for i in items:
        term, meaning = str(i.get("title", "")).strip(), _first_sentence(i.get("explanation"))
        if term and meaning and term.casefold() not in known:
            known.add(term.casefold())
            fresh.append({"term": term[:TERM_MAX], "meaning": meaning, "at": stamp})
    entry = state["glossary"].setdefault(sid, [])
    state["glossary"][sid] = (entry + fresh)[-GLOSSARY_KEEP:]
    return dict(concepts(app, sid), added=len(fresh))


def record_race(app, sid: str, score) -> dict:
    """End of a race: keep her personal best for the subject. Display only – not evidence."""
    app.repo.subjects[sid]
    try:
        score = int(score)
    except (TypeError, ValueError):
        raise ValueError("bad_score")
    if not 0 <= score <= 500:
        raise ValueError("bad_score")
    best = _state(app)["best"]
    old = (best.get(sid) or {}).get("score", 0)
    record = score > old
    if record:
        best[sid] = {"score": score, "at": app.repo.clock()}
    return {"best": max(old, score), "previous": old, "new_record": record}
