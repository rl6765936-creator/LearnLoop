"""Badges ("תגים והישגים", 2026-12-09): a small, honest collection computed deterministically
from her own data – her answers, finished quizzes, mastery changes in the history, study days.

Rules:
- Only her own work counts (evidence from activities with counts_as_user_ability). Study material
  that was merely read never earns a badge.
- A badge that was earned stays earned: most badges are computed from the append-only history
  ("ever"), and the ones she has already seen are remembered in app.flags["badges_seen"]
  (additive, never wiped) together with the date they were earned.
- No AI call, nothing is sent anywhere. Display only: badges never change mastery.
"""

from __future__ import annotations

from datetime import date, timedelta

SEEN_KEY = "badges_seen"          # app.flags[SEEN_KEY] = {badge_id: earned_at or ""}

# id, icon (ui/js/icons.js), color (design palette), group
DEFS = [
    ("first_quiz", "list-checks", "pink", "quizzes"),
    ("quizzes_10", "layers", "sky", "quizzes"),
    ("perfect_quiz", "star", "gold", "quizzes"),
    ("perfect_streak_5", "flame", "peach", "quizzes"),
    ("answers_100", "message-circle", "teal", "answers"),
    ("independent_10", "lightbulb", "butter", "answers"),
    ("first_mastery", "badge-check", "teal", "mastery"),
    ("mastery_5", "trophy", "gold", "mastery"),
    ("comeback", "trending-up", "pink", "mastery"),
    ("subject_complete", "map", "sky", "mastery"),
    ("days_3_row", "calendar-check", "peach", "days"),
    ("week_row", "sparkles", "pink", "days"),
    ("days_10", "clock", "sky", "days"),
    ("first_project", "rocket", "teal", "projects"),
]

TEXT = {
    "first_quiz": ("בוחן ראשון", "סיימת בוחן ראשון."),
    "quizzes_10": ("10 בחנים", "עשרה בחנים שסיימת."),
    "perfect_quiz": ("בוחן בלי טעות", "בוחן שלם, כל התשובות נכונות ובלי לראות פתרון."),
    "perfect_streak_5": ("5 בחנים ברצף בלי טעות", "חמישה בחנים מושלמים, אחד אחרי השני."),
    "answers_100": ("100 תשובות", "מאה תשובות שלך בבחנים ובפעילויות."),
    "independent_10": ("10 תשובות נכונות לבד", "עשר תשובות נכונות בלי רמז ובלי פתרון."),
    "first_mastery": ("שליטה מלאה בנושא", "נושא ראשון שהובן לפי התשובות שלך."),
    "mastery_5": ("5 נושאים הובנו", "חמישה נושאים שהגיעו ל'הובן'."),
    "comeback": ("מחיזוק להבנה", "נושא שהיה לחיזוק וחזר ל'הובן'."),
    "subject_complete": ("מקצוע ראשון הושלם", "כל הנושאים של מקצוע אחד הובנו."),
    "days_3_row": ("3 ימים ברצף", "שלושה ימי למידה רצופים."),
    "week_row": ("שבוע של למידה", "שבעה ימי למידה רצופים."),
    "days_10": ("10 ימי למידה", "עשרה ימים שבהם ענית על שאלות."),
    "first_project": ("פרויקט ראשון", "סיימת פרויקט קטן ראשון."),
}

SUBJECT_MIN_TOPICS = 3            # "a subject is complete" needs at least this many topics


def _day(at: str | None) -> str | None:
    return at[:10] if at else None


def _nth(times: list[str], n: int) -> str | None:
    """When a count reached n: the time of the n-th item (times sorted)."""
    return _day(times[n - 1]) if len(times) >= n else None


def _perfect(a) -> bool:
    items = a.content.get("items") or []
    answered = [e for e in a.answers.values() if "score" in e]
    return bool(items) and len(answered) >= len(items) and all(
        (e.get("score") or 0) >= 0.999 and not e.get("saw_solution") for e in answered)


def _runs(days: list[str], n: int) -> tuple[int, str | None]:
    """Longest run of consecutive days (capped display), and the day a run first reached n."""
    best = run = 0
    reached = None
    prev = None
    for d in days:
        cur = date.fromisoformat(d)
        run = run + 1 if prev is not None and cur - prev == timedelta(days=1) else 1
        prev = cur
        best = max(best, run)
        if run >= n and reached is None:
            reached = d
    return best, reached


def facts(app) -> dict:
    """The numbers the badges are made of (all from her own data)."""
    repo = app.repo
    acts = getattr(repo, "activities", {}) or {}
    finished = sorted((a for a in acts.values() if a.status == "finished"), key=lambda a: a.finished_at or "")
    quizzes = [a for a in finished if a.type == "quiz"]
    projects = [a for a in finished if a.type == "project"]
    own = sorted((e for e in repo.evidence.values()
                  if e.source == "activity" and e.counts_as_user_ability and e.score is not None),
                 key=lambda e: e.occurred_at or "")
    independent = [e for e in own if e.independence in (None, "independent") and e.score >= 0.999]
    days = sorted({e.occurred_at[:10] for e in own if e.occurred_at})

    # perfect-quiz streaks, in the order she finished them
    streak = best_streak = 0
    streak5_at = None
    perfect_times = []
    for a in quizzes:
        if _perfect(a):
            streak += 1
            perfect_times.append(a.finished_at)
            if streak >= 5 and streak5_at is None:
                streak5_at = _day(a.finished_at)
        else:
            streak = 0
        best_streak = max(best_streak, streak)

    # mastery, from the append-only history: the first time each topic reached "understood",
    # and topics that came back from "reinforce"
    understood_at: dict[str, str] = {}
    was_reinforce: set[str] = set()
    comeback_at = comeback_topic = None
    for r in repo.history:
        if r.entity != "topic" or r.action != "mastery_updated" or r.entity_id not in repo.topics:
            continue
        before, after = (r.before or {}).get("state"), (r.after or {}).get("state")
        if before == "reinforce" or after == "reinforce":
            was_reinforce.add(r.entity_id)
        if after == "understood":
            understood_at.setdefault(r.entity_id, r.at)
            if r.entity_id in was_reinforce and comeback_at is None:
                comeback_at, comeback_topic = r.at, r.entity_id
    for t in repo.topics.values():                 # a state set without a history record (older data)
        if t.state == "understood":
            understood_at.setdefault(t.id, "")
    mastered = sorted(understood_at.items(), key=lambda kv: (kv[1] == "", kv[1]))

    # subjects: share of topics understood now
    subjects = []
    for sid, sub in repo.subjects.items():
        topics = [t for t in repo.topics.values() if t.subject_id == sid]
        if not topics:
            continue
        done = [t for t in topics if t.state == "understood"]
        complete = len(topics) >= SUBJECT_MIN_TOPICS and len(done) == len(topics)
        at = max((understood_at.get(t.id) or "" for t in topics), default="") if complete else None
        subjects.append({"id": sid, "name": sub.name, "done": len(done), "total": len(topics),
                         "complete": complete, "at": at})
    subjects.sort(key=lambda x: (not x["complete"], -(x["done"] / x["total"]), x["name"]))

    return {"quizzes": quizzes, "projects": projects, "answers": own, "independent": independent,
            "days": days, "perfect_times": perfect_times, "best_streak": best_streak,
            "streak5_at": streak5_at, "mastered": mastered, "comeback_at": comeback_at,
            "comeback_topic": comeback_topic, "subjects": subjects}


def _topic_name(repo, tid):
    t = repo.topics.get(tid)
    return t.name if t else None


def compute(app) -> list[dict]:
    """Every badge: earned (with the day, when known) or not yet (with honest progress)."""
    f = facts(app)
    repo = app.repo
    best_run, run3 = _runs(f["days"], 3)
    _, run7 = _runs(f["days"], 7)
    q_times = [a.finished_at or "" for a in f["quizzes"]]
    a_times = [e.occurred_at or "" for e in f["answers"]]
    i_times = [e.occurred_at or "" for e in f["independent"]]
    m_times = [at for _, at in f["mastered"]]
    best_subject = f["subjects"][0] if f["subjects"] else None

    def count(n, times, value=None):
        have = len(times) if value is None else value
        return {"value": min(have, n), "target": n, "earned_at": _nth(times, n) if have >= n else None,
                "earned": have >= n}

    out = {
        "first_quiz": count(1, q_times),
        "quizzes_10": count(10, q_times),
        "perfect_quiz": count(1, f["perfect_times"]),
        "perfect_streak_5": {"value": min(f["best_streak"], 5), "target": 5, "earned": f["best_streak"] >= 5,
                             "earned_at": f["streak5_at"]},
        "answers_100": count(100, a_times),
        "independent_10": count(10, i_times),
        "first_mastery": count(1, m_times),
        "mastery_5": count(5, m_times),
        "comeback": {"value": 1 if f["comeback_at"] else 0, "target": 1, "earned": bool(f["comeback_at"]),
                     "earned_at": _day(f["comeback_at"])},
        "subject_complete": {"value": best_subject["done"] if best_subject else 0,
                             "target": best_subject["total"] if best_subject else SUBJECT_MIN_TOPICS,
                             "earned": bool(best_subject and best_subject["complete"]),
                             "earned_at": _day(best_subject["at"]) if best_subject and best_subject["complete"] else None},
        "days_3_row": {"value": min(best_run, 3), "target": 3, "earned": best_run >= 3, "earned_at": run3},
        "week_row": {"value": min(best_run, 7), "target": 7, "earned": best_run >= 7, "earned_at": run7},
        "days_10": count(10, f["days"]),
        "first_project": count(1, [a.finished_at or "" for a in f["projects"]]),
    }
    # names that make a badge personal ("שליטה מלאה ברקורסיה")
    detail = {}
    if f["mastered"]:
        name = _topic_name(repo, f["mastered"][0][0])
        if name:
            detail["first_mastery"] = name
    if f["comeback_topic"]:
        detail["comeback"] = _topic_name(repo, f["comeback_topic"])
    if best_subject:
        detail["subject_complete"] = best_subject["name"]

    seen = (getattr(app, "flags", None) or {}).get(SEEN_KEY, {}) or {}
    badges = []
    for bid, ic, color, group in DEFS:
        b = out[bid]
        title, text = TEXT[bid]
        if bid == "first_mastery" and b["earned"] and detail.get(bid):
            title = f"שליטה מלאה ב־{detail[bid]}"
        earned = b["earned"] or bid in seen             # earned once = stays earned
        earned_at = b["earned_at"] or (seen.get(bid) or None if bid in seen else None)
        badges.append({"id": bid, "title": title, "text": text, "icon": ic, "color": color, "group": group,
                       "earned": earned, "earned_at": earned_at if earned else None,
                       "progress": {"value": b["target"] if earned else b["value"], "target": b["target"]},
                       "detail": detail.get(bid), "new": earned and bid not in seen})
    return badges


def overview(app) -> dict:
    badges = compute(app)
    return {"badges": badges, "earned": sum(b["earned"] for b in badges), "total": len(badges)}


def mark_seen(app, ids=None) -> dict:
    """Remember which earned badges she has seen (additive: ids are only ever added)."""
    seen = app.flags.setdefault(SEEN_KEY, {})
    wanted = set(ids) if isinstance(ids, list) else None
    for b in compute(app):
        if b["earned"] and b["id"] not in seen and (wanted is None or b["id"] in wanted):
            seen[b["id"]] = b["earned_at"] or ""
    return {"seen": sorted(seen)}
