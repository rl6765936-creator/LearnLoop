// Quizzes and activities: every topic, with the short activities the system already offers for it.
import { h } from "../dom.js";
import { emptyState, icon, iconTile, identityOf, mono, sectionHead, subjectVars } from "../components.js";
import { percent, STATE_LABELS } from "../format.js";

const LOOK = { reinforce: ["target", "pink"], learning: ["braces", "butter"], new: ["sparkles", "sky"], understood: ["rotate-ccw", "teal"] };
const RANK = { reinforce: 0, learning: 1, new: 2, understood: 3 };

export function activitiesView(state, actions) {
  const subs = state.subjects.filter((s) => (s.topicsCache || []).length);
  return h("div", { class: "stack", style: { gap: "20px" } },
    h("header", { class: "page-head" }, h("h1", {}, "בחנים ופעילויות"),
      h("p", {}, "בוחן קצר לכל נושא, ומשחק חיזוק לנושאים שכבר נלמדו. אפשר לדלג תמיד, בלי השפעה על ההתקדמות.")),
    h("button", { class: "enrich-link glass", type: "button", onclick: () => actions.go("enrichment") }, iconTile("sparkles", "peach"),
      h("span", { class: "tx" }, h("b", {}, "העשרה"), h("span", {}, "מושגים חדשים שכדאי להכיר – פעם בשבוע, ובכל רגע בלחיצה")), icon("chevron-left", 18)),
    subs.length ? h("div", { class: "grid-2" }, subs.map((sub) => {
      const id = identityOf(sub.id, sub.name);
      const topics = [...sub.topicsCache].sort((a, b) => RANK[a.state] - RANK[b.state]);
      return h("div", { class: "panel glass", style: subjectVars(id) },
        sectionHead(h("span", { class: "row", style: { gap: "10px" } }, mono(id, 34), h("bdi", {}, sub.name)), null, "h3", `${topics.length} נושאים`),
        topics.map((t) => {
          const [ic, color] = LOOK[t.state] || LOOK.new;
          const learned = t.state === "understood" || t.state === "reinforce";
          return h("div", { class: "qi" }, iconTile(ic, color),
            h("div", { class: "tx" }, h("b", {}, h("bdi", {}, t.name), h("span", { class: `pill st-${t.state}` }, t.state === "new" ? "חדש" : STATE_LABELS[t.state])),
              h("span", {}, `${t.evidence} ראיות`, t.score !== null && t.score !== undefined ? ` · ${percent(t.score)}` : "")),
            learned ? h("button", { class: "go alt", type: "button", onclick: () => actions.startActivity(t.id, "game", "reinforce") }, "משחק") : null,
            h("button", { class: "go", type: "button", onclick: () => actions.startActivity(t.id, "quiz", t.state === "reinforce" ? "reinforce" : "learn") },
              t.state === "understood" ? "חזרה" : "בוחן"));
        }));
    })) : h("div", { class: "glass card" }, emptyState("עוד אין בחנים", "בוחן קצר מופיע כאן אחרי שמקצוע ראשון מאושר.", null, "list-checks", "butter")));
}
