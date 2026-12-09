// A subject's own world: same structure for every subject (shared infrastructure, spec §40),
// its own palette, shape and hero composition. Data: the existing dashboard and next-step calls only.
import { h, s } from "../dom.js";
import { bar, countStates, emblem, emblemTile, emptyState, icon, identityOf, masteryRing, skeleton, sparkle, star, stateGlyph,
  subjectVars } from "../components.js";
import { topicEvents } from "../effects.js";
import { ASSESS_LABELS, confidenceLabel, historyLabel, masteryLabel, percent, periodLabel, STATE_LABELS, studyLabel, TYPE_LABELS } from "../format.js";

const TRACK_STEPS = { placement: "בחן רחב ראשוני", track_project: "פעילות לבדיקת הבנה ויישום",
  refresh: "רענון שבועי", waiting: "הרענון הבא" };
const MODE = { user: "החלטה שלך", approved: "באישורך" };
const ORDER = ["understood", "learning", "reinforce", "new"];
const SHOW = 6;     // topics shown per column; the rest open on request (less crowded, 27.11)
const COLS = {
  understood: ["הובנו", "כבר יש ראיות להבנה"],
  learning: ["בלמידה", "בתהליך, יש ראיות ראשונות"],
  reinforce: ["לחיזוק", "כדאי לחזור אליהם בקרוב"],
  new: ["עדיין בלי ראיות", "לא אומר שלא למדת – רק שאין עדיין תשובות שלך"],
};
// Hero composition per subject: three characters, chosen by the identity slot (stable per subject)
const HERO = { lavender: "split", sky: "center", coral: "constellation" };
function heroKind(id) { return HERO[id.key] || ["split", "center", "constellation"][id.slot % 3]; }

function statTiles(counts) {
  return h("div", { class: "stat-tiles" }, ORDER.map((k) => h("span", { class: "stat-tile" }, stateGlyph(k, 20),
    h("span", {}, h("b", {}, String(counts[k] || 0)), h("span", {}, k === "new" ? "עדיין בלי ראיות" : STATE_LABELS[k])))));
}

function pattern(id, kind) {
  if (kind === "constellation") {
    const nodes = [[10, 20], [24, 48], [14, 78], [38, 24], [44, 66], [30, 88], [52, 40]];
    const links = [[0, 1], [1, 2], [0, 3], [1, 4], [2, 5], [3, 6], [4, 6], [4, 5]];
    const sizes = [22, 30, 18, 26, 34, 16, 20];
    return h("div", { class: "pattern", "aria-hidden": "true" },
      s("svg", { class: "net", viewBox: "0 0 100 100", preserveAspectRatio: "none", width: "100%", height: "100%", style: { inset: "0" } },
        links.map(([a, b]) => s("line", { x1: nodes[a][0], y1: nodes[a][1], x2: nodes[b][0], y2: nodes[b][1] }))),
      nodes.map(([x, y], i) => h("span", { class: "net-dot", style: { left: `${x}%`, top: `${y}%`, width: `${sizes[i]}px`, height: `${sizes[i]}px`,
        background: i % 3 === 1 ? "var(--s-mid)" : i === 3 ? "var(--s-strong)" : "var(--surface)" } })),
      h("span", { style: { left: "34%", top: "52%" } }, sparkle(20)), h("span", { style: { left: "18%", top: "34%" } }, star(14)));
  }
  if (kind === "center") {
    const marks = [];
    for (let a = 0; a < 14; a++) for (let b = 0; b < 4; b++) marks.push([a * 7 + (b % 2 ? 3 : 0), b * 24 + 6, (a + b) % 3 === 0]);
    return h("div", { class: "pattern", "aria-hidden": "true" },
      marks.map(([x, y, full]) => h("span", { class: full ? "" : "hollow", style: { left: `${x}%`, top: `${y}%`, opacity: String(full ? 0.6 : 0.4) } },
        emblem(id, 30))));
  }
  const spots = [[2, 8, 120, false], [14, 46, 90, true], [6, 58, 70, false], [24, 10, 60, true], [30, 60, 110, false], [-3, 30, 80, true]];
  return h("div", { class: "pattern", "aria-hidden": "true" },
    spots.map(([x, y, size, hollow]) => h("span", { class: hollow ? "hollow" : "", style: { left: `${x}%`, top: `${y}%`, opacity: "0.85" } }, emblem(id, size))),
    h("span", { style: { left: "40%", top: "18%" } }, sparkle(22)), h("span", { style: { left: "47%", top: "72%" } }, star(14)));
}

function hero(d, id, counts) {
  const kind = heroKind(id);
  const total = d.topics.length;
  const chips = h("div", { class: "chips" },
    d.year ? h("span", { class: "year-chip" }, d.year) : null,
    d.periods.length ? d.periods.map((p, i) => h("span", { class: i === 0 ? "pill subject" : "pill outline" }, periodLabel(p)))
      : h("span", { class: "pill outline" }, "תקופה: לא ידוע"),
    d.indicator === "red" ? h("span", { class: "pill alert" }, h("span", { class: "red-indicator" }), "בוחן פתוח יותר מיומיים") : null);
  const line = total
    ? `${total} ${total === 1 ? "נושא" : "נושאים"} במעקב. ${counts.understood} הובנו, ${counts.learning + counts.reinforce} בתהליך.`
    : "עוד אין נושאים. הם יופיעו אחרי שהחומר הראשון יעובד.";
  const model = d.assessment_model === "bayesian" ? "נוסחה מאושרת" : d.assessment_model === "provisional" ? "מודל הערכה זמני" : "";
  const meter = h("div", { class: "meter", "data-key": `mastery:${d.subject_id}` },
    masteryRing(d.estimated_mastery, kind === "split" ? 180 : kind === "center" ? 118 : 96),
    h("div", { class: "stack", style: { gap: "2px" } },
      h("b", { style: { color: "var(--ink-strong)" } }, d.estimated_mastery === null || d.estimated_mastery === undefined ? "עוד אין מספיק ראיות לציון" : "שליטה משוערת, לפי הראיות"),
      model ? h("span", { class: "small muted" }, model) : null),
    kind === "center" ? statTiles(counts) : null);
  const title = h("div", { class: "title" },
    emblemTile(id, kind === "center" ? 104 : 96, "on-white"),
    h("div", {}, h("small", {}, "העולם של"), h("h1", {}, h("bdi", {}, d.subject))));
  return h("section", { class: `world-hero ${kind}`, "aria-label": `העולם של ${d.subject}` },
    pattern(id, kind),
    h("div", { class: "copy" }, title, chips, h("p", { class: "summary-line" }, line),
      kind === "split" ? statTiles(counts) : null,
      kind === "constellation" ? meter : null),
    kind !== "constellation" ? meter : null);
}

function nextStep(state, d, actions) {
  const next = state.subjectNext;
  if (!next) return h("section", { class: "next-step", "aria-label": "הצעד הבא" },
    h("span", { class: "emblem-tile", style: { "--tile": "58px" } }, star(28)),
    h("div", { class: "what" }, h("span", { class: "eyebrow" }, "הצעד הבא"), h("b", {}, "אין כרגע הצעה במקצוע הזה"),
      h("span", { class: "muted" }, "אפשר לבחור נושא מהרשימה ולפתוח בוחן קצר.")));
  const topic = d.topics.find((t) => t.id === next.topic_id);
  const what = next.action === "continue" ? "להמשיך את הפעילות" : (TYPE_LABELS[next.activity_type] || next.activity_type);
  return h("section", { class: "next-step", "aria-label": "הצעד הבא" },
    h("span", { class: "emblem-tile", style: { "--tile": "58px" } }, star(28)),
    h("div", { class: "what" }, h("span", { class: "eyebrow" }, "הצעד הבא המומלץ"),
      h("b", {}, what, topic ? [" · ", h("bdi", {}, topic.name)] : ""), h("span", { class: "muted" }, next.reason)),
    h("div", { class: "go" },
      h("button", { class: "btn big", onclick: () => actions.startRecommended(next) }, next.action === "continue" ? "להמשיך" : "להתחיל"),
      h("span", { class: "muted small" }, "אפשר לדלג – בלי השפעה")));
}

function trackCard(d, actions) {
  const t = d.completed_track;
  const sid = d.subject_id;
  return h("section", { class: "card", "aria-label": "חומר שכבר למדת" },
    h("div", { class: "row", style: { "justify-content": "space-between", gap: "16px" } },
      h("div", { class: "stack", style: { gap: "4px", flex: "1 1 360px" } },
        h("h3", {}, "חומר שכבר למדת"),
        h("p", { class: "muted" }, `${t.topics} נושאים מחומר שהסתיים · ${t.not_assessed} טרם הוערכו. סיום קורס לא נחשב הבנה – רק התשובות שלך.`)),
      t.step === "waiting"
        ? h("span", {}, `${TRACK_STEPS.waiting}: ${t.next_refresh_at.slice(0, 10)}`)
        : h("div", { class: "row" },
            h("span", {}, `השלב הבא: ${TRACK_STEPS[t.step]}`),
            h("button", { class: "btn subject", onclick: () => actions.startTrack(sid) }, "להתחיל"),
            t.step === "refresh" ? h("button", { class: "btn ghost", onclick: () => actions.startTrack(sid, "game") }, "משחק במקום") : null,
            h("span", { class: "muted small" }, "אפשר גם לדלג – בלי השפעה על ההתקדמות"))));
}

function topicCard(d, t, events, actions) {
  return h("div", { class: `tcard${events.fresh.has(t.id) ? " is-new" : ""}${events.completed.has(t.id) ? " is-done" : ""}`,
    id: `topic-${t.id}`, "data-key": `topic:${t.id}` },
    h("div", { class: "row", style: { "justify-content": "space-between" } }, h("bdi", { class: "name" }, t.name),
      events.fresh.has(t.id) ? h("span", { class: "pill gold" }, sparkle(12), "חדש") : null),
    h("div", { class: "score", title: percent(t.score) }, bar(t.score), h("span", {}, percent(t.score))),
    h("div", { class: "meta" }, `${t.evidence} ראיות · ${studyLabel(t.study.summary)}, ${ASSESS_LABELS[t.assessment] || ""}`,
      d.show_confidence && confidenceLabel(t.confidence) ? `, ${confidenceLabel(t.confidence)}` : ""),
    h("div", { class: "acts" },
      h("button", { class: "btn small", onclick: () => actions.startActivity(t.id, "quiz", "learn") }, "בוחן קצר"),
      h("button", { class: "btn ghost small", title: "פרויקט קטן עם הסבר לכל חלק בקוד ו-3 שאלות הבנה",
        onclick: () => actions.startActivity(t.id, "project", "mini_project") }, "מיני-פרויקט"),
      h("button", { class: "btn ghost small", onclick: () => actions.showHistory(t.id, t.name) }, "היסטוריה")));
}

function columns(d, events, actions) {
  if (!d.topics.length) return h("div", { class: "card" }, emptyState("עוד אין נושאים", "הם יופיעו אחרי שהחומר הראשון יעובד."));
  return h("div", { class: "columns" }, ORDER.map((k) => {
    const items = d.topics.filter((t) => t.state === k);
    return h("div", { class: `col ${k}` },
      h("div", { class: "head" }, stateGlyph(k, 24), h("div", {}, h("b", {}, `${COLS[k][0]} · ${items.length}`), h("span", {}, COLS[k][1]))),
      items.length ? [...items.slice(0, SHOW).map((t) => topicCard(d, t, events, actions)),
        items.length > SHOW ? h("details", { class: "more-topics" }, h("summary", {}, `עוד ${items.length - SHOW} נושאים`),
          items.slice(SHOW).map((t) => topicCard(d, t, events, actions))) : null]
        : h("p", { class: "muted small", style: { padding: "4px 6px" } }, "אין כרגע נושאים כאן."));
  }));
}

// Knowledge map: topics in learning order (prerequisites first, on the right), edges from skill_map
function knowledgeMap(d, events, actions) {
  const byName = new Map(d.topics.map((t) => [t.name, t]));
  const edges = d.skill_map.filter((e) => e.kind !== "partOf" && byName.has(e.from) && byName.has(e.to));
  if (!d.topics.length) return emptyState("עוד אין מפה", "היא תיבנה מהנושאים והקשרים ביניהם.");
  const level = new Map(d.topics.map((t) => [t.name, 0]));
  for (let pass = 0; pass < d.topics.length; pass++) {        // longest prerequisite chain; bounded, so cycles cannot hang
    let moved = false;
    for (const e of edges) if (e.kind === "prerequisite" && level.get(e.to) < level.get(e.from) + 1) { level.set(e.to, level.get(e.from) + 1); moved = true; }
    if (!moved) break;
  }
  const cols = [];
  for (const t of d.topics) (cols[level.get(t.name)] ||= []).push(t);
  const colW = 220, rowH = 70, pad = 30;
  const rows = Math.max(...cols.map((c) => (c ? c.length : 0)));
  const width = Math.max(cols.length * colW, 340), height = rows * rowH + pad * 2;
  const pos = new Map();
  cols.forEach((col, li) => (col || []).forEach((t, ri) => {
    const offset = ((rows - col.length) * rowH) / 2;
    pos.set(t.name, { x: width - (li + 0.5) * colW, y: pad + offset + (ri + 0.5) * rowH });
  }));
  const paths = edges.map((e) => {
    const a = pos.get(e.from), b = pos.get(e.to), m = (a.x + b.x) / 2;
    const done = byName.get(e.from).state === "understood" && byName.get(e.to).state === "understood";
    return s("path", { class: `edge${done ? " done" : ""}${e.kind === "related" ? " related" : ""}`, d: `M${a.x} ${a.y} C${m} ${a.y} ${m} ${b.y} ${b.x} ${b.y}` });
  });
  return h("div", { class: "map-scroll" },
    h("div", { class: "kmap", style: { width: `${width}px`, height: `${height}px` } },
      s("svg", { class: "edges", width, height, viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true" }, paths),
      d.topics.map((t) => {
        const p = pos.get(t.name);
        return h("button", { class: `knode st-${t.state}${events.fresh.has(t.id) ? " is-new" : ""}`,
          style: { left: `${p.x}px`, top: `${p.y}px` }, "data-glow": events.completed.has(t.id) ? "" : null,
          title: `${t.name}: ${masteryLabel(t.state, t.assessment)}`, "aria-label": `${t.name}, ${masteryLabel(t.state, t.assessment)}. היסטוריה`,
          onclick: () => actions.showHistory(t.id, t.name) },
          stateGlyph(t.state, 15), h("bdi", {}, t.name));
      })));
}

export function subjectView(state, actions) {
  const d = state.dashboard;
  if (!d) return h("section", {}, skeleton(3), skeleton(4));
  const id = identityOf(d.subject_id, d.subject);
  const events = topicEvents(d.subject_id, d.topics);
  const counts = countStates(d.topics);
  const pp = d.project_progress;
  return h("section", { style: subjectVars(id) },
    h("nav", { class: "crumbs", "aria-label": "מיקום" },
      h("button", { class: "link", onclick: () => actions.go("home") }, "העולם שלך ללמידה"), h("span", { "aria-hidden": "true" }, "‹"), h("bdi", {}, d.subject)),
    h("div", { style: { display: "flex", "flex-direction": "column" } }, hero(d, id, counts), nextStep(state, d, actions)),
    h("div", { class: "guide" }, icon("info"),
      h("span", {}, h("b", {}, "איך משתמשים בדף? "), "הכפתור האדום למעלה הוא הצעד המומלץ. למטה – הנושאים לפי מצב הידע; "
        + "\"בוחן קצר\" ליד נושא בודק אותו בכמה שאלות. מפת הידע והפרטים הנוספים נפתחים בלחיצה."),
      h("button", { class: "link", style: { "margin-inline-start": "auto", "white-space": "nowrap" }, onclick: () => actions.addFor(d.subject_id) }, "+ הוספת קובץ או נושא")),
    d.completed_track ? trackCard(d, actions) : null,

    h("section", { class: "stack", style: { gap: "20px" }, "aria-label": "הנושאים" },
      h("div", { class: "section-head" }, h("div", { class: "intro" }, h("h2", {}, "הנושאים שלך ב־", h("bdi", {}, d.subject)),
        h("p", {}, "מסודרים לפי ארבעת מצבי הידע. כל נושא אפשר לבדוק בבוחן קצר."))),
      columns(d, events, actions)),

    state.history ? h("section", { class: "card tinted", id: "topic-history", "aria-label": "היסטוריה" },
      h("h3", {}, "היסטוריה: ", h("bdi", {}, state.history.name)),
      h("ol", { class: "timeline" }, state.history.items.map((r) =>
        h("li", {}, h("span", { class: "dot" }),
          h("div", { class: "stack", style: { gap: "2px" } },
            h("span", {}, historyLabel(r.entity, r.action), r.reason ? ` – ${r.reason}` : ""),
            h("span", { class: "muted small" }, `${r.at.slice(0, 16).replace("T", " ")} · ${MODE[r.mode] || "אוטומטי"}`)))))) : null,

    h("details", { class: "more" }, h("summary", {}, "מפת הידע – מה בא לפני מה"), h("div", { class: "inner" },
    h("section", { class: "map-zone", "aria-label": "מפת הידע" },
      h("div", { class: "section-head" }, h("div", { class: "intro" }, h("h2", {}, "מפת הידע"), h("p", {}, "מה בא לפני מה. מתחילים מימין.")),
        h("span", { class: "muted small" }, "קו מלא: דרישת קדם · מקווקו: קשור · לחיצה פותחת היסטוריה")),
      knowledgeMap(d, events, actions),
      d.skill_map.some((e) => e.kind === "partOf")
        ? h("p", { class: "small muted" }, "מיומנויות: ", d.skill_map.filter((e) => e.kind === "partOf").map((e, i) => [i ? " · " : "", h("bdi", {}, e.from), " ← ", h("bdi", {}, e.to)]))
        : null))),

    h("details", { class: "more" }, h("summary", {}, "פרויקטים, הישגים והתפתחות"), h("div", { class: "inner" },
    h("section", { class: "trio", "aria-label": "פעילויות והישגים" },
      h("div", { class: "card" },
        h("h3", {}, "פרויקטים ובחנים"),
        pp && pp.projects
          ? h("div", { class: "box", "data-key": `project:${d.subject_id}` },
              h("span", { class: "small muted", style: { "font-weight": "700" } }, "פרויקט"),
              h("span", { style: { "font-weight": "600", color: "var(--ink-strong)" } }, pp.last_title || ""),
              bar(pp.items_total ? pp.items_answered / pp.items_total : 0),
              h("span", { class: "small muted" }, `${pp.items_answered}/${pp.items_total} שאלות נענו · ${pp.finished}/${pp.projects} פרויקטים הושלמו`))
          : h("p", { class: "muted" }, "עוד אין פרויקט במקצוע הזה."),
        d.indicator === "red"
          ? h("div", { class: "box alert" }, h("span", { class: "kind" }, "בוחן פתוח יותר מיומיים"))
          : null,
        h("p", { class: "small muted" }, "בוחן קצר זמין לכל נושא, מתוך רשימת הנושאים."),
        d.work_minutes_7d ? h("p", { class: "small muted" }, `זמן עבודה ב-7 הימים האחרונים (ActivityWatch): ${Math.round(d.work_minutes_7d / 6) / 10} שעות – זמן אינו ראיה להבנה.`) : null),
      h("div", { class: "card gold" },
        h("h3", { class: "row", style: { gap: "8px" } }, star(24), "הישגים ב־", h("bdi", {}, d.subject)),
        counts.understood
          ? h("div", { class: "win" }, h("span", { class: "badge-star" }, star(22)),
              h("div", { class: "stack", style: { gap: "0" } }, h("span", { class: "t" }, `${counts.understood} ${counts.understood === 1 ? "נושא הובן" : "נושאים הובנו"}`),
                h("span", { class: "s" }, "לפי התשובות שלך")))
          : h("p", { class: "muted" }, "הכוכב הראשון יופיע כשנושא יעבור ל\"הובן\"."),
        d.strengths && d.strengths.length
          ? h("div", { class: "stack", style: { gap: "4px" } }, h("span", { class: "small", style: { "font-weight": "700", color: "var(--ink-strong)" } }, "חוזקות (לפי הראיות)"),
              d.strengths.map((x) => h("span", {}, x.text)))
          : null),
      h("div", { class: "card" },
        h("h3", {}, "התפתחות"),
        (d.timeline || []).length
          ? h("ol", { class: "timeline" }, d.timeline.slice(-6).reverse().map((r) => {
              const [entity, action] = String(r.what).split(" ");
              return h("li", {}, h("span", { class: "dot" }), h("div", { class: "stack", style: { gap: "2px" } },
                h("span", {}, historyLabel(entity, action)), r.why ? h("span", { class: "muted small" }, r.why) : null));
            }))
          : h("p", { class: "muted" }, "עדיין אין שינויים."))))));
}
