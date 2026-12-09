// Activity – mockup 04 (one question at a time, no pressure) and mockup 08 (finish: what changed and why).
import { h } from "../dom.js";
import { emptyState, icon, iconTile, identityOf, mono, primaryButton, subjectVars } from "../components.js";
import { feedbackClass, percent, stateLabel, TYPE_LABELS } from "../format.js";

const LETTERS = ["א", "ב", "ג", "ד", "ה", "ו", "ז", "ח"];
const KIND = { multiple_choice: "בחירה מרובה", match: "התאמה", explain: "תשובה פתוחה" };
const picked = new Map();          // activity:item -> chosen option (display state only, until "לבדוק")

// Light syntax coloring for the code block. Builds text nodes only – never HTML.
const KEYWORDS = new Set(("def return yield while for in if elif else import from as class with try except finally lambda not and or is None True False "
  + "public private static void int string var new using namespace async await const let function").split(" "));
function codeBlock(code) {
  const out = [];
  for (const line of String(code).split("\n")) {
    const comment = line.search(/(#|\/\/)(?![^"']*["'][^"']*$)/);
    const body = comment >= 0 ? line.slice(0, comment) : line;
    for (const tok of body.split(/(\b[A-Za-z_]\w*\b|\b\d+\b|"[^"]*"|'[^']*')/)) {
      if (!tok) continue;
      if (KEYWORDS.has(tok)) out.push(h("span", { class: "k" }, tok));
      else if (/^\d+$/.test(tok)) out.push(h("span", { class: "n" }, tok));
      else if (/^["']/.test(tok)) out.push(h("span", { class: "s" }, tok));
      else if (/^[A-Za-z_]\w*$/.test(tok) && /^\s*\(/.test(body.slice(body.indexOf(tok) + tok.length))) out.push(h("span", { class: "f" }, tok));
      else out.push(document.createTextNode(tok));
    }
    if (comment >= 0) out.push(h("span", { class: "c" }, line.slice(comment)));
    out.push(document.createTextNode("\n"));
  }
  return h("pre", { class: "code" }, out);
}

// Mini project: one clear explanation per part of the code, opened with a button.
function codeExplained(parts) {
  return h("details", { class: "code-explained" },
    h("summary", {}, icon("book-open", 16), "הסבר ברור על כל חלק בקוד"),
    h("div", { class: "inner" }, parts.map((p, i) => h("section", { class: "code-part" },
      h("h4", {}, `${i + 1}. `, h("bdi", {}, p.title)),
      codeBlock(p.code),
      h("p", {}, p.explanation)))));
}

function subjectOfState(state) {
  const sub = state.subjects.find((x) => x.id === state.activitySubject);
  return sub ? { sub, id: identityOf(sub.id, sub.name) } : null;
}

function answerArea(a, item) {
  const key = `${a.id}:${item.id}`;
  if (item.kind === "multiple_choice") {
    const opts = h("div", { class: "opts", role: "radiogroup", "aria-label": item.prompt }, item.options.map((opt, i) => {
      const sel = picked.get(key) === i;
      return h("button", { class: `opt${sel ? " sel" : ""}`, type: "button", role: "radio", "aria-checked": sel ? "true" : "false",
        onclick: (e) => {
          picked.set(key, i);
          for (const b of opts.children) { b.classList.remove("sel"); b.setAttribute("aria-checked", "false"); }
          e.currentTarget.classList.add("sel"); e.currentTarget.setAttribute("aria-checked", "true");
        } }, h("span", { class: "l" }, LETTERS[i] || String(i + 1)), h("bdi", {}, opt));
    }));
    return { el: opts, read: () => picked.has(key) ? picked.get(key) : null };
  }
  if (item.kind === "match") {
    const selects = item.left.map((left) => ({ left, sel: h("select", { "aria-label": left }, h("option", { value: "" }, "—"),
      item.right.map((r) => h("option", { value: r }, r))) }));
    return { el: h("div", { class: "match" }, selects.map(({ left, sel }) => h("div", { class: "match-row" }, h("bdi", {}, left), sel))),
      read: () => selects.map(({ left, sel }) => [left, sel.value]) };
  }
  const area = h("textarea", { "aria-label": "התשובה שלך", placeholder: "כתבי במילים שלך…" });
  return { el: h("div", { class: "open-answer" }, area), read: () => area.value.trim() || null };
}

function questionCard(state, actions, a, current, index) {
  if (!current) {
    return h("div", { class: "qcard glass" },
      h("div", { class: "qdone" }, iconTile("circle-check", "teal"), h("h2", {}, "ענית על כל השאלות"),
        h("p", { class: "note" }, "אפשר לסיים ולראות מה השתנה בהערכה, ולמה.")),
      h("div", { class: "qfoot" }, primaryButton("לסיים", () => actions.finish())));
  }
  const input = answerArea(a, current);
  const check = () => { const v = input.read(); if (v !== null) actions.answer(current.id, v); };
  return h("div", { class: "qcard glass" },
    h("div", { class: "qn" }, `שאלה ${index + 1}`, h("span", { class: "pill sky" }, KIND[current.kind] || "שאלה")),
    h("h2", {}, h("bdi", {}, current.prompt)),
    a.code ? [h("p", { class: "ai-note" }, icon("bot", 15), "הקוד נוצר על ידי AI ולא נחשב כקוד שכתבת"), codeBlock(a.code),
      a.code_parts ? codeExplained(a.code_parts) : null] : null,
    input.el,
    h("div", { class: "qfoot" },
      current.has_hint ? h("button", { class: "tbtn", type: "button", onclick: () => actions.hint(current.id),
        title: "רמז משפיע על הערכת העצמאות" }, icon("lightbulb", 17), "רמז") : null,
      h("button", { class: "tbtn mut", type: "button", onclick: () => actions.solution(current.id),
        title: "צפייה בפתרון משפיעה על הערכת העצמאות" }, icon("eye", 17), "להראות פתרון"),
      h("button", { class: "tbtn mut", type: "button", onclick: () => actions.skip() }, icon("skip-back", 17), "לדלג (בלי השפעה)"),
      h("button", { class: "tbtn mut", type: "button", onclick: () => actions.finish() }, "לסיים עכשיו"),
      primaryButton("לבדוק", check)));
}

function sidePanel(state, a, sub) {
  const done = a.items.filter((it) => state.feedback[it.id]);
  const last = done.length ? state.feedback[done[done.length - 1].id] : null;
  const good = last && feedbackClass(last.score) === "good";
  return h("div", { class: "qside" },
    h("div", { class: "fb glass" }, h("h3", {}, "השאלה הקודמת"),
      last ? h("div", { class: `ok ${good ? "good" : "part"}` },
        h("b", {}, icon(good ? "circle-check" : "target", 17), good ? "נכון" : "נכון בחלקו"), last.feedback)
        : h("p", { class: "note" }, "כאן יופיע משוב על התשובה הקודמת. משוב הוא תמיד הסבר, אף פעם לא ציון אדום.")),
    h("div", { class: "fb glass" }, h("h3", {}, "איך נמדדת ההבנה"),
      h("div", { class: "ind" },
        h("div", {}, h("i", { class: "i1" }, icon("check", 15)), "תשובה לבד: הראיה החזקה ביותר"),
        h("div", {}, h("i", { class: "i2" }, icon("lightbulb", 15)), "אחרי רמז: נספר, במשקל נמוך יותר"),
        h("div", {}, h("i", { class: "i3" }, icon("eye", 15)), "אחרי פתרון: עוזר ללמוד, לא נספר כהבנה"))),
    h("div", { class: "fb glass" }, h("p", { class: "note" }, "אין טיימר ואין הורדת ניקוד. אפשר לעצור ולחזור.",
      sub ? [" הבוחן נשמר במרחב ", h("bdi", {}, sub.name), "."] : "")));
}

function quizView(state, actions) {
  const a = state.activity;
  const s = subjectOfState(state);
  const isDone = (it) => state.feedback[it.id] || it.answered;
  const index = a.items.findIndex((it) => !isDone(it));
  const current = index === -1 ? null : a.items[index];
  const answered = a.items.filter(isDone).length;
  return h("div", { class: "stack", style: { gap: "22px", ...(s ? subjectVars(s.id) : {}) } },
    h("header", { class: "qhead glass", "data-key": `activity:${a.id}` },
      s ? mono(s.id, 52) : iconTile("list-checks", "pink"),
      h("div", { class: "tt" }, h("small", {}, TYPE_LABELS[a.type] || a.type, s ? [" · ", h("bdi", {}, s.sub.name)] : ""),
        h("h1", {}, h("bdi", {}, a.title))),
      h("div", { class: "qprog" },
        h("div", { class: "lb" }, h("span", {}, current ? `שאלה ${index + 1} מתוך ${a.items.length}` : `${answered} מתוך ${a.items.length}`),
          h("span", {}, "בלי טיימר")),
        h("div", { class: "dots", role: "img", "aria-label": `${answered} מתוך ${a.items.length} נענו` }, a.items.map((it, i) => {
          const fb = state.feedback[it.id];
          return h("i", { class: fb ? feedbackClass(fb.score) : it.answered ? "good" : i === index ? "cur" : "" });
        })))),
    h("div", { class: "qwrap" },
      h("div", { class: "stack", style: { gap: "18px" } },
        a.summary_text ? h("div", { class: "reading glass" }, h("p", {}, a.summary_text)) : null,
        questionCard(state, actions, a, current, index)),
      sidePanel(state, a, s && s.sub)));
}

function topicName(state, topicId) {
  for (const sub of state.subjects) for (const t of sub.topicsCache || []) if (t.id === topicId) return t.name;
  return "";
}
function chip(st, score) {
  const ic = { understood: "circle-check", learning: "loader", reinforce: "target", new: "sparkles" }[st] || "sparkles";
  return h("span", { class: `state-chip st-${st}` }, icon(ic, 18), stateLabel(st), score !== null && score !== undefined ? ` · ${percent(score)}` : "");
}

function resultView(state, actions) {
  const r = state.result;
  const s = subjectOfState(state);
  const f = state.finished || {};
  const names = r.mastery_changes.map((c) => topicName(state, c.topic_id) || f.title || "");
  const nextName = r.next ? topicName(state, r.next.topic_id) : "";
  return h("div", { class: "res", style: s ? subjectVars(s.id) : {} },
    h("div", { class: "done glass" },
      h("div", { class: "halo", "data-glow": "" }, s ? s.id.mono : icon("sparkles", 44)),
      h("span", { class: "k" }, [TYPE_LABELS[f.type] || "פעילות", f.title ? [" · ", h("bdi", {}, f.title)] : "", s ? [" · ", h("bdi", {}, s.sub.name)] : ""]),
      h("h1", {}, "סיימת, כל הכבוד"),
      h("p", {}, r.answered
        ? `התשובות שלך הוסיפו ${r.answered === 1 ? "ראיה חדשה" : `${r.answered} ראיות חדשות`}. הנה מה שהשתנה בהערכה, ולמה.`
        : "לא נוספו ראיות הפעם, וזה בסדר. אפשר לחזור לזה מתי שתרצי."),
      h("div", { class: "nums" },
        h("div", {}, h("span", { class: "num" }, String(r.answered), h("small", {}, ` / ${r.total}`)), h("span", {}, "שאלות שנענו")),
        h("div", {}, h("span", { class: "num" }, percent(r.average)), h("span", {}, "ממוצע התשובות")),
        h("div", {}, h("span", { class: "num" }, String(r.mastery_changes.length)), h("span", {}, "נושאים שההערכה שלהם עודכנה"))),
      r.mastery_changes.length ? h("div", { class: "chg" },
        h("h3", {}, icon("trending-up", 18), "עדכון הערכה"),
        r.mastery_changes.map((c, i) => h("div", { class: "item" },
          h("div", { class: "ln" }, h("b", {}, h("bdi", {}, names[i])), chip(c.before.state, c.before.score), h("span", { class: "arr" }, "←"),
            chip(c.after.state, c.after.score)),
          h("p", {}, c.reason)))) : null),
    h("div", { class: "stack", style: { gap: "22px" } },
      r.mastery_changes.length ? h("div", { class: "learned glass" }, h("h3", {}, "מה למדנו מהתשובות"),
        r.mastery_changes.map((c, i) => {
          const st = c.after.state;
          const [ic, color, label] = st === "understood" ? ["sparkles", "teal", "חוזקה שעלתה"]
            : st === "reinforce" ? ["target", "pink", "מצאנו מה כדאי לחזק"] : ["link", "sky", "ממשיכים ללמוד"];
          return h("div", { class: "lrn" }, iconTile(ic, color), h("div", {},
            h("b", {}, `${label}: `, h("bdi", {}, names[i])),
            h("span", {}, `${stateLabel(st)}${c.after.score !== null && c.after.score !== undefined ? ` · ${percent(c.after.score)}` : ""}`)));
        })) : null,
      r.next ? h("div", { class: "nextbig tinted glass" },
        h("span", { class: "tag" }, icon("sparkles", 14), "הצעד הבא"),
        h("h2", {}, TYPE_LABELS[r.next.activity_type] || "להמשיך", nextName ? [": ", h("bdi", {}, nextName)] : ""),
        h("p", {}, r.next.reason),
        h("div", { class: "foot" },
          primaryButton("להמשיך", () => actions.startRecommended(r.next)),
          h("button", { class: "btn ghost", type: "button", onclick: () => actions.go("home") }, "חזרה לבית")))
        : h("div", { class: "nextbig glass" }, h("h2", {}, "זהו להפעם"),
            h("div", { class: "foot" }, h("button", { class: "btn ghost", type: "button", onclick: () => actions.go("home") }, "חזרה לבית"))),
      h("div", { class: "whisper glass" }, "אפשר גם לעצור כאן. זה לא משפיע על ההתקדמות",
        s ? [", וההצעה תחכה במרחב ", h("bdi", {}, s.sub.name), "."] : ".")));
}

export function activityView(state, actions) {
  if (state.result) return resultView(state, actions);
  if (!state.activity) return h("div", { class: "glass card" }, emptyState("אין פעילות פתוחה", null,
    h("button", { class: "btn ghost", type: "button", onclick: () => actions.go("home") }, "חזרה לבית"), "list-checks", "pink"));
  return quizView(state, actions);
}
