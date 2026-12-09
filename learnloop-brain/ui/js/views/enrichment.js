// Enrichment (decision 2026-11-27): new concepts once a week for the subjects studied now,
// and a button for general enrichment (skills, prompts, tools). Nothing here is homework.
import { h } from "../dom.js";
import { emptyState, icon, identityOf, mono, sectionHead, subjectVars } from "../components.js";

// One understanding question per concept, checked right here – for fun, it does not change progress.
function question(q) {
  const out = h("p", { class: "small", "aria-live": "polite" });
  const buttons = q.options.map((o, idx) => h("button", { class: "btn ghost small", type: "button", onclick: () => {
    for (const b of buttons) b.disabled = true;
    buttons[q.answer_index].classList.add("right");
    if (idx !== q.answer_index) buttons[idx].classList.add("wrong");
    out.textContent = (idx === q.answer_index ? "נכון! " : "לא בדיוק. ") + (q.why || "");
  } }, o));
  return h("div", { class: "enrich-q" }, h("b", { class: "small" }, "שאלת הבנה: ", q.prompt), h("div", { class: "row" }, buttons), out);
}

function item(i, state, actions) {
  const liked = (state.enrichment.liked || []).includes(i.title);
  return h("article", { class: "enrich-item glass2" },
    h("div", { class: "row", style: { "justify-content": "space-between", "align-items": "flex-start" } },
      h("h4", {}, h("bdi", {}, i.title)),
      h("button", { class: `heart${liked ? " on" : ""}`, type: "button", "aria-pressed": liked ? "true" : "false",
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
    input, h("button", { class: "btn ghost", type: "button", disabled: state.busy ? "" : null, onclick: go }, "להביא"));
}

export function enrichmentView(state, actions) {
  const e = state.enrichment;
  return h("div", { class: "stack", style: { gap: "20px" } },
    h("header", { class: "page-head" },
      h("h1", {}, "העשרה"),
      h("p", {}, "מושגים חדשים שכדאי להכיר. פעם בשבוע מגיעים מושגים למקצועות שאת לומדת עכשיו, "
        + "ובכל רגע אפשר לבקש העשרה כללית. הכול לקריאה בלבד – אין כאן משימות.")),
    h("section", { class: "panel glass tinted enrich-general" },
      h("div", { class: "enrich-hd" },
        h("div", {}, h("span", { class: "tag" }, icon("sparkles", 14), "העשרה כללית"),
          h("p", { class: "sub" }, "מיומנויות, פרומפטים טובים לעבודה עם AI, כלים ורעיונות מהתחום – לא קשור למקצוע מסוים.")),
        h("button", { class: "btn", type: "button", disabled: state.busy ? "" : null, onclick: () => actions.enrichGeneral() },
          icon("sparkles", 18), state.busy ? "מביאה..." : "תביאו לי מושגים חדשים")),
      focusForm(state, actions),
      e && e.liked && e.liked.length ? h("p", { class: "note" }, `♥ ${e.liked.length} מושגים שאהבת – ההעשרה הבאה תביא עוד מהסוג הזה.`) : null,
      e && e.general.length
        ? h("div", { class: "enrich-grid" }, e.general.map((i) => item(i, state, actions)))
        : h("p", { class: "note" }, "עוד אין העשרה כללית. לחיצה על הכפתור מביאה 3 מושגים (עלות של שבריר סנט).")),
    !e ? h("p", { class: "note" }, "טוען...")
      : e.subjects.length
        ? e.subjects.map((s) => {
            const id = identityOf(s.id, s.name);
            return h("section", { class: "panel glass", style: subjectVars(id) },
              h("div", { class: "enrich-subj" }, mono(id, 40), h("h3", {}, h("bdi", {}, s.name)),
                s.year ? h("span", { class: "year-chip" }, s.year) : null),
              h("div", { class: "enrich-grid" }, s.items.map((i) => item(i, state, actions))));
          })
        : h("div", { class: "glass card" }, emptyState("ההעשרה השבועית עוד לא הגיעה",
            "היא נוצרת אוטומטית פעם בשבוע, אחרי שהחומר עובד, למקצועות שאת לומדת עכשיו.", null, "calendar-check", "butter")),
    h("div", { class: "guide glass" }, icon("shield-check", 18),
      h("span", {}, "נשלחים ל-AI רק שמות המקצוע והנושאים – לא הקבצים שלך.")));
}
