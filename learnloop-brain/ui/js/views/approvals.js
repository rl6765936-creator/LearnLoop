// Decisions waiting for you (HITL, screen 11). Nothing changes until you decide; there is no time limit.
import { h } from "../dom.js";
import { emptyState, icon, identityOf, mono, sectionHead } from "../components.js";
import { KIND_LABELS } from "../format.js";

function classificationCards(state, actions) {
  const groups = state.classifications || [];
  if (!groups.length) return null;
  return [
    sectionHead("סיווג חומר", null, "h3", "לפי מקצוע ותיקייה"),
    h("p", { class: "note", style: { padding: "0 4px" } }, "האם זה חומר שכבר סיימת ללמוד, שאת לומדת עכשיו, או שטרם נלמד? "
      + "החומר ממשיך להיות מעובד כ'לא ידוע' עד שתחליטי, ולא תישאלי שוב על אותו חומר."),
    groups.map((g) => {
      const known = state.subjects.find((x) => x.id === g.subject_id || x.name === g.subject);
      const id = identityOf(known ? known.id : g.subject_id || g.subject, g.subject);
      return h("div", { class: "class-card glass" },
        h("div", { class: "hd" }, mono(id, 44), h("h3", {}, h("bdi", {}, g.subject)),
          known && known.year ? h("span", { class: "year-chip" }, known.year) : null, h("span", { class: "kind k-class" }, "סיווג חומר")),
        g.items.map((it) => {
          const period = h("input", { type: "text", placeholder: "למשל: שנה א'" });
          const pick = (status) => actions.classify(it.id, status, period.value.trim() || null);
          return h("div", { class: "class-item" },
            h("div", { class: "what" }, h("b", {}, h("bdi", {}, it.collection || "התיקייה הראשית")), h("span", {}, `${it.files} קבצים`)),
            h("label", { class: "field" }, "תקופה (לא חובה)", period),
            h("div", { class: "row" },
              h("button", { class: "btn small", type: "button", onclick: () => pick("completed") }, "סיימתי ללמוד"),
              h("button", { class: "btn ghost small", type: "button", onclick: () => pick("active") }, "לומדת עכשיו"),
              h("button", { class: "btn ghost small", type: "button", onclick: () => pick("not_studied") }, "טרם נלמד")));
        }));
    })];
}

// The only question left: a file without a subject folder. Pick a subject or add one.
function subjectChoiceCard(a, actions, first) {
  const NEW = "__new__";
  const select = h("select", { "aria-label": "מקצוע" },
    h("option", { value: "" }, "בחרי מקצוע..."),
    (a.subjects || []).map((s) => h("option", { value: s.id }, s.year ? `${s.name} · ${s.year}` : s.name)),
    h("option", { value: NEW }, "+ מקצוע חדש"));
  const name = h("input", { type: "text", placeholder: "שם המקצוע החדש", "aria-label": "שם המקצוע החדש", value: a.suggestion || "" });
  const nameRow = h("label", { class: "field", style: { display: "none" } }, "שם המקצוע החדש", name);
  select.addEventListener("change", () => {
    const show = select.value === NEW;
    nameRow.style.setProperty("display", show ? "" : "none");
    if (show) name.focus();
  });
  const save = () => {
    if (select.value === NEW && name.value.trim()) actions.decide(a.id, "correct", { name: name.value.trim() });
    else if (select.value && select.value !== NEW) actions.decide(a.id, "correct", { use_existing_id: select.value });
  };
  return h("div", { class: `decision glass${first ? " first" : ""}` },
    h("div", { class: "row" },
      h("span", { class: "kind k-new_subject" }, "בחירת מקצוע"),
      a.count > 1 ? h("span", { class: "count-chip" }, `${a.count} קבצים`) : null),
    h("p", { class: "summary" }, h("bdi", {}, a.summary)),
    h("div", { class: "subject-pick" }, select, nameRow,
      h("button", { class: "btn", type: "button", onclick: save }, icon("check", 18), "לשמור"),
      h("button", { class: "btn ghost", type: "button", onclick: () => actions.decide(a.id, "reject") }, "לא שייך ללימודים")));
}

function decisionCard(a, actions, first) {
  if (a.kind === "new_subject" && a.subjects) return subjectChoiceCard(a, actions, first);
  const input = h("input", { type: "text", placeholder: "תיקון: השם הנכון", "aria-label": "תיקון" });
  const correct = () => input.value.trim() && actions.decide(a.id, "correct", { name: input.value.trim() });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") correct(); });
  return h("div", { class: `decision glass${first ? " first" : ""}` },
    h("div", { class: "row" },
      h("span", { class: `kind k-${a.kind}` }, KIND_LABELS[a.kind] || a.kind),
      a.count > 1 ? h("span", { class: "count-chip" }, `מ־${a.count} קבצים`) : null),
    h("p", { class: "summary" }, h("bdi", {}, a.summary)),
    h("div", { class: "controls" },
      h("button", { class: "btn", type: "button", onclick: () => actions.decide(a.id, "approve") }, icon("check", 18), "לאשר"),
      h("button", { class: "btn ghost", type: "button", onclick: () => actions.decide(a.id, "reject") }, "לדחות"),
      h("div", { class: "correct-row" }, input,
        h("button", { class: "btn ghost", type: "button", onclick: correct }, icon("pencil", 16), "לתקן"))));
}

export function approvalsView(state, actions) {
  const hasClass = state.classifications && state.classifications.length;
  return h("div", { class: "stack", style: { gap: "20px", maxWidth: "980px" } },
    h("header", { class: "page-head" },
      h("h1", {}, "החלטות שממתינות לך"),
      h("p", {}, "המקצוע של כל קובץ נקבע לפי התיקייה שלו. כאן מופיעים רק קבצים שלא נמצאים בתוך תיקיית מקצוע – "
        + "בוחרים להם מקצוע מהרשימה, או מוסיפים מקצוע חדש. אין הגבלת זמן.")),
    classificationCards(state, actions),
    hasClass && state.approvals.length ? sectionHead("הצעות לאישור", null, "h3") : null,
    state.approvals.length === 0 && !hasClass
      ? h("div", { class: "glass card" }, emptyState("אין החלטות ממתינות", "הכול מסודר לפי התיקיות שלך.", null, "inbox", "butter"))
      : state.approvals.map((a, i) => decisionCard(a, actions, i === 0)));
}
