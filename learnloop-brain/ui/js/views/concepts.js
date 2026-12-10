// Concepts page (2026-12-10): her own list of concepts, or one on a topic she asks for. Each concept
// is one quiet row; a tap opens it and (the first time) brings 3 multiple-choice understanding
// questions and 1 written question. For practice only: nothing here changes progress.
import { h } from "../dom.js";
import { emptyState, icon } from "../components.js";

const opened = new Set();          // ids of open rows (kept while the app is open)
const chosen = new Map();          // `${id}:${k}` -> the option she picked
const written = new Map();         // id -> {text, fb}
let uploadOpen = false;
const TINTS = ["peach", "sky", "butter", "teal", "pink"];
const LEVEL = { solid: ["מצוין", "הרעיון המרכזי נמצא בתשובה"], almost: ["כמעט", "יש כאן חלק מהרעיון"],
  revisit: ["כדאי לחזור", "שווה לקרוא שוב את ההסבר"] };

function mcQuestion(id, q, k) {
  const key = `${id}:${k}`;
  const out = h("p", { class: "en-why", "aria-live": "polite" });
  const show = (idx) => {
    for (const b of buttons) b.disabled = true;
    buttons[q.answer_index].classList.add("right");
    if (idx !== q.answer_index) buttons[idx].classList.add("wrong");
    out.textContent = (idx === q.answer_index ? "נכון! " : "כמעט. ") + (q.why || "");
  };
  const buttons = q.options.map((o, idx) => h("button", { class: "en-opt", type: "button",
    onclick: () => { chosen.set(key, idx); show(idx); } }, h("bdi", {}, o)));
  if (chosen.has(key)) show(chosen.get(key));
  return h("div", { class: "en-q" }, h("span", { class: "en-label" }, `שאלה ${k + 1} מתוך 3`),
    h("b", {}, h("bdi", {}, q.prompt)), h("div", { class: "en-opts" }, buttons), out);
}

function writtenQuestion(item, actions) {
  const saved = written.get(item.id) || { text: "", fb: null };
  const box = h("textarea", { class: "cp-write", rows: "4", maxlength: "1200", placeholder: "כתבי כאן בכמה משפטים, במילים שלך",
    "aria-label": "התשובה שלך" });
  box.value = saved.text;
  box.addEventListener("input", () => written.set(item.id, { ...saved, text: box.value }));
  const fbEl = h("div", { class: "cp-fb", "aria-live": "polite" });
  const paint = (fb) => {
    if (!fb) { fbEl.replaceChildren(); return; }
    const [label, sub] = LEVEL[fb.level] || LEVEL.almost;
    fbEl.className = `cp-fb on lv-${fb.level}`;
    fbEl.replaceChildren(h("b", {}, label, h("small", {}, ` · ${sub}`)), h("p", {}, fb.feedback),
      fb.reference ? h("details", { class: "cp-ref" }, h("summary", {}, "מה כדאי שיופיע בתשובה"), h("p", {}, fb.reference)) : null);
  };
  paint(saved.fb);
  const btn = h("button", { class: "btn", type: "button" }, icon("pencil", 16), "לבדוק את התשובה");
  btn.onclick = async () => {
    const text = box.value.trim();
    if (text.length < 2) { box.focus(); return; }
    btn.disabled = true; btn.lastChild.textContent = "בודקת…";
    const fb = await actions.conceptWritten(item.id, text);
    btn.disabled = false; btn.lastChild.textContent = "לבדוק שוב";
    if (fb) { written.set(item.id, { text, fb }); paint(fb); }
  };
  return h("div", { class: "en-q cp-wq" }, h("span", { class: "en-label" }, icon("pencil", 13), "שאלת כתיבה"),
    h("b", {}, h("bdi", {}, item.written.prompt)), box, h("div", { class: "cp-row" }, btn), fbEl);
}

function body(item, state, actions) {
  if (state.conceptBusy === item.id) return h("p", { class: "note cp-wait" }, icon("loader", 16), "מכינה 3 שאלות הבנה ושאלת כתיבה…");
  if (!item.quiz) return h("p", { class: "note" }, "השאלות עוד לא מוכנות.",
    h("button", { class: "en-back", type: "button", onclick: () => actions.conceptQuestions(item.id) }, "לנסות שוב"));
  return [
    item.definition ? h("p", { class: "en-text" }, h("small", { class: "cp-tag" }, "ההגדרה שלך"), " ", h("bdi", {}, item.definition))
      : item.explanation ? h("p", { class: "en-text" }, item.explanation) : null,
    h("div", { class: "cp-qs" }, item.quiz.map((q, k) => mcQuestion(item.id, q, k))),
    item.written ? writtenQuestion(item, actions) : null,
    h("div", { class: "en-actions cp-actions" },
      h("button", { class: "en-back", type: "button", onclick: () => {
        for (let k = 0; k < 3; k++) chosen.delete(`${item.id}:${k}`);
        written.delete(item.id);
        actions.conceptQuestions(item.id, true);
      } }, icon("refresh-ccw", 14), "שאלות אחרות"),
      h("button", { class: "en-back", type: "button", onclick: () => { opened.delete(item.id); actions.conceptRemove(item.id); } },
        icon("x", 14), "להסיר")),
  ];
}

function row(item, n, state, actions) {
  if (state.conceptOpen === item.id) { opened.add(item.id); state.conceptOpen = null; }
  const open = opened.has(item.id);
  const el = h("article", { class: `en-card cp-card t-${TINTS[n % TINTS.length]}${open ? " open" : ""}` },
    h("button", { class: "en-head", type: "button", "aria-expanded": String(open), onclick: () => {
      const now = !opened.has(item.id);
      if (now) opened.add(item.id); else opened.delete(item.id);
      if (now && !item.quiz) actions.conceptQuestions(item.id);      // the questions are made on the first click
      else el.classList.toggle("open", now);
    } },
      h("span", { class: "en-num" }, String(n + 1).padStart(2, "0")),
      h("span", { class: "en-tt" }, h("bdi", {}, item.title),
        h("small", {}, item.source === "asked" ? h("bdi", {}, `ביקשת בנושא ${item.topic}`) : "מושג שהעלית")),
      icon("chevron-down", 18)),
    h("div", { class: "en-body" }, open ? body(item, state, actions) : null));
  return el;
}

function askBox(state, actions) {
  const input = h("input", { type: "text", class: "en-input", maxlength: "120", placeholder: "נושא, למשל: רקורסיה, רשתות, מסדי נתונים",
    "aria-label": "נושא למושג" });
  const busy = state.conceptBusy === "ask";
  const go = () => { const v = input.value.trim(); if (v) actions.conceptAsk(v); else input.focus(); };
  input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(); });
  return h("section", { class: "cp-ask glass" },
    h("b", {}, "על איזה נושא תרצי מושג?"),
    h("div", { class: "en-ask" }, input,
      h("button", { class: "btn", type: "button", disabled: busy ? "" : null, onclick: go },
        icon("sparkles", 17), busy ? "רגע…" : "בקשי מושג")));
}

function uploadFold(state, actions) {
  const area = h("textarea", { class: "cp-write", rows: "5", maxlength: "6000", "aria-label": "המושגים שלך",
    placeholder: "מושג אחד בכל שורה. אפשר להוסיף הגדרה:\nרקורסיה – פונקציה שקוראת לעצמה\nStack" });
  const file = h("input", { type: "file", accept: ".txt,.md,.csv,text/plain", hidden: "" });
  file.onchange = async () => {
    const f = file.files[0];
    if (!f) return;
    if (f.size > 200 * 1024) { actions.notify("הקובץ גדול מדי. אפשר עד 200KB של טקסט."); return; }
    area.value = (area.value ? area.value + "\n" : "") + (await f.text());
    file.value = "";
  };
  const busy = state.conceptBusy === "add";
  return h("section", { class: `en-history cp-up${uploadOpen ? " open" : ""}` },
    h("button", { class: "sp-fold-head", type: "button", "aria-expanded": String(uploadOpen),
      onclick: (e) => { uploadOpen = !uploadOpen; e.currentTarget.parentElement.classList.toggle("open", uploadOpen); } },
      icon("plus", 18), h("b", {}, "להעלות מושגים משלי"), h("small", {}, "רשימה או קובץ טקסט"), icon("chevron-down", 18)),
    h("div", { class: "cp-up-body" }, area, file,
      h("div", { class: "cp-row" },
        h("button", { class: "btn", type: "button", disabled: busy ? "" : null,
          onclick: () => { const v = area.value.trim(); if (v) { uploadOpen = false; actions.conceptAdd(v); } else area.focus(); } },
          icon("plus", 16), busy ? "רגע…" : "להוסיף"),
        h("button", { class: "en-back", type: "button", onclick: () => file.click() }, icon("paperclip", 14), "מקובץ"))));
}

export function conceptsView(state, actions) {
  const c = state.concepts;
  if (!c) return h("div", { class: "vstack" }, h("p", { class: "note" }, "טוען…"));
  return h("div", { class: "vstack en-page cp-page", style: { gap: "18px" } },
    h("header", { class: "page-head" }, h("h1", {}, "מושגים"),
      h("p", {}, "לכל מושג: 3 שאלות הבנה אמריקאיות ושאלה אחת של כתיבה. לתרגול בלבד, בלי ציונים.")),
    askBox(state, actions),
    uploadFold(state, actions),
    c.items.length
      ? h("div", { class: "cp-list" }, c.items.map((i, n) => row(i, n, state, actions)))
      : h("div", { class: "glass card" }, emptyState("עוד אין מושגים", "בקשי מושג בנושא שמעניין אותך, או העלי רשימה משלך.", null, "lightbulb", "butter")),
    h("p", { class: "en-privacy" }, icon("shield-check", 15), "נשלחים ל־AI רק שם המושג וההגדרה שכתבת, לא הקבצים שלך."));
}
