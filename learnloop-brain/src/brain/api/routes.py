"""HTTP routes as a plain function: (method, path, body) -> (status, JSON-able dict).

No web framework: the backend framework is [OPEN]. Any framework (or the small stdlib server
in server.py) only has to call `handle`. Errors never return stack traces or content.
"""

from __future__ import annotations

import re

from brain.domain import study
from brain.activities import ActivityError
from brain.contracts import ContractError
from brain.i18n import t
from brain.providers.base import ProviderError
from brain.settings import describe

ROUTES = []


def route(method: str, pattern: str):
    def wrap(fn):
        ROUTES.append((method, re.compile("^" + pattern + "$"), fn))
        return fn
    return wrap


def handle(app, method: str, path: str, body: dict | None = None) -> tuple[int, dict]:
    path = path.split("?", 1)[0].rstrip("/") or "/"
    for m, rx, fn in ROUTES:
        match = rx.match(path)
        if match and m == method:
            try:
                if method == "GET":           # read-only: index evidence once per request
                    with study.read_scope():
                        return 200, fn(app, body or {}, **match.groupdict())
                return 200, fn(app, body or {}, **match.groupdict())
            except (ActivityError, ContractError, ValueError) as e:
                return 400, {"error": str(e)[:200]}
            except ProviderError as e:
                # kind only – provider errors never contain content or keys
                if e.kind == "budget_exhausted":
                    return 503, {"error": "budget_exhausted", "message": t("budget.exhausted", app.lang)}
                return 503, {"error": e.kind}
            except KeyError:
                return 404, {"error": "not found"}
    return 404, {"error": "unknown route"}


@route("GET", "/api/subjects")
def subjects(app, body):
    return {"subjects": app.subject_spaces()}


@route("GET", "/api/overview")
def overview(app, body):
    """Light summary of ALL subjects in one call (the UI used to load every full dashboard)."""
    return {"subjects": app.overview()}


@route("GET", r"/api/subjects/(?P<sid>[\w-]+)/dashboard")
def dashboard(app, body, sid):
    return app.dashboard(sid)


@route("GET", r"/api/topics/(?P<tid>[\w-]+)/history")
def history(app, body, tid):
    app.repo.topics[tid]
    return {"history": app.topic_history(tid)}


@route("GET", "/api/approvals")
def approvals(app, body):
    return {"approvals": app.pending_approvals()}


@route("POST", r"/api/approvals/(?P<rid>[\w-]+)")
def decide(app, body, rid):
    result = app.decide(rid, body.get("action", ""), body.get("correction"))
    app.commit()
    return result


@route("GET", "/api/ai-budget")
def ai_budget(app, body):
    """Spending of the monthly AI budget – numbers only, never the key or the provider config."""
    budget = getattr(app.supervisor.deps.model, "budget", None)
    return {"budget": budget.status() if budget else None}


@route("GET", "/api/system")
def system(app, body):
    """One screen of system state (no content, no key): AI status + budget, queue, sources,
    ActivityWatch time, recent manual uploads."""
    model = app.supervisor.deps.model
    hold = getattr(model, "hold_reason", lambda: None)()
    budget = getattr(model, "budget", None)
    inbox = app.ingestion.inbox
    by_source = {}
    for env in inbox:
        kind = env.get("source", {}).get("type", "folder")
        by_source[kind] = by_source.get(kind, 0) + 1
    uploads = sorted({c.rel_path[len("uploads/"):] for c in app.repo.content.values()
                      if c.source_id == "manual" and c.rel_path.startswith("uploads/")}
                     | {e["file"]["rel_path"][len("uploads/"):] for e in inbox
                        if e.get("source", {}).get("type") == "manual"})
    return {"mode": getattr(app, "mode", "demo"),
            "ai": {"state": "held" if hold else "active", "hold_reason": hold,
                   "credit_exhausted": bool(getattr(model, "credit_exhausted", lambda: False)()),
                   "budget": budget.status() if budget else None},
            "queue": {"waiting": len(inbox), "by_source": by_source},
            "last_cycle_at": app.last_cycle_at,
            "activity": app.activity_overview(),
            "uploads": uploads[-20:],
            "questions": app.activity_questions() if hasattr(app, "activity_questions") else []}


@route("POST", "/api/activity/questions")
def answer_activity(app, body):
    return app.answer_activity(str(body.get("app", "")), str(body.get("answer", "")))


@route("GET", "/api/activity")
def activity(app, body):
    """ActivityWatch: minutes per app (and her category) over the last 7 days. General tags only."""
    return app.activity_overview()


@route("GET", "/api/strengths")
def all_strengths(app, body):
    return {"strengths": app.strengths()}


@route("GET", "/api/schedule")
def schedule(app, body):
    from brain.scheduler import CycleScheduler
    sched = getattr(app, "scheduler", None) or CycleScheduler(app)
    return sched.status()


@route("GET", "/api/classifications")
def classifications(app, body):
    return {"classifications": app.pending_classifications()}


@route("POST", r"/api/classifications/(?P<qid>[\w-]+)")
def classify(app, body, qid):
    result = app.classify(qid, body.get("study_status", ""), body.get("period"))
    app.commit()
    return result


@route("POST", r"/api/subjects/(?P<sid>[\w-]+)/track")
def start_track(app, body, sid):
    app.repo.subjects[sid]
    result = app.start_track(sid, body.get("activity_type"))
    app.commit()
    return result


@route("POST", "/api/cycle")
def cycle(app, body):
    scheduler = getattr(app, "scheduler", None)
    if scheduler is not None:        # the running program: first files now, the rest in the background
        from brain.api.server import DRAIN_BATCH
        return scheduler.start("user_request", DRAIN_BATCH)
    result = app.run_cycle()
    app.commit()
    return result


@route("GET", "/api/next")
def next_step(app, body):
    return {"next": app.next_step(body.get("subject_id"))}


@route("GET", r"/api/subjects/(?P<sid>[\w-]+)/next")
def next_for_subject(app, body, sid):
    return {"next": app.next_step(sid)}


@route("POST", "/api/activities")
def create_activity(app, body):
    view = app.start_activity(body["topic_id"], body["activity_type"], body.get("purpose", "learn"),
                              body.get("game_style"))
    app.commit()
    return view


@route("POST", r"/api/activities/(?P<aid>[\w-]+)/continue")
def continue_activity(app, body, aid):
    return app.continue_activity(aid)


@route("POST", r"/api/activities/(?P<aid>[\w-]+)/pair")
def check_pair(app, body, aid):
    """Card games: one pair checked, nothing saved."""
    return {"match": app.activities.check_pair(aid, str(body.get("item_id", "")), str(body.get("left", "")),
                                               str(body.get("right", "")))}


@route("POST", r"/api/activities/(?P<aid>[\w-]+)/answer")
def answer(app, body, aid):
    result = app.answer(aid, body["item_id"], body.get("answer"))
    app.commit()
    return result


@route("POST", r"/api/activities/(?P<aid>[\w-]+)/hint")
def hint(app, body, aid):
    text = app.hint(aid, body["item_id"])
    app.commit()
    return {"hint": text}


@route("POST", r"/api/activities/(?P<aid>[\w-]+)/solution")
def solution(app, body, aid):
    text = app.show_solution(aid, body["item_id"])
    app.commit()
    return {"solution": text}


@route("POST", r"/api/activities/(?P<aid>[\w-]+)/finish")
def finish(app, body, aid):
    result = app.finish_activity(aid)
    app.commit()
    return result


@route("POST", r"/api/activities/(?P<aid>[\w-]+)/skip")
def skip(app, body, aid):
    result = app.skip_activity(aid)
    app.commit()
    return result


@route("GET", "/api/settings")
def settings(app, body):
    return {"settings": [dict(r, value=r["value"] if not isinstance(r["value"], dict)
                              else {str(k): v for k, v in r["value"].items()}) for r in describe(app.settings)]}


@route("GET", "/api/log")
def log(app, body):
    return {"log": app.cycle_log[-50:]}


@route("GET", "/api/enrichment")
def enrichment(app, body):
    """Enrichment page (decision 2026-11-27): weekly concepts per subject + general items."""
    from brain import enrichment as en
    return en.overview(app)


@route("POST", "/api/enrichment/general")
def enrichment_general(app, body):
    """The button: a few general enrichment items now (one small AI call, within the budget)."""
    from brain import enrichment as en
    items = en.run_general(app, body.get("focus"))
    app.commit()
    return {"items": items}


@route("POST", "/api/enrichment/concept")
def enrichment_concept(app, body):
    """A concept she typed: one deep card with background, facts and a short quiz (one AI call)."""
    from brain import enrichment as en
    item = en.explore_concept(app, body.get("concept"))
    app.commit()
    return {"item": item}


@route("POST", "/api/enrichment/learned")
def enrichment_learned(app, body):
    """"הועשרתי" on a concept: it moves to the history."""
    from brain import enrichment as en
    out = en.toggle_learned(app, body.get("title"))
    app.commit()
    return out


@route("POST", "/api/enrichment/like")
def enrichment_like(app, body):
    """The heart on an enrichment item: more like it next time."""
    from brain import enrichment as en
    out = en.toggle_like(app, body.get("title"))
    app.commit()
    return out


@route("GET", "/api/enrichment/today")
def enrichment_today(app, body):
    """"מושג היום" on the home page: one concept a day from her enrichment items (one AI call a day at most)."""
    from brain import today_weekly
    before = repr(app.enrichment.get("today"))
    out = today_weekly.concept_of_day(app)
    if repr(app.enrichment.get("today")) != before:     # saved only when today's choice changed
        app.commit()
    return out


@route("GET", "/api/weekly")
def weekly(app, body):
    """Short weekly summary from her own answers only (no AI call)."""
    from brain import today_weekly
    return today_weekly.weekly_summary(app)


@route("POST", "/api/uploads")
def upload_file(app, body):
    """A file from the website + the subject she chose. The brain does NOT read it: the local
    Collector collects it, reads it and filters secrets, like any manual upload."""
    from brain import uploads
    out = uploads.add_file(app, body)
    app.commit()
    return out


@route("GET", "/api/uploads")
def upload_status(app, body):
    from brain import uploads
    return uploads.status(app)


@route("POST", "/api/topics")
def add_topic(app, body):
    """A topic she typed herself, under a chosen subject."""
    from brain import uploads
    out = uploads.add_topic(app, body)
    app.commit()
    return out


# ---------------------------------------------------------------- side chat + subject project (2026-12)
@route("POST", "/api/chat")
def chat_reply(app, body):
    """Short side chat grounded in her own data. Not saved. May rewrite a running quiz's open
    questions (action activity_updated) – never mastery."""
    from brain import chat
    out = chat.reply(app, body.get("context") or {}, body.get("messages"))
    if out.get("action", {}).get("type") in ("activity_updated", "topic_added"):
        app.commit()
    return out


@route("POST", r"/api/subjects/(?P<sid>[\w-]+)/project/suggest")
def project_suggest(app, body, sid):
    from brain import project
    return project.suggest(app, sid, body.get("messages"))


@route("POST", r"/api/subjects/(?P<sid>[\w-]+)/project")
def project_create(app, body, sid):
    from brain import project
    view = project.create(app, sid, body.get("topic"))
    app.commit()
    return view


@route("GET", r"/api/subjects/(?P<sid>[\w-]+)/project")
def project_latest(app, body, sid):
    from brain import project
    return {"project": project.latest(app, sid)}


# ---------------------------------------------------------------- fully imported + year-A quiz (year_a.py)
@route("POST", r"/api/subjects/(?P<sid>[\w-]+)/comprehensive-quiz")
def comprehensive_quiz(app, body, sid):
    """kind full: one quiz over all topics (locked until the subject is fully imported);
    kind weak: only the topics where she was weak. She can always ask for another one."""
    view = app.start_comprehensive(sid, body.get("kind") or "full")
    app.commit()
    return view


@route("GET", r"/api/subjects/(?P<sid>[\w-]+)/import-status")
def subject_import_status(app, body, sid):
    return app.import_status(sid)


@route("GET", "/api/imported")
def imported(app, body):
    """Subjects that came from the Collector, with 'everything imported' status (names, counts, dates)."""
    return {"subjects": app.imported_subjects()}


# ---- quick practice per subject (2026-12-09, drill.py): race against the clock + flashcards. For fun only.
@route("GET", r"/api/subjects/(?P<sid>[\w-]+)/concepts")
def subject_concepts(app, body, sid):
    """The subject's term/meaning pairs, collected from what the app already has (no AI call)."""
    from brain import drill
    return drill.concepts(app, sid)


@route("POST", r"/api/subjects/(?P<sid>[\w-]+)/concepts")
def subject_concepts_build(app, body, sid):
    """The button "להכין מושגים": a few short pairs for the subject's topics (one small AI call, names only)."""
    from brain import drill
    out = drill.build_glossary(app, sid)
    app.commit()
    return out


@route("POST", r"/api/subjects/(?P<sid>[\w-]+)/race")
def subject_race(app, body, sid):
    """End of a race: her personal best for the subject. Not evidence, does not change mastery."""
    from brain import drill
    out = drill.record_race(app, sid, body.get("score"))
    app.commit()
    return out


# ---------------------------------------------------------------- badges (badges.py, 2026-12-09)
@route("GET", "/api/badges")
def badges_overview(app, body):
    """Honest badges from her own answers, quizzes, mastery history and study days. Display only."""
    from brain import badges
    return badges.overview(app)


@route("POST", "/api/badges/seen")
def badges_seen(app, body):
    """The earned badges she has seen (additive), so a new one is celebrated only once."""
    from brain import badges
    out = badges.mark_seen(app, body.get("ids"))
    app.commit()
    return out


# ---------------------------------------------------------------- think games (think.py, 2026-12-09)
@route("POST", "/api/explain")
def explain_back(app, body):
    """"הסבירי לי": feedback on her short explanation of a topic/concept. Feedback only – no mastery, not saved."""
    from brain import think
    return think.explain(app, body)


@route("POST", "/api/findbug")
def find_bug(app, body):
    """"מצאי את הבאג": a short snippet with exactly one mistake, for a topic or concept. Not saved."""
    from brain import think
    return think.find_bug(app, body)


# ---------------------------------------------------------------- concepts page (concepts.py, 2026-12-10)
@route("GET", "/api/concepts")
def concepts_list(app, body):
    """Her concepts: the ones she added and the ones she asked for on a topic."""
    from brain import concepts
    return concepts.overview(app)


@route("POST", "/api/concepts/add")
def concepts_add(app, body):
    """Her own concepts, one per line ("מושג – הגדרה" keeps the definition). No AI call."""
    from brain import concepts
    out = concepts.add_mine(app, body.get("text"))
    app.commit()
    return out


@route("POST", "/api/concepts/ask")
def concepts_ask(app, body):
    """A concept on a topic she typed, with 3 multiple-choice questions and 1 written question (one AI call)."""
    from brain import concepts
    item = concepts.ask_topic(app, body.get("topic"))
    app.commit()
    return {"item": item}


@route("POST", "/api/concepts/questions")
def concepts_questions(app, body):
    """The 3 + 1 questions of a concept, made on her first click (or new ones with fresh)."""
    from brain import concepts
    item = concepts.questions(app, str(body.get("id") or ""), bool(body.get("fresh")))
    app.commit()
    return {"item": item}


@route("POST", "/api/concepts/written")
def concepts_written(app, body):
    """Feedback on her written answer. Not saved, no mastery."""
    from brain import concepts
    return concepts.check_written(app, str(body.get("id") or ""), body.get("answer"))


@route("POST", "/api/concepts/remove")
def concepts_remove(app, body):
    from brain import concepts
    out = concepts.remove(app, str(body.get("id") or ""))
    app.commit()
    return out
