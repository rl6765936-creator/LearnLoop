// Quizzes and activities: only the subjects that have quizzes waiting. A click on a subject opens
// its quizzes (topics that still need work first). Learned topics stay one click further away.
import { h } from "../dom.js";
import { emptyState, icon, iconTile, identityOf, mono, statePill, subjectVars } from "../components.js";
import { percent } from "../format.js";
import { quickPractice } from "./drill.js";

const LOOK = { reinforce: ["target", "pink"], learning: ["braces", "butter"], new: ["sparkles", "sky"], understood: ["rotate-ccw", "teal"] };
const RANK = { reinforce: 0, learning: 1, new: 2, understood: 3 };
let openId = null;            // the subject whose quizzes are open (kept while the app is open)
let showLearned = false;

const waiting = (sub) => (sub.topicsCache || []).filter((t) => t.state !== "understood");
const waitingCount = (sub) => (sub.yearA ? (waiting(sub).length ? 1 : 0) : waiting(sub).length);

function quizRow(t, actions) {
  const [ic, color] = LOOK[t.state] || LOOK.new;
  return h("div", { class: "qi" }, iconTile(ic, color),
    h("div", { class: "tx" }, h("b", {}, h("bdi", {}, t.name), " ", statePill(t.state)),
      h("span", {}, t.score !== null && t.score !== undefined ? percent(t.score) : "עוד לא נבדק")),
    h("button", { class: "go alt", type: "button", onclick: () => (actions.startGame ? actions.startGame(t.id, "memory")
      : actions.startActivity(t.id, "game", "reinforce")) }, "משחק"),
    h("button", { class: "go", type: "button", onclick: () => actions.startActivity(t.id, "quiz", t.state === "reinforce" ? "reinforce" : "learn") },
      t.state === "understood" ? "חזרה" : "בוחן"));
}

function subjectQuizzes(sub, actions) {
  const id = identityOf(sub.id, sub.name);
  const topics = [...(sub.topicsCache || [])].sort((a, b) => RANK[a.state] - RANK[b.state] || a.name.localeCompare(b.name));
  const open = topics.filter((t) => t.state !== "understood"), learned = topics.filter((t) => t.state === "understood");
  const head = h("div", { class: "qz-head" }, mono(id, 40), h("div", {}, h("h2", {}, h("bdi", {}, sub.name)),
    h("small", {}, sub.yearA ? "מקצוע משנה א': בוחן מקיף אחד על כל החומר" : `${open.length} בחנים מחכים`)),
    h("button", { class: "qz-close", type: "button", "aria-label": "לסגור", onclick: () => { openId = null; actions.rerender(); } }, icon("x", 18)));
  if (sub.yearA) {
    return h("section", { class: "panel glass qz-open", style: subjectVars(id) }, head,
      h("p", { class: "note" }, "כאן אין בוחן לכל נושא. הבוחן המקיף, והבוחן על מה שחלש, נמצאים בדף של המקצוע."),
      h("button", { class: "btn", type: "button", onclick: () => actions.openSubject(sub.id) }, "לבוחן המקיף ", icon("arrow-left", 16)),
      quickPractice(sub.id, actions, "in-panel"));
  }
  return h("section", { class: "panel glass qz-open", style: subjectVars(id) }, head,
    open.length ? open.map((t) => quizRow(t, actions)) : h("p", { class: "note" }, "אין בחנים שמחכים. כל הנושאים הובנו."),
    learned.length ? (showLearned
      ? [h("div", { class: "qz-sep" }, "נושאים שהובנו, לחזרה"), learned.map((t) => quizRow(t, actions))]
      : h("button", { class: "qz-more", type: "button", onclick: () => { showLearned = true; actions.rerender(); } },
          `להציג גם ${learned.length} נושאים שהובנו`)) : null,
    quickPractice(sub.id, actions, "in-panel"));
}

// Subject tiles: only the logo and the name. A click opens (or closes) that subject below.
export function subjectTiles(subs, openNow, onPick) {
  return h("div", { class: "qz-subjects" }, subs.map((sub) => {
    const id = identityOf(sub.id, sub.name), on = sub.id === openNow;
    return h("button", { class: `qz-tile glass${on ? " on" : ""}`, type: "button", style: subjectVars(id), "aria-expanded": String(on),
      onclick: () => onPick(on ? null : sub.id) }, mono(id, 38), h("b", {}, h("bdi", {}, sub.name)), icon("chevron-left", 18));
  }));
}

export function activitiesView(state, actions) {
  const subs = state.subjects.filter((s) => waitingCount(s) > 0);
  const chosen = state.subjects.find((s) => s.id === openId);
  return h("div", { class: "vstack", style: { gap: "20px" } },
    h("header", { class: "page-head" }, h("h1", {}, "בחנים ופעילויות"),
      h("p", {}, "רק מקצועות שיש בהם בחנים שמחכים לך. לחיצה על מקצוע מציגה את הבחנים שלו.")),
    subs.length ? subjectTiles(subs, openId, (id) => { openId = id; showLearned = false; actions.rerender(); })
      : h("div", { class: "glass card" }, emptyState("אין בחנים שמחכים", "כשיהיה נושא שכדאי לבדוק, המקצוע שלו יופיע כאן.", null, "list-checks", "butter")),
    chosen ? subjectQuizzes(chosen, actions) : null,
    h("button", { class: "enrich-link glass", type: "button", onclick: () => actions.go("enrichment") }, iconTile("sparkles", "peach"),
      h("span", { class: "tx" }, h("b", {}, "העשרה"), h("span", {}, "מושגים חדשים שכדאי להכיר – פעם בשבוע, ובכל רגע בלחיצה")), icon("chevron-left", 18)));
}
