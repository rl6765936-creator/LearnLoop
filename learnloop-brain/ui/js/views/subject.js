// Subject page – a landing page per subject, in its own colors and pattern (decision 09.12.2026).
// Same glass cards, fonts and components as the rest of the site; only the accents change.
// Sections: hero · next step · topics in chapters · study files · projects · quizzes.
// Data: the subject dashboard + the next-step call. Chapters are display only (the data is unchanged).
import { h, s } from "../dom.js";
import { emptyState, icon, identityOf, mono, primaryButton, skeleton } from "../components.js";
import { SHAPES, subjectLook } from "../identity.js";
import { topicEvents } from "../effects.js";
import { percent, TYPE_LABELS } from "../format.js";
import { journeyMap } from "../journey.js";
import { thinkButtons } from "../think.js";
import { quickPractice } from "./drill.js";

// Display statuses (5): 'learning' splits by score into "not understood" and "learning"
const STATUS = {
  understood: { label: "הובן", many: "הובנו" },
  reinforce: { label: "לחיזוק", many: "לחיזוק" },
  missed: { label: "לא הובן", many: "לא הובנו" },
  learning: { label: "בלמידה", many: "בלמידה" },
  new: { label: "עוד לא נבדק", many: "עוד לא נבדקו" },
};
const STATUS_ORDER = ["understood", "learning", "reinforce", "missed", "new"];
const ATTENTION = ["reinforce", "missed", "learning", "new", "understood"];     // order inside a chapter
const GENERAL = "כללי";
const CHAPTERS_SHOWN = 8, FILES_SHOWN = 4, FLAT_UP_TO = 10;    // a small subject: one open list, no chapters
const TRACK_STEPS = { placement: "בחן רחב ראשוני", track_project: "פעילות לבדיקת הבנה", refresh: "רענון שבועי" };

export function statusOf(t) {
  if (t.state === "learning") return t.score !== null && t.score !== undefined && t.score < 0.5 ? "missed" : "learning";
  return STATUS[t.state] ? t.state : "new";
}

// Remembered while the app is open, so a re-render keeps what she opened
const opened = new Map();          // subject id -> Set(chapter name)
const showAll = new Map();         // subject id -> Set("chapters" | "files")
const setOf = (m, id) => { if (!m.has(id)) m.set(id, new Set()); return m.get(id); };

function countBy(topics) {
  const c = { understood: 0, learning: 0, reinforce: 0, missed: 0, new: 0 };
  for (const t of topics) c[statusOf(t)]++;
  return c;
}

function statusBar(counts, cls = "sp-bar") {
  const total = STATUS_ORDER.reduce((n, k) => n + counts[k], 0);
  return h("div", { class: cls, role: "img",
    "aria-label": STATUS_ORDER.filter((k) => counts[k]).map((k) => `${counts[k]} ${STATUS[k].many}`).join(", ") || "אין נושאים" },
    total ? STATUS_ORDER.filter((k) => counts[k]).map((k) => h("i", { class: `st-${k}`, style: { flex: String(counts[k]) } }))
      : h("i", { class: "st-new", style: { flex: "1" } }));
}

function chapters(topics, materials) {
  if (topics.length <= FLAT_UP_TO) return topics.length ? [{ name: "כל הנושאים", topics }] : [];
  const pos = new Map();                       // course order = the natural order of her files
  for (const f of materials || []) if (f.chapter && !pos.has(f.chapter)) pos.set(f.chapter, pos.size);
  const by = new Map();
  for (const t of topics) {
    const name = t.chapter || GENERAL;
    if (!by.has(name)) by.set(name, []);
    by.get(name).push(t);
  }
  const at = (n) => (n === GENERAL ? 1e9 : pos.has(n) ? pos.get(n) : 1e8);
  const natural = (a, b) => at(a) - at(b) || a.localeCompare(b, "he", { numeric: true, sensitivity: "base" });
  return [...by.keys()].sort(natural).map((name) => ({ name, topics: by.get(name) }));
}

// ---------- 1. hero ----------
function watermark(shape) {
  const [body, inner] = SHAPES[shape] || SHAPES.circle;
  return s("svg", { class: "sp-mark", viewBox: "0 0 48 48", "aria-hidden": "true" },
    s("path", { d: body }), s("path", { d: inner }));
}

function hero(d, id, look, counts, chapterCount) {
  const files = (d.materials || []).length;
  const m = d.estimated_mastery;
  const known = d.topics.filter((t) => t.score !== null && t.score !== undefined).length;
  const line = !d.topics.length ? "הנושאים יופיעו כאן אחרי שהחומר הראשון יעובד."
    : !known ? "עוד אין תשובות במקצוע הזה. בוחן קצר יתחיל את התמונה."
    : counts.reinforce + counts.missed ? `${counts.reinforce + counts.missed} נושאים מחכים לחיזוק. כל השאר בדרך.`
    : "הכל זורם. ממשיכים בקצב שלך.";
  return h("section", { class: `sp-hero glass pat-${look.pattern}`, "aria-label": d.subject },
    watermark(look.shape),
    h("div", { class: "sp-id" },
      mono(id, 84, "bigmono sp-mono"),
      h("div", { class: "sp-title" },
        h("div", { class: "sp-kicker" }, d.year ? h("span", { class: "sp-year" }, d.year) : null,
          h("span", {}, `${d.topics.length} נושאים`),
          chapterCount > 1 ? h("span", {}, `${chapterCount} פרקים`) : null,
          files ? h("span", {}, `${files} קבצים`) : null),
        h("h1", {}, d.subject),
        h("p", {}, line)),
      m === null || m === undefined ? h("div", { class: "sp-mastery none" }, h("small", {}, "עוד אין ציון"))
        : h("div", { class: "sp-mastery" }, h("span", { class: "num" }, percent(m)), h("small", {}, "שליטה משוערת"))),
    statusBar(counts));
}

// ---------- 2. next step ----------
function nextCard(state, d, actions) {
  const next = state.subjectNext;
  const topic = next && d.topics.find((t) => t.id === next.topic_id);
  const what = next ? (next.action === "continue" ? "להמשיך את הפעילות" : TYPE_LABELS[next.activity_type] || next.activity_type) : "";
  return h("section", { class: "sp-next glass" },
    h("div", { class: "sp-next-ic" }, icon("sparkles")),
    h("div", { class: "tx" }, h("small", {}, "הצעד הבא"),
      next ? [h("b", {}, `${what}${topic ? ": " : ""}`, topic ? h("bdi", {}, topic.name) : ""), next.reason ? h("span", {}, next.reason) : null]
        : [h("b", {}, "אין כרגע הצעה"), h("span", {}, "כשיהיה צעד שכדאי לעשות כאן, הוא יופיע במקום הזה.")]),
    next ? primaryButton(next.action === "continue" ? "להמשיך" : "להתחיל", () => actions.startRecommended(next)) : null);
}

// ---------- 3. topics in chapters ----------
function chatButton(actions, topicId, label = "צ'אט על הנושא") {
  if (typeof actions.openChat !== "function" || !topicId) return null;
  return h("button", { class: "sp-icbtn", type: "button", title: label, "aria-label": label,
    onclick: (e) => { e.stopPropagation(); actions.openChat({ kind: "topic", id: topicId }); } }, icon("message-circle", 16));
}

// "משחק" on a topic: a click turns it into the two card games to choose from
function gameButton(actions, topicId, name) {
  if (typeof actions.startGame !== "function") return null;
  const btn = h("button", { class: "sp-quiz", type: "button", title: "משחק מהנושא" }, icon("puzzle", 14), "משחק");
  btn.onclick = (e) => {
    e.stopPropagation();
    btn.replaceWith(h("span", { class: "sp-gamepick" },
      h("button", { class: "sp-quiz", type: "button", onclick: () => actions.startGame(topicId, "memory") }, "זיכרון"),
      h("button", { class: "sp-quiz", type: "button", onclick: () => actions.startGame(topicId, "dobble") }, "דאבל"),
      thinkButtons(actions, { topic_id: topicId, name })));
  };
  return btn;
}

// ---------- games card: pick a topic, then memory or Dobble-style ----------
function gamesCard(d, actions) {
  if (typeof actions.startGame !== "function" || !d.topics.length) return null;
  const rank = (t) => ATTENTION.indexOf(statusOf(t));
  const sorted = [...d.topics].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const sel = h("select", { class: "sp-select", "aria-label": "נושא למשחק" },
    sorted.slice(0, 200).map((t) => h("option", { value: t.id }, t.name)));
  return h("section", { class: "sp-card glass" },
    h("div", { class: "sp-sh" }, h("h3", {}, "משחקים")),
    h("p", { class: "sp-note" }, "לומדים מושגים בכיף: בוחרים נושא ומשחקים."),
    sel,
    h("div", { class: "sp-btns" },
      h("button", { class: "sp-act primary", type: "button", onclick: () => actions.startGame(sel.value, "memory") }, icon("sparkles", 17), "משחק זיכרון"),
      h("button", { class: "sp-act", type: "button", onclick: () => actions.startGame(sel.value, "dobble") }, icon("puzzle", 17), "דאבל")),
    h("div", { class: "sp-btns tk-think-row" },
      thinkButtons(actions, () => ({ topic_id: sel.value, name: sel.selectedOptions[0]?.textContent || "" }), "sp-act")));
}

function topicChip(d, t, st, actions, events) {
  const quiz = !d.year_a && st !== "understood"
    ? h("button", { class: "sp-quiz", type: "button", title: "בוחן קצר על הנושא",
      onclick: () => actions.startActivity(t.id, "quiz", st === "reinforce" ? "reinforce" : "learn") }, "בוחן") : null;
  return h("li", { class: `sp-chip st-${st}`, id: `topic-${t.id}`, "data-glow": events.completed.has(t.id) ? "" : null },
    h("bdi", { class: "nm" }, t.name), quiz, gameButton(actions, t.id, t.name), chatButton(actions, t.id));
}

// Inside an open chapter: one short row per status, the label once (not on every topic)
function chapterBody(d, topics, actions, events) {
  const groups = new Map(ATTENTION.map((k) => [k, []]));
  for (const t of topics) groups.get(statusOf(t)).push(t);
  return [...groups].filter(([, list]) => list.length).map(([st, list]) =>
    h("div", { class: `sp-group st-${st}` },
      h("span", { class: "gl" }, h("i", { class: "dot" }), STATUS[st].label, h("small", {}, String(list.length))),
      h("ul", {}, list.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }))
        .map((t) => topicChip(d, t, st, actions, events)))));
}

function chapterRow(d, ch, actions, events, open) {
  const counts = countBy(ch.topics);
  const attention = counts.reinforce + counts.missed;
  const body = h("div", { class: "sp-chips" });
  const fill = () => { if (!body.childElementCount) body.append(...chapterBody(d, ch.topics, actions, events)); };
  const row = h("div", { class: "sp-ch", "data-open": open ? "" : null,
    "data-glow": ch.topics.some((t) => events.completed.has(t.id)) && !open ? "" : null },
    h("button", { class: "sp-ch-head", type: "button", "aria-expanded": open ? "true" : "false",
      onclick: (e) => {
        const isOpen = row.hasAttribute("data-open");
        const set = setOf(opened, d.subject_id);
        if (isOpen) { row.removeAttribute("data-open"); set.delete(ch.name); }
        else { fill(); row.setAttribute("data-open", ""); set.add(ch.name); }
        e.currentTarget.setAttribute("aria-expanded", isOpen ? "false" : "true");
      } },
      h("span", { class: "chev" }, icon("chevron-left", 18)),
      h("bdi", { class: "nm" }, ch.name),
      h("span", { class: "cnt" }, `${ch.topics.length} ${ch.topics.length === 1 ? "נושא" : "נושאים"}`),
      attention ? h("span", { class: "warn" }, `${attention} לחיזוק`) : null,
      counts.understood === ch.topics.length ? h("span", { class: "done" }, icon("circle-check", 15), "הכל הובן") : null,
      statusBar(counts, "sp-bar mini")),
    body);
  if (open) fill();
  return row;
}

function topicsSection(d, actions, events, list) {
  const set = setOf(opened, d.subject_id);
  const all = setOf(showAll, d.subject_id).has("chapters");
  const single = list.length === 1;
  const shown = all ? list : list.slice(0, CHAPTERS_SHOWN);
  const wrap = h("div", { class: `sp-chlist${single ? " single" : ""}` }, shown.map((ch) => chapterRow(d, ch, actions, events, single || set.has(ch.name))));
  const more = list.length - shown.length;
  return h("section", { class: "sp-topics glass" },
    h("div", { class: "sp-sh" }, h("h3", {}, "נושאים"),
      h("small", {}, list.length > 1 ? `${list.length} פרקים, לפי הקבצים שלך` : "")),
    d.topics.length ? wrap : emptyState("עוד אין נושאים", "הם יופיעו אחרי שהחומר הראשון יעובד.", null, "layers", "butter"),
    more > 0 ? h("button", { class: "sp-more", type: "button", onclick: (e) => {
      setOf(showAll, d.subject_id).add("chapters");
      wrap.append(...list.slice(CHAPTERS_SHOWN).map((ch) => chapterRow(d, ch, actions, events, set.has(ch.name))));
      e.currentTarget.remove();
    } }, `עוד ${more} פרקים`) : null);
}

// ---------- 4. study files ----------
function materialsCard(d, actions) {
  const files = d.materials || [];
  const all = setOf(showAll, d.subject_id).has("files");
  const row = (f) => h("li", { class: f.status === "active" ? "" : "gone", title: f.rel_path },
    h("span", { class: "ic" }, icon(/\.(py|cs|js|ts|java|sql|c|cpp|ipynb)$/i.test(f.name) ? "code" : "book-open", 16)),
    h("bdi", { class: "nm" }, f.name),
    h("small", {}, f.status !== "active" ? "הוסר מהתיקייה" : f.topics ? `${f.topics} נושאים` : ""));
  const list = h("ul", { class: "sp-files" }, (all ? files : files.slice(0, FILES_SHOWN)).map(row));
  const more = all ? 0 : files.length - FILES_SHOWN;
  return h("section", { class: "sp-card glass" },
    h("div", { class: "sp-sh" }, h("h3", {}, "חומרי לימוד"),
      h("button", { class: "sp-link", type: "button", onclick: () => actions.addFor(d.subject_id) }, icon("plus", 15), "הוספה")),
    files.length ? list : h("p", { class: "sp-note" }, "עוד אין קבצים במקצוע הזה."),
    more > 0 ? h("button", { class: "sp-more", type: "button", onclick: (e) => {
      setOf(showAll, d.subject_id).add("files");
      list.append(...files.slice(FILES_SHOWN).map(row)); e.currentTarget.remove();
    } }, `עוד ${more} קבצים`) : null);
}

// ---------- 5. projects ----------
function projectsCard(d, actions) {
  const pp = d.project_progress;
  const can = typeof actions.openProjectChat === "function";
  if (!(pp && pp.projects) && !can) return null;
  const waiting = d.year_a && !(d.import_status && d.import_status.complete);
  return h("section", { class: "sp-card glass" },
    h("div", { class: "sp-sh" }, h("h3", {}, "פרויקטים")),
    pp && pp.projects ? h("div", { class: "sp-proj" },
      h("b", {}, h("bdi", {}, pp.last_title || "הפרויקט האחרון")),
      h("span", {}, `${pp.finished} מתוך ${pp.projects} הושלמו`),
      h("div", { class: "sp-prog" }, h("i", { style: { width: `${pp.items_total ? Math.round((pp.items_answered / pp.items_total) * 100) : 0}%` } })))
      : h("p", { class: "sp-note" }, "פרויקט קטן עוזר לראות איך הנושאים עובדים יחד."),
    can ? h("button", { class: "sp-act", type: "button", disabled: waiting ? true : null,
      onclick: () => actions.openProjectChat(d.subject_id) }, icon("folder-kanban", 17), "יצירת פרויקט קטן") : null,
    can && waiting ? h("p", { class: "sp-note" }, "אפשר אחרי שכל הקבצים יובאו.") : null);
}

// ---------- 6. quizzes ----------
function importLine(st) {
  if (!st || !st.total) return null;
  return st.complete ? h("span", { class: "sp-ok" }, icon("check", 14), "הכל יובא")
    : h("span", { class: "sp-wait" }, `${st.imported} מתוך ${st.total} קבצים יובאו`);
}

function quizCard(d, actions) {
  if (d.year_a) {
    const q = d.year_a_quiz || {};
    const can = typeof actions.startComprehensive === "function";
    const weakTopic = (q.weak_topic_ids || [])[0];
    return h("section", { class: "sp-card sp-quizcard glass" },
      h("div", { class: "sp-sh" }, h("h3", {}, "בוחן מקיף"), chatButton(actions, weakTopic, "צ'אט על החומר")),
      h("p", { class: "sp-note" }, "בוחן אחד על כל החומר של השנה. ממנו נדע מה כבר יושב ומה לחזק."),
      h("div", { class: "sp-meta" }, importLine(d.import_status),
        q.last_score !== null && q.last_score !== undefined ? h("span", {}, `ציון אחרון ${percent(q.last_score)}`) : null),
      h("div", { class: "sp-btns" },
        h("button", { class: "sp-act primary", type: "button", disabled: q.available && can ? null : true,
          onclick: () => actions.startComprehensive(d.subject_id, "full") }, icon("list-checks", 17), "להתחיל בוחן מקיף"),
        q.can_request_weak && can ? h("button", { class: "sp-act", type: "button",
          onclick: () => actions.startComprehensive(d.subject_id, "weak") }, "רק מה שחלש") : null),
      !q.available && q.locked_reason ? h("p", { class: "sp-note" }, q.locked_reason) : null);
  }
  const rank = (t) => ATTENTION.indexOf(statusOf(t));
  const target = [...d.topics].filter((t) => statusOf(t) !== "understood").sort((a, b) => rank(a) - rank(b))[0]
    || [...d.topics].sort((a, b) => (a.score ?? 0) - (b.score ?? 0))[0];
  const tr = d.completed_track;
  return h("section", { class: "sp-card sp-quizcard glass" },
    h("div", { class: "sp-sh" }, h("h3", {}, "בחנים"), target ? chatButton(actions, target.id) : null),
    target ? h("p", { class: "sp-note" }, "הבא בתור: ", h("bdi", {}, target.name)) : h("p", { class: "sp-note" }, "בחנים יופיעו כשיהיו נושאים."),
    target ? h("div", { class: "sp-btns" },
      h("button", { class: "sp-act primary", type: "button",
        onclick: () => actions.startActivity(target.id, "quiz", target.state === "reinforce" ? "reinforce" : "learn") }, icon("list-checks", 17), "עוד בוחן"),
      null) : null,
    tr && tr.step !== "waiting" && TRACK_STEPS[tr.step] ? h("button", { class: "sp-link", type: "button",
      onclick: () => actions.startTrack(d.subject_id) }, `${TRACK_STEPS[tr.step]} על חומר שכבר למדת`, icon("chevron-left", 15)) : null);
}

// ---------- footer: topics and study files, folded until she opens them ----------
function fold(d, key, title, note, build, iconName) {
  const set = setOf(opened, d.subject_id);
  const body = h("div", { class: "sp-fold-body" });
  const isOpen = set.has(key);
  if (isOpen) body.append(build());
  const head = h("button", { class: "sp-fold-head", type: "button", "aria-expanded": String(isOpen) },
    iconName ? h("span", { class: "sp-fold-ic" }, icon(iconName, 18)) : null,
    h("b", {}, title), note ? h("small", {}, note) : null, icon("chevron-down", 18));
  const el = h("div", { class: `sp-fold${isOpen ? " open" : ""}` }, head, body);
  head.onclick = () => {
    const open = !el.classList.contains("open");
    if (open) { set.add(key); if (!body.childNodes.length) body.append(build()); } else set.delete(key);
    el.classList.toggle("open", open);
    head.setAttribute("aria-expanded", String(open));
  };
  return el;
}

export function subjectView(state, actions) {
  const d = state.dashboard;
  if (!d) return h("div", { class: "sp" }, skeleton(), skeleton());
  const id = identityOf(d.subject_id, d.subject);
  const look = subjectLook(id.color, id.shape);
  const events = topicEvents(d.subject_id, d.topics);
  const counts = countBy(d.topics);
  const list = chapters(d.topics, d.materials);
  return h("div", { class: `sp look-${id.color}`, style: look.vars },
    hero(d, id, look, counts, list.length),
    nextCard(state, d, actions),
    // Everything else waits behind a calm heading and opens on a tap (2026-12-09: "רק מה שאני צריכה יפתח כשאלחץ").
    h("div", { class: "sp-folds" },
      fold(d, "sec:journey", "מפת המסע", `${counts.understood} מתוך ${d.topics.length} הובנו`,
        () => journeyMap(state, d, actions) || h("p", { class: "note" }, "עוד אין נושאים במפה."), "map"),
      fold(d, "sec:quiz", "בחנים", "", () => quizCard(d, actions), "list-checks"),
      fold(d, "sec:play", "משחקים ותרגול מהיר", "זיכרון, דאבל, מרוץ, כרטיסיות ועוד",
        () => h("div", { class: "sp-play" }, gamesCard(d, actions), quickPractice(d.subject_id, actions)), "sparkles"),
      fold(d, "sec:proj", "פרויקטים", "", () => projectsCard(d, actions), "folder-kanban"),
      fold(d, "sec:topics", "נושאים", d.topics.length ? `${d.topics.length} נושאים${list.length > 1 ? ` · ${list.length} פרקים` : ""}` : "",
        () => topicsSection(d, actions, events, list), "layers"),
      fold(d, "sec:files", "חומרי לימוד", (d.materials || []).length ? `${d.materials.length} קבצים` : "",
        () => materialsCard(d, actions), "book-open")));
}
