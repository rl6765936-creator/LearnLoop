"""One-time regrouping by the user's folders (decision 2026-11-27, APPROVED by the user).

Before this decision the AI named the subjects ("תכנות ב־C#‎", "שפת C" ...). Now the subject
of a file is its folder "<year>/<subject folder>". This step moves what was ALREADY learned
into the folder subjects, WITHOUT sending anything to the AI again:

1. every topic goes to the folder its evidence came from (the folder of most of its evidence);
   a topic with the same name already in that folder subject is merged into it;
2. study contexts and evidence follow their topics;
3. files that are still waiting for the user's decision are re-planned from the analysis they
   already have: a file inside a subject folder needs no question any more and is applied now;
4. an AI-named subject that ends up empty (and is not used by an activity) is removed from the
   list; the change log keeps the whole story.

Idempotent: it runs once (flag "regrouped_by_folder") and running it again changes nothing.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import asdict

from brain.domain.folders import folder_of, folder_of_path
from brain.domain.models import Edge, normalize_name
from brain.domain.study import context_key
from brain.i18n import msg
from brain.ingestion import steps

FLAG = "regrouped_by_folder"


def _folder_by_sha(repo) -> dict[str, dict]:
    out = {}
    for (_source, rel_path), item in repo.content.items():
        f = folder_of_path(rel_path)
        if f is not None:
            out.setdefault(item.sha256, f)
    return out


def _topic_folder(repo, topic_id: str, by_sha: dict) -> dict | None:
    votes, seen = Counter(), {}
    for ev in repo.evidence.values():
        if ev.topic_id != topic_id:
            continue
        chunk = repo.chunks.get(ev.chunk_id)
        f = by_sha.get(chunk.content_sha) if chunk else None
        if f is not None:
            votes[f["key"]] += 1
            seen[f["key"]] = f
    return seen[votes.most_common(1)[0][0]] if votes else None


def _move_topic(repo, topic, target_subject_id: str, reason: str) -> str:
    """Move (or merge) a topic into the target subject. Returns the id that now holds it."""
    twin = repo.find_topic(target_subject_id, topic.name)
    if twin is None or twin.id == topic.id:
        before = asdict(topic)
        topic.subject_id = target_subject_id
        repo.record("topic", topic.id, "moved", before, asdict(topic), reason, "user")
        return topic.id
    # merge into the existing twin: evidence, skills and edges follow
    for ev in repo.evidence.values():
        if ev.topic_id == topic.id:
            ev.topic_id = twin.id
    for sk in repo.skills.values():
        if sk.topic_id == topic.id:
            sk.topic_id = twin.id
    new_edges = set()
    for e in repo.edges:
        src = twin.id if e.src == topic.id else e.src
        dst = twin.id if e.dst == topic.id else e.dst
        if src != dst:
            new_edges.add(Edge(src, dst, e.kind))
    repo.edges = new_edges
    repo.pending_prerequisites = [(s, n, twin.id if d == topic.id else d)
                                  for s, n, d in repo.pending_prerequisites]
    for a in getattr(repo, "activities", {}).values():
        a.topic_ids = [twin.id if t == topic.id else t for t in a.topic_ids]
    repo.record("topic", topic.id, "merged", asdict(topic), {"into": twin.id}, reason, "user")
    del repo.topics[topic.id]
    return twin.id


def _move_contexts(repo, old_subject_id: str, new_subject_id: str, topic_id: str) -> None:
    """Evidence of the moved topic points to a study context of the NEW subject (same source,
    same collection, same study status)."""
    from brain.domain.models import StudyContext
    for ev in repo.evidence.values():
        if ev.topic_id != topic_id or not ev.context_id:
            continue
        old = next((c for c in repo.study_contexts.values() if c.id == ev.context_id), None)
        if old is None or old.subject_id != old_subject_id:
            continue
        key = context_key(old.source_id, old.collection, new_subject_id)
        ctx = repo.study_contexts.get(key)
        if ctx is None:
            ctx = StudyContext(repo.new_id("ctx"), old.source_id, old.collection, new_subject_id,
                               old.study_status, old.period, old.decided_by)
            repo.study_contexts[key] = ctx
        ev.context_id = ctx.id


def _replan_waiting(app, reason: str) -> int:
    """Files waiting for a decision that are inside a subject folder: no question any more."""
    engine, center, sup = app.supervisor.engine, app.supervisor.center, app.supervisor
    paused = getattr(engine, "_paused", None)
    if paused is None:
        return 0
    done = 0
    for thread, state in list(paused.items()):
        if folder_of(state["envelope"]) is None or "analysis" not in state:
            continue
        state.update(steps.plan(state, app.deps))
        state["requests"] = []
        state["decisions"] = []
        for rid, r in list(center._requests.items()):
            if r.get("thread_id") == thread and rid not in center._decisions:
                app.repo.record("approval", rid, "superseded", {"kind": r["kind"]}, None,
                                msg("h.request_superseded"), "user")
                del center._requests[rid]
        del paused[thread]
        state.update(steps.apply_changes(state, app.deps))
        state["transparency"] = steps.transparency_text(state.get("summary", {}), steps._lang(app.deps))
        sup.thread_status[thread] = state.get("status") or "applied"
        if state.get("transparency"):
            app.cycle_log.append(state["transparency"])
        done += 1
    return done


def regroup(app) -> dict:
    """Run once. Returns a short report (counts only)."""
    if app.flags.get(FLAG):
        return {"already_done": True}
    repo, reason = app.repo, msg("h.regrouped")
    by_sha = _folder_by_sha(repo)
    old_subjects = {sid for sid in repo.subjects if sid not in repo.subject_folders}
    moved = merged = 0
    for topic in list(repo.topics.values()):
        if topic.subject_id not in old_subjects:
            continue
        f = _topic_folder(repo, topic.id, by_sha)
        if f is None:
            continue                                  # no folder evidence -> stays where it is
        target = repo.find_folder_subject(f["key"]) or repo.add_folder_subject(f, reason)
        old_subject = topic.subject_id
        _move_contexts(repo, old_subject, target.id, topic.id)
        holder = _move_topic(repo, topic, target.id, reason)
        if holder == topic.id:
            moved += 1
        else:
            merged += 1
    replanned = _replan_waiting(app, reason)
    used = {a.subject_id for a in getattr(repo, "activities", {}).values()} | set(app.app_links.values())
    removed = 0
    for sid in sorted(old_subjects):
        if sid in used or any(t.subject_id == sid for t in repo.topics.values()):
            continue
        s = repo.subjects.pop(sid)
        repo.record("subject", sid, "removed_from_list", asdict(s), None, reason, "user")
        removed += 1
    for key, ctx in list(repo.study_contexts.items()):
        if ctx.subject_id not in repo.subjects:
            del repo.study_contexts[key]
    app.flags[FLAG] = True
    return {"topics_moved": moved, "topics_merged": merged, "waiting_files_applied": replanned,
            "old_subjects_removed": removed, "folder_subjects": len(repo.subject_folders)}


FLAG_LEFTOVERS = "regrouped_leftovers"


def cleanup_leftovers(app) -> dict:
    """Second pass (27.11): an AI-named subject can survive regrouping only through topics with
    NO evidence at all (nothing ties them to a folder). Those topics leave the list, an open
    activity on them is closed as skipped (no effect on progress), and the empty subject leaves
    the list. Subjects she created herself and topics with evidence are never touched."""
    if app.flags.get(FLAG_LEFTOVERS):
        return {"already_done": True}
    repo, reason = app.repo, msg("h.regrouped")
    with_evidence = {e.topic_id for e in repo.evidence.values()}
    removed_topics = removed_subjects = 0
    for sid, s in list(repo.subjects.items()):
        if sid in repo.subject_folders or (s.approval_id or "") == "user":
            continue
        for t in [t for t in repo.topics.values() if t.subject_id == sid and t.id not in with_evidence]:
            for a in getattr(repo, "activities", {}).values():
                if t.id in a.topic_ids and a.status in ("created", "in_progress"):
                    a.status = "skipped"
            repo.edges = {e for e in repo.edges if t.id not in (e.src, e.dst)}
            repo.record("topic", t.id, "removed_from_list", asdict(t), None, reason, "user")
            del repo.topics[t.id]
            removed_topics += 1
        if not any(t.subject_id == sid for t in repo.topics.values()):
            for a in getattr(repo, "activities", {}).values():
                if a.subject_id == sid and a.status in ("created", "in_progress"):
                    a.status = "skipped"
            app.app_links = {k: v for k, v in app.app_links.items() if v != sid}
            repo.record("subject", sid, "removed_from_list", asdict(repo.subjects.pop(sid)), None, reason, "user")
            removed_subjects += 1
    for key, ctx in list(repo.study_contexts.items()):
        if ctx.subject_id not in repo.subjects:
            del repo.study_contexts[key]
    app.flags[FLAG_LEFTOVERS] = True
    return {"topics_removed": removed_topics, "subjects_removed": removed_subjects}
