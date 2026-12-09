"""Two small, calm views (2026-12-09):

concept_of_day(app) – "מושג היום" on the home page. ONE concept per day, chosen deterministically
  by the date from the enrichment items she already has (never one she marked "הועשרתי"). Only if
  there are none, the model is asked ONCE per day (enrich task, scope 'general', one item) and the
  item is stored additively with the general enrichment items. No AI -> no card, never an error.

weekly_summary(app) – "סיכום שבועי": what she practised in the last 7 days, what got stronger and
  what is worth doing next week. Deterministic, no AI call, built ONLY from her own answers
  (evidence that counts as her ability) and the mastery history the approved formula wrote.
"""

from __future__ import annotations

import hashlib
import re
from datetime import datetime, timedelta

from brain import enrichment as en

WINDOW = timedelta(days=7)
STATE_RANK = {"new": 0, "learning": 1, "reinforce": 1, "understood": 2}
SCORE_STEP = 0.1          # a graded result that rose at least this much counts as "got stronger"
TOP = 4                   # rows per section (the card stays short)


# ------------------------------------------------------------------ concept of the day
def _today(app) -> str:
    now = en._parse(app.repo.clock())
    return (now or datetime.now()).date().isoformat()


def _teaser(text: str, limit: int = 96) -> str:
    text = " ".join(str(text or "").split())
    first = re.split(r"(?<=[.!?])\s", text, maxsplit=1)[0]
    if len(first) <= limit:
        return first
    cut = first[:limit].rsplit(" ", 1)[0]
    return cut.rstrip(",;:–-") + "…"


def _candidates(app) -> list[tuple[dict, str | None]]:
    state, repo = en._state(app), app.repo
    learned = state["learned"]
    out: list[tuple[dict, str | None]] = []
    seen: set[str] = set()
    for sid, entry in state["subjects"].items():
        name = repo.subjects[sid].name if sid in repo.subjects else None
        for i in entry.get("items", []):
            if i.get("title") and i["title"] not in learned and i["title"] not in seen:
                seen.add(i["title"])
                out.append((i, name))
    for i in state["general"]:
        if i.get("title") and i["title"] not in learned and i["title"] not in seen:
            seen.add(i["title"])
            out.append((i, None))
    out.sort(key=lambda x: x[0]["title"])          # deterministic, whatever order they were stored in
    return out


def _pick(cands: list, day: str, avoid: str | None):
    if len(cands) > 1 and avoid:
        cands = [c for c in cands if c[0]["title"] != avoid] or cands
    n = int(hashlib.sha256(day.encode()).hexdigest(), 16)
    return cands[n % len(cands)]


def _card(item: dict, subject: str | None, day: str) -> dict:
    out = {"date": day, "title": item["title"], "teaser": _teaser(item.get("explanation", "")),
           "explanation": item.get("explanation", ""), "example": item.get("example") or None,
           "subject": subject}
    if item.get("concept"):
        out["concept"] = item["concept"]
    return out


def concept_of_day(app) -> dict:
    """{"item": {...} | None, "date": "YYYY-MM-DD", "asked": bool (a model call was made now)}"""
    state = en._state(app)
    day = _today(app)
    mem = state.setdefault("today", {})
    cands = _candidates(app)
    if mem.get("date") == day:                     # already chosen today: the same one all day
        for item, subject in cands:
            if item["title"] == mem.get("title"):
                return {"date": day, "item": _card(item, subject, day), "asked": False}
    if cands:
        avoid = mem.get("title") if mem.get("date") != day else None
        item, subject = _pick(cands, day, avoid)
        state["today"] = {"date": day, "title": item["title"], "previous": mem.get("title")}
        return {"date": day, "item": _card(item, subject, day), "asked": False}
    if mem.get("asked") == day:                    # at most one model call a day
        return {"date": day, "item": None, "asked": False}
    mem["asked"] = day
    try:
        items = en._ask(app, {"scope": "general", "already_shown": [i["title"] for i in state["general"]]},
                        max_items=1)
    except Exception:                              # AI not connected / budget / provider: no card today
        return {"date": day, "item": None, "asked": False}
    if not items:
        return {"date": day, "item": None, "asked": True}
    item = dict(items[0], at=app.repo.clock(), today=day)
    state["general"] = ([item] + [i for i in state["general"] if i["title"] != item["title"]])[:en.KEEP]
    mem.update(date=day, title=item["title"])
    return {"date": day, "item": _card(item, None, day), "asked": True}


# ------------------------------------------------------------------ weekly summary
def _her_answers(repo):
    return [e for e in repo.evidence.values()
            if e.counts_as_user_ability and e.authorship != "ai" and e.type != "exposure" and e.score is not None]


def _in(at: str, start: datetime, end: datetime) -> bool:
    t = en._parse(at)
    if t is None:
        return False
    if t.tzinfo is None and start.tzinfo is not None:
        t = t.replace(tzinfo=start.tzinfo)
    try:
        return start < t <= end
    except TypeError:
        return False


def _plural(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def weekly_summary(app) -> dict:
    repo = app.repo
    end = en._parse(repo.clock()) or datetime.now().astimezone()
    start = end - WINDOW
    prev_start = start - WINDOW

    answers = _her_answers(repo)
    week = [e for e in answers if _in(e.occurred_at, start, end)]
    prev = [e for e in answers if _in(e.occurred_at, prev_start, start)]

    def topic_row(tid: str, scores: list[float]) -> dict | None:
        topic = repo.topics.get(tid)
        if topic is None:
            return None
        subj = repo.subjects.get(topic.subject_id)
        return {"topic_id": tid, "topic": topic.name, "subject_id": topic.subject_id,
                "subject": subj.name if subj else None, "answers": len(scores),
                "average": round(sum(scores) / len(scores), 2), "state": topic.state}

    per_topic: dict[str, list[float]] = {}
    for e in week:
        per_topic.setdefault(e.topic_id, []).append(e.score)
    learned = [r for tid, s in per_topic.items() if (r := topic_row(tid, s))]
    learned.sort(key=lambda r: (-r["answers"], -r["average"], r["topic"]))

    # got stronger: the approved formula moved the state up, or her graded result rose – only changes
    # caused by HER answers (material she read never counts as "stronger")
    mine = {e.id for e in answers}
    first_before: dict[str, dict] = {}
    last_after: dict[str, dict] = {}
    for r in repo.history:
        if r.entity == "topic" and r.action == "mastery_updated" and _in(r.at, start, end) \
                and mine.intersection(r.evidence_ids or ()):
            first_before.setdefault(r.entity_id, r.before or {})
            last_after[r.entity_id] = r.after or {}
    stronger = []
    for tid, after in last_after.items():
        before = first_before[tid]
        topic = repo.topics.get(tid)
        if topic is None:
            continue
        b_state, a_state = before.get("state", "new"), after.get("state", "new")
        b_score, a_score = before.get("score"), after.get("score")
        up_state = STATE_RANK.get(a_state, 0) > STATE_RANK.get(b_state, 0) or (b_state == "reinforce" and a_state == "understood")
        up_score = a_score is not None and (b_score is None and a_score >= 0.6 or
                                            b_score is not None and a_score - b_score >= SCORE_STEP)
        if not (up_state or up_score) or (a_state == "reinforce" and not up_score):
            continue
        subj = repo.subjects.get(topic.subject_id)
        stronger.append({"topic_id": tid, "topic": topic.name, "subject": subj.name if subj else None,
                         "subject_id": topic.subject_id, "before": b_state, "after": a_state,
                         "score_before": b_score, "score_after": a_score,
                         "why": "עבר למצב \"הובן\" לפי התשובות שלך" if a_state == "understood" and b_state != "understood"
                         else "התוצאות בתשובות שלך עלו"})
    stronger.sort(key=lambda r: (r["after"] != "understood", r["topic"]))

    # recommended for next week: reinforce first (touched this week first), then learning with the lowest result
    recs: list[dict] = []
    touched = set(per_topic)
    def add(topic, why):
        if len(recs) < 3 and all(r["topic_id"] != topic.id for r in recs) and topic.subject_id in repo.subjects:
            recs.append({"topic_id": topic.id, "topic": topic.name, "subject_id": topic.subject_id,
                         "subject": repo.subjects[topic.subject_id].name, "why": why})
    topics = sorted(repo.topics.values(), key=lambda t: t.name)
    for t in sorted((t for t in topics if t.state == "reinforce"), key=lambda t: (t.id not in touched, t.score or 0)):
        add(t, "כדאי לחזק: התשובות האחרונות הראו שעוד לא יושב")
    for t in sorted((t for t in topics if t.state == "learning" and t.score is not None), key=lambda t: t.score):
        add(t, "בלמידה: עוד כמה תשובות יבהירו איפה זה עומד")
    if not recs:
        nxt = app.next_step(None) if hasattr(app, "next_step") else None
        if nxt and nxt.get("topic_id") in repo.topics:
            add(repo.topics[nxt["topic_id"]], nxt.get("reason") or "הצעד הבא שהמערכת מציעה")

    days = sorted({e.occurred_at[:10] for e in week if e.occurred_at})
    finished = [a for a in getattr(repo, "activities", {}).values()
                if a.status == "finished" and _in(a.finished_at or "", start, end)]
    avg = round(sum(e.score for e in week) / len(week), 2) if week else None

    if not week:
        headline = "השבוע עוד לא היו תשובות. זה בסדר גמור – כשתעני על משהו, הסיכום יתמלא כאן."
    else:
        q = "שאלה אחת" if len(week) == 1 else f"{len(week)} שאלות"
        tp = "בנושא אחד" if len(learned) == 1 else f"ב-{len(learned)} נושאים"
        dy = "ביום אחד" if len(days) == 1 else f"ב-{len(days)} ימים שונים"
        headline = f"השבוע ענית על {q} {tp}, {dy}."
        if stronger:
            headline += f" {_plural(len(stronger), 'נושא התחזק', 'נושאים התחזקו')} לפי התשובות שלך."

    return {"from": start.date().isoformat(), "to": end.date().isoformat(), "headline": headline,
            "numbers": {"answers": len(week), "topics": len(learned), "days": len(days),
                        "activities": len(finished), "average": avg, "previous_answers": len(prev)},
            "learned": learned[:TOP], "stronger": stronger[:TOP], "recommended": recs,
            "based_on": "התשובות שלך בלבד, מ-7 הימים האחרונים"}
