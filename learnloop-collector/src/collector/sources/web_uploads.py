"""Files uploaded from the LearnLoop website (decision 2026-11-27, APPROVED by the user).

The brain only HOLDS such a file; it never reads it. Here the Collector collects it from the
local brain (127.0.0.1, local token), and treats it exactly like a manual upload (Q13): the same
readers, the same exclusions and the same secret filter – anything uncertain is NOT sent
(fail closed). The subject she chose stays with the upload id inside the brain.
"""

from __future__ import annotations

import base64
import json
import re
from pathlib import Path

from collector.sources.manual_upload import prepare

_ID = re.compile(r"^up_[0-9a-f]{16}$")
WORK_DIR = Path(__file__).resolve().parents[3] / "local_data" / "web_uploads"


def _safe_name(name: str) -> str:
    base = re.split(r"[\\/]", str(name))[-1]
    base = re.sub(r"[\x00-\x1f<>:\"|?*]", "", base).strip()[:120]
    return base or "file"


def collect(transport, work_dir: Path = WORK_DIR, prepare_fn=prepare) -> dict:
    """Returns counts. The temporary copy is removed after reading, whatever the outcome."""
    report = {"sent": 0, "refused": 0}
    for item in transport.pending_uploads():
        uid = str(item.get("id", ""))
        if not _ID.match(uid):
            continue
        work_dir.mkdir(parents=True, exist_ok=True)
        path = work_dir / f"{uid}__{_safe_name(item.get('name', ''))}"
        try:
            path.write_bytes(base64.b64decode(item.get("data_b64", ""), validate=True))
            envs, message = prepare_fn(str(path))
            if envs is None:
                transport.upload_done(uid, "refused", message)
                report["refused"] += 1
                continue
            acks = [transport.send(json.dumps(e, ensure_ascii=False).encode("utf-8")) for e in envs]
            ok = all(a.get("accepted") for a in acks)
            transport.upload_done(uid, "sent" if ok else "refused", message if ok else "the brain did not accept it")
            report["sent" if ok else "refused"] += 1
        except ValueError:
            transport.upload_done(uid, "refused", "the file could not be decoded")
            report["refused"] += 1
        finally:
            path.unlink(missing_ok=True)      # our own temporary copy, never a file of hers
    return report
