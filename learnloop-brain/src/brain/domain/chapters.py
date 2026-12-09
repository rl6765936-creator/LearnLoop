"""Chapters and study files of one subject page (display only).

A subject can hold hundreds of small topics. The page groups them into chapters by the file or
folder their evidence came from, so the list stays short. Nothing is merged or changed in the
data: a chapter is only a label computed when the page is built.

One pass over content, chunks and evidence (dict indexes), so a big subject still opens fast.
"""

from __future__ import annotations

import re
from collections import Counter

from brain.domain.folders import folder_of_path, split_path
from brain.domain.models import normalize_name

GENERAL = "כללי"          # topics without a known file
_NUM_PREFIX = re.compile(r"^\d+\s*[._\-)]\s*")


def _readable(part: str, is_file: bool) -> str:
    name = part.rsplit(".", 1)[0] if is_file and "." in part[1:] else part
    name = _NUM_PREFIX.sub("", name) or name
    name = re.sub(r"[_\-]+", " ", name).strip()
    name = name[:1].upper() + name[1:] if name[:1].isascii() else name
    return name or part


def _sort_key(text: str):
    return [int(x) if x.isdigit() else x.lower() for x in re.split(r"(\d+)", text)]


def chapters_and_materials(repo, subject_id: str, topic_ids: set[str]) -> tuple[dict[str, str], list[dict]]:
    """-> ({topic_id: chapter name}, [{"name", "rel_path", "status", "topics", "chapter"}]).
    Materials are in natural path order, so the page can show chapters in course order."""
    path_of_sha: dict[str, tuple[str, str]] = {}
    for item in repo.content.values():
        path_of_sha.setdefault(item.sha256, (item.rel_path, item.status))
    files_of: dict[str, Counter] = {}
    status_of: dict[str, str] = {}
    for e in repo.evidence.values():
        if e.topic_id not in topic_ids:
            continue
        chunk = repo.chunks.get(e.chunk_id)
        found = chunk and path_of_sha.get(chunk.content_sha)
        if found:
            files_of.setdefault(e.topic_id, Counter())[found[0]] += 1
            status_of[found[0]] = found[1]
    folder = repo.subject_folders.get(subject_id)
    if folder:                               # files in her subject folder, also before any topic
        key = normalize_name(folder)
        for item in repo.content.values():
            f = folder_of_path(item.rel_path)
            if f and normalize_name(f["key"]) == key:
                status_of.setdefault(item.rel_path, item.status)

    # main file of each topic: the one with most evidence (ties: first path) – deterministic
    main_file = {tid: min(c.items(), key=lambda kv: (-kv[1], kv[0]))[0] for tid, c in files_of.items()}
    parts_of = {p: split_path(p) for p in status_of}
    if folder:
        skip = 2                             # "<year>/<subject folder>/..."
    else:                                    # common folder of all her files of this subject
        dirs = [ps[:-1] for ps in parts_of.values()]
        skip = 0
        if dirs:
            while all(len(d) > skip for d in dirs) and len({d[skip] for d in dirs}) == 1:
                skip += 1

    def chapter_of(path: str) -> str:
        rest = parts_of[path][skip:] or parts_of[path][-1:]
        return _readable(rest[0], is_file=len(rest) == 1)

    chapter = {tid: chapter_of(p) for tid, p in main_file.items()}
    topic_count = Counter(main_file.values())
    materials = [{"name": parts_of[p][-1] if parts_of[p] else p, "rel_path": p, "status": status_of[p],
                  "topics": topic_count.get(p, 0), "chapter": chapter_of(p)}
                 for p in sorted(status_of, key=_sort_key)]
    return {tid: chapter.get(tid, GENERAL) for tid in topic_ids}, materials
