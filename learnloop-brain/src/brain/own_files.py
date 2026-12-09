"""LearnLoop's own program files are never study material (9.12.2026, requested by the user).

What happened: the LearnLoop folder was moved INTO the approved study folder
(…/שנה ב/AI-HITL/LearnLoop). The Collector then sent LearnLoop's own files (code, logs, its
outbox, the brain's database) as if they were study material, and they were learned into the
subject "AI-HITL".

This module:
- recognises such a file by its path: anything inside a folder that holds learnloop-brain or
  learnloop-collector (the LearnLoop folder itself);
- makes the ingestion API ignore them from now on (acknowledged, so the Collector stops
  resending, but never stored);
- removes, ONCE, what was already learned from them: the files stop being used, topics that
  came ONLY from them leave the list, waiting items for them are dropped, and a folder subject
  left with nothing leaves the list. Real study material next to the LearnLoop folder (e.g.
  other files of the AI-HITL course) is kept. The change log keeps the whole story.
"""

from __future__ import annotations

from dataclasses import asdict
from pathlib import PurePosixPath

from brain.domain.folders import folder_of_path
from brain.domain.repository import content_id
from brain.i18n import msg

FLAG = "own_program_files_removed"
PROGRAM_PARTS = ("learnloop-brain", "learnloop-collector")


def _parts(rel_path: str) -> tuple[str, ...]:
    return PurePosixPath(str(rel_path).replace("\\", "/")).parts


def program_prefix(rel_path: str) -> tuple[str, ...] | None:
    """The LearnLoop folder (as path parts) if this path goes through learnloop-brain/-collector."""
    parts = _parts(rel_path)
    for i, part in enumerate(parts[:-1]):
        if part.casefold() in PROGRAM_PARTS:
            return tuple(p.casefold() for p in parts[:i])
    return None


def known_prefixes(repo) -> set[tuple[str, ...]]:
    out = set()
    for (_source, rel_path) in repo.content:
        p = program_prefix(rel_path)
        if p is not None:
            out.add(p)
    return out


def is_own(rel_path: str, prefixes: set[tuple[str, ...]] | None = None) -> bool:
    if not rel_path:
        return False
    if program_prefix(rel_path) is not None:
        return True
    folded = tuple(p.casefold() for p in _parts(rel_path))
    # top-level files of the LearnLoop folder (README.md, *.cmd ...) – only once that folder is known
    return any(len(folded) > len(p) and folded[:len(p)] == p for p in (prefixes or ()) if p)


def _envelope_path(envelope: dict) -> str:
    return str((envelope.get("file") or {}).get("rel_path") or "")


def remove_learned(app) -> dict:
    """Run once. Returns counts only."""
    if app.flags.get(FLAG):
        return {"already_done": True}
    repo, reason = app.repo, msg("h.own_files_removed")
    prefixes = known_prefixes(repo)

    own_items = [item for (_s, rel), item in repo.content.items() if is_own(rel, prefixes)]
    other_shas = {item.sha256 for (_s, rel), item in repo.content.items()
                  if not is_own(rel, prefixes) and item.status == "active"}
    own_shas = {item.sha256 for item in own_items} - other_shas

    files = 0
    for item in own_items:
        if item.status != "active":
            continue
        before = asdict(item)
        item.status = "source_removed"
        repo.record("content", content_id(item.source_id, item.rel_path), "source_removed", before,
                    asdict(item), reason, "user")
        files += 1
    for c in repo.chunks.values():
        if c.content_sha in own_shas:
            c.status = "source_removed"

    own_chunks = {cid for cid, c in repo.chunks.items() if c.content_sha in own_shas}
    by_topic: dict[str, list] = {}
    for ev in repo.evidence.values():
        by_topic.setdefault(ev.topic_id, []).append(ev)
    activities = getattr(repo, "activities", {})
    topics_removed = 0
    for tid, evs in by_topic.items():
        topic = repo.topics.get(tid)
        if topic is None or not evs or not all(ev.chunk_id in own_chunks for ev in evs):
            continue                                   # no evidence from own files, or mixed: kept
        for a in activities.values():
            if tid in a.topic_ids and a.status in ("created", "in_progress"):
                a.status = "skipped"
        repo.edges = {e for e in repo.edges if tid not in (e.src, e.dst)}
        repo.pending_prerequisites = [x for x in repo.pending_prerequisites if tid not in x]
        for sid in [k for k, s in repo.skills.items() if s.topic_id == tid]:
            del repo.skills[sid]
        for ev in evs:
            repo.evidence.pop(ev.id, None)
        repo.record("topic", tid, "removed_from_list", asdict(topic), None, reason, "user",
                    None, [ev.id for ev in evs])
        del repo.topics[tid]
        topics_removed += 1

    # waiting material from own files: never processed
    before = len(app.ingestion.inbox)
    app.ingestion.inbox = [e for e in app.ingestion.inbox if not is_own(_envelope_path(e), prefixes)]
    waiting_dropped = before - len(app.ingestion.inbox)
    engine, center = app.supervisor.engine, app.supervisor.center
    paused = getattr(engine, "_paused", None) or {}
    for thread, state in list(paused.items()):
        if not is_own(_envelope_path(state.get("envelope") or {}), prefixes):
            continue
        for rid, r in list(center._requests.items()):
            if r.get("thread_id") == thread and rid not in center._decisions:
                repo.record("approval", rid, "superseded", {"kind": r["kind"]}, None, reason, "user")
                del center._requests[rid]
        del paused[thread]
        app.supervisor.thread_status.pop(thread, None)
        waiting_dropped += 1

    # a folder subject left with nothing at all leaves the list (it comes back by itself
    # if real study material arrives in that folder later)
    used = {a.subject_id for a in activities.values() if a.status in ("created", "in_progress")}
    used |= set(getattr(app, "app_links", {}).values())
    active_folders = {f["key"] for (_s, rel), item in repo.content.items()
                      if item.status == "active" and (f := folder_of_path(rel)) is not None}
    subjects_removed = 0
    for sid, key in list(repo.subject_folders.items()):
        if (sid in used or key in active_folders
                or any(t.subject_id == sid for t in repo.topics.values())):
            continue
        subject = repo.subjects.pop(sid, None)
        del repo.subject_folders[sid]
        if subject is not None:
            repo.record("subject", sid, "removed_from_list", asdict(subject), None, reason, "user")
            subjects_removed += 1
    for key, ctx in list(repo.study_contexts.items()):
        if ctx.subject_id not in repo.subjects:
            del repo.study_contexts[key]
    for qid, q in list(repo.classification_requests.items()):
        if q.get("subject_id") not in repo.subjects:
            del repo.classification_requests[qid]

    app.flags[FLAG] = True
    return {"files": files, "topics_removed": topics_removed, "waiting_dropped": waiting_dropped,
            "subjects_removed": subjects_removed}
