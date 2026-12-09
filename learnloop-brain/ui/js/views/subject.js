// Subject space – mockup 02. A separate learning space per subject (§40), in the subject's own color.
import { h, s } from "../dom.js";
import { bar, countStates, emptyState, icon, iconTile, identityOf, LEGEND_LABELS, mono, ORDER, primaryButton, sectionHead,
  skeleton, stateBar, stateLegend, subjectVars, textLink } from "../components.js";
import { topicEvents } from "../effects.js";
import { ASSESS_LABELS, confidenceLabel, historyLabel, masteryLabel, percent, periodLabel, studyLabel, TYPE_LABELS } from "../format.js";

const TRACK_STEPS = { placement: "בחן רחב ראשוני", track_project: "פעילות לבדיקת הבנה ויישום",
  refresh: "רענון שבועי", waiting: "הרענון הבא" };
const MODE = { user: "החלטה שלך", approved: "באישורך" };
const COLUMN_TITLES = { understood: "הובן", learning: "בלמידה", reinforce: "לחיזוק", new: "חדש" };
const COLUMN_EMPTY = { understood: "נושא עובר לכאן כשהתשובות שלך מראות הבנה.", learning: "אין כרגע נושאים בלמידה.",
  reinforce: "אין כרגע נושאים לחיזוק.", new: "נושא חדש מהחומר מופיע כאן עד שיש עליו ראיות." };
const SHOWN = 3;

function head(d, id, counts) {
  const confs = d.topics.map((t) => t.confidence).filter((c) => c !== null && c !== undefined);
  const conf = confs.length ? confidenceLabel(confs.reduce((a, b) => a + b, 0) / confs.length) : "";
  return h("div", { class: "sh-main glass", "data-key": `mastery:${d.subject_id}` },
    h("div", { class: "idrow" },
      mono(id, 76),
      h("div", {},
        h("h1", {}, h("bdi", {}, d.subject)),
        h("div", { class: "chips" },
          d.year ? h("span", { class: "first" }, d.year) : null,
          d.periods.length ? d.periods.map((p, i) => h("span", { class: i === 0 ? "first" : "" }, periodLabel(p)))
            : h("span", { class: "first" }, "תקופה: לא ידוע"),
          h("span", {}, `${d.topics.length} נושאים`),
          d.project_progress && d.project_progress.projects ? h("span", {}, `${d.project_progress.projects} פרויקטים`) : null,
          d.indicator === "red" ? h("span", { class: "alert" }, h("span", { class: "red-indicator" }), "בוחן שלא הושלם") : null)),
      h("div", { class: "mastery-big" },
        h("span", { class: "num" }, percent(d.estimated_mastery)),
        h("small", {}, d.estimated_mastery === null || d.estimated_mastery === undefined
          ? "עוד אין מספיק ראיות לציון שליטה" : ["שליטה משוערת", conf && d.show_confidence ? ` · ${conf}` : ""]),
        d.assessment_model === "provisional" ? h("span", { class: "model" }, "מודל הערכה זמני") : null)),
    stateBar(counts, "big"), stateLegend(counts),
    d.work_minutes_7d
      ? h("p", { class: "work" }, `זמן עבודה ב־7 הימים האחרונים (ActivityWatch): ${Math.round(d.work_minutes_7d / 6) / 10} שעות. זמן אינו ראיה להבנה.`)
      : null);
}

function nextCard(state, d, actions) {
  const next = state.subjectNext;
  const topic = next && d.topics.find((t) => t.id === next.topic_id);
  const what = next ? (next.action === "continue" ? "להמשיך את הפעילות" : TYPE_LABELS[next.activity_type] || next.activity_type) : "";
  return h("div", { class: "nextc tinted glass" },
    h("span", { class: "tag" }, icon("sparkles", 14), "הצעד הבא ב־", h("bdi", {}, d.subject)),
    next
      ? [h("h2", {}, `${what}: `, topic ? h("bdi", {}, topic.name) : ""),
         h("p", {}, next.reason),
         h("div", { class: "foot" }, h("span", { class: "skip-note" }, "אפשר לדלג, בלי השפעה"),
           primaryButton(next.action === "continue" ? "להמשיך" : "להתחיל", () => actions.startRecommended(next)))]
      : [h("h2", {}, "אין כרגע הצעה"), h("p", {}, "כשיהיה צעד שכדאי לעשות במקצוע הזה, הוא יופיע כאן.")]);
}

function topicCard(d, t, events, actions) {
  const st = t.state;
  const conf = d.show_confidence && confidenceLabel(t.confidence);
  const score = t.score === null || t.score === undefined ? null : t.score;
  const label = st === "new" ? masteryLabel(st, t.assessment) : [percent(score), conf ? ` · ${conf}` : ""];
  const quiz = (purpose) => () => actions.startActivity(t.id, "quiz", purpose);
  const acts = st === "understood" ? [] : st === "reinforce" ? [["← חיזוק", quiz("reinforce")]]
    : st === "learning" ? [["← בוחן", quiz("learn")]] : [["← בוחן", quiz("learn")]];
  return h("div", { class: `tp${st === "new" ? " new" : ""}${st === "reinforce" ? " reinforce" : ""}${events.fresh.has(t.id) ? " is-new" : ""}`,
    id: `topic-${t.id}`, "data-key": `topic:${t.id}`, "data-glow": events.completed.has(t.id) ? "" : null },
    h("b", {}, h("bdi", {}, t.name)),
    h("div", { class: "r" },
      h("span", { title: `${t.evidence} ראיות · ${studyLabel(t.study.summary)} · ${ASSESS_LABELS[t.assessment] || ""}` }, label),
      st === "understood" ? icon("circle-check", 20) : null,
      h("span", { class: "acts" },
        acts.map(([txt, fn]) => h("button", { type: "button", onclick: fn }, txt)),
        h("button", { type: "button", class: "more-act", title: "פרויקט קטן עם הסבר לכל חלק בקוד ו־3 שאלות הבנה",
          onclick: () => actions.startActivity(t.id, "project", "mini_project") }, "מיני־פרויקט"),
        h("button", { type: "button", class: "more-act", onclick: () => actions.showHistory(t.id, t.name), "aria-label": `היסטוריה של ${t.name}` }, "היסטוריה"))),
    st !== "new" && score !== null ? bar(score, `thin st-${st}`) : null);
}

function board(d, events, actions) {
  const cols = Object.fromEntries(ORDER.map((k) => [k, d.topics.filter((t) => t.state === k)]));
  return h("div", { class: "board" }, ORDER.map((k) => {
    const list = cols[k];
    const more = list.length - SHOWN;
    const wrap = h("div", { class: "colm glass" },
      h("div", { class: "ch" }, h("i", { class: `dot-${k}` }), COLUMN_TITLES[k], h("span", {}, String(list.length))),
      list.length ? list.map((t, i) => {
        const card = topicCard(d, t, events, actions);
        if (i >= SHOWN) card.hidden = true;
        return card;
      }) : h("p", { class: "empty-col" }, COLUMN_EMPTY[k]),
      more > 0 ? h("button", { class: "tp", type: "button", style: { fontWeight: "700", cursor: "pointer" },
        onclick: (e) => { for (const c of wrap.querySelectorAll(".tp[hidden]")) c.hidden = false; e.currentTarget.remove(); } },
        `+ עוד ${more} נושאים`) : null);
    return wrap;
  }));
}

// Knowledge map: topics in learning order (prerequisites first, on the right); nodes are pills, never circles
function knowledgeMap(d, events, actions) {
  const byName = new Map(d.topics.map((t) => [t.name, t]));
  const edges = d.skill_map.filter((e) => e.kind !== "partOf" && byName.has(e.from) && byName.has(e.to));
  if (!d.topics.length) return emptyState("עוד אין נושאים", "הם יופיעו אחרי שהחומר הראשון יעובד.", null, "map", "sky");
  const level = new Map(d.topics.map((t) => [t.name, 0]));
  for (let pass = 0; pass < d.topics.length; pass++) {        // longest prerequisite chain; bounded, so cycles cannot hang
    let moved = false;
    for (const e of edges) if (e.kind === "prerequisite" && level.get(e.to) < level.get(e.from) + 1) { level.set(e.to, level.get(e.from) + 1); moved = true; }
    if (!moved) break;
  }
  const columns = [];
  for (const t of d.topics) (columns[level.get(t.name)] ||= []).push(t);
  const colW = 150, rowH = 58, pad = 24;
  const rows = Math.max(...columns.map((c) => (c ? c.length : 0)));
  const width = Math.max(columns.length * colW, 300), height = Math.max(rows * rowH + pad * 2, 160);
  const pos = new Map();
  columns.forEach((col, li) => (col || []).forEach((t, ri) => {
    const offset = (height - pad * 2 - col.length * rowH) / 2;
    pos.set(t.name, { x: width - (li + 0.5) * colW, y: pad + offset + (ri + 0.5) * rowH });
  }));
  const paths = edges.map((e) => {
    const a = pos.get(e.from), b = pos.get(e.to), m = (a.x + b.x) / 2;
    return s("path", { class: `edge${e.kind === "related" ? " related" : ""}`, d: `M${a.x} ${a.y} C${m} ${a.y} ${m} ${b.y} ${b.x} ${b.y}` });
  });
  return h("div", { class: "map-scroll" },
    h("div", { class: "kmap", style: { width: `${width}px`, height: `${height}px` } },
      s("svg", { class: "edges", width, height, viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true" }, paths),
      d.topics.map((t) => {
        const p = pos.get(t.name);
        return h("button", { class: `knode st-${t.state}${events.fresh.has(t.id) ? " is-new" : ""}`, type: "button",
          style: { left: `${p.x}px`, top: `${p.y}px` }, title: `${t.name}: ${masteryLabel(t.state, t.assessment)}`,
          "aria-label": `${t.name}, ${masteryLabel(t.state, t.assessment)}. היסטוריה`, onclick: () => actions.showHistory(t.id, t.name) },
          h("bdi", {}, t.name));
      })));
}

function practicePanel(d, actions) {
  const pick = [...d.topics].sort((a, b) => ["reinforce", "learning", "new", "understood"].indexOf(a.state) - ["reinforce", "learning", "new", "understood"].indexOf(b.state));
  const quizTopic = pick.find((t) => t.state !== "understood");
  const gameTopic = d.topics.find((t) => t.state === "understood" || t.state === "reinforce");
  const t = d.completed_track;
  const pp = d.project_progress;
  return h("div", { class: "panel glass" },
    sectionHead("בחנים ופרויקט", null, "h3"),
    quizTopic ? h("div", { class: "qi" }, iconTile("braces", "butter"),
      h("div", { class: "tx" }, h("b", {}, h("bdi", {}, quizTopic.name)), h("span", {}, `בוחן קצר · ${LEGEND_LABELS[quizTopic.state]}`)),
      h("button", { class: "go", type: "button", onclick: () => actions.startActivity(quizTopic.id, "quiz", quizTopic.state === "reinforce" ? "reinforce" : "learn") }, "התחלה")) : null,
    gameTopic ? h("div", { class: "qi" }, iconTile("puzzle", "teal"),
      h("div", { class: "tx" }, h("b", {}, "משחק התאמה: ", h("bdi", {}, gameTopic.name)), h("span", {}, "חיזוק · בלי טיימר")),
      h("button", { class: "go alt", type: "button", onclick: () => actions.startActivity(gameTopic.id, "game", "reinforce") }, "משחק")) : null,
    pp && pp.projects ? h("div", { class: "track", "data-key": `project:${d.subject_id}` },
      h("b", {}, "פרויקט: ", h("bdi", {}, pp.last_title || "")),
      h("span", {}, `${pp.finished}/${pp.projects} הושלמו · ${pp.items_answered}/${pp.items_total} שאלות הבנה נענו`),
      h("div", { class: "steps", style: { margin: "10px 0 0" } }, Array.from({ length: Math.min(pp.items_total, 8) }, (_, i) =>
        h("i", { class: i < Math.round(pp.items_answered * Math.min(pp.items_total, 8) / pp.items_total) ? "d" : "" })))) : null,
    t ? h("div", { class: "track" },
      h("b", {}, "חומר שכבר למדת"),
      h("span", {}, `${t.topics} נושאים מחומר שהסתיים · ${t.not_assessed} טרם הוערכו. סיום קורס לא נחשב הבנה – רק התשובות שלך.`),
      t.step === "waiting" ? h("span", { style: { display: "block" } }, `${TRACK_STEPS.waiting}: ${t.next_refresh_at.slice(0, 10)}`)
        : h("div", { class: "row" },
            h("button", { class: "go", type: "button", onclick: () => actions.startTrack(d.subject_id) }, TRACK_STEPS[t.step]),
            t.step === "refresh" ? h("button", { class: "go alt", type: "button", onclick: () => actions.startTrack(d.subject_id, "game") }, "משחק במקום") : null,
            h("span", { class: "skip-note" }, "אפשר לדלג, בלי השפעה"))) : null,
    !quizTopic && !gameTopic && !(pp && pp.projects) && !t ? h("p", { class: "note" }, "בחנים ופרויקט יופיעו כאן כשיהיו נושאים במקצוע.") : null);
}

function timelinePanel(d) {
  const dotOf = (what) => /mastery/.test(what) ? "teal" : /evidence/.test(what) ? "" : "pink";
  return h("div", { class: "panel glass", id: "sec-timeline" },
    sectionHead(["מה השתנה ב־", h("bdi", {}, d.subject)], null, "h3"),
    (d.timeline || []).length
      ? h("ul", { class: "tl" }, d.timeline.slice(-4).reverse().map((r) => {
          const [entity, action] = String(r.what).split(" ");
          return h("li", {}, h("span", { class: `d ${dotOf(r.what)}` }),
            h("div", {}, historyLabel(entity, action), r.why ? h("small", {}, r.why) : null,
              h("small", {}, `${String(r.at).slice(0, 16).replace("T", " ")} · ${MODE[r.mode] || "אוטומטי"}`)));
        }))
      : h("p", { class: "note" }, "עדיין אין שינויים."),
    d.strengths && d.strengths.length ? [h("div", { class: "navlabel", style: { padding: "14px 0 4px" } }, "חוזקות לפי הראיות"),
      d.strengths.map((x) => h("div", { class: "str" }, h("span", { class: "m" }, icon("trending-up", 16)), h("span", {}, x.text)))] : null);
}

export function subjectView(state, actions) {
  const d = state.dashboard;
  if (!d) return h("div", { class: "stack" }, skeleton(2), skeleton(4));
  const id = identityOf(d.subject_id, d.subject);
  const events = topicEvents(d.subject_id, d.topics);
  const counts = countStates(d.topics);
  return h("div", { class: "stack", style: { ...subjectVars(id), gap: "20px" } },
    h("div", { class: "subj-head" }, head(d, id, counts), nextCard(state, d, actions)),
    sectionHead("הנושאים", textLink("+ הוספת קובץ או נושא", () => actions.addFor(d.subject_id)), "h3", "לפי מצב הידע"),
    d.topics.length ? board(d, events, actions)
      : h("div", { class: "glass card" }, emptyState("עוד אין נושאים", "הם יופיעו אחרי שהחומר הראשון יעובד.", null, "layers", "butter")),
    state.history ? h("div", { class: "history-card glass", id: "topic-history" },
      sectionHead(["היסטוריה: ", h("bdi", {}, state.history.name)], null, "h3"),
      h("ul", { class: "tl" }, state.history.items.map((r) =>
        h("li", {}, h("span", { class: "d" }),
          h("div", {}, historyLabel(r.entity, r.action), r.reason ? ` – ${r.reason}` : "",
            h("small", {}, `${r.at.slice(0, 16).replace("T", " ")} · ${MODE[r.mode] || "אוטומטי"}`)))))) : null,
    h("div", { class: "lower" },
      h("div", { class: "map glass", id: "sec-map" },
        sectionHead("מפת הידע", null, "h3", "לפי דרישות קדם"),
        knowledgeMap(d, events, actions),
        h("p", { class: "note", style: { marginTop: "8px", fontSize: "12px" } }, "סדר הלמידה מימין לשמאל · קו מלא: דרישת קדם · מנוקד: קשור")),
      practicePanel(d, actions),
      timelinePanel(d)));
}
