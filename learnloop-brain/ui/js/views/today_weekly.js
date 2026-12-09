// "מושג היום" (a small card beside the greeting on home) and "השבוע שלך" (the short weekly summary
// at the top of the progress page). Both load their own data once and re-render; nothing here
// changes mastery or progress – the summary only reads her own answers.
import { h } from "../dom.js";
import { api } from "../api.js";
import { icon, identityOf, mono, subjectVars } from "../components.js";
import { percent } from "../format.js";

const cache = { today: undefined, weekly: undefined, weeklyAt: 0, busy: {} };

function load(key, fetcher, actions, maxAgeMs = Infinity) {
  const fresh = cache[key] !== undefined && (Date.now() - (cache[key + "At"] || 0) < maxAgeMs);
  if (fresh || cache.busy[key]) return;
  cache.busy[key] = true;
  fetcher().then((data) => { cache[key] = data; }).catch(() => { cache[key] = cache[key] || null; })
    .finally(() => { cache[key + "At"] = Date.now(); cache.busy[key] = false; if (typeof actions.rerender === "function") actions.rerender(); });
}

// ------------------------------------------------------------------ concept of the day
let sheetEl = null;
function closeSheet() {
  if (!sheetEl) return;
  const el = sheetEl;
  sheetEl = null;
  el.classList.add("out");
  document.removeEventListener("keydown", onKey);
  setTimeout(() => el.remove(), 260);
  document.querySelector(".td-card")?.focus();
}
function onKey(e) { if (e.key === "Escape") closeSheet(); }

function openSheet(item, actions) {
  closeSheet();
  const dialog = h("div", { class: "td-sheet glass", role: "dialog", "aria-modal": "true", "aria-labelledby": "td-title" },
    h("div", { class: "td-orb", "aria-hidden": "true" }),
    h("div", { class: "td-top" },
      h("span", { class: "td-kicker" }, icon("sparkles", 15), "מושג היום", item.subject ? h("bdi", { class: "td-sub" }, item.subject) : null),
      h("button", { class: "td-x", type: "button", "aria-label": "לסגור", onclick: closeSheet }, icon("x", 18))),
    h("h2", { id: "td-title" }, h("bdi", {}, item.title)),
    h("p", { class: "td-expl" }, item.explanation),
    item.example ? h("div", { class: "td-ex" }, h("small", {}, icon("lightbulb", 14), "דוגמה"), h("pre", { dir: "ltr" }, item.example)) : null,
    h("div", { class: "td-foot" },
      h("button", { class: "td-more", type: "button", onclick: () => { closeSheet(); actions.go("enrichment"); } },
        "לעוד על המושג", icon("arrow-left", 16)),
      h("span", { class: "td-note" }, "מושג חדש מחכה כאן מחר")));
  sheetEl = h("div", { class: "td-veil", onclick: (e) => { if (e.target === sheetEl) closeSheet(); } }, dialog);
  document.body.append(sheetEl);
  document.addEventListener("keydown", onKey);
  dialog.querySelector(".td-x").focus();
}

function weekStartLink(actions) {
  const d = new Date().getDay();               // Sunday / Monday: one quiet line to the weekly summary
  if (d !== 0 && d !== 1) return null;
  return h("button", { class: "td-week", type: "button", onclick: () => actions.go("progress") },
    icon("calendar-check", 15), "הסיכום של השבוע שעבר מחכה לך", icon("chevron-left", 14));
}

export function todayCard(state, actions) {
  load("today", api.conceptToday, actions);
  const item = cache.today && cache.today.item;
  const link = weekStartLink(actions);
  if (!item) return link ? h("div", { class: "td-col" }, link) : null;
  return h("div", { class: "td-col" },
    h("button", { class: "td-card glass", type: "button", "aria-haspopup": "dialog",
      "aria-label": `מושג היום: ${item.title}. לחיצה פותחת הסבר`, onclick: () => openSheet(item, actions) },
      h("span", { class: "td-glow", "aria-hidden": "true" }),
      h("span", { class: "td-kicker" }, icon("sparkles", 14), "מושג היום"),
      h("b", { class: "td-name" }, h("bdi", {}, item.title)),
      h("span", { class: "td-teaser" }, item.teaser),
      h("span", { class: "td-open", "aria-hidden": "true" }, "לגלות", icon("arrow-left", 14))),
    link);
}

// ------------------------------------------------------------------ weekly summary
const fmtDay = (iso) => { const [, m, d] = String(iso).split("-"); return `${Number(d)}.${Number(m)}`; };

function subjectDot(r, state) {
  const sub = state.subjects.find((s) => s.id === r.subject_id);
  return sub ? mono(identityOf(sub.id, sub.name), 26, "mono td-mono") : null;
}
function tinted(r, state) {
  const sub = state.subjects.find((s) => s.id === r.subject_id);
  return sub ? subjectVars(identityOf(sub.id, sub.name)) : null;
}

function ring(avg) {
  const deg = Math.round(Math.max(0, Math.min(1, avg || 0)) * 360);
  return h("span", { class: "wk-ring", style: { "--deg": `${deg}deg` }, title: `ממוצע ${percent(avg)}` }, h("i", {}, percent(avg)));
}

function lane(cls, ic, title, rows, empty) {
  return h("section", { class: `wk-lane ${cls}` },
    h("header", {}, h("span", { class: "wk-ic" }, icon(ic, 17)), h("h4", {}, title)),
    rows.length ? h("ul", {}, rows) : h("p", { class: "wk-empty" }, empty));
}

export function weeklyCard(state, actions) {
  load("weekly", api.weekly, actions, 30000);
  const w = cache.weekly;
  if (w === undefined) return h("div", { class: "wk glass wk-loading", "aria-busy": "true", "aria-label": "טוען את הסיכום השבועי" });
  if (!w) return null;
  const n = w.numbers || {};
  const learned = (w.learned || []).map((r, i) => h("li", { style: { ...tinted(r, state), "--i": i } },
    subjectDot(r, state), h("span", { class: "wk-t" }, h("bdi", {}, r.topic), h("small", {}, r.answers === 1 ? "תשובה אחת" : `${r.answers} תשובות`)),
    ring(r.average)));
  const stronger = (w.stronger || []).map((r, i) => h("li", { style: { ...tinted(r, state), "--i": i } },
    h("span", { class: "wk-up", "aria-hidden": "true" }, icon("trending-up", 15)),
    h("span", { class: "wk-t" }, h("bdi", {}, r.topic), h("small", {}, r.why))));
  const recs = (w.recommended || []).map((r, i) => h("li", { style: { ...tinted(r, state), "--i": i } },
    h("button", { type: "button", class: "wk-go", onclick: () => actions.openSubject(r.subject_id) },
      subjectDot(r, state), h("span", { class: "wk-t" }, h("bdi", {}, r.topic), h("small", {}, r.why)), icon("chevron-left", 15))));
  const chips = n.answers ? [
    [n.answers, n.answers === 1 ? "תשובה" : "תשובות"], [n.days, n.days === 1 ? "יום למידה" : "ימי למידה"],
    [n.topics, n.topics === 1 ? "נושא" : "נושאים"]] : [];
  return h("section", { class: "wk glass", "aria-label": "סיכום שבועי" },
    h("div", { class: "wk-ribbon", "aria-hidden": "true" }),
    h("div", { class: "wk-head" },
      h("div", {},
        h("span", { class: "wk-kicker" }, icon("calendar-check", 15), "השבוע שלך", h("span", { class: "wk-range" }, `${fmtDay(w.from)}–${fmtDay(w.to)}`)),
        h("p", { class: "wk-headline" }, w.headline)),
      chips.length ? h("div", { class: "wk-chips" }, chips.map(([v, l]) => h("span", { class: "wk-chip" }, h("b", { class: "num" }, String(v)), l))) : null),
    h("div", { class: "wk-lanes" },
      lane("l1", "book-open", "מה למדת", learned, "כשתעני על שאלות השבוע, הנושאים יופיעו כאן."),
      lane("l2", "trending-up", "מה התחזק", stronger, n.answers ? "השבוע עוד לא היה שינוי במצב של נושא. זה קורה אחרי כמה תשובות." : "עוד אין מה להראות כאן – וזה בסדר."),
      lane("l3", "target", "לשבוע הבא", recs, "אין המלצה מיוחדת. אפשר פשוט להמשיך מאיפה שעצרת.")),
    h("p", { class: "wk-basis" }, icon("shield-check", 14), `מבוסס על ${w.based_on}.`));
}
