// A small project from ALL of a subject's material (2026-12).
// 1) a short chat: pick a topic, or ask for 3 small ideas  2) the project: the idea, the code, and a
// note for every line  3) questions in the side chat  4) a short quiz (the regular activity screen).
// The code is written by AI and never counts as hers; only her answers in the quiz count.
import { h } from "../dom.js";
import { chatPanel } from "../chat.js";
import { emptyState, ghostButton, icon, identityOf, mono, primaryButton } from "../components.js";
import { codeBlock } from "./activity.js";

const pickers = new Map();         // subject id -> the picking chat (kept across re-renders)

function subjectOf(state) {
  const sub = state.subjects.find((x) => x.id === state.projectSubject);
  return sub ? { sub, id: identityOf(sub.id, sub.name) } : null;
}

function ideaCards(list, choose) {
  return h("div", { class: "proj-ideas" }, list.map((s, i) => h("button", { class: "proj-idea", type: "button", onclick: () => choose(s.title) },
    h("span", { class: "n" }, String(i + 1)), h("span", {}, h("b", {}, h("bdi", {}, s.title)), h("small", {}, h("bdi", {}, s.idea))),
    icon("arrow-left", 16))));
}

function picker(state, actions, s) {
  const sid = state.projectSubject;
  if (pickers.has(sid)) return pickers.get(sid);
  const topics = (s?.sub.topicsCache || []).map((t) => t.name);
  let panel;
  const create = async (topic) => {
    const out = await actions.projectCreate(sid, topic);
    pickers.delete(sid);                           // next project starts with a fresh chat
    return { reply: `הנה: ${out.title}.` };
  };
  const choose = (title) => panel.chat.send(title);
  const handle = async (text) => {
    if (/הצע|רעיונ|לא יודעת|תציע|תציעי/.test(text)) {
      const out = await actions.projectSuggest(sid);
      return { reply: out.reply, extra: out.suggestions?.length ? ideaCards(out.suggestions, choose) : null };
    }
    return create(text);
  };
  panel = chatPanel({ kind: "project_pick", id: sid }, actions, {
    variant: "inline", title: "על מה הפרויקט?", subtitle: "פרויקט קטן מכל החומר של המקצוע",
    intro: "כתבי נושא שתרצי לראות בפרויקט, או בקשי שלוש הצעות קצרות. הפרויקט יהיה קטן: קוד קצר, הסבר לכל שורה, ובוחן קצר בסוף.",
    chips: ["תציעי 3 רעיונות", ...topics.slice(0, 3)], handle,
  });
  pickers.set(sid, panel);
  return panel;
}

function lineNotes(part) {
  if (!part.line_notes?.length) return null;
  return h("ol", { class: "proj-lines" }, part.line_notes.map((n) => h("li", {},
    h("code", { class: "ln-code" }, n.code), h("span", { class: "ln-note" }, n.note))));
}

function projectBody(state, actions, p, s) {
  const parts = p.code_parts || [];
  const quizCount = (p.items || []).length;
  return h("div", { class: "proj-grid" },
    h("div", { class: "proj-main" },
      p.summary_text ? h("section", { class: "glass proj-card proj-idea-card" },
        h("div", { class: "proj-k" }, icon("lightbulb", 18), "הרעיון"), h("p", {}, p.summary_text)) : null,
      h("section", { class: "glass proj-card" },
        h("div", { class: "proj-k" }, icon("code", 18), "הקוד המלא",
          h("span", { class: "ai-chip" }, icon("bot", 14), "נכתב על ידי AI, לא נחשב כקוד שלך")),
        codeBlock(p.code || "")),
      parts.length ? h("section", { class: "glass proj-card" },
        h("div", { class: "proj-k" }, icon("book-open", 18), "שורה אחרי שורה"),
        h("div", { class: "proj-parts" }, parts.map((part, i) => h("article", { class: "proj-part" },
          h("h3", {}, h("span", { class: "n" }, String(i + 1)), h("bdi", {}, part.title)),
          h("p", { class: "proj-expl" }, part.explanation),
          lineNotes(part) || codeBlock(part.code))))) : null),
    h("aside", { class: "proj-aside" },
      h("div", { class: "glass proj-step" },
        h("div", { class: "proj-k" }, icon("message-circle", 18), "משהו לא ברור?"),
        h("p", {}, "אפשר לשאול על כל שורה או חלק. התשובות קצרות ומבוססות על הפרויקט הזה."),
        h("button", { class: "ghost wide", type: "button", onclick: () => actions.openChat({ kind: "project", id: p.id }) },
          icon("message-circle", 18), "לשאול על הקוד")),
      h("div", { class: "glass proj-step quiz" },
        h("div", { class: "proj-k" }, icon("list-checks", 18), "בוחן הבנה קצר"),
        h("p", {}, quizCount ? `${quizCount} שאלות על הקוד, בלי טיימר. רק התשובות שלך נספרות להבנה.` : "אין שאלות בפרויקט הזה."),
        quizCount ? primaryButton(p.status === "in_progress" ? "להמשיך בבוחן" : "אני מוכנה לבוחן", () => actions.startProjectQuiz()) : null),
      h("button", { class: "tbtn mut proj-new", type: "button", onclick: () => actions.newProject() }, icon("plus", 16), "פרויקט אחר"),
      s ? h("p", { class: "note proj-foot" }, `נשמר במרחב ${s.sub.name}. אפשר לחזור אליו מתי שתרצי.`) : null));
}

export function projectView(state, actions) {
  const s = subjectOf(state);
  if (!state.projectSubject) return h("div", { class: "glass card" }, emptyState("לא נבחר מקצוע", null, ghostButton("חזרה לבית", () => actions.go("home")), "folder-kanban", "pink"));
  const p = state.project;
  const head = h("header", { class: "proj-head glass" },
    s ? mono(s.id) : null,
    h("div", { class: "tt" }, h("small", {}, "פרויקט קטן", s ? [" · ", h("bdi", {}, s.sub.name)] : null),
      h("h1", {}, p ? h("bdi", {}, p.title) : "בונים פרויקט קטן")),
    s ? ghostButton("חזרה למקצוע", () => actions.openSubject(s.sub.id)) : null);
  if (p) return h("div", { class: "vstack proj-page" }, head, projectBody(state, actions, p, s));
  const open = state.projectOpen;
  return h("div", { class: "vstack proj-page" }, head,
    h("div", { class: "proj-pick" },
      picker(state, actions, s),
      open ? h("div", { class: "glass proj-resume" }, icon("folder-kanban", 18),
        h("span", {}, "יש פרויקט פתוח: ", h("bdi", {}, open.title)),
        ghostButton("לחזור אליו", () => actions.showProject(open))) : null));
}
