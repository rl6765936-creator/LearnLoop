"""Every question that talks about code must SHOW that code (user request 2026-12-09: a recursion
quiz asked about "function A" that was never shown). A question is fine when it carries its own
`code`, has a fenced code block in the prompt, or belongs to an activity that shows code (a project).
Otherwise it is generated again once; questions that still miss their code are dropped."""

from __future__ import annotations

import re

# Words that point at code the reader is supposed to see
REFERS = re.compile(
    r"(הפונקציה|פונקציה\s+[A-Za-z_]\w*|הקוד|בקוד|קטע\s+הקוד|התוכנית|התכנית|המחלקה|השיטה|המתודה|המשתנה|"
    r"הלולאה|הפלט|ידפיס|תדפיס|יודפס|בשורה\s+\d|"
    r"\bfunction\s+[A-Za-z_]|\bthe\s+(following\s+)?code\b|\bthis\s+code\b|\bthe\s+function\b|\bmethod\s+[A-Za-z_]|"
    r"\bclass\s+[A-Z]\w*|\bvariable\s+[a-z_]\w*|\boutput\b|\bprints?\b|\bline\s+\d)",
    re.IGNORECASE)
CODE_KINDS = {"explain_code", "predict_change", "find_error"}
FENCE = re.compile(r"```|\n {4}\S|\b(def|class|int|void|public|return|for|while)\b[^\n]*[({;:]\s*$", re.MULTILINE)

RULE = ("EVERY item that mentions code (a function, method, variable, loop, output, 'the code', a line) MUST "
        "include the COMPLETE code it talks about in the item's `code` field (plain code, no backticks), short and "
        "runnable. Never refer to a function or code (e.g. 'function A') that is not shown in that item's `code`.")


def missing_code(item: dict, activity_code: str | None = None) -> bool:
    if (item.get("code") or "").strip() or (activity_code or "").strip():
        return False
    prompt = item.get("prompt", "")
    if FENCE.search(prompt):
        return False
    return item.get("kind") in CODE_KINDS or bool(REFERS.search(prompt))


def ensure_code(generate, spec: dict, validate) -> dict:
    """generate(spec) -> content. One retry for items that talk about code without showing it."""
    spec = dict(spec, code_rule=RULE)
    content = generate(spec)
    validate(content)
    bad = [it for it in content.get("items", []) if missing_code(it, content.get("code"))]
    if bad:
        retry = generate(dict(spec, missing_code_in=[it.get("prompt", "")[:300] for it in bad]))
        validate(retry)
        good_retry = [it for it in retry.get("items", []) if not missing_code(it, retry.get("code"))]
        if len(good_retry) >= len(content.get("items", [])) - len(bad) and good_retry:
            content = retry if not any(missing_code(it, retry.get("code")) for it in retry["items"]) \
                else dict(retry, items=good_retry)
        else:
            content = dict(content, items=[it for it in content["items"] if it not in bad])
    return content
