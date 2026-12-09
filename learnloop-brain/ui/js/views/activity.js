// Activity – mockup 04 (one question at a time, no pressure) and mockup 08 (finish: what changed and why).
import { h } from "../dom.js";
import { emptyState, ghostButton, icon, iconTile, identityOf, mono, primaryButton, stateChip, statePill } from "../components.js";
import { feedbackClass, percent, stateLabel, TYPE_LABELS } from "../format.js";
import { dobbleGame, memoryGame } from "../games.js";

const LETTERS = ["א", "ב", "ג", "ד", "ה", "ו", "ז", "ח"];
const KIND = { multiple_choice: ["בחירה מרובה", "sky"], match: ["התאמה", "teal"], explain: ["תשובה פתוחה", "butter"] };
const picked = new Map();          // activity:item -> chosen option (display state only, until "לבדוק")

// Light syntax coloring for the code block. Builds text nodes only – never HTML.
const KEYWORDS = new Set(("def return yield while for in if elif else import from as class with try except finally lambda not and or is None True False "
  + "public private static void int string var new using namespace async await const let function").split(" "));
export function codeBlock(code) {
  const out = [];
  for (const line of String(code).split("\n")) {
    const comment = line.search(/(#|\/\/)(?![^"']*["'][^"']*$)/);
    const body = comment >= 0 ? line.slice(0, comment) : line;
    for (const tok of body.split(/(\b[A-Za-z_]\w*\b|\b\d+\b|"[^"]*"|'[^']*')/)) {
      if (!tok) continue;
      if (KEYWORDS.has(tok)) out.push(h("span", { class: "k" }, tok));
      else if (/^\d+$/.test(tok)) out.push(h("span", { class: "n" }, tok));
      else if (/^["']/.test(tok)) out.push(h("span", { class: "n" }, tok));
      else if (/^[A-Za-z_]\w*$/.test(tok) && /^\s*\(/.test(body.slice(body.indexOf(tok) + tok.length))) out.push(h("span", { class: "f" }, tok));
      else out.push(document.createTextNode(tok));
    }
    if (comment >= 0) out.push(h("span", { class: "c" }, line.slice(comment)));
    out.push(document.createTextNode("\n"));
  }
  return h("div", { class: "code" }, out);
}

// The question text; a fenced ``` block inside it is shown as real code (2026-12-09)
function promptWithCode(prompt) {
  const parts = String(prompt).split(/```[A-Za-z#+]*\n?([\s\S]*?)```/);
  if (parts.length === 1) return h("h2", {}, prompt);
  return parts.map((p, i) => (i % 2 ? h("div", { class: "q-code" }, codeBlock(p.replace(/\n$/, ""))) : p.trim() ? h("h2", {}, p.trim()) : null));
}

// Mini project: one clear explanation per part of the code, opened with a button
function codeExplained(parts) {
  return h("details", { class: "code-explained" },
    h("summary", {}, icon("book-open"), "הסבר ברור על כל חלק בקוד"),
    h("div", { class: "inner" }, parts.map((p, i) => h("section", {},
      h("h4", {}, `${i + 1}. `, h("bdi", {}, p.title)), codeBlock(p.code), h("p", {}, p.explanation)))));
}

function subjectOfState(state) {
  const sub = state.subjects.find((x) => x.id === state.activitySubject);
  return sub ? { sub, id: identityOf(sub.id, sub.name) } : null;
}

function answerArea(a, item, actions) {
  const key = `${a.id}:${item.id}`;
  if (item.kind === "match" && a.game_style === "memory") return memoryGame(a, item, actions);
  if (item.kind === "match" && a.game_style === "dobble") return dobbleGame(a, item, actions);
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
    return { el: opts, read: () => (picked.has(key) ? picked.get(key) : null) };
  }
  if (item.kind === "match") {
    const selects = item.left.map((left) => ({ left, sel: h("select", { "aria-label": left }, h("option", { value: "" }, "—"),
      item.right.map((r) => h("option", { value: r }, r))) }));
    return { el: h("div", { class: "match" }, selects.map(({ left, sel }) => h("div", { class: "match-row" }, h("bdi", {}, left), sel))),
      read: () => selects.map(({ left, sel }) => [left, sel.value]) };
  }
  const area = h("textarea", { "aria-label": "התשובה שלך", placeholder: "כתבי במילים שלך…" });
  return { el: area, read: () => area.value.trim() || null };
}

function questionCard(state, actions, a, current, index) {
  if (!current) return h("div", { class: "qcard glass" },
    h("div", { class: "qn" }, "סיום"),
    h("h2", {}, "ענית על כל השאלות"),
    h("p", { class: "note" }, "אפשר לסיים ולראות מה השתנה בהערכה, ולמה."),
    h("div", { class: "qfoot" }, primaryButton("לסיים", () => actions.finish())));
  const input = answerArea(a, current, actions);
  const check = () => { const v = input.read(); if (v !== null) actions.answer(current.id, v); };
  const game = current.kind === "match" && (a.game_style === "memory" || a.game_style === "dobble");
  const [kind, color] = game ? [a.game_style === "memory" ? "משחק זיכרון" : "משחק דאבל", "teal"] : KIND[current.kind] || ["שאלה", "sky"];
  const pillColors = { sky: ["rgba(145,210,239,.3)", "#3D86A8"], teal: ["rgba(120,207,198,.28)", "#3E9C93"], butter: ["rgba(255,225,138,.5)", "#9A6A10"] }[color];
  return h("div", { class: "qcard glass" },
    h("div", { class: "qn" }, game ? "משחק" : `שאלה ${index + 1}`, h("span", { class: "pill", style: { background: pillColors[0], color: pillColors[1] } }, kind)),
    promptWithCode(current.prompt),
    current.code ? h("div", { class: "q-code" }, codeBlock(current.code)) : null,
    a.code ? [h("p", { class: "ai-note" }, icon("bot"), "הקוד נוצר על ידי AI ולא נחשב כקוד שכתבת"), codeBlock(a.code),
      a.code_parts ? codeExplained(a.code_parts) : null] : null,
    input.el,
    game ? h("div", { class: "qfoot" }, h("button", { class: "tbtn mut", type: "button", onclick: () => actions.finish() }, "לסיים עכשיו")) :
    h("div", { class: "qfoot" },
      current.has_hint ? h("button", { class: "tbtn", type: "button", title: "רמז משפיע על הערכת העצמאות", onclick: () => actions.hint(current.id) }, icon("lightbulb"), "רמז") : null,
      h("button", { class: "tbtn mut", type: "button", title: "צפייה בפתרון משפיעה על הערכת העצמאות", onclick: () => actions.solution(current.id) }, icon("eye"), "להראות פתרון"),
      h("button", { class: "tbtn mut", type: "button", onclick: () => actions.skip() }, icon("skip-back"), "לדלג (בלי השפעה)"),
      h("button", { class: "tbtn mut", type: "button", onclick: () => actions.finish() }, "לסיים עכשיו"),
      primaryButton("לבדוק", check)));
}

function aside(state, a, sub) {
  const done = a.items.filter((it) => state.feedback[it.id]);
  const last = done.length ? state.feedback[done[done.length - 1].id] : null;
  const good = last && feedbackClass(last.score) === "good";
  return h("div", { class: "aside" },
    h("div", { class: "fb glass" }, h("h3", {}, "השאלה הקודמת"),
      last ? h("div", { class: "ok", style: good ? null : { background: "linear-gradient(135deg,rgba(255,225,138,.45),rgba(255,173,141,.3))" } },
        h("b", { style: good ? null : { color: "#9A6A10" } }, icon(good ? "circle-check" : "target"), good ? "נכון" : "נכון בחלקו"), last.feedback)
        : h("p", { class: "note" }, "כאן יופיע משוב על התשובה הקודמת. משוב הוא תמיד הסבר, אף פעם לא ציון אדום.")),
    h("div", { class: "fb glass" }, h("h3", {}, "איך נמדדת ההבנה"),
      h("div", { class: "ind" },
        h("div", {}, h("i", { style: { background: "rgba(120,207,198,.3)", color: "#3E9C93" } }, icon("check")), "תשובה לבד: הראיה החזקה ביותר"),
        h("div", {}, h("i", { style: { background: "rgba(255,225,138,.5)", color: "#B07A14" } }, icon("lightbulb")), "אחרי רמז: נספר, במשקל נמוך יותר"),
        h("div", {}, h("i", { style: { background: "rgba(245,142,170,.2)", color: "#C2577A" } }, icon("eye")), "אחרי פתרון: עוזר ללמוד, לא נספר כהבנה"))),
    h("div", { class: "fb glass" }, h("p", { class: "note" }, "אין טיימר ואין הורדת ניקוד. אפשר לעצור ולחזור.",
      sub ? ` הבוחן נשמר במרחב ${sub.name}.` : "")));
}

const DOT_BG = { good: "#78CFC6", part: "#FFE18A", bad: "#FFAD8D" };
function quizView(state, actions) {
  const a = state.activity;
  const s = subjectOfState(state);
  const isDone = (it) => state.feedback[it.id] || it.answered;
  const index = a.items.findIndex((it) => !isDone(it));
  const current = index === -1 ? null : a.items[index];
  const answered = a.items.filter(isDone).length;
  return [
    h("div", { class: "qhead glass" },
      s ? mono(s.id) : iconTile("list-checks", "pink"),
      h("div", { class: "tt" }, h("small", {}, TYPE_LABELS[a.type] || a.type, s ? ` · ${s.sub.name}` : ""), h("h1", {}, a.title)),
      h("div", { class: "qprog" },
        h("div", { class: "lb" }, h("span", {}, current ? `שאלה ${index + 1} מתוך ${a.items.length}` : `${answered} מתוך ${a.items.length}`), h("span", {}, "בלי טיימר")),
        h("div", { class: "dots", role: "img", "aria-label": `${answered} מתוך ${a.items.length} נענו` }, a.items.map((it, i) => {
          const fb = state.feedback[it.id];
          const bg = fb ? DOT_BG[feedbackClass(fb.score)] || DOT_BG.part : it.answered ? DOT_BG.good : i === index ? "linear-gradient(90deg,#F07FA0,#FF9F7E)" : null;
          return h("i", { style: bg ? { background: bg } : null });
        }))),
      h("button", { class: "chat-open", type: "button", title: "השאלות לא ברורות? רוצה אחרות?",
        onclick: () => actions.openChat({ kind: "activity", id: a.id }) }, icon("message-circle", 18), "צ'אט")),
    h("div", { class: "qwrap" },
      h("div", { style: { display: "flex", "flex-direction": "column", gap: "18px" } },
        a.summary_text ? h("div", { class: "fb glass" }, h("p", { class: "note", style: { "font-size": "15px" } }, a.summary_text)) : null,
        questionCard(state, actions, a, current, index)),
      aside(state, a, s && s.sub))];
}

function topicName(state, topicId) {
  for (const sub of state.subjects) for (const t of sub.topicsCache || []) if (t.id === topicId) return t.name;
  return "";
}

function resultView(state, actions) {
  const r = state.result;
  const s = subjectOfState(state);
  const f = state.finished || {};
  const names = r.mastery_changes.map((c) => topicName(state, c.topic_id) || f.title || "");
  const nextName = r.next ? topicName(state, r.next.topic_id) : "";
  const chipText = (st, score) => `${stateLabel(st)}${score !== null && score !== undefined ? ` · ${percent(score)}` : ""}`;
  return h("div", { class: "res" },
    h("div", { class: "hero2 glass" },
      s ? mono(s.id, 92, "medal") : h("div", { class: "medal" }, icon("sparkles")),
      h("small", {}, TYPE_LABELS[f.type] || "פעילות", s ? ` · ${s.sub.name}` : "", f.title ? ` · ${f.title}` : ""),
      h("h1", {}, "סיימת, כל הכבוד"),
      h("p", { class: "lead" }, r.answered
        ? `התשובות שלך הוסיפו ${r.answered === 1 ? "ראיה חדשה" : `${r.answered} ראיות חדשות`}. הנה מה שהשתנה בהערכה, ולמה.`
        : "לא נוספו ראיות הפעם, וזה בסדר. אפשר לחזור לזה מתי שתרצי."),
      h("div", { class: "score" },
        h("div", {}, h("span", { class: "num" }, String(r.answered), h("small", { style: { "font-size": "16px", color: "var(--ink3)" } }, ` / ${r.total}`)), h("span", { class: "lbl" }, "שאלות שנענו")),
        h("div", {}, h("span", { class: "num" }, percent(r.average)), h("span", { class: "lbl" }, "ממוצע התשובות")),
        h("div", {}, h("span", { class: "num" }, String(r.mastery_changes.length)), h("span", { class: "lbl" }, "נושאים שההערכה שלהם עודכנה"))),
      r.mastery_changes.length ? h("div", { class: "change" }, h("h3", {}, icon("trending-up"), "עדכון הערכה"),
        r.mastery_changes.map((c, i) => [
          h("div", { class: "cr", style: i ? { "margin-top": "14px" } : null }, h("bdi", {}, names[i]),
            stateChip(c.before.state, chipText(c.before.state, c.before.score)), h("span", { class: "arr" }, "←"),
            stateChip(c.after.state, chipText(c.after.state, c.after.score))),
          h("p", { class: "why" }, c.reason)])) : null),
    h("div", { class: "colr" },
      r.mastery_changes.length ? h("div", { class: "learn glass" }, h("h3", {}, "מה למדנו מהתשובות"),
        r.mastery_changes.map((c, i) => {
          const st = c.after.state;
          const [ic, color, label] = st === "understood" ? ["sparkles", "teal", "חוזקה שעלתה"]
            : st === "reinforce" ? ["target", "peach", "כדאי לחזק"] : ["link", "sky", "ממשיכים ללמוד"];
          return h("div", { class: "li" }, iconTile(ic, color, "m"), h("div", {}, `${label}: `, h("bdi", {}, names[i]),
            h("small", {}, chipText(st, c.after.score))));
        })) : null,
      r.next ? h("div", { class: "cont nx glass" },
        h("span", { class: "tag" }, icon("sparkles"), "הצעד הבא"),
        h("h2", {}, TYPE_LABELS[r.next.activity_type] || "להמשיך", nextName ? [": ", h("bdi", {}, nextName)] : ""),
        h("p", {}, r.next.reason),
        h("div", { class: "foot" }, primaryButton("להמשיך", () => actions.startRecommended(r.next)), ghostButton("חזרה לבית", () => actions.go("home"))))
        : h("div", { class: "cont nx glass" }, h("span", { class: "tag" }, icon("sparkles"), "הצעד הבא"), h("h2", {}, "זהו להפעם"),
            h("div", { class: "foot" }, ghostButton("חזרה לבית", () => actions.go("home")))),
      h("div", { class: "glass", style: { padding: "16px 22px", "font-size": "13.5px", color: "var(--ink2)", "font-weight": "600", "line-height": "1.5" } },
        "אפשר גם לעצור כאן. זה לא משפיע על ההתקדמות", s ? `, וההצעה תחכה במרחב ${s.sub.name}.` : ".")));
}

export function activityView(state, actions) {
  if (state.result) return resultView(state, actions);
  if (!state.activity) return h("div", { class: "glass card" }, emptyState("אין פעילות פתוחה", null, ghostButton("חזרה לבית", () => actions.go("home")), "list-checks", "pink"));
  return quizView(state, actions);
}
