// Enrichment (decision 2026-11-27, redesigned 2026-12-09): new concepts once a week for the subjects
// studied now, and general enrichment on request. Each concept is a card: the title first, a tap opens
// the explanation, an example and one playful question. "הועשרתי" moves it to the history below.
import { h } from "../dom.js";
import { emptyState, icon, identityOf, mono, subjectVars } from "../components.js";

const opened = new Set();          // titles whose card is open (kept while the app is open)
let historyOpen = false;
const TINTS = ["peach", "sky", "butter", "teal", "pink"];

// One understanding question per concept, checked right here – for fun, it does not change progress.
function question(q, onAnswer) {
  const out = h("p", { class: "en-why", "aria-live": "polite" });
  const buttons = q.options.map((o, idx) => h("button", { class: "en-opt", type: "button", onclick: () => {
    for (const b of buttons) b.disabled = true;
    buttons[q.answer_index].classList.add("right");
    if (idx !== q.answer_index) buttons[idx].classList.add("wrong");
    out.textContent = (idx === q.answer_index ? "נכון! " : "כמעט. ") + (q.why || "");
    onAnswer?.(idx === q.answer_index);
  } }, h("bdi", {}, o)));
  return h("div", { class: "en-q" }, h("span", { class: "en-label" }, icon("sparkles", 14), "רגע לבדוק"),
    h("b", {}, q.prompt), h("div", { class: "en-opts" }, buttons), out);
}

// The short quiz of a concept she asked about: a few questions and a friendly score at the end.
function quiz(list) {
  let answered = 0, right = 0;
  const score = h("p", { class: "en-score", "aria-live": "polite" });
  const qs = list.map((q, k) => {
    const el = question(q, (ok) => {
      answered += 1; right += ok ? 1 : 0;
      if (answered === list.length) score.textContent = `${right} מתוך ${list.length} נכונות. ${right === list.length ? "מושלם!" : "יפה מאוד!"}`;
    });
    el.querySelector(".en-label").lastChild.textContent = `שאלה ${k + 1} מתוך ${list.length}`;
    return el;
  });
  return h("div", { class: "en-quiz" }, h("h4", {}, icon("list-checks", 16), "בוחן ידע קצר"), qs, score);
}

function block(title, iconName, ...content) {
  return h("div", { class: "en-block" }, h("h4", {}, icon(iconName, 16), title), ...content);
}

function card(i, n, state, actions, subjectName) {
  const liked = (state.enrichment.liked || []).includes(i.title);
  if (state.enrichOpen === i.title) { opened.add(i.title); state.enrichOpen = null; }
  const open = opened.has(i.title);
  const body = h("div", { class: "en-body" },
    h("p", { class: "en-text" }, i.explanation),
    i.background ? block("רקע", "history", h("p", {}, i.background)) : null,
    i.facts?.length ? block("עובדות מעניינות", "lightbulb", h("ul", { class: "en-facts" }, i.facts.map((f) => h("li", {}, f)))) : null,
    i.example ? h("pre", { class: "en-example" }, i.example) : null,
    i.try_it ? h("p", { class: "en-try" }, icon("rocket", 15), h("span", {}, "לנסות (לא חובה): ", i.try_it)) : null,
    i.quiz?.length ? quiz(i.quiz) : i.question ? question(i.question) : null,
    h("div", { class: "en-actions" },
      typeof actions.openChat === "function"
        ? h("button", { class: "en-chat", type: "button", onclick: () => actions.openChat({ kind: "concept", title: i.title }) }, icon("message-circle", 17), "שאלות? לצ'אט")
        : null,
      typeof actions.openExplain === "function"         // think.js: explain it back, feedback only
        ? h("button", { class: "en-chat", type: "button", onclick: () => actions.openExplain({ concept: i.title, name: i.title }) }, icon("pencil", 17), "הסבירי לי")
        : null,
      h("button", { class: "en-done", type: "button", onclick: () => actions.learnedEnrichment(i.title) }, icon("circle-check", 17), "הועשרתי"),
      h("button", { class: `en-heart${liked ? " on" : ""}`, type: "button", "aria-pressed": String(liked),
        title: liked ? "אהבתי" : "אהבתי – להביא עוד כאלה", onclick: () => actions.likeEnrichment(i.title) }, liked ? "♥" : "♡", " עוד כאלה")));
  const el = h("article", { class: `en-card t-${TINTS[n % TINTS.length]}${open ? " open" : ""}${i.quiz || i.background ? " deep" : ""}` },
    h("button", { class: "en-head", type: "button", "aria-expanded": String(open), onclick: () => {
      const now = !el.classList.contains("open");
      if (now) opened.add(i.title); else opened.delete(i.title);
      el.classList.toggle("open", now);
    } },
      h("span", { class: "en-num" }, String(n + 1).padStart(2, "0")),
      h("span", { class: "en-tt" }, h("bdi", {}, i.title),
        i.concept ? h("small", {}, "מושג שביקשת") : i.focus || subjectName ? h("small", {}, h("bdi", {}, i.focus || subjectName)) : null),
      icon("chevron-down", 18)),
    body);
  return el;
}

function generalHero(state, actions) {
  const input = h("input", { type: "text", class: "en-input", maxlength: "120", placeholder: "כתבי מושג, למשל A2A, Docker, Big O", "aria-label": "מושג להסבר" });
  const go = () => { const v = input.value.trim(); if (v) actions.exploreConcept(v); else input.focus(); };
  input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(); });
  return h("section", { class: "en-hero glass" },
    h("div", { class: "en-hero-art", "aria-hidden": "true" }, icon("sparkles", 46)),
    h("div", { class: "en-hero-tx" },
      h("h2", {}, "איזה מושג מסקרן אותך?"),
      h("p", {}, "כתבי כל מושג ותקבלי הסבר, רקע, עובדות מעניינות, צ'אט לשאלות ובוחן קצר. בלי ציונים."),
      h("div", { class: "en-ask" }, input,
        h("button", { class: "btn", type: "button", disabled: state.busy ? "" : null, onclick: go },
          icon("sparkles", 17), state.busy ? "רגע…" : "תסבירי לי")),
      h("button", { class: "en-surprise", type: "button", disabled: state.busy ? "" : null, onclick: () => actions.enrichGeneral() },
        "או: תפתיעי אותי ב־3 מושגים")));
}

function historySection(list) {
  if (!list.length) return null;
  return h("section", { class: `en-history${historyOpen ? " open" : ""}` },
    h("button", { class: "sp-fold-head", type: "button", "aria-expanded": String(historyOpen),
      onclick: (e) => { historyOpen = !historyOpen; e.currentTarget.parentElement.classList.toggle("open", historyOpen); } },
      icon("history", 18), h("b", {}, "מה כבר הועשרתי"), h("small", {}, `${list.length} מושגים`), icon("chevron-down", 18)),
    h("ul", { class: "en-hist-list" }, list.map((i) => h("li", {},
      icon("circle-check", 16), h("bdi", { class: "nm" }, i.title),
      h("small", {}, i.subject ? h("bdi", {}, i.subject) : i.focus ? h("bdi", {}, i.focus) : "כללי", " · ", String(i.learned_at).slice(0, 10)),
      h("button", { class: "en-back", type: "button", title: "להחזיר לעמוד" }, "להחזיר")))));
}

export function enrichmentView(state, actions) {
  const e = state.enrichment;
  if (!e) return h("div", { class: "vstack" }, h("p", { class: "note" }, "טוען…"));
  let n = 0;
  const page = h("div", { class: "vstack en-page", style: { gap: "22px" } },
    h("header", { class: "page-head" }, h("h1", {}, "העשרה"),
      h("p", {}, "פעם בשבוע מגיעים מושגים חדשים למקצועות שאת לומדת עכשיו, ובכל רגע אפשר לבקש עוד.")),
    generalHero(state, actions),
    e.general.length ? h("div", { class: "en-grid" }, e.general.map((i) => card(i, n++, state, actions))) : null,
    ...e.subjects.map((s) => {
      const id = identityOf(s.id, s.name);
      return h("section", { class: "en-subject", style: subjectVars(id) },
        h("div", { class: "en-subj-head" }, mono(id, 38), h("h3", {}, h("bdi", {}, s.name)), h("small", {}, "המושגים של השבוע")),
        h("div", { class: "en-grid" }, s.items.map((i) => card(i, n++, state, actions, s.name))));
    }),
    !e.general.length && !e.subjects.length
      ? h("div", { class: "glass card" }, emptyState("עוד אין מושגים", "כתבי מושג למעלה, או בקשי 3 מושגים להפתעה. גם ההעשרה השבועית תופיע כאן.", null, "sparkles", "peach"))
      : null,
    historySection(e.history || []),
    h("p", { class: "en-privacy" }, icon("shield-check", 15), "נשלחים ל־AI רק שמות המושגים, המקצועות והנושאים, לא הקבצים שלך."));
  // "להחזיר" buttons in the history
  for (const [k, b] of [...page.querySelectorAll(".en-back")].entries()) b.onclick = () => actions.learnedEnrichment(e.history[k].title);
  return page;
}
