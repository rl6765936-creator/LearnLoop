"""Adding material from the website (decision 2026-11-27, APPROVED by the user).

1. A FILE with a chosen subject. The brain never reads the file: it only keeps the bytes
   (encrypted, in the database) until the local Collector collects them, reads them with its
   usual readers and secret filter (spec §6 – fail closed) and sends the result like any other
   manual upload. The subject she chose travels with the upload id, so no question is asked.
2. A TOPIC typed by her, under a chosen subject – recorded as her own decision.
"""

from __future__ import annotations

import base64
import re
import secrets

from brain.i18n import msg

MAX_FILE_BYTES = 15 * 1024 * 1024
# The Collector's readers (documents, code, text, images). Anything else is refused here.
ALLOWED = {".pdf", ".docx", ".pptx", ".xlsx", ".txt", ".md", ".csv", ".json", ".py", ".cs", ".java", ".js",
           ".ts", ".jsx", ".tsx", ".c", ".h", ".cpp", ".hpp", ".sql", ".html", ".css", ".png", ".jpg", ".jpeg"}
PREFIX = "uploads/"
_ID = re.compile(r"^up_[0-9a-f]{16}$")


class UploadError(ValueError):
    pass


def _clean_name(name: str) -> str:
    base = re.split(r"[\\/]", str(name or ""))[-1].strip()
    base = re.sub(r"[\x00-\x1f<>:\"|?*]", "", base)[:120]
    if not base or base.startswith("."):
        raise UploadError("bad_name")
    return base


def _subject_choice(app, body: dict) -> dict:
    sid, new = body.get("subject_id"), str(body.get("new_subject") or "").strip()
    if sid and sid in app.repo.subjects:
        return {"subject_id": sid}
    if new:
        return {"new_subject": new[:80]}
    raise UploadError("choose_subject")


def add_file(app, body: dict) -> dict:
    name = _clean_name(body.get("name"))
    ext = ("." + name.rsplit(".", 1)[-1].lower()) if "." in name else ""
    if ext not in ALLOWED:
        raise UploadError("unsupported_type")
    try:
        data = base64.b64decode(str(body.get("data_b64") or ""), validate=True)
    except ValueError:
        raise UploadError("bad_data") from None
    if not data or len(data) > MAX_FILE_BYTES:
        raise UploadError("too_large" if data else "empty")
    upload_id = "up_" + secrets.token_hex(8)
    choice = _subject_choice(app, body)
    app.repo.upload_routes[upload_id] = choice
    app.upload_queue[upload_id] = {"name": name, "data_b64": base64.b64encode(data).decode("ascii"),
                                   "at": app.repo.clock()}
    app.repo.record("upload", upload_id, "received", None, {"name": name, **choice},
                    msg("h.upload_received"), "user")
    return {"id": upload_id, "status": "waiting_for_collector"}


def for_collector(app) -> list[dict]:
    """The Collector picks up files waiting for it (local token only)."""
    return [{"id": uid, "name": u["name"], "data_b64": u["data_b64"]} for uid, u in app.upload_queue.items()]


def collector_done(app, upload_id: str, status: str, message: str = "") -> None:
    """The Collector read (and sent) the file, or refused it. The bytes are dropped either way."""
    u = app.upload_queue.pop(upload_id, None)
    if u is None:
        return
    app.upload_results.append({"id": upload_id, "name": u["name"], "status": "sent" if status == "sent" else "refused",
                               "message": str(message)[:200], "at": app.repo.clock()})
    del app.upload_results[:-30]
    if status != "sent":
        app.repo.upload_routes.pop(upload_id, None)


def route_of(repo, envelope: dict) -> dict | None:
    """Subject chosen at upload time, from the upload id in the file name 'uploads/up_x__name'."""
    if (envelope.get("source") or {}).get("type") != "manual":
        return None
    rel = envelope["file"]["rel_path"]
    if not rel.startswith(PREFIX):
        return None
    upload_id = rel[len(PREFIX):].split("__", 1)[0]
    return repo.upload_routes.get(upload_id) if _ID.match(upload_id) else None


def status(app) -> dict:
    return {"waiting": [{"id": k, "name": v["name"], "at": v["at"]} for k, v in app.upload_queue.items()],
            "done": list(reversed(app.upload_results))}


def add_topic(app, body: dict) -> dict:
    """A topic she typed herself, under a subject she chose."""
    name = str(body.get("name") or "").strip()[:120]
    if not name:
        raise UploadError("empty_name")
    choice = _subject_choice(app, body)
    repo = app.repo
    if "subject_id" in choice:
        subject = repo.subjects[choice["subject_id"]]
    else:
        subject = repo.find_subject(choice["new_subject"]) or repo.add_subject(
            choice["new_subject"], "user", msg("h.subject_by_user"))
    existing = repo.find_topic(subject.id, name)
    if existing:
        return {"topic_id": existing.id, "subject_id": subject.id, "created": False}
    topic = repo.add_topic(subject.id, name, msg("h.topic_by_user"), "user")
    return {"topic_id": topic.id, "subject_id": subject.id, "created": True}
