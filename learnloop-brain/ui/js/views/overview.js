// Screens from the sidebar of the approved design: my subjects, projects, progress and mastery,
// achievements and strengths. Display only: every number comes from data the app already loads.
import { h } from "../dom.js";
import { bar, countStates, stateGlyph, emptyState, icon, iconTile, identityOf, mono, ORDER, sectionHead, stateBar, stateLegend,
  subjectVars, textLink } from "../components.js";
import { percent, STATE_LABELS } from "../format.js";
import { badges, stateTotals, subjectCard, weekBars, workHours } from "./home.js";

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
export function projectsView(state, actions) {
  const rows = state.subjects.map((s) => ({ s, p: s.projectCache, id: identityOf(s.id, s.name) }));
  const withProjects = rows.filter((r) => r.p && r.p.projects);
  const ideas = state.subjects.flatMap((s) => (s.topicsCache || []).filter((t) => t.state === "learning" || t.state === "reinforce")
    .slice(0, 2).map((t) => ({ s, t }))).slice(0, 6);
  return page("פרויקטים", "פרויקט קטן בודק הבנה ויישום: קוד שנוצר על ידי AI, הסבר לכל חלק, ושאלות הבנה. הקוד לא נחשב כקוד שכתבת.",
    h("div", { class: "panel glass" }, sectionHead("הפרויקטים שלך", null, "h3"),
      withProjects.length ? withProjects.map(({ s, p, id }) => h("div", { class: "track", style: subjectVars(id) },
        h("div", { class: "row", style: { gap: "10px", alignItems: "center" } }, mono(id, 36, "sm"),
          h("b", {}, h("bdi", {}, p.last_title || s.name)), h("span", { class: "lang" }, h("bdi", {}, s.name))),
        h("span", {}, `${p.finished}/${p.projects} הושלמו · ${p.items_answered}/${p.items_total} שאלות הבנה נענו`),
        bar(p.items_total ? p.items_answered / p.items_total : 0)))
        : emptyState("עוד אין פרויקטים", "מיני־פרויקט אפשר לפתוח מכל נושא בלמידה, כאן למטה או בתוך המקצוע.", null, "folder-kanban", "peach")),
    h("div", { class: "panel glass" }, sectionHead("רעיונות למיני־פרויקט", null, "h3", "לפי נושאים בלמידה"),
      ideas.length ? ideas.map(({ s, t }) => h("div", { class: "qi" }, iconTile("code", t.state === "reinforce" ? "pink" : "butter"),
        h("div", { class: "tx" }, h("b", {}, h("bdi", {}, t.name)), h("span", {}, h("bdi", {}, s.name), ` · ${STATE_LABELS[t.state]}`)),
        h("button", { class: "go", type: "button", onclick: () => actions.startActivity(t.id, "project", "mini_project") }, "מיני־פרויקט")))
        : h("p", { class: "note" }, "כשיהיו נושאים בלמידה, יופיעו כאן רעיונות לפרויקט קטן.")));
}

// Progress and mastery: the overall picture and every subject's state bar
export function progressView(state, actions, extra = {}) {
  const counts = stateTotals(state);
  const total = ORDER.reduce((n, k) => n + counts[k], 0);
  const hours = workHours(state);
  return page("התקדמות ושליטה", "איפה כל מקצוע עומד לפי ארבעת מצבי הידע. ההערכה מבוססת רק על התשובות שלך.",
    h("div", { class: "snap glass" },
      sectionHead("מפת השליטה שלך", null, "h3", plural(total, "נושא", "נושאים")),
      stateBar(counts, "big"), stateLegend(counts),
      h("div", { class: "kpis", style: { marginTop: "16px", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" } },
        ORDER.map((k) => h("div", { class: "kpi" }, h("span", { class: "l" }, stateGlyph(k, 13), k === "new" ? "חדש · אין עדיין ראיות" : STATE_LABELS[k]),
          h("span", { class: "num" }, String(counts[k])))),
        h("div", { class: "kpi" }, h("span", { class: "l" }, icon("clock", 15), "זמן עבודה השבוע"),
          h("span", { class: "num" }, hours === null ? "—" : String(hours), hours === null ? null : h("small", {}, " שע׳")))),
      h("div", { class: "mast" }, h("div", { class: "l" }, h("span", {}, "ראיות למידה השבוע"), h("span", {}, `${extra.learningDays || 0} ימי למידה החודש`)),
        weekBars(state))),
    h("div", { class: "panel glass" }, sectionHead("לפי מקצוע", null, "h3"),
      state.subjects.length ? state.subjects.map((s) => {
        const id = identityOf(s.id, s.name);
        const c = { understood: 0, learning: 0, reinforce: 0, new: 0, ...(s.states || countStates(s.topicsCache)) };
        return h("button", { class: "prog-row", type: "button", style: subjectVars(id), onclick: () => actions.openSubject(s.id) },
          mono(id, 40, "sm"), h("span", { class: "nm" }, h("b", {}, h("bdi", {}, s.name)), s.year ? h("small", {}, s.year) : null),
          h("span", { class: "sb" }, stateBar(c)), h("span", { class: "pc" }, percent(s.mastery)));
      }) : emptyState("עוד אין מקצועות", null, null, "layers", "pink")));
}

// Achievements and strengths: badges from evidence and the strengths the server found
export function achievementsView(state, actions, extra = {}) {
  const list = state.strengths || [];
  return page("הישגים וחוזקות", "הישגים מגיעים רק מראיות: נושאים שהובנו, פרויקטים שהושלמו וימי למידה. בלי נקודות ובלי רצפים.",
    h("div", { class: "ach glass" }, sectionHead("הישגים", null, "h3"), badges(state, extra.learningDays || 0)),
    h("div", { class: "ach glass" }, sectionHead("חוזקות לפי הראיות", null, "h3"),
      list.length ? list.map((x) => h("div", { class: "str" },
        h("span", { class: "m" }, icon("trending-up", 16)), h("span", {}, x.text),
        h("span", { class: "v" }, x.average !== undefined && x.average !== null ? percent(x.average) : x.count ? `${x.count} ראיות` : "")))
        : h("p", { class: "note" }, "חוזקות מופיעות כאן כשיש מספיק ראיות מהתשובות שלך – לא מחמאות אוטומטיות.")));
}
