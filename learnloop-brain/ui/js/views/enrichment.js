// Enrichment (decision 2026-11-27): new concepts once a week for the subjects studied now,
// and a button for general enrichment (skills, prompts, tools). Nothing here is homework.
import { h } from "../dom.js";
import { emblem, emptyState, icon, identityOf, sparkle, subjectVars } from "../components.js";

// One understanding question per concept, checked right here – for fun, it does not change progress.
function question(q) {
  const out = h("p", { class: "small", "aria-live": "polite" });
  const buttons = q.options.map((o, idx) => h("button", { class: "btn ghost small", onclick: () => {
    for (const b of buttons) b.disabled = true;
    buttons[q.answer_index].classList.add("right");
    if (idx !== q.answer_index) buttons[idx].classList.add("wrong");
    out.textContent = (idx === q.answer_index ? "נכון! " : "לא בדיוק. ") + (q.why || "");
  } }, o));
  return h("div", { class: "enrich-q" }, h("b", { class: "small" }, "שאלת הבנה: ", q.prompt), h("div", { class: "row" }, buttons), out);
}

function item(i, state, actions) {
  const liked = (state.enrichment.liked || []).includes(i.title);
  return h("article", { class: "enrich-item" },
    h("div", { class: "row", style: { "justify-content": "space-between", "align-items": "flex-start" } },
      h("h4", {}, h("bdi", {}, i.title)),
      h("button", { class: `heart${liked ? " on" : ""}`, "aria-pressed": liked ? "true" : "false",
        "aria-label": liked ? "הסרת לב" : "אהבתי – להביא עוד כאלה", title: liked ? "אהבתי" : "אהבתי – להביא עוד כאלה",
        onclick: () => actions.likeEnrichment(i.title) }, liked ? "♥" : "♡")),
    i.focus ? h("span", { class: "year-chip" }, "לפי בקשה: ", h("bdi", {}, i.focus)) : null,
    h("p", {}, i.explanation),
    i.example ? h("pre", {}, i.example) : null,
    i.try_it ? h("p", { class: "try" }, "רעיון לנסות (לא חובה): ", i.try_it) : null,
    i.question ? question(i.question) : null);
}

function focusForm(state, actions) {
  const input = h("input", { type: "text", placeholder: "למשל: Docker, פרומפטים לכתיבת קוד, Big O", "aria-label": "נושא להעשרה" });
  const go = () => input.value.trim() && actions.enrichGeneral(input.value.trim());
  input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(); });
  return h("div", { class: "subject-pick" }, h("span", { class: "small", style: { "font-weight": "600" } }, "או העשרה על נושא מסוים:"),
    input, h("button", { class: "btn ghost", disabled: state.busy ? "" : null, onclick: go }, "להביא"));
}

export function enrichmentView(state, actions) {
  const e = state.enrichment;
  return h("section", {},
    h("header", { class: "page-head" },
      h("h1", {}, "העשרה"),
      h("p", {}, "מושגים חדשים שכדאי להכיר. פעם בשבוע מגיעים מושגים למקצועות שאת לומדת עכשיו, "
        + "ובכל רגע אפשר לבקש העשרה כללית. הכול לקריאה בלבד – אין כאן משימות.")),
    h("section", { class: "card" },
      h("div", { class: "section-head" },
        h("div", { class: "intro" }, h("h2", {}, "העשרה כללית"),
          h("p", {}, "מיומנויות, פרומפטים טובים לעבודה עם AI, כלים ורעיונות מהתחום – לא קשור למקצוע מסוים.")),
        h("button", { class: "btn big", disabled: state.busy ? "" : null, onclick: () => actions.enrichGeneral() },
          sparkle(16), state.busy ? "מביאה..." : "תביאו לי מושגים חדשים")),
      focusForm(state, actions),
      e && e.liked && e.liked.length ? h("p", { class: "muted small" }, `♥ ${e.liked.length} מושגים שאהבת – ההעשרה הבאה תביא עוד מהסוג הזה.`) : null,
      e && e.general.length
        ? h("div", { class: "enrich-grid" }, e.general.map((i) => item(i, state, actions)))
        : h("p", { class: "muted" }, "עוד אין העשרה כללית. לחיצה על הכפתור מביאה 3 מושגים (עלות של שבריר סנט).")),
    !e ? h("p", { class: "muted" }, "טוען...")
      : e.subjects.length
        ? e.subjects.map((s) => {
            const id = identityOf(s.id, s.name);
            return h("section", { class: "card", style: subjectVars(id) },
              h("div", { class: "row", style: { gap: "10px" } }, emblem(id, 26), h("h2", {}, h("bdi", {}, s.name)),
                s.year ? h("span", { class: "year-chip" }, s.year) : null),
              h("div", { class: "enrich-grid" }, s.items.map((i) => item(i, state, actions))));
          })
        : h("div", { class: "card" }, emptyState("ההעשרה השבועית עוד לא הגיעה",
            "היא נוצרת אוטומטית פעם בשבוע, אחרי שהחומר עובד, למקצועות שאת לומדת עכשיו.")),
    h("div", { class: "guide" }, icon("info"),
      h("span", {}, "נשלחים ל-AI רק שמות המקצוע והנושאים – לא הקבצים שלך.")));
}
