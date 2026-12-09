"""Year-A subjects ("already learned") and the "fully imported" check (decision 2026-12).

1. Fully imported. After each transfer the local Collector sends a MANIFEST of its approved folder:
   rel_path + sha256 of every file it would send (outbox entries that pass its transfer gate) –
   names and fingerprints only, never content. Files it deliberately skips (unsupported, too big,
   unreadable, held for review, excluded) never reach its outbox, so they never block completeness.
   A subject (= the folder "<year>/<subject>") is complete when every manifest file of that folder
   was received AND processed here: the same version is stored as content, and no part of it still
   waits in the inbox (a failed file goes back to the inbox; a file waiting for her approval is not
   stored yet). A new or changed file makes it incomplete again until it is processed.

2. Year A. A subject whose year folder is year A ("שנה א'", "Year 1", ...) gets ONE comprehensive quiz over all its topics, then focused quizzes on the topics
   where she was weak. She can always ask for another one, even after 100%. The comprehensive quiz
   is locked until the subject is fully imported. Per-topic quizzes are not suggested for it.
   Answers feed mastery exactly like every other quiz (ActivityService.finish).
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta

from brain import contracts, i18n
from brain.activities import Activity, ActivityError
from brain.domain import study
from brain.domain.folders import folder_of_path
from brain.domain.models import normalize_name
from brain.domain.repository import content_id
from brain.i18n import msg, t

i18n.M.update({
    "rec.comprehensive_full": ("מקצוע משנה א': בוחן מקיף אחד על כל הנושאים, כדי לראות מה נשאר איתך.",
                               "A year-A subject: one comprehensive quiz over all topics, to see what stayed with you."),
    "rec.comprehensive_weak": ("בוחן ממוקד רק על הנושאים שהיו חלשים בבוחן המקיף.",
                               "A focused quiz only on the topics that were weak in the comprehensive quiz."),
    "h.comprehensive_created": ("נוצר בוחן מקיף על כל המקצוע", "comprehensive quiz over the whole subject created"),
    "h.comprehensive_weak_created": ("נוצר בוחן ממוקד על הנושאים החלשים", "focused quiz on the weak topics created"),
    "ya.locked": ("הבוחן המקיף ייפתח אחרי שכל החומר של המקצוע ייובא.",
                  "The comprehensive quiz opens once all of the subject's material is imported."),
    "ya.no_topics": ("עדיין אין נושאים במקצוע הזה.", "This subject has no topics yet."),
    "ya.no_weak": ("אין כרגע נושאים חלשים – אפשר לעשות בוחן מקיף נוסף.",
                   "No weak topics right now – you can take another comprehensive quiz."),
    "ya.project_locked": ("הפרויקט ייפתח אחרי שכל החומר של המקצוע ייובא.",
                          "The project opens once all of the subject's material is imported."),
})

FULL, WEAK = "comprehensive", "comprehensive_weak"          # Activity.purpose values
MAX_ITEMS = 20                    # [ASSUMPTION] "up to about 20 questions"
PER_CALL_TOPICS = 10              # contracts/activity.schema.json: at most 10 items per generated activity
MAX_PER_TOPIC = 3
WEAK_SCORE = 0.70                 # [ASSUMPTION] below 'understood' (MasterySettings.understood_score) = weak
LOW_LEARNING_SCORE = 0.50         # [ASSUMPTION] 'learning' with an estimate below this = weak
MAX_MANIFEST_FILES = 100_000

_YEAR = re.compile(r"^(?:שנה|year)\s*(\S+)$")
_YEAR_A = {"א", "1", "a", "i", "one", "ראשונה"}


def year_label(year: str | None) -> str | None:
    """'שנה א'' / 'שנה א׳' / 'Year 1' -> 'א' / '1' (None = not a year folder)."""
    if not year:
        return None
    clean = normalize_name(re.sub(r"[\"'׳״`.]", "", year))
    m = _YEAR.match(clean)
    return m.group(1) if m else None


# ============================================================== manifest + import status
def receive_manifest(app, body) -> dict:
    """POST /api/ingest/manifest (Collector token only). Replaces the source's previous manifest."""
    if not isinstance(body, dict):
        return {"accepted": False, "reason": "invalid manifest"}
    src, files = body.get("source_id"), body.get("files")
    if not isinstance(src, str) or not src or len(src) > 100 or not isinstance(files, list) \
            or len(files) > MAX_MANIFEST_FILES:
        return {"accepted": False, "reason": "invalid manifest"}
    if not app.repo.may_receive_from(src):
        return {"accepted": False, "reason": "source is not approved for transfer"}
    clean = {}
    for f in files:
        if not isinstance(f, dict):
            return {"accepted": False, "reason": "invalid manifest"}
        rel, sha = f.get("rel_path"), f.get("sha256")
        if not isinstance(rel, str) or not isinstance(sha, str) or not rel or not sha \
                or len(rel) > 1024 or len(sha) > 128:
            return {"accepted": False, "reason": "invalid manifest"}
        clean[rel] = sha
    app.import_manifests[src] = {"at": app.repo.clock(), "files": clean}
    return {"accepted": True, "files": len(clean)}


def _folder_key(rel: str) -> str | None:
    f = folder_of_path(rel)
    return normalize_name(f["key"]) if f else None


class _Index:
    """Built once per request: content per folder, inbox parts, last import time per file."""

    def __init__(self, app):
        self.app = app
        repo = app.repo
        self.content_by_folder: dict[str, list] = {}
        for (src, rel), item in repo.content.items():
            key = _folder_key(rel)
            if key:
                self.content_by_folder.setdefault(key, []).append(item)
        self.inbox = {(e["source"]["source_id"], e["file"]["rel_path"]) for e in app.ingestion.inbox}
        self.last_at: dict[str, str] = {}
        for r in repo.history:
            if r.entity == "content" and r.action in ("created", "updated"):
                self.last_at[r.entity_id] = r.at
        self.manifest_folders: dict[str, dict[str, dict]] = {}     # source -> folder key -> {rel: sha}
        for src, m in app.import_manifests.items():
            per = self.manifest_folders.setdefault(src, {})
            for rel, sha in m.get("files", {}).items():
                key = _folder_key(rel)
                if key:
                    per.setdefault(key, {})[rel] = sha

    def status(self, subject_id: str) -> dict:
        app, repo = self.app, self.app.repo
        folder = repo.subject_folders.get(subject_id)
        if not folder:
            return {"complete": False, "imported": 0, "total": None, "last_import_at": None}
        key = normalize_name(folder)
        items = self.content_by_folder.get(key, [])
        last = max((self.last_at.get(content_id(i.source_id, i.rel_path), "") for i in items), default="") or None
        # the most recent manifest of a source that this folder's files came from (or that lists the folder)
        sources = {i.source_id for i in items} | {s for s, per in self.manifest_folders.items() if key in per}
        manifests = [(app.import_manifests[s]["at"], s) for s in sources if s in app.import_manifests]
        if not manifests:
            active = sum(1 for i in items if i.status == "active")
            return {"complete": False, "imported": active, "total": None, "last_import_at": last}
        _at, src = max(manifests)
        wanted = self.manifest_folders.get(src, {}).get(key, {})
        imported = 0
        for rel, sha in wanted.items():
            item = repo.content.get((src, rel))
            if item is not None and item.sha256 == sha and item.status == "active" and (src, rel) not in self.inbox:
                imported += 1
        total = len(wanted)
        return {"complete": total > 0 and imported == total, "imported": imported, "total": total,
                "last_import_at": last}


def import_status(app, subject_id: str) -> dict:
    app.repo.subjects[subject_id]                      # KeyError -> 404
    return _Index(app).status(subject_id)


def imported_subjects(app) -> list[dict]:
    """'What changed' page: subjects that came from the Collector (her folders), with their status."""
    idx = _Index(app)
    out = []
    for sid, s in app.repo.subjects.items():
        if sid not in app.repo.subject_folders:
            continue
        st = idx.status(sid)
        if st["imported"] == 0 and st["total"] is None:
            continue
        out.append({"id": sid, "name": s.name, "year": app.repo.year_of(sid), "year_a": is_year_a(app, sid),
                    **st})
    return sorted(out, key=lambda x: (x["year"] or "~", x["name"].casefold()))


# ============================================================== year A
def is_year_a(app, subject_id: str) -> bool:
    """Her own folder structure decides (decision 2026-11-27): the year folder is year A.
    Completed material WITHOUT a year-A folder keeps the completed-material track (spec §21)."""
    return year_label(app.repo.year_of(subject_id)) in _YEAR_A


def _finished(app, subject_id: str, purposes=(FULL, WEAK)) -> list[Activity]:
    return sorted((a for a in app.repo.activities.values() if a.subject_id == subject_id
                   and a.purpose in purposes and a.status == "finished"), key=lambda a: a.finished_at or "")


def _topic_scores(a: Activity, app) -> dict[str, list[float]]:
    names = {app.repo.topics[i].name.casefold(): i for i in a.topic_ids if i in app.repo.topics}
    out: dict[str, list[float]] = {}
    for item in a.content["items"]:
        e = a.answers.get(item["id"], {})
        if "score" in e:
            tid = names.get(item["topic"].casefold(), a.topic_ids[0])
            out.setdefault(tid, []).append(e["score"])
    return out


def weak_topic_ids(app, subject_id: str) -> list[str]:
    """Low score in her latest comprehensive answers on the topic; for a topic not asked yet,
    mastery says reinforce / still learning with a low score."""
    latest: dict[str, float] = {}
    for a in _finished(app, subject_id):                    # oldest first: later quizzes overwrite
        for tid, scores in _topic_scores(a, app).items():
            latest[tid] = sum(scores) / len(scores)
    out = []
    for tp in sorted((x for x in app.repo.topics.values() if x.subject_id == subject_id), key=lambda x: x.name):
        if tp.id in latest:                   # her latest comprehensive answers on it decide
            weak = latest[tp.id] < WEAK_SCORE
        else:                                 # not asked yet (e.g. more than 20 topics): mastery decides
            weak = tp.state == "reinforce" or (tp.state == "learning" and tp.score is not None
                                               and tp.score < LOW_LEARNING_SCORE)
        if weak:
            out.append(tp.id)
    return out


def quiz_status(app, subject_id: str, imp: dict | None = None) -> dict:
    imp = imp or import_status(app, subject_id)
    has_topics = any(x.subject_id == subject_id for x in app.repo.topics.values())
    locked = None if imp["complete"] else t("ya.locked", app.lang)
    if locked is None and not has_topics:
        locked = t("ya.no_topics", app.lang)
    full = _finished(app, subject_id, (FULL,))
    last_score = None
    if full:
        scores = [s for v in _topic_scores(full[-1], app).values() for s in v]
        last_score = round(sum(scores) / len(scores), 2) if scores else None
    weak = weak_topic_ids(app, subject_id) if _finished(app, subject_id) else []
    return {"available": locked is None, "locked_reason": locked, "last_score": last_score,
            "weak_topic_ids": weak, "can_request_weak": bool(weak)}


def recommend(app, subject_id: str) -> dict | None:
    """Next step for a year-A subject (instead of per-topic quizzes). None = nothing due / locked."""
    st = quiz_status(app, subject_id)
    done = _finished(app, subject_id)
    if st["can_request_weak"]:
        kind = "weak"
    elif not st["available"]:
        return None
    elif not done or app.activities._now() - datetime.fromisoformat(done[-1].finished_at) \
            >= timedelta(days=app.settings.activities.refresh_days):
        kind = "full"
    else:
        return None
    reason = "rec.comprehensive_" + kind
    return {"action": "start_comprehensive", "subject_id": subject_id, "kind": kind, "activity_type": "quiz",
            "purpose": FULL if kind == "full" else WEAK, "reason_key": reason, "reason": t(reason, app.lang)}


def create(app, subject_id: str, kind: str) -> Activity:
    """kind 'full': questions spread over ALL topics (up to MAX_ITEMS); 'weak': only weak topics."""
    if kind not in ("full", "weak"):
        raise ActivityError("kind must be full or weak")
    app.repo.subjects[subject_id]
    st = quiz_status(app, subject_id)
    if kind == "full":
        if not st["available"]:
            raise ActivityError(st["locked_reason"])
        topics = sorted((x for x in app.repo.topics.values() if x.subject_id == subject_id), key=lambda x: x.name)
    else:
        if not st["weak_topic_ids"]:
            raise ActivityError(t("ya.no_weak", app.lang))
        topics = [app.repo.topics[i] for i in st["weak_topic_ids"]]
    if len(topics) > MAX_ITEMS:          # never assessed / weakest first, the rest in the next quiz
        topics = sorted(topics, key=lambda x: (study.assessment_status(app.repo, x.id) == "assessed",
                                               x.score if x.score is not None else 0.0, x.name))[:MAX_ITEMS]
        topics.sort(key=lambda x: x.name)
    per_topic = max(1, min(MAX_PER_TOPIC, MAX_ITEMS // len(topics)))
    items = _generate(app, subject_id, topics, per_topic)
    if not items:
        raise ActivityError("model proposed no questions")
    purpose = FULL if kind == "full" else WEAK
    title = t("ya.title_full" if kind == "full" else "ya.title_weak", app.lang,
              subject=app.repo.subjects[subject_id].name)
    a = Activity(app.repo.new_id("act"), "quiz", purpose, subject_id, [x.id for x in topics],
                 {"title": title[:200], "items": items}, created_at=app.repo.clock())
    app.repo.activities[a.id] = a
    app.repo.record("activity", a.id, "created", None,
                    {"type": "quiz", "purpose": purpose, "topic_ids": list(a.topic_ids)},
                    msg("h.comprehensive_created" if kind == "full" else "h.comprehensive_weak_created"),
                    "autonomous")
    return a


i18n.M.update({"ya.title_full": ("בוחן מקיף – {subject}", "Comprehensive quiz – {subject}"),
               "ya.title_weak": ("בוחן ממוקד – {subject}", "Focused quiz – {subject}")})


def _generate(app, subject_id: str, topics: list, per_topic: int) -> list[dict]:
    """Several small generations (each within the activity contract) merged into one quiz, then
    spread round-robin over the topics: at most per_topic questions per topic, MAX_ITEMS in all."""
    svc, subject = app.activities, app.repo.subjects[subject_id]
    groups = [topics[i:i + PER_CALL_TOPICS] for i in range(0, len(topics), PER_CALL_TOPICS)]
    by_topic: dict[str, list[dict]] = {x.name.casefold(): [] for x in topics}
    seen_prompts: set[str] = set()
    for round_no in range(per_topic):
        for group in groups:
            spec = {"type": "quiz", "purpose": "comprehensive", "subject": subject.name,
                    "topics": [{"name": x.name, "state": x.state} for x in group],
                    "max_items": len(group), "language": app.lang, "comprehensive": True, "round": round_no + 1,
                    "previous_prompts": sorted(seen_prompts)[:40],
                    "context": [c.text[:500] for x in group for c in svc._topic_chunks(x)][:3]}
            from brain.code_check import ensure_code          # a question about code shows that code
            content = ensure_code(app.activities.model.generate_activity, spec,
                                  lambda c: contracts.validate(contracts.ACTIVITY, c))
            for item in content["items"]:
                if item["kind"] == "multiple_choice" and item["answer_index"] >= len(item["options"]):
                    continue
                bucket = by_topic.get(item["topic"].casefold())
                if bucket is None:          # a name the model changed: give it to the group's emptiest topic
                    tp = min(group, key=lambda x: len(by_topic[x.name.casefold()]))
                    item["topic"], bucket = tp.name, by_topic[tp.name.casefold()]
                if item["prompt"] in seen_prompts or len(bucket) >= per_topic:
                    continue
                seen_prompts.add(item["prompt"])
                bucket.append(item)
    out, level = [], 0
    while len(out) < MAX_ITEMS and any(len(b) > level for b in by_topic.values()):
        for b in by_topic.values():
            if len(b) > level and len(out) < MAX_ITEMS:
                out.append(dict(b[level]))
        level += 1
    for n, item in enumerate(out, start=1):
        item["id"] = f"cq{n}"
    return out


def project_allowed(app, subject_id: str) -> tuple[bool, str | None]:
    app.repo.subjects[subject_id]
    if is_year_a(app, subject_id) and not import_status(app, subject_id)["complete"]:
        return False, t("ya.project_locked", app.lang)
    return True, None


class Hook:
    """What ActivityService.recommend needs from this module (set by LearnLoopApp)."""

    def __init__(self, app):
        self.app = app

    def is_year_a(self, subject_id: str) -> bool:
        return is_year_a(self.app, subject_id)

    def recommend(self, subject_id: str) -> dict | None:
        return recommend(self.app, subject_id)
