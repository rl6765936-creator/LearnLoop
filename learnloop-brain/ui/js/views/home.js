// Home: "the world of learning". Every number here comes from data the app already loads
// (subjects with their state counts, the next step, approvals, classifications, strengths, the change log).
import { h } from "../dom.js";
import { countStates, emblem, emblemTile, emptyState, icon, identityOf, ribbonLabel, sparkle, star, stateGlyph, stateRibbon, subjectVars } from "../components.js";
import { greeting, longDate, STATE_LABELS } from "../format.js";

const STATE_ORDER = ["understood", "learning", "reinforce", "new"];
const stateName = (k) => (k === "new" ? "עדיין בלי ראיות" : STATE_LABELS[k]);

function countsOf(sub) {
  return { understood: 0, learning: 0, reinforce: 0, new: 0, ...(sub.states || countStates(sub.topicsCache)) };
}
function totals(state) {
  const t = { understood: 0, learning: 0, reinforce: 0, new: 0 };
  for (const sub of state.subjects) { const c = countsOf(sub); for (const k of STATE_ORDER) t[k] += c[k]; }
  return t;
}

// One sentence, only from what the system knows now
function summaryLine(state) {
  const n = state.subjects.length;
  if (!n) return "עוד אין מקצועות. כשחומר הלימוד הראשון יעובד, המקצועות שלך יופיעו כאן לפי התיקיות.";
  const t = totals(state);
  const topics = STATE_ORDER.reduce((sum, k) => sum + t[k], 0);
  const parts = [`${n} ${n === 1 ? "מקצוע" : "מקצועות"} ו־${topics} ${topics === 1 ? "נושא" : "נושאים"} במעקב.`];
  if (t.understood) parts.push(`${t.understood} ${t.understood === 1 ? "נושא כבר הובן" : "נושאים כבר הובנו"}.`);
  if (state.next) parts.push("יש צעד קטן אחד שכדאי לעשות.");
  return parts.join(" ");
}

function worldArt(state, actions) {
  const subs = state.subjects.slice(0, 7);
  const pos = [[80, 16], [92, 60], [52, 92], [10, 62], [20, 14], [66, 4], [34, 90]];
  return h("div", { class: "world-art", "aria-hidden": subs.length ? null : "true" },
    h("span", { class: "planet" }), h("span", { class: "ring-a" }), h("span", { class: "ring-b" }),
    subs.map((sub, i) => {
      const id = identityOf(sub.id, sub.name);
      return h("button", { class: "orbiter", style: { ...subjectVars(id), left: `${pos[i][0]}%`, top: `${pos[i][1]}%` },
        "aria-label": `כניסה לעולם של ${sub.name}`, onclick: () => actions.openSubject(sub.id) },
        emblemTile(id, 58, "on-white"));
    }),
    sparkle(22, "deco", null), star(16, "deco"), sparkle(14, "deco"), star(12, "deco"),
  );
}

function decoPositions(el) {   // decorative stars around the planet
  const spots = [["62%", "6%"], ["4%", "30%"], ["70%", "84%"], ["36%", "40%"]];
  [...el.querySelectorAll(".deco")].forEach((d, i) => { d.style.setProperty("left", spots[i][0]); d.style.setProperty("top", spots[i][1]); });
  return el;
}

function overview(state, actions) {
  const t = totals(state);
  return h("div", { class: "card" },
    h("div", { class: "section-head" }, h("div", { class: "intro" }, h("h2", {}, "תמונת הלמידה"),
      h("p", {}, "איפה כל מקצוע עומד, לפי ארבעת מצבי הידע. לחיצה על מקצוע פותחת אותו."))),
    h("div", { class: "state-tiles" }, STATE_ORDER.map((k) =>
      h("div", { class: `state-tile ${k}` }, stateGlyph(k, 24), h("b", {}, String(t[k])), h("span", {}, stateName(k))))),
    h("div", { class: "subject-rows" }, state.subjects.map((sub) => {
      const id = identityOf(sub.id, sub.name);
      return h("button", { class: "subject-row", style: subjectVars(id), onclick: () => actions.openSubject(sub.id), "aria-label": `${sub.name}: ${ribbonLabel(countsOf(sub))}` },
        h("span", { class: "who" }, emblem(id, 22), h("bdi", {}, sub.name), sub.year ? h("span", { class: "year-chip" }, sub.year) : null),
        stateRibbon(countsOf(sub)),
        h("b", {}, sub.mastery_percent === null || sub.mastery_percent === undefined ? "—" : `${sub.mastery_percent}%`));
    })));
}

export function homeView(state, actions) {
  const waiting = state.approvals.length + (state.classifications || []).length;
  return h("section", {},
    h("div", {},
      h("section", { class: "welcome", "aria-label": "ברוכה הבאה" },
        h("div", { class: "copy" },
          h("span", { class: "pill hello" }, `${greeting()} · ${longDate()}`),
          h("h1", {}, "העולם שלך", h("br"), "ללמידה"),
          h("p", { class: "lead" }, summaryLine(state)),
          h("div", { class: "actions" },
            state.next ? h("button", { class: "btn big", onclick: () => actions.startRecommended() }, "להמשיך ללמוד") : null,
            h("button", { class: "btn ghost big", onclick: () => actions.go("help") }, "איך זה עובד?"))),
        decoPositions(worldArt(state, actions)))),

    h("div", { class: "guide" }, icon("info"),
      h("span", {}, h("b", {}, "מה עושים כאן? "), "לוחצים על ", h("b", {}, "להתחיל"),
        " כדי לעשות צעד קצר אחד, או בוחרים מקצוע בסרגל שבצד כדי לראות את הנושאים שלו. כל השאר קורה לבד.")),

    waiting
      ? h("div", { class: "guide" }, icon("decisions"),
          h("span", {}, `${waiting === 1 ? "החלטה אחת ממתינה" : `${waiting} החלטות ממתינות`} לך. `),
          h("button", { class: "link", onclick: () => actions.go("approvals") }, "לבחירה"))
      : null,

    h("section", { class: "overview single", "aria-label": "תמונת הלמידה" },
      state.subjects.length
        ? overview(state, actions)
        : h("div", { class: "card" }, emptyState("עוד אין מקצועות", "המקצועות יופיעו לפי התיקיות שלך, אחרי שהחומר הראשון יעובד."))));
}
