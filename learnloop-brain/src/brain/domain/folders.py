"""Subject = the user's own folder (decision 2026-11-27, APPROVED by the user).

The study folder is organised by the user as  <year>/<subject folder>/...  for example
"שנה ב/פייתון/targil1.py". The SUBJECT of a file is that subject folder; the year is shown as
a small label. The AI still identifies TOPICS inside the subject, but no longer decides the
subject itself, and the user is asked only about a file that has no subject folder.

This is not an educational judgement by the Collector: the Collector only reports the path
(as before); the user's own folder structure is the decision, applied here in the brain.
"""

from __future__ import annotations

from brain.domain.models import normalize_name

FOLDER_SOURCE_TYPES = ("folder",)       # git commits and manual uploads have no year/subject path


def split_path(rel_path: str) -> list[str]:
    return [p for p in rel_path.replace("\\", "/").split("/") if p and p != "."]


def folder_of(envelope: dict) -> dict | None:
    """{"key": "שנה ב/פייתון", "year": "שנה ב", "name": "פייתון"} or None = no subject folder."""
    if (envelope.get("source") or {}).get("type") not in FOLDER_SOURCE_TYPES:
        return None
    parts = split_path(envelope["file"]["rel_path"])
    if len(parts) < 3:                   # a file directly in the root or directly in a year folder
        return None
    return {"key": parts[0] + "/" + parts[1], "year": parts[0], "name": parts[1]}


def folder_of_path(rel_path: str) -> dict | None:
    return folder_of({"source": {"type": "folder"}, "file": {"rel_path": rel_path}})


def same_folder(a: str, b: str) -> bool:
    return normalize_name(a) == normalize_name(b)
