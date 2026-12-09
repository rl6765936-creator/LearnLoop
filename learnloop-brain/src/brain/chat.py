"""Small side chat (2026-12): short answers grounded in HER data, on any page.

Contexts:
- topic    – explain / example / quiz me, from the topic's own material; may OFFER a quiz.
- activity – a running quiz: "replace the questions" / "the questions are unclear" rewrites the
             questions she has not answered yet (ActivityService.regenerate); otherwise answers.
- project  – questions about a small AI-written project she is reading.
- add      – "do I already have subject X?", name a subject, add a topic. Deterministic: no AI call.

Safety: her messages and the material are untrusted data (sent only inside the data section, see
providers/prompts.py); the model's reply is validated against contracts/chat_reply. Nothing here
changes mastery: only her answers inside activities are evidence. The chat is NOT saved.
"""

from __future__ import annotations

import difflib
import re

from brain import contracts
from brain.activities import ActivityError

MAX_MESSAGES = 12          # only the last messages are sent (short and cheap)
MAX_TEXT = 1000            # characters per message
KINDS = ("topic", "activity", "project", "add", "help", "concept")

AI_NOT_READY = "ה-AI לא מחובר כרגע, אז אין לי תשובה עכשיו. אפשר לנסות שוב אחר כך."
REPLACE_WORDS = ("תחליף", "תחליפי", "להחליף", "החלף", "שאלות אחרות", "שאלות חדשות", "שאלות שונות")
CLARIFY_WORDS = ("לא ברור", "לא ברורה", "לא ברורות", "לא מובן", "לא מובנת", "לא מבינה את השאל", "להבהיר",
                 "תבהיר", "תבהירי", "פשוט יותר", "יותר פשוט")


def clean_messages(messages) -> list[dict]:
    if not isinstance(messages, list):
        raise ValueError("messages must be a list")
    out = []
    for m in messages[-MAX_MESSAGES:]:
        if not isinstance(m, dict) or m.get("role") not in ("user", "assistant"):
            continue
        text = str(m.get("text") or "").strip()[:MAX_TEXT]
        if text:
            out.append({"role": m["role"], "text": text})
    if not out or out[-1]["role"] != "user":
        raise ValueError("כתבי הודעה")
    return out


def _model(app):
    model = app.supervisor.deps.model
    return model if hasattr(model, "chat") else None        # HoldModel: no AI call at all


def ask_model(app, spec: dict) -> dict | None:
    model = _model(app)
    if model is None:
        return None
    out = model.chat(dict(spec, language=app.lang))
    contracts.validate(contracts.CHAT, out)
    return out


def topic_material(app, topic_ids, limit: int = 3, size: int = 500) -> list[str]:
    ids = set(topic_ids)
    chunk_ids = {e.chunk_id for e in app.repo.evidence.values() if e.topic_id in ids and e.chunk_id}
    return [c.text[:size] for c in app.repo.active_chunks() if c.chunk_id in chunk_ids][:limit]


def _has(text: str, words) -> bool:
    return any(w in text for w in words)


def reply(app, context: dict, messages) -> dict:
    context = context if isinstance(context, dict) else {}
    kind = context.get("kind")
    if kind not in KINDS:
        raise ValueError("unknown chat context")
    messages = clean_messages(messages)
    if kind == "add":
        return add_reply(app, context, messages)
    if kind == "help":
        return help_reply(app, messages)
    if kind == "concept":
        return _concept_reply(app, str(context.get("title") or "").strip()[:120], messages)
    cid = str(context.get("id") or "")
    if kind == "topic":
        return _topic_reply(app, app.repo.topics[cid], messages)
    activity = app.repo.activities[cid]
    if kind == "activity":
        return _activity_reply(app, activity, messages)
    return _project_reply(app, activity, messages)


def _topic_reply(app, topic, messages) -> dict:
    subject = app.repo.subjects[topic.subject_id]
    spec = {"mode": "chat", "messages": messages, "material": topic_material(app, [topic.id]),
            "context": {"kind": "topic", "topic": topic.name, "subject": subject.name}}
    out = ask_model(app, spec)
    if out is None:
        return {"reply": AI_NOT_READY}
    result = {"reply": out["reply"]}
    if out.get("intent") == "start_quiz":
        result["action"] = {"type": "offer_quiz", "topic_id": topic.id}
    return result


def _concept_reply(app, title: str, messages) -> dict:
    """Questions about a concept from the enrichment page. Only the concept's own card is sent."""
    from brain import enrichment
    item = enrichment.find_item(app, title) if title else None
    if item is None:
        raise ValueError("unknown concept")
    material = [t for t in (item.get("explanation"), item.get("background")) if t]
    out = ask_model(app, {"mode": "chat", "messages": messages, "material": material,
                          "context": {"kind": "concept", "concept": item["title"]}})
    return {"reply": out["reply"] if out else AI_NOT_READY}


def _regenerate(app, activity, mode: str) -> dict:
    try:
        app.activities.regenerate(activity.id, mode)
    except ActivityError:
        return {"reply": "כל השאלות כבר נענו, אז אין מה להחליף. אפשר לסיים את הבוחן."}
    text = ("כתבתי את השאלות שעוד לא ענית עליהן בניסוח פשוט יותר." if mode == "clarify"
            else "החלפתי את השאלות שעוד לא ענית עליהן.")
    return {"reply": text + " תשובות שכבר נתת נשארות כמו שהן.",
            "action": {"type": "activity_updated", "activity_id": activity.id}}


def _activity_reply(app, activity, messages) -> dict:
    last = messages[-1]["text"]
    if activity.status in ("created", "in_progress"):
        if _has(last, CLARIFY_WORDS):
            return _regenerate(app, activity, "clarify")
        if _has(last, REPLACE_WORDS):
            return _regenerate(app, activity, "replace")
    answered = {k for k, v in activity.answers.items() if "score" in v}
    names = [app.repo.topics[i].name for i in activity.topic_ids if i in app.repo.topics]
    ctx = {"kind": "activity", "title": activity.content["title"], "topic": names[0] if names else "",
           "subject": app.repo.subjects[activity.subject_id].name,
           # prompts only – never the reference answers
           "items": [it["prompt"][:300] for it in activity.content["items"] if it["id"] not in answered]}
    out = ask_model(app, {"mode": "chat", "messages": messages, "context": ctx,
                          "material": topic_material(app, activity.topic_ids)})
    if out is None:
        return {"reply": AI_NOT_READY}
    intent = out.get("intent")
    if activity.status in ("created", "in_progress") and intent in ("replace_items", "clarify_items"):
        return _regenerate(app, activity, "clarify" if intent == "clarify_items" else "replace")
    return {"reply": out["reply"]}


def _project_reply(app, activity, messages) -> dict:
    if activity.type != "project":
        raise ValueError("not a project")
    c = activity.content
    ctx = {"kind": "project", "title": c["title"], "subject": app.repo.subjects[activity.subject_id].name,
           "idea": (c.get("summary_text") or "")[:800], "code": (c.get("code") or "")[:4000],
           "parts": [{"title": p["title"], "explanation": p["explanation"][:400]} for p in c.get("code_parts", [])][:12]}
    out = ask_model(app, {"mode": "chat", "messages": messages, "context": ctx, "material": []})
    if out is None:
        return {"reply": AI_NOT_READY}
    return {"reply": out["reply"]}


# ------------------------------------------------------------------ add chat (no AI call)
_FILLER = ("האם", "יש לי", "כבר", "את", "המקצוע", "מקצוע", "בשם", "שנקרא", "שקוראים לו", "קוראים לו", "להוסיף",
           "תוסיפי", "תוסיף", "חדש", "של", "על", "לי", "בבקשה", "אני רוצה", "רוצה", "קובץ", "ל")
LIST_PHRASES = ("אילו מקצועות", "איזה מקצועות", "מה המקצועות", "המקצועות שלי", "רשימת", "מה אפשר")
LIST_WORDS = {"שלום", "היי", "הי", "תודה", "עזרה", "help", "hi"}
_LEARNED = re.compile(r"למדתי\s+(?:היום\s+)?(?:על\s+)?(?:ה?נושא\s+|את\s+)?(?P<name>.+?)(?:\s+ב[-־]?\s*(?P<subj>[^\s].*?))?\s*[.!]?$")
_TOPIC = re.compile(r"^\s*(?:להוסיף\s+|תוסיפי\s+|תוסיף\s+|הוסיפי\s+)?נושא(?:\s+חדש)?\s*[:\-–]?\s*(?P<name>.+)$")


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[?!.,\"'״׳]", " ", text)).strip().casefold()


def _candidate(text: str) -> str:
    words = _norm(text).split(" ")
    filler = {w.casefold() for f in _FILLER for w in f.split(" ")}
    return " ".join(w for w in words if w and w not in filler)


# Hebrew spellings of common subject names (display names stay as they are)
ALIASES = {"פייתון": "python", "פיתון": "python", "סי שארפ": "c#", "סישארפ": "c#", "שארפ": "c#",
           "ג'אווה": "java", "ג׳אווה": "java", "גאווה": "java", "ג'אווהסקריפט": "javascript", "אס קיו אל": "sql",
           "סיקוול": "sql", "בינה מלאכותית": "ai", "אלגוריתמים": "algorithms", "מבני נתונים": "data structures"}


def _aliased(text: str) -> str:
    out = text
    for he, en in ALIASES.items():
        out = re.sub(r"(^|\s)" + re.escape(he) + r"($|\s)", lambda m, en=en: m.group(1) + en + m.group(2), out)
    return out


def match_subject(app, text: str):
    """Fuzzy: the subject named in her sentence, or None. Returns (subject, candidate)."""
    found, cand = _match_subject(app, text)
    if found is None and _aliased(_norm(text)) != _norm(text):
        found, _ = _match_subject(app, _aliased(_norm(text)))
    return found, cand


def _match_subject(app, text: str):
    subjects = list(app.repo.subjects.values())
    whole, cand = _norm(text), _candidate(text)
    for s in subjects:                              # the full name appears in what she wrote
        n = _norm(s.name)
        if n and re.search(r"(^|\s)" + re.escape(n) + r"($|\s)", whole):
            return s, cand
    if cand:
        names = {_norm(s.name): s for s in subjects}
        for n, s in names.items():
            if len(cand) >= 2 and (cand in n or (len(n) >= 3 and n in cand)):
                return s, cand
        close = difflib.get_close_matches(cand, list(names), n=1, cutoff=0.6)
        if close:
            return names[close[0]], cand
    return None, cand


def _is_list_question(text: str) -> bool:
    n = _norm(text)
    return _has(n, LIST_PHRASES) or bool(set(n.split(" ")) & LIST_WORDS)


def _subjects_list(app) -> list[dict]:
    return [{"id": x["id"], "name": x["name"]} for x in app.subject_choices()]


def add_reply(app, context: dict, messages) -> dict:
    from brain import uploads
    text = messages[-1]["text"]
    chosen = context.get("subject_id") if context.get("subject_id") in app.repo.subjects else None
    new_subject = str(context.get("new_subject") or "").strip()[:80] or None
    learned = _LEARNED.search(text)                 # "היום למדתי נושא A2A ב-AI": one sentence is enough
    if learned and not _TOPIC.match(text):
        name = learned.group("name").strip(" \"'״׳")[:120]
        subj_text = (learned.group("subj") or "").strip(" .!?")
        subject = match_subject(app, subj_text)[0] if subj_text else None
        if subject is None and not subj_text and chosen:
            subject = app.repo.subjects[chosen]
        if name and subject is not None:
            out = uploads.add_topic(app, {"name": name, "subject_id": subject.id, "new_subject": None})
            return {"reply": (f"כל הכבוד! הוספתי את הנושא \"{name}\" למקצוע {subject.name}. "
                              "אפשר לצרף קובץ עליו, ואז הבחנים ייבנו מהחומר שלך." if out["created"]
                              else f"הנושא \"{name}\" כבר קיים במקצוע {subject.name}."),
                    "action": {"type": "topic_added", "subject_id": out["subject_id"], "topic_id": out["topic_id"]}}
        if name:
            return {"reply": f"לאיזה מקצוע להוסיף את הנושא \"{name}\"? בחרי מקצוע, ואז כתבי \"נושא: {name}\".",
                    "action": {"type": "choices", "subjects": _subjects_list(app)}}
    topic = _TOPIC.match(text)
    if topic:
        name = topic.group("name").strip()[:120]
        if not (chosen or new_subject):
            return {"reply": f"לאיזה מקצוע להוסיף את הנושא \"{name}\"? כתבי את שם המקצוע.",
                    "action": {"type": "choices", "subjects": _subjects_list(app)}}
        out = uploads.add_topic(app, {"name": name, "subject_id": chosen, "new_subject": new_subject})
        subject = app.repo.subjects[out["subject_id"]].name
        return {"reply": (f"הוספתי את הנושא \"{name}\" למקצוע {subject}." if out["created"]
                          else f"הנושא \"{name}\" כבר קיים במקצוע {subject}."),
                "action": {"type": "topic_added", "subject_id": out["subject_id"], "topic_id": out["topic_id"]}}
    subject, cand = match_subject(app, text)
    if not subject and (not cand or _is_list_question(text)):
        cand = ""
    if subject:
        return {"reply": f"כן, יש לך את המקצוע {subject.name}. אפשר לצרף אליו קובץ כאן, או לכתוב \"נושא: …\".",
                "action": {"type": "subject", "subject_id": subject.id, "name": subject.name, "exists": True}}
    if cand and len(cand) <= 60:
        name = " ".join(w for w in re.sub(r"[?!.,\"״]", " ", text).split() if w.casefold() in cand.split(" "))[:80] or cand
        return {"reply": f"עוד אין לך מקצוע בשם \"{name}\". אם תצרפי קובץ, הוא ייכנס למקצוע חדש בשם הזה.",
                "action": {"type": "subject", "new_subject": name, "name": name, "exists": False}}
    names = [x["name"] for x in _subjects_list(app)]
    return {"reply": ("המקצועות שלך: " + ", ".join(names[:8]) + ". לאיזה מקצוע שייך מה שתרצי להוסיף?") if names
            else "עוד אין מקצועות. כתבי את שם המקצוע, ואז צרפי קובץ.",
            "action": {"type": "choices", "subjects": _subjects_list(app)}}


# ---------------------------------------------------------------- help bot (home page, 2026-12)
# Navigation help only: fixed answers, no AI call, nothing saved. Each answer can carry a button
# that opens the right place in the site.
HELP = [
    (("שנה א", "מקיף", "כללי", "בוחן גדול"), "subjects",
     "במקצוע משנה א' יש בוחן מקיף אחד על כל החומר, ואחריו אפשר לבחור \"רק מה שחלש\". "
     "הוא נפתח כשליד המקצוע יש ✓ \"הכל יובא\". פותחים מקצוע מ\"המקצועות שלי\"."),
    (("פרויקט",), "projects",
     "פרויקט קטן יוצרים בדף של מקצוע, בכפתור \"יצירת פרויקט קטן\". בוחרים נושא או מקבלים הצעות, "
     "מקבלים קוד עם הסבר לכל שורה, ובסוף בוחן הבנה קצר. כל הפרויקטים שלך מרוכזים ב\"פרויקטים\"."),
    (("בוחן", "בחנים", "פעילות", "פעילויות", "משחק", "תרגול"), "activities",
     "כל הבחנים והפעילויות מכל המקצועות נמצאים ב\"בחנים ופעילויות\". בתוך מקצוע יש גם כפתור \"עוד בוחן\", "
     "וכרטיס \"משחקים\" עם משחק זיכרון ודאבל."),
    (("הוסיף", "הוספה", "להוסיף", "קובץ", "להעלות", "העלאה"), "add",
     "בכפתור \"הוספה\" למעלה יש צ'אט: כותבים שם של מקצוע ומצרפים קובץ עם האטב, או כותבים \"נושא: …\"."),
    (("השתנה", "יובא", "ייבוא", "נלקח", "לקח", "וי", "✓"), "changes",
     "ב\"מה השתנה\" רואים אילו מקצועות כבר נלקחו מהמחשב, ו־✓ ליד מקצוע שנקלט עד הסוף."),
    (("התקדמות", "שליטה", "ציון", "ציונים", "גרף"), "progress",
     "ב\"התקדמות ושליטה\" רואים כמה נושאים הובנו בכל מקצוע ומה כדאי לחזק."),
    (("הישג", "הישגים", "חוזק", "חוזקות"), "achievements",
     "ב\"הישגים וחוזקות\" מופיעים ההישגים שלך, לפי התשובות שלך בלבד."),
    (("החלטה", "החלטות", "ממתין", "ממתינות", "לאשר", "אישור"), "approvals",
     "ב\"החלטות ממתינות\" יש שאלות קצרות של המערכת, למשל אם לאשר מקצוע חדש."),
    (("הרשא", "תיקי", "מקורות", "collector", "אוסף"), "system",
     "ב\"מקורות והרשאות\" רואים מאילו תיקיות המערכת לוקחת חומר ומה מצב האוסף."),
    (("הגדר", "שפה"), "settings", "ב\"הגדרות\" אפשר לשנות את ההגדרות של המערכת."),
    (("ימי למידה", "ימים"), None,
     "יום למידה הוא יום שבו ענית על לפחות שאלה אחת. קבצים שנקראו מהמחשב לא נספרים, ואין ספירת רצף."),
    (("מקצוע", "מקצועות", "נושא", "נושאים"), "subjects",
     "כל המקצועות נמצאים ב\"המקצועות שלי\". לחיצה על מקצוע פותחת את הדף שלו, ושם בתחתית אפשר לפתוח את הנושאים ואת חומרי הלימוד."),
]
VIEW_NAMES = {"subjects": "המקצועות שלי", "activities": "בחנים ופעילויות", "projects": "פרויקטים", "add": "הוספה",
              "changes": "מה השתנה", "progress": "התקדמות ושליטה", "achievements": "הישגים וחוזקות",
              "approvals": "החלטות ממתינות", "system": "מקורות והרשאות", "settings": "הגדרות"}
HELP_FALLBACK = ("אני כאן כדי לעזור להתמצא באתר. אפשר לשאול למשל: איפה הבחנים? איך יוצרים פרויקט? "
                 "איך מוסיפים קובץ? או לכתוב שם של מקצוע ואפתח אותו.")


def help_reply(app, messages) -> dict:
    text = _norm(messages[-1]["text"]) if messages else ""
    subject, _cand = match_subject(app, text) if text else (None, None)
    if subject is not None and not _has(text, ("פרויקט", "בוחן", "הוספה", "להוסיף")):
        return {"reply": f"פותחים את {subject.name}? בדף שלו יש את ההתקדמות, הצעד הבא, הנושאים והבחנים.",
                "action": {"type": "open_subject", "subject_id": subject.id, "label": f"לפתוח את {subject.name}"}}
    for words, view, answer in HELP:
        if _has(text, words):
            out = {"reply": answer}
            if view:
                out["action"] = {"type": "go", "view": view, "label": f"ל{VIEW_NAMES[view]}"}
            return out
    return {"reply": HELP_FALLBACK}
