// Home – mockup 01. Every number on this screen comes from data the system already has.
import { h } from "../dom.js";
import { bar, countStates, emptyState, icon, iconTile, identityOf, mono, ORDER, primaryButton, sectionHead, stateBar,
  stateLegend, subjectVars, textLink } from "../components.js";
import { greeting, longDate, percent, STATE_LABELS, TYPE_LABELS } from "../format.js";

function subjectOf(state, topicId) {
  for (const sub of state.subjects) for (const t of (sub.topicsCache || [])) if (t.id === topicId) return { sub, topic: t };
  return null;
}
const allTopics = (state) => state.subjects.flatMap((sub) => (sub.topicsCache || []).map((t) => ({ t, sub })));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const waitingOf = (state) => state.approvals.length + (state.classifications || []).length;

// One short sentence built only from what the system knows right now
function summaryLine(state) {
  const n = state.subjects.length;
  const topics = state.subjects.reduce((sum, x) => sum + (x.topics || 0), 0);
  if (!n) return "עוד אין מקצועות. כשחומר הלימוד הראשון יעובד ותאשרי אותו, הם יופיעו כאן.";
  if (state.next) return `הכנו לך צעד אחד קצר להמשך, בלי לחץ. ${plural(n, "מקצוע", "מקצועות")} ו־${plural(topics, "נושא", "נושאים")} במעקב.`;
  return `${plural(n, "מקצוע", "מקצועות")} ו־${plural(topics, "נושא", "נושאים")} במעקב. אין כרגע משהו דחוף.`;
}

function greet(state, actions) {
  const waiting = waitingOf(state);
  const topics = state.subjects.reduce((sum, x) => sum + (x.topics || 0), 0);
  return h("div", { class: "greet" },
    h("span", { class: "date" }, longDate()),
    h("h1", {}, `${greeting()},`, h("br"), h("em", {}, "ממשיכים מאיפה שעצרת")),
    h("p", {}, summaryLine(state)),
    h("div", { class: "plan" },
      h("div", {}, icon("layers", 17), plural(state.subjects.length, "מקצוע", "מקצועות")),
      h("div", {}, icon("book-open", 17), plural(topics, "נושא", "נושאים")),
      waiting ? h("button", { type: "button", onclick: () => actions.go("approvals") }, icon("inbox", 17), plural(waiting, "החלטה ממתינה", "החלטות ממתינות"))
        : h("div", {}, icon("circle-check", 17), "אין החלטות ממתינות")));
}

// "המשך ללמוד" – the one tinted-glass card of the screen
function continueCard(state, actions) {
  const next = state.next;
  if (!next) {
    return h("div", { class: "cont tinted glass" },
      h("div", { class: "row1" }, h("span", { class: "tag" }, icon("sparkles", 14), "הצעד הבא")),
      emptyState("אין כרגע הצעה", "כשיתווסף חומר לימוד, תופיע כאן הצעה קצרה אחת.", null, "sparkles", "butter"));
  }
  const found = subjectOf(state, next.topic_id);
  const sub = found ? found.sub : state.subjects.find((x) => x.id === next.subject_id);
  const id = sub ? identityOf(sub.id, sub.name) : null;
  const what = next.action === "continue" ? "להמשיך את הפעילות" : (TYPE_LABELS[next.activity_type] || next.activity_type);
  const topics = (sub && sub.topicsCache) || [];
  const shown = topics.slice(0, 8);
  const counts = countStates(topics);
  return h("div", { class: "cont tinted glass", style: id ? subjectVars(id) : {} },
    h("div", { class: "row1" },
      h("span", { class: "tag" }, icon("play", 14), next.action === "continue" ? "המשך ללמוד" : "הצעד הבא"),
      sub ? h("bdi", { class: "lang" }, sub.name) : null),
    h("h2", {}, found ? [h("bdi", {}, found.topic.name), " · "] : "", what),
    h("p", { class: "sub" }, next.reason),
    shown.length ? h("div", { class: "steps", role: "img", "aria-label": `${counts.understood} מתוך ${topics.length} נושאים הובנו` },
      shown.map((t) => h("i", { class: t.state === "understood" ? "d" : t.state === "learning" || t.state === "reinforce" ? "c" : "" }))) : null,
    sub ? h("div", { class: "meta" },
      h("span", {}, `שליטה משוערת ${percent(sub.mastery)}`),
      h("span", {}, `${counts.understood} מתוך ${plural(topics.length, "נושא", "נושאים")} הובנו`)) : null,
    h("div", { class: "foot" },
      h("span", { class: "next-line" }, "אפשר גם לדלג, ", h("b", {}, "בלי השפעה על ההתקדמות")),
      primaryButton(next.action === "continue" ? "המשך ללמוד" : "להתחיל", () => actions.startRecommended())));
}

function studyChip(sub, counts) {
  const st = (sub.periods || []).map((p) => p.study_status);
  if (st.includes("active")) return "נלמד עכשיו";
  if (st.includes("completed")) return "נלמד בעבר";
  const top = ORDER.filter((k) => counts[k]).sort((a, b) => counts[b] - counts[a])[0];
  return top ? (top === "new" ? "חדש" : STATE_LABELS[top]) : "חדש";
}

export function subjectCard(sub, state, actions) {
  const id = identityOf(sub.id, sub.name);
  const topics = sub.topicsCache || [];
  const counts = { understood: 0, learning: 0, reinforce: 0, new: 0, ...(sub.states || countStates(topics)) };
  const reinforce = topics.find((t) => t.state === "reinforce");
  const nextTopic = state.next && topics.find((t) => t.id === state.next.topic_id);
  const learning = topics.find((t) => t.state === "learning");
  const focus = reinforce ? ["target", "לחיזוק:", reinforce.name] : nextTopic ? ["sparkles", "הבא:", nextTopic.name]
    : learning ? ["sparkles", "בלמידה:", learning.name] : null;
  return h("button", { class: "sub-c glass", type: "button", style: subjectVars(id), "data-key": `subject:${sub.id}`,
    onclick: () => actions.openSubject(sub.id), "aria-label": `${sub.name}, שליטה משוערת ${percent(sub.mastery)}` },
    h("span", { class: "hd" }, mono(id, 52), h("span", { class: "lvl" }, studyChip(sub, counts))),
    h("h4", {}, h("bdi", {}, sub.name),
      sub.indicator === "red" ? h("span", { class: "red-indicator", role: "img", "aria-label": "בוחן פתוח יותר מיומיים", title: "בוחן פתוח יותר מיומיים" }) : null),
    h("span", { class: "t" }, sub.year ? `${sub.year} · ` : "", plural(sub.topics || 0, "נושא", "נושאים"), counts.understood ? ` · ${counts.understood} הובנו` : ""),
    h("span", { class: "pct" }, h("span", { class: "num" }, percent(sub.mastery)), h("small", {}, "רמת שליטה")),
    bar(sub.mastery),
    h("span", { class: "focus" }, focus ? [icon(focus[0], 15), focus[1], " ", h("b", {}, h("bdi", {}, focus[2]))] : "אין עדיין נושא בפוקוס"));
}

const QUIZ_LOOK = { reinforce: ["target", "pink"], learning: ["braces", "butter"], new: ["sparkles", "sky"], understood: ["rotate-ccw", "teal"] };
function quizPanel(state, actions) {
  const rank = { reinforce: 0, learning: 1, new: 2, understood: 3 };
  const list = allTopics(state).sort((a, b) => rank[a.t.state] - rank[b.t.state] || (a.t.score ?? 1) - (b.t.score ?? 1)).slice(0, 3);
  return h("div", { class: "panel glass" },
    sectionHead("בחנים קצרים", textLink("לכל הבחנים", () => actions.go("activities")), "h3", "מותאמים אלייך"),
    list.length ? list.map(({ t, sub }) => {
      const [ic, color] = QUIZ_LOOK[t.state] || QUIZ_LOOK.new;
      const review = t.state === "understood";
      return h("div", { class: "qi" }, iconTile(ic, color),
        h("div", { class: "tx" },
          h("b", {}, h("bdi", {}, review ? `חזרה: ${t.name}` : t.name),
            h("span", { class: `pill st-${t.state}` }, t.state === "new" ? "חדש" : STATE_LABELS[t.state])),
          h("span", {}, h("bdi", {}, sub.name), ` · ${t.evidence} ראיות`, t.score !== null && t.score !== undefined ? ` · ${percent(t.score)}` : "")),
        h("button", { class: `go${review ? " alt" : ""}`, type: "button",
          onclick: () => actions.startActivity(t.id, "quiz", t.state === "reinforce" ? "reinforce" : "learn") }, review ? "חזרה" : "התחלה"));
    }) : emptyState("עוד אין בחנים", "בוחן קצר מופיע כאן אחרי שיש נושא ראשון.", null, "list-checks", "butter"));
}

function activitiesPanel(state, actions) {
  const topics = allTopics(state);
  const game = topics.find(({ t }) => t.state === "understood" || t.state === "reinforce");
  const summary = topics.find(({ t }) => t.state === "learning" || t.state === "new");
  const items = [
    game && { ...game, type: "game", purpose: "reinforce", ic: "puzzle", text: "התאמת מושגים לחיזוק, בלי טיימר ובלי ניקוד" },
    summary && { ...summary, type: "summary", purpose: "learn", ic: "book-open", text: "סיכום קצר ושאלת הבנה אחת בסופו" },
  ].filter(Boolean);
  return h("div", { class: "panel glass" },
    sectionHead("פעילויות למידה", textLink("הכל", () => actions.go("activities")), "h3"),
    items.length ? h("div", { class: "act" }, items.map((x) => h("div", { class: "ai" },
      h("div", { class: "tx" },
        h("span", { class: "k", style: { color: x.type === "game" ? "var(--teal-ink)" : "var(--gold-ink)" } }, icon(x.ic, 15),
          TYPE_LABELS[x.type], " · ", h("bdi", {}, x.sub.name)),
        h("b", {}, h("bdi", {}, x.t.name)),
        h("span", {}, x.text)),
      h("button", { class: `go${x.type === "game" ? " alt" : ""}`, type: "button",
        onclick: () => actions.startActivity(x.t.id, x.type, x.purpose) }, "התחלה"))))
      : emptyState("עוד אין פעילויות", "פעילויות מופיעות כאן כשיש נושאים בלמידה.", null, "sparkles", "peach"));
}

// This week's learning evidence per day (Sunday to Friday), from the subjects' own timelines. Display only.
const DAY_LETTERS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳"];
export function weekCounts(state) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
  const counts = [0, 0, 0, 0, 0, 0];
  for (const s of state.subjects) for (const r of s.timelineCache || []) {
    if (r.what !== "evidence created" || r.why === "ראיה מחומר הלימוד") continue;
    const d = new Date(String(r.at).slice(0, 10) + "T12:00:00");
    const i = Math.floor((d - start) / 86400000);
    if (i >= 0 && i < 6) counts[i] += 1;
  }
  return { counts, today: now.getDay() };
}
export function weekBars(state) {
  const { counts, today } = weekCounts(state);
  const max = Math.max(1, ...counts);
  return h("div", { class: "week", role: "img", "aria-label": `ראיות למידה השבוע: ${counts.reduce((a, b) => a + b, 0)}` },
    counts.map((c, i) => h("div", {}, h("i", { class: i === today ? "t" : "", style: { height: `${Math.max(12, Math.round((c / max) * 100))}%` } }),
      h("s", {}, DAY_LETTERS[i]))));
}

export function stateTotals(state) {
  const counts = { understood: 0, learning: 0, reinforce: 0, new: 0 };
  for (const { t } of allTopics(state)) counts[t.state] = (counts[t.state] || 0) + 1;
  return counts;
}
export function workHours(state) {
  const m = state.subjects.reduce((n, s) => n + (s.workMinutes || 0), 0);
  return m ? Math.round(m / 6) / 10 : null;
}

function snapshot(state, actions, days) {
  const counts = stateTotals(state);
  const total = ORDER.reduce((n, k) => n + counts[k], 0);
  const scored = state.subjects.filter((x) => x.mastery !== null && x.mastery !== undefined);
  const avg = scored.length ? scored.reduce((n, x) => n + x.mastery, 0) / scored.length : null;
  const hours = workHours(state);
  return h("div", { class: "snap glass" },
    sectionHead("תמונת מצב", textLink("דוח מלא", () => actions.go("progress")), "h3"),
    h("div", { class: "kpis" },
      h("div", { class: "kpi" }, h("span", { class: "l" }, icon("circle-check", 15), "נושאים שהובנו"),
        h("span", { class: "num" }, String(counts.understood), h("small", {}, ` / ${total}`)),
        h("span", { class: "d" }, counts.reinforce ? `${counts.reinforce} לחיזוק` : "לפי הראיות")),
      h("div", { class: "kpi" }, h("span", { class: "l" }, icon("list-checks", 15), "שליטה ממוצעת"),
        h("span", { class: "num" }, percent(avg)),
        h("span", { class: "d" }, avg === null ? "עוד אין מספיק ראיות" : "לפי הראיות")),
      h("div", { class: "kpi" }, h("span", { class: "l" }, icon("clock", 15), "זמן עבודה השבוע"),
        h("span", { class: "num" }, hours === null ? "—" : String(hours), hours === null ? null : h("small", {}, " שע׳")),
        h("span", { class: "d muted" }, "לפי ActivityWatch")),
      h("div", { class: "kpi" }, h("span", { class: "l" }, icon("calendar-check", 15), "ימי למידה החודש"),
        h("span", { class: "num" }, String(days), h("small", {}, days === 1 ? " יום" : " ימים")),
        h("span", { class: "d gold" }, "בלי ספירת רצף"))),
    h("div", { class: "mast" },
      h("div", { class: "l" }, h("span", {}, "מפת השליטה שלך"), h("span", {}, plural(total, "נושא", "נושאים"))),
      stateBar(counts), stateLegend(counts)),
    weekBars(state));
}

// Achievements come only from evidence (no points, no streaks). A badge not reached yet shows a lock.
export function badges(state, days) {
  const counts = stateTotals(state);
  const projects = state.subjects.reduce((n, s) => n + ((s.projectCache && s.projectCache.finished) || 0), 0);
  const list = [
    ["star", "pink", "נושא ראשון הובן", counts.understood >= 1],
    ["trophy", "gold", "5 נושאים הובנו", counts.understood >= 5],
    ["rocket", "teal", "פרויקט ראשון", projects >= 1],
    ["calendar-check", "sky", "10 ימי למידה בחודש", days >= 10],
  ];
  return h("div", { class: "badges" }, list.map(([ic, color, label, on]) =>
    h("div", { class: `bdg${on ? "" : " lock"}`, title: on ? label : `עוד לא: ${label}` },
      h("span", { class: `h ${color}` }, icon(on ? ic : "lock", 24)), label)));
}

function strengthsCard(state, actions, days) {
  const list = state.strengths || [];
  return h("div", { class: "ach glass" },
    sectionHead("הישגים וחוזקות", textLink("הכל", () => actions.go("achievements")), "h3"),
    badges(state, days),
    list.length
      ? list.slice(0, 3).map((x) => h("div", { class: "str" },
          h("span", { class: "m" }, icon("trending-up", 16)),
          h("span", {}, x.text),
          h("span", { class: "v" }, x.average !== undefined && x.average !== null ? percent(x.average) : x.count ? `${x.count} ראיות` : "")))
      : h("p", { class: "note" }, "חוזקות מופיעות כאן כשיש מספיק ראיות מהתשובות שלך – לא מחמאות אוטומטיות."));
}

export function homeView(state, actions, extra = {}) {
  return h("div", { class: "grid" },
    h("div", { class: "col" },
      h("div", { class: "hero" }, greet(state, actions), continueCard(state, actions)),
      sectionHead("המקצועות שלי", textLink("לכל המקצועות", () => actions.go("subjects")), "h3", state.subjects.length ? `${state.subjects.length} פעילים` : null),
      state.subjects.length
        ? h("div", { class: "subs" }, state.subjects.slice(0, 4).map((sub) => subjectCard(sub, state, actions)))
        : h("div", { class: "glass card" }, emptyState("עוד אין מקצועות", "מקצוע חדש מופיע כאן אחרי שתאשרי אותו.", null, "layers", "pink")),
      h("div", { class: "qa" }, quizPanel(state, actions), activitiesPanel(state, actions)),
      state.schedule && state.schedule.pending_files
        ? h("p", { class: "note", style: { padding: "0 6px" } }, state.schedule.deferred_because_studying
            ? "חומר חדש יעובד אחרי שתסיימי – לא נפריע לך עכשיו."
            : `${state.schedule.pending_files} קבצים ממתינים לעיבוד הקבוע (כל ${state.schedule.interval_hours} שעות).`)
        : null),
    h("div", { class: "col" }, snapshot(state, actions, extra.learningDays || 0), strengthsCard(state, actions, extra.learningDays || 0)));
}
