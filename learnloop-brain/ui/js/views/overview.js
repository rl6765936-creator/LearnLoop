// Screens from the sidebar of the approved design: my subjects, projects, progress and mastery,
// achievements and strengths. Display only: every number comes from data the app already loads.
import { h } from "../dom.js";
import { subjectTiles } from "./activities.js";
import { bar, countStates, stateGlyph, emptyState, icon, iconTile, identityOf, mono, ORDER, quietFold, quietFolds, sectionHead, stateBar, stateLegend,
  subjectVars, textLink } from "../components.js";
import { percent, STATE_LABELS } from "../format.js";
import { badges, stateTotals, subjectCard, weekBars, workHours } from "./home.js";
import { weeklyCard } from "./today_weekly.js";
import { badgeCollection } from "./badges.js";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const page = (title, text, ...children) => h("div", { class: "vstack", style: { gap: "20px" } },
  h("header", { class: "page-head" }, h("h1", {}, title), text ? h("p", {}, text) : null), ...children);

// My subjects: every subject card, grouped by study year (the folder's year)
export function subjectsView(state, actions) {
  if (!state.subjects.length) return page("המקצועות שלי", null,
    h("div", { class: "glass card" }, emptyState("עוד אין מקצועות", "המקצועות יופיעו לפי התיקיות שלך, אחרי שהחומר הראשון יעובד.", null, "layers", "pink")));
  const years = [];
  for (const s of state.subjects) {
    const y = s.year || "";
    let g = years.find((x) => x.year === y);
    if (!g) years.push(g = { year: y, items: [] });
    g.items.push(s);
  }
  return page("המקצועות שלי", "כל מקצוע הוא מרחב למידה נפרד, לפי התיקיות שלך. לחיצה על מקצוע פותחת אותו.",
    years.map((g) => [
      years.length > 1 || g.year ? sectionHead(g.year || "ללא שנה", null, "h3", plural(g.items.length, "מקצוע", "מקצועות")) : null,
      h("div", { class: "subs" }, g.items.map((sub) => subjectCard(sub, state, actions)))]),
    h("div", {}, textLink("+ הוספת קובץ או נושא", () => actions.go("add"))));
}

// Projects: the project progress each subject already reports, and a mini project per topic
// Projects: only the subjects (logo + name). A click shows that subject's projects and the button
// to create a small project from all of its material.
let projectsOpen = null;
export function projectsView(state, actions) {
  const chosen = state.subjects.find((s) => s.id === projectsOpen);
  let panel = null;
  if (chosen) {
    const id = identityOf(chosen.id, chosen.name), p = chosen.projectCache;
    panel = h("section", { class: "panel glass qz-open", style: subjectVars(id) },
      h("div", { class: "qz-head" }, mono(id, 40), h("div", {}, h("h2", {}, h("bdi", {}, chosen.name)),
        h("small", {}, p && p.projects ? `${p.finished}/${p.projects} פרויקטים הושלמו` : "עוד אין פרויקטים במקצוע הזה")),
        h("button", { class: "qz-close", type: "button", "aria-label": "לסגור", onclick: () => { projectsOpen = null; actions.rerender(); } }, icon("x", 18))),
      p && p.projects ? h("div", { class: "track" },
        h("b", {}, h("bdi", {}, p.last_title || chosen.name)),
        h("span", {}, `${p.items_answered}/${p.items_total} שאלות הבנה נענו`),
        bar(p.items_total ? p.items_answered / p.items_total : 0)) : null,
      typeof actions.openProjectChat === "function" ? h("button", { class: "btn", type: "button", style: { marginTop: "14px" },
        onclick: () => actions.openProjectChat(chosen.id) }, icon("folder-kanban", 17), " יצירת פרויקט קטן") : null);
  }
  return page("פרויקטים", "פרויקט קטן בודק הבנה ויישום: קוד עם הסבר לכל שורה, ושאלות הבנה. הקוד לא נחשב כקוד שכתבת.",
    state.subjects.length ? subjectTiles(state.subjects, projectsOpen, (sid) => { projectsOpen = sid; actions.rerender(); })
      : h("div", { class: "glass card" }, emptyState("עוד אין מקצועות", "כשיהיה מקצוע ראשון, אפשר יהיה ליצור בו פרויקט קטן.", null, "folder-kanban", "peach")),
    panel);
}

// Progress and mastery: the overall picture and every subject's state bar
export function progressView(state, actions, extra = {}) {
  const counts = stateTotals(state);
  const total = ORDER.reduce((n, k) => n + counts[k], 0);
  const hours = workHours(state);
  return page("התקדמות", "איפה כל מקצוע עומד. ההערכה מבוססת רק על התשובות שלך.",
    weeklyCard(state, actions),
    quietFolds(
      quietFold("prog:subjects", "layers", "לפי מקצוע", plural(state.subjects.length, "מקצוע", "מקצועות"), () =>
        h("div", { class: "panel" }, state.subjects.length ? state.subjects.map((s) => {
          const id = identityOf(s.id, s.name);
          const c = { understood: 0, learning: 0, reinforce: 0, new: 0, ...(s.states || countStates(s.topicsCache)) };
          return h("button", { class: "prog-row", type: "button", style: subjectVars(id), onclick: () => actions.openSubject(s.id) },
            mono(id, 40, "sm"), h("span", { class: "nm" }, h("b", {}, h("bdi", {}, s.name)), s.year ? h("small", {}, s.year) : null),
            h("span", { class: "sb" }, stateBar(c)), h("span", { class: "pc" }, percent(s.mastery)));
        }) : emptyState("עוד אין מקצועות", null, null, "layers", "pink"))),
      quietFold("prog:map", "chart-no-axes-column", "מפת השליטה ומספרים", plural(total, "נושא", "נושאים"), () =>
        h("div", { class: "snap" },
          stateBar(counts, "big"), stateLegend(counts),
          h("div", { class: "kpis", style: { marginTop: "16px", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" } },
            ORDER.map((k) => h("div", { class: "kpi" }, h("span", { class: "l" }, stateGlyph(k, 13), k === "new" ? "חדש · אין עדיין ראיות" : STATE_LABELS[k]),
              h("span", { class: "num" }, String(counts[k])))),
            h("div", { class: "kpi" }, h("span", { class: "l" }, icon("clock", 15), "זמן עבודה השבוע"),
              h("span", { class: "num" }, hours === null ? "—" : String(hours), hours === null ? null : h("small", {}, " שע׳")))),
          h("div", { class: "mast" }, h("div", { class: "l" }, h("span", {}, "ראיות למידה השבוע"), h("span", {}, `${extra.learningDays || 0} ימי למידה החודש`)),
            weekBars(state))))));
}

// Achievements and strengths: badges from evidence and the strengths the server found
export function achievementsView(state, actions, extra = {}) {
  const list = state.strengths || [];
  return page("הישגים", "כל תג מגיע רק מהתשובות שלך, ותג שהושג נשאר שלך.",
    badgeCollection(state.badgeData)
      || h("div", { class: "ach glass" }, sectionHead("הישגים", null, "h3"), badges(state, extra.learningDays || 0)),
    quietFolds(quietFold("ach:str", "trending-up", "חוזקות לפי הראיות", list.length ? plural(list.length, "חוזקה", "חוזקות") : "", () =>
      h("div", { class: "ach" }, list.length ? list.map((x) => h("div", { class: "str" },
        h("span", { class: "m" }, icon("trending-up", 16)), h("span", {}, x.text),
        h("span", { class: "v" }, x.average !== undefined && x.average !== null ? percent(x.average) : x.count ? `${x.count} ראיות` : "")))
        : h("p", { class: "note" }, "חוזקות מופיעות כאן כשיש מספיק ראיות מהתשובות שלך – לא מחמאות אוטומטיות.")))));
}
