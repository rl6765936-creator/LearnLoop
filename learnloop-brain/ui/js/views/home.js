// Home – mockup 01, element for element. Every number comes from data the system already has.
import { h } from "../dom.js";
import { bar, colorOf, countStates, emptyState, grad, icon, iconTile, identityOf, mono, ORDER, primaryButton, sectionHead, stateBar,
  stateLegend, statePill, textLink } from "../components.js";
import { greeting, longDate, percent, STATE_LABELS, TYPE_LABELS } from "../format.js";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const allTopics = (state) => state.subjects.flatMap((sub) => (sub.topicsCache || []).map((t) => ({ t, sub })));
const waitingOf = (state) => state.approvals.length + (state.classifications || []).length;
function subjectOf(state, topicId) {
  for (const sub of state.subjects) for (const t of (sub.topicsCache || [])) if (t.id === topicId) return { sub, topic: t };
  return null;
}

function summaryLine(state) {
  const n = state.subjects.length;
  const topics = state.subjects.reduce((sum, x) => sum + (x.topics || 0), 0);
  if (!n) return "עוד אין מקצועות. כשחומר הלימוד הראשון יעובד, הם יופיעו כאן לפי התיקיות שלך.";
  if (state.next) return `הכנו לך צעד אחד קצר להמשך, בלי לחץ. ${plural(n, "מקצוע", "מקצועות")} ו־${plural(topics, "נושא", "נושאים")} במעקב.`;
  return `${plural(n, "מקצוע", "מקצועות")} ו־${plural(topics, "נושא", "נושאים")} במעקב. אין כרגע משהו דחוף.`;
}

function greet(state, actions) {
  const waiting = waitingOf(state);
  const topics = state.subjects.reduce((sum, x) => sum + (x.topics || 0), 0);
  return h("div", { class: "greet" },
    h("div", { class: "date" }, longDate()),
    h("h1", {}, `${greeting()},`, h("br"), h("em", {}, "ממשיכים מאיפה שעצרת")),
    h("p", {}, summaryLine(state)),
    h("div", { class: "plan" },
      h("div", {}, icon("layers"), plural(state.subjects.length, "מקצוע", "מקצועות")),
      h("div", {}, icon("book-open"), plural(topics, "נושא", "נושאים")),
      waiting ? h("div", { role: "button", tabindex: "0", style: { cursor: "pointer" }, onclick: () => actions.go("approvals") }, icon("inbox"), plural(waiting, "החלטה ממתינה", "החלטות ממתינות"))
        : h("div", {}, icon("circle-check"), "אין החלטות ממתינות")));
}

// <div class="cont glass"> – "continue learning", the one tinted card of the screen
function continueCard(state, actions) {
  const next = state.next;
  if (!next) return h("div", { class: "cont glass" },
    h("div", { class: "row" }, h("span", { class: "tag" }, icon("sparkles"), "הצעד הבא")),
    h("h2", {}, "אין כרגע הצעה"),
    h("div", { class: "sub" }, "כשיתווסף חומר לימוד, תופיע כאן הצעה קצרה אחת."));
  const found = subjectOf(state, next.topic_id);
  const sub = found ? found.sub : state.subjects.find((x) => x.id === next.subject_id);
  const what = next.action === "continue" ? "להמשיך את הפעילות" : (TYPE_LABELS[next.activity_type] || next.activity_type);
  const topics = (sub && sub.topicsCache) || [];
  const counts = countStates(topics);
  const steps = topics.slice(0, 5);
  const later = state.subjects.flatMap((s) => (s.topicsCache || []).filter((t) => t.state === "reinforce" && (!found || t.id !== found.topic.id)))[0];
  return h("div", { class: "cont glass" },
    h("div", { class: "row" },
      h("span", { class: "tag" }, icon("play"), next.action === "continue" ? "המשך ללמוד" : "הצעד הבא"),
      sub ? h("span", { class: "lang" }, sub.name) : null),
    h("h2", {}, found ? [h("bdi", {}, found.topic.name), " · "] : "", what),
    h("div", { class: "sub" }, next.reason),
    steps.length ? h("div", { class: "steps", role: "img", "aria-label": `${counts.understood} מתוך ${topics.length} נושאים הובנו` },
      steps.map((t) => h("i", { class: t.state === "understood" ? "d" : t.state === "learning" || t.state === "reinforce" ? "c" : "" }))) : null,
    sub ? h("div", { class: "meta" }, h("span", {}, `שליטה משוערת ${percent(sub.mastery)}`),
      h("span", {}, `${counts.understood} מתוך ${plural(topics.length, "נושא", "נושאים")} הובנו`)) : null,
    h("div", { class: "foot" },
      h("div", { class: "next" }, later ? ["אחר כך: ", h("b", {}, "חיזוק ", h("bdi", {}, later.name))] : ["אפשר לדלג, ", h("b", {}, "בלי השפעה")]),
      primaryButton(next.action === "continue" ? "המשך מכאן" : "להתחיל", () => actions.startRecommended())));
}

function levelOf(sub, counts) {
  const st = (sub.periods || []).map((p) => p.study_status);
  if (st.includes("active")) return "נלמד עכשיו";
  if (st.includes("completed")) return "נלמד בעבר";
  const top = ORDER.filter((k) => counts[k]).sort((a, b) => counts[b] - counts[a])[0];
  return top ? (top === "new" ? "חדש" : STATE_LABELS[top]) : "חדש";
}

// <div class="sub-c glass" style="--tint:…">
export function subjectCard(sub, state, actions) {
  const id = identityOf(sub.id, sub.name);
  const c = colorOf(id);
  const topics = sub.topicsCache || [];
  const counts = { understood: 0, learning: 0, reinforce: 0, new: 0, ...(sub.states || countStates(topics)) };
  const reinforce = topics.find((t) => t.state === "reinforce");
  const nextTopic = state.next && topics.find((t) => t.id === state.next.topic_id);
  const learning = topics.find((t) => t.state === "learning");
  const focus = reinforce ? ["target", "לחיזוק:", reinforce.name] : nextTopic ? ["sparkles", "הבא:", nextTopic.name]
    : learning ? ["sparkles", "בלמידה:", learning.name] : null;
  const projects = sub.projectCache && sub.projectCache.projects;
  return h("button", { class: "sub-c glass", type: "button", style: { "--tint": c.tint }, onclick: () => actions.openSubject(sub.id),
    "aria-label": `${sub.name}, שליטה משוערת ${percent(sub.mastery)}` },
    h("div", { class: "hd" }, mono(id), h("span", { class: "lvl", style: { color: c.ink } }, levelOf(sub, counts))),
    h("h4", {}, sub.name, sub.indicator === "red" ? h("span", { class: "redi", title: "בוחן פתוח יותר מיומיים" }) : null),
    h("div", { class: "t" }, sub.year ? `${sub.year} · ` : "", plural(sub.topics || 0, "נושא", "נושאים"),
      projects ? ` · ${plural(projects, "פרויקט", "פרויקטים")}` : ""),
    h("div", { class: "pct" }, h("span", { class: "num" }, percent(sub.mastery)), h("small", {}, "רמת שליטה")),
    bar(sub.mastery, grad(c, 90)),
    h("div", { class: "focus" }, focus ? [icon(focus[0]), focus[1], " ", h("b", {}, focus[2])] : "אין עדיין נושא בפוקוס"));
}

const QUIZ_LOOK = { reinforce: ["target", "pink"], learning: ["braces", "butter"], new: ["sparkles", "sky"], understood: ["rotate-ccw", "teal"] };
function quizPanel(state, actions) {
  const rank = { reinforce: 0, learning: 1, new: 2, understood: 3 };
  const list = allTopics(state).sort((a, b) => rank[a.t.state] - rank[b.t.state] || (a.t.score ?? 1) - (b.t.score ?? 1)).slice(0, 3);
  return h("div", { class: "panel glass" },
    sectionHead("בחנים קצרים", textLink("לכל הבחנים", () => actions.go("activities")), "h3", "מותאמים אליך"),
    list.length ? list.map(({ t, sub }, i) => {
      const [ic, color] = QUIZ_LOOK[t.state] || QUIZ_LOOK.new;
      const review = t.state === "understood";
      return h("div", { class: "qi", style: i === list.length - 1 ? { "margin-bottom": "0" } : null }, iconTile(ic, color),
        h("div", { class: "tx" }, h("b", {}, review ? "חזרה מרווחת: " : "", h("bdi", {}, t.name), review ? null : [" ", statePill(t.state)]),
          h("span", {}, sub.name, ` · ${plural(t.evidence, "ראיה", "ראיות")}`, t.score !== null && t.score !== undefined ? ` · ${percent(t.score)}` : "")),
        h("button", { class: `go${review ? " alt" : ""}`, type: "button",
          onclick: () => actions.startActivity(t.id, "quiz", t.state === "reinforce" ? "reinforce" : "learn") }, review ? "חזרה" : "התחלה"));
    }) : emptyState("עוד אין בחנים", "בוחן קצר מופיע כאן אחרי שיש נושא ראשון.", null, "list-checks", "butter"));
}

function activitiesPanel(state, actions) {
  const topics = allTopics(state);
  const game = topics.find(({ t }) => t.state === "understood" || t.state === "reinforce");
  const summary = topics.find(({ t }) => t.state === "learning" || t.state === "new");
  const project = topics.find(({ t }) => t.state === "learning" || t.state === "reinforce");
  const items = [
    project && { ...project, type: "project", purpose: "mini_project", ic: "bot", color: "#C2577A", label: "מיני־פרויקט", text: "קוד עם הסבר לכל חלק ו־3 שאלות הבנה" },
    summary && { ...summary, type: "summary", purpose: "learn", ic: "server", color: "#B07A14", label: TYPE_LABELS.summary || "סיכום", text: "סיכום קצר ושאלת הבנה אחת בסופו" },
    !summary && game && { ...game, type: "game", purpose: "reinforce", ic: "puzzle", color: "#3E9C93", label: TYPE_LABELS.game || "משחק", text: "התאמת מושגים לחיזוק, בלי טיימר" },
  ].filter(Boolean).slice(0, 2);
  return h("div", { class: "panel glass" },
    sectionHead("פעילויות למידה", textLink("הכל", () => actions.go("activities")), "h3"),
    items.length ? h("div", { class: "act" }, items.map((x) => h("div", { class: "ai", role: "button", tabindex: "0", style: { cursor: "pointer" },
      onclick: () => actions.startActivity(x.t.id, x.type, x.purpose) },
      h("div", { class: "k", style: { color: x.color } }, icon(x.ic), x.label, " · ", x.sub.name),
      h("b", {}, h("bdi", {}, x.t.name)),
      h("span", {}, x.text))))
      : emptyState("עוד אין פעילויות", "פעילויות מופיעות כאן כשיש נושאים בלמידה.", null, "sparkles", "peach"));
}

// This week's learning evidence per day (Sunday to Friday), from the subjects' own timelines. Display only.
const DAY_LETTERS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳"];
export function weekBars(state) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
  const counts = [0, 0, 0, 0, 0, 0];
  for (const s of state.subjects) for (const r of s.timelineCache || []) {
    if (r.what !== "evidence created" || r.why === "ראיה מחומר הלימוד") continue;
    const i = Math.floor((new Date(String(r.at).slice(0, 10) + "T12:00:00") - start) / 86400000);
    if (i >= 0 && i < 6) counts[i] += 1;
  }
  const max = Math.max(1, ...counts);
  const today = now.getDay();
  return h("div", { class: "week", role: "img", "aria-label": `ראיות למידה השבוע: ${counts.reduce((a, b) => a + b, 0)}` },
    counts.map((c, i) => h("div", {}, h("i", { class: i === today ? "t" : "",
      style: { height: `${Math.max(14, Math.round((c / max) * 90))}%`, ...(i > today ? { opacity: ".45" } : {}) } }), h("s", {}, DAY_LETTERS[i]))));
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
      h("div", { class: "kpi" }, h("div", { class: "l" }, icon("badge-check"), "נושאים שהובנו"),
        h("div", { class: "num" }, String(counts.understood), h("small", {}, ` / ${total}`)),
        h("div", { class: "d" }, counts.reinforce ? `${counts.reinforce} לחיזוק` : "לפי הראיות")),
      h("div", { class: "kpi" }, h("div", { class: "l" }, icon("list-checks"), "שליטה ממוצעת"),
        h("div", { class: "num" }, percent(avg)),
        h("div", { class: "d" }, avg === null ? "עוד אין מספיק ראיות" : "לפי הראיות")),
      h("div", { class: "kpi" }, h("div", { class: "l" }, icon("clock"), "זמן עבודה השבוע"),
        h("div", { class: "num" }, hours === null ? "—" : String(hours), hours === null ? null : h("small", {}, " שע׳")),
        h("div", { class: "d", style: { color: "var(--ink3)" } }, "לפי ActivityWatch")),
      h("div", { class: "kpi" }, h("div", { class: "l" }, icon("calendar-check"), "ימי למידה החודש"),
        h("div", { class: "num" }, String(days), h("small", {}, days === 1 ? " יום" : " ימים")),
        h("div", { class: "d", style: { color: "#C98A1A" } }, "בלי ספירת רצף"))),
    h("div", { class: "mast" },
      h("div", { class: "l" }, h("span", {}, "מפת השליטה שלך"), h("span", { style: { color: "var(--ink3)" } }, plural(total, "נושא", "נושאים"))),
      stateBar(counts), stateLegend(counts)),
    weekBars(state));
}

// Achievements come only from evidence (no points, no streaks). A badge not reached yet shows a lock.
const BADGE_BG = { gold: "linear-gradient(135deg,#FFE18A,#F5BD55)", pink: "linear-gradient(135deg,#FFC2A8,#F58EAA)",
  teal: "linear-gradient(135deg,#A9DDF3,#78CFC6)", sky: "linear-gradient(135deg,#A9DDF3,#7EC6E8)" };
export function badges(state, days) {
  const counts = stateTotals(state);
  const projects = state.subjects.reduce((n, s) => n + ((s.projectCache && s.projectCache.finished) || 0), 0);
  const list = [
    ["star", "gold", "נושא ראשון הובן", counts.understood >= 1],
    ["badge-check", "pink", "5 נושאים הובנו", counts.understood >= 5],
    ["rocket", "teal", "פרויקט ראשון", projects >= 1],
    ["calendar-check", "sky", "10 ימי למידה", days >= 10],
  ];
  return h("div", { class: "badges" }, list.map(([ic, color, label, on]) =>
    h("div", { class: `bdg${on ? "" : " lock"}`, title: on ? label : `עוד לא: ${label}` },
      h("div", { class: "h", style: on ? { background: BADGE_BG[color] } : null }, icon(on ? ic : "lock")), label)));
}
export function strengthRow(x) {
  const weak = x.kind === "weakness" || (x.average !== undefined && x.average !== null && x.average < 0.6);
  return h("div", { class: "str" },
    h("div", { class: "m", style: { background: weak ? "rgba(245,142,170,.2)" : "rgba(120,207,198,.25)", color: weak ? "#C2577A" : "#3E9C93" } },
      icon(weak ? "target" : "trending-up")),
    h("span", {}, x.text),
    h("span", { class: "v", style: weak ? { color: "#C2577A" } : null },
      x.average !== undefined && x.average !== null ? percent(x.average) : x.count ? `${x.count} ראיות` : ""));
}

function achievements(state, actions, days) {
  const list = state.strengths || [];
  return h("div", { class: "ach glass" },
    sectionHead("הישגים וחוזקות", textLink("הכל", () => actions.go("achievements")), "h3"),
    badges(state, days),
    list.length ? list.slice(0, 3).map(strengthRow)
      : h("div", { class: "str" }, h("div", { class: "m", style: { background: "rgba(255,225,138,.45)", color: "#B07A14" } }, icon("sparkles")),
          h("span", {}, "חוזקות יופיעו כאן כשיש מספיק ראיות מהתשובות שלך")));
}

export function homeView(state, actions, extra = {}) {
  const days = extra.learningDays || 0;
  return h("div", { class: "grid" },
    h("div", { class: "col" },
      h("div", { class: "hero" }, greet(state, actions), continueCard(state, actions)),
      sectionHead("המקצועות שלי", textLink("לכל המקצועות", () => actions.go("subjects")), "h3",
        state.subjects.length ? `${state.subjects.length} פעילים` : null),
      state.subjects.length
        ? h("div", { class: "subs" }, state.subjects.slice(0, 4).map((sub) => subjectCard(sub, state, actions)))
        : h("div", { class: "glass card" }, emptyState("עוד אין מקצועות", "מקצוע חדש מופיע כאן לפי התיקיות שלך.", null, "layers", "pink")),
      h("div", { class: "qa" }, quizPanel(state, actions), activitiesPanel(state, actions))),
    h("div", { class: "col" }, snapshot(state, actions, days), achievements(state, actions, days)));
}
