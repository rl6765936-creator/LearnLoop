// Subject space – mockup 02, element for element. Data: the existing dashboard and next-step calls only.
import { h, s } from "../dom.js";
import { bar, colorOf, countStates, emptyState, grad, icon, iconTile, identityOf, LEGEND_LABELS, mono, ORDER, primaryButton,
  sectionHead, skeleton, STATE_BAR, STATE_GRAD, stateBar, stateLegend, textLink } from "../components.js";
import { topicEvents } from "../effects.js";
import { ASSESS_LABELS, confidenceLabel, historyLabel, masteryLabel, percent, periodLabel, studyLabel, TYPE_LABELS } from "../format.js";

const TRACK_STEPS = { placement: "בחן רחב ראשוני", track_project: "פעילות לבדיקת הבנה ויישום", refresh: "רענון שבועי", waiting: "הרענון הבא" };
const MODE = { user: "החלטה שלך", approved: "באישורך" };
const TITLES = { understood: "הובן", learning: "בלמידה", reinforce: "לחיזוק", new: "חדש" };
const EMPTY = { understood: "נושא עובר לכאן כשהתשובות שלך מראות הבנה.", learning: "אין כרגע נושאים בלמידה.",
  reinforce: "אין כרגע נושאים לחיזוק.", new: "נושא חדש מהחומר מופיע כאן עד שיש עליו ראיות." };
const SHOWN = 3;

function head(d, id, counts) {
  const c = colorOf(id);
  const confs = d.topics.map((t) => t.confidence).filter((x) => x !== null && x !== undefined);
  const conf = confs.length && d.show_confidence ? confidenceLabel(confs.reduce((a, b) => a + b, 0) / confs.length) : "";
  const active = (d.periods || []).some((p) => p.study_status === "active");
  return h("div", { class: "sh-main glass", style: { "--tint": c.tint } },
    h("div", { class: "idrow" },
      mono(id, 76, "bigmono"),
      h("div", {}, h("h1", {}, d.subject),
        h("div", { class: "chips" },
          h("span", { style: { color: c.ink } }, d.year || (active ? "נלמד עכשיו" : d.periods.length ? periodLabel(d.periods[0]) : "תקופה: לא ידוע")),
          h("span", {}, `${d.topics.length} נושאים`),
          d.project_progress && d.project_progress.projects ? h("span", {}, `${d.project_progress.projects} פרויקטים`) : null,
          d.indicator === "red" ? h("span", { style: { color: "#C2577A" } }, "בוחן שלא הושלם") : null)),
      h("div", { class: "mastery-big" }, h("span", { class: "num" }, percent(d.estimated_mastery)),
        h("small", {}, d.estimated_mastery === null || d.estimated_mastery === undefined ? "עוד אין מספיק ראיות לציון"
          : ["שליטה משוערת", conf ? ` · ${conf}` : "", d.assessment_model === "provisional" ? " · מודל זמני" : ""]))),
    stateBar(counts), stateLegend(counts));
}

function nextCard(state, d, actions) {
  const next = state.subjectNext;
  const topic = next && d.topics.find((t) => t.id === next.topic_id);
  const what = next ? (next.action === "continue" ? "להמשיך את הפעילות" : TYPE_LABELS[next.activity_type] || next.activity_type) : "";
  return h("div", { class: "cont nextc glass" },
    h("span", { class: "tag" }, icon("sparkles"), "הצעד הבא ב־", d.subject),
    next ? [h("h2", {}, `${what}: `, topic ? h("bdi", {}, topic.name) : ""), h("p", {}, next.reason),
      h("div", { class: "foot" }, h("span", { class: "skip" }, "אפשר לדלג, בלי השפעה"),
        primaryButton(next.action === "continue" ? "להמשיך" : "להתחיל", () => actions.startRecommended(next)))]
      : [h("h2", {}, "אין כרגע הצעה"), h("p", {}, "כשיהיה צעד שכדאי לעשות במקצוע הזה, הוא יופיע כאן.")]);
}

function topicCard(d, t, events, actions) {
  const st = t.state;
  const conf = d.show_confidence && confidenceLabel(t.confidence);
  const score = t.score === null || t.score === undefined ? null : t.score;
  const quiz = () => actions.startActivity(t.id, "quiz", st === "reinforce" ? "reinforce" : "learn");
  const actLabel = st === "reinforce" ? "חיזוק ←" : st === "learning" ? "בוחן ←" : null;
  return h("div", { class: `tp${st === "new" ? " new" : ""}`, id: `topic-${t.id}`, "data-glow": events.completed.has(t.id) ? "" : null,
    style: st === "reinforce" ? { "border-color": "rgba(245,142,170,.45)" } : null,
    title: `${t.evidence} ראיות · ${studyLabel(t.study.summary)} · ${ASSESS_LABELS[t.assessment] || ""}` },
    h("b", {}, t.name),
    h("div", { class: "r" },
      h("span", {}, st === "new" ? masteryLabel(st, t.assessment) : [percent(score), conf ? ` · ${conf}` : ""]),
      h("span", { class: "acts" },
        h("button", { class: "more-act", type: "button", title: "פרויקט קטן עם הסבר לכל חלק בקוד ו־3 שאלות הבנה",
          onclick: () => actions.startActivity(t.id, "project", "mini_project") }, "מיני־פרויקט"),
        h("button", { class: "more-act", type: "button", onclick: () => actions.showHistory(t.id, t.name) }, "היסטוריה"),
        st === "understood" ? h("span", {}, icon("circle-check"))
          : h("button", { class: "act", type: "button", onclick: quiz }, actLabel || "בוחן ←"))),
    st !== "new" && st !== "understood" && score !== null ? bar(score, STATE_BAR[st]) : null);
}

function board(d, events, actions) {
  return h("div", { class: "board" }, ORDER.map((k) => {
    const list = d.topics.filter((t) => t.state === k);
    const more = list.length - SHOWN;
    const col = h("div", { class: "colm glass" },
      h("div", { class: "ch" }, h("i", { style: { background: k === "new" ? "rgba(81,65,109,.15)" : STATE_GRAD[k].replace("90deg", "135deg") } }),
        TITLES[k], h("span", {}, String(list.length))),
      list.length ? list.map((t, i) => { const c = topicCard(d, t, events, actions); if (i >= SHOWN) c.hidden = true; return c; })
        : h("div", { class: "empty-col" }, EMPTY[k]),
      more > 0 ? h("button", { class: "tp", type: "button", style: { opacity: ".75" },
        onclick: (e) => { for (const c of col.querySelectorAll(".tp[hidden]")) c.hidden = false; e.currentTarget.remove(); } },
        h("b", {}, `+ עוד ${more} נושאים`)) : null);
    return col;
  }));
}

// Knowledge map, as in the mockup: pill nodes on curved lines, prerequisites first (on the right)
const NODE = { understood: "n-u", learning: "n-l", reinforce: "n-r", new: "n-n" };
function knowledgeMap(d, actions) {
  const byName = new Map(d.topics.map((t) => [t.name, t]));
  const edges = d.skill_map.filter((e) => e.kind !== "partOf" && byName.has(e.from) && byName.has(e.to));
  if (!d.topics.length) return emptyState("עוד אין נושאים", "המפה תיבנה מהנושאים והקשרים ביניהם.", null, "map", "sky");
  const level = new Map(d.topics.map((t) => [t.name, 0]));
  for (let pass = 0; pass < d.topics.length; pass++) {
    let moved = false;
    for (const e of edges) if (e.kind === "prerequisite" && level.get(e.to) < level.get(e.from) + 1) { level.set(e.to, level.get(e.from) + 1); moved = true; }
    if (!moved) break;
  }
  const cols = [];
  for (const t of d.topics) (cols[level.get(t.name)] ||= []).push(t);
  const colW = 150, rowH = 52;
  const rows = Math.max(...cols.map((c) => (c ? c.length : 0)));
  const width = Math.max(cols.length * colW, 420), height = Math.max(rows * rowH + 20, 210);
  const pos = new Map();
  cols.forEach((col, li) => (col || []).forEach((t, ri) => {
    const off = (height - col.length * rowH) / 2;
    pos.set(t.name, { x: width - (li + 0.5) * colW, y: off + (ri + 0.5) * rowH });
  }));
  return h("div", { class: "mapwrap", style: { height: `${height}px`, "min-width": `${width}px` } },
    s("svg", { class: "lines", viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: "none", "aria-hidden": "true" },
      edges.map((e) => { const a = pos.get(e.from), b = pos.get(e.to), m = (a.x + b.x) / 2;
        return s("path", { d: `M${a.x} ${a.y} C${m} ${a.y} ${m} ${b.y} ${b.x} ${b.y}`, fill: "none", stroke: "rgba(81,65,109,.14)",
          "stroke-width": "5", "stroke-linecap": "round", "stroke-dasharray": e.kind === "related" ? "2 9" : null }); })),
    d.topics.map((t) => { const p = pos.get(t.name);
      return h("button", { class: `node ${NODE[t.state] || "n-n"}`, type: "button", style: { left: `${p.x}px`, top: `${p.y}px`, transform: "translate(-50%,-50%)" },
        title: `${t.name}: ${masteryLabel(t.state, t.assessment)}`, onclick: () => actions.showHistory(t.id, t.name) }, t.name); }));
}

function practice(d, actions) {
  const rank = ["reinforce", "learning", "new", "understood"];
  const quizTopic = [...d.topics].sort((a, b) => rank.indexOf(a.state) - rank.indexOf(b.state)).find((t) => t.state !== "understood");
  const gameTopic = d.topics.find((t) => t.state === "understood" || t.state === "reinforce");
  const pp = d.project_progress, t = d.completed_track;
  return h("div", { class: "panel glass" },
    sectionHead("בחנים ופרויקט", textLink("הכל", () => actions.go("activities")), "h3"),
    quizTopic ? h("div", { class: "qi" }, iconTile("braces", "butter"),
      h("div", { class: "tx" }, h("b", {}, h("bdi", {}, quizTopic.name)), h("span", {}, `בוחן קצר · ${LEGEND_LABELS[quizTopic.state]}`)),
      h("button", { class: "go", type: "button", onclick: () => actions.startActivity(quizTopic.id, "quiz", quizTopic.state === "reinforce" ? "reinforce" : "learn") }, "התחלה")) : null,
    gameTopic ? h("div", { class: "qi" }, iconTile("puzzle", "teal"),
      h("div", { class: "tx" }, h("b", {}, "משחק התאמה: ", h("bdi", {}, gameTopic.name)), h("span", {}, "חיזוק · בלי טיימר")),
      h("button", { class: "go alt", type: "button", onclick: () => actions.startActivity(gameTopic.id, "game", "reinforce") }, "משחק")) : null,
    pp && pp.projects ? h("div", { class: "track" }, h("b", {}, "פרויקט: ", h("bdi", {}, pp.last_title || "")),
      h("span", {}, `${pp.finished}/${pp.projects} הושלמו · ${pp.items_answered}/${pp.items_total} שאלות הבנה נענו`),
      h("div", { class: "mini" }, Array.from({ length: Math.min(pp.items_total || 0, 8) }, (_, i) =>
        h("i", { style: i < Math.round((pp.items_answered * Math.min(pp.items_total, 8)) / pp.items_total) ? { background: "#F5BD55" } : null })))) : null,
    t ? h("div", { class: "track" }, h("b", {}, "חומר שכבר למדת"),
      h("span", {}, `${t.topics} נושאים מחומר שהסתיים · ${t.not_assessed} טרם הוערכו. סיום קורס לא נחשב הבנה – רק התשובות שלך.`),
      t.step === "waiting" ? h("span", { style: { display: "block" } }, `${TRACK_STEPS.waiting}: ${t.next_refresh_at.slice(0, 10)}`)
        : h("div", { class: "row", style: { "margin-top": "10px" } },
            h("button", { class: "go", type: "button", onclick: () => actions.startTrack(d.subject_id) }, TRACK_STEPS[t.step]),
            t.step === "refresh" ? h("button", { class: "go alt", type: "button", onclick: () => actions.startTrack(d.subject_id, "game") }, "משחק במקום") : null)) : null,
    !quizTopic && !gameTopic && !(pp && pp.projects) && !t ? h("p", { class: "note" }, "בחנים ופרויקט יופיעו כאן כשיהיו נושאים במקצוע.") : null);
}

const DOT = (what) => (/mastery/.test(what) ? "#78CFC6" : /evidence/.test(what) ? "#F5BD55" : "#F58EAA");
function timeline(d) {
  return h("div", { class: "panel glass" },
    sectionHead(["מה השתנה ב־", d.subject], null, "h3"),
    (d.timeline || []).length ? h("ul", { class: "tl" }, d.timeline.slice(-4).reverse().map((r) => {
      const [entity, action] = String(r.what).split(" ");
      return h("li", {}, h("span", { class: "d", style: { background: DOT(r.what) } }),
        h("div", {}, historyLabel(entity, action), h("small", {}, String(r.at).slice(0, 16).replace("T", " "), r.why ? ` · ${r.why}` : "")));
    })) : h("p", { class: "note" }, "עדיין אין שינויים."));
}

export function subjectView(state, actions) {
  const d = state.dashboard;
  if (!d) return h("div", { class: "subj-head" }, skeleton(), skeleton());
  const id = identityOf(d.subject_id, d.subject);
  const events = topicEvents(d.subject_id, d.topics);
  const counts = countStates(d.topics);
  return [
    h("div", { class: "subj-head" }, head(d, id, counts), nextCard(state, d, actions)),
    sectionHead("הנושאים", textLink("הוספת קובץ או נושא", () => actions.addFor(d.subject_id)), "h3", "לפי מצב הידע"),
    d.topics.length ? board(d, events, actions)
      : h("div", { class: "glass card" }, emptyState("עוד אין נושאים", "הם יופיעו אחרי שהחומר הראשון יעובד.", null, "layers", "butter")),
    state.history ? h("div", { class: "panel glass", id: "topic-history" },
      sectionHead(["היסטוריה: ", h("bdi", {}, state.history.name)], null, "h3"),
      h("ul", { class: "tl" }, state.history.items.map((r) => h("li", {}, h("span", { class: "d", style: { background: "#F58EAA" } }),
        h("div", {}, historyLabel(r.entity, r.action), r.reason ? ` – ${r.reason}` : "",
          h("small", {}, `${r.at.slice(0, 16).replace("T", " ")} · ${MODE[r.mode] || "אוטומטי"}`)))))) : null,
    h("div", { class: "lower" },
      h("div", { class: "map glass", style: { position: "relative" } },
        h("div", { class: "sh", style: { margin: "0" } }, h("h3", {}, "מפת הידע", h("small", {}, "לפי דרישות קדם"))),
        h("div", { style: { overflow: "auto" } }, knowledgeMap(d, actions))),
      practice(d, actions),
      timeline(d)),
    d.work_minutes_7d ? h("p", { class: "note", style: { padding: "0 6px" } },
      `זמן עבודה ב־7 הימים האחרונים (ActivityWatch): ${Math.round(d.work_minutes_7d / 6) / 10} שעות. זמן אינו ראיה להבנה.`) : null];
}
