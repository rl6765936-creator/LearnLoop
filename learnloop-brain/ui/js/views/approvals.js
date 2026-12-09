import { h } from "../dom.js";
import { emblemTile, emptyState, icon, identityOf, sectionHead } from "../components.js";
import { KIND_LABELS } from "../format.js";

function classificationCards(state, actions) {
  const groups = state.classifications || [];
  if (!groups.length) return null;
  return h("div", { class: "stack" },
    sectionHead("סיווג חומר – לפי מקצוע"),
    h("p", { class: "muted" }, "האם זה חומר שכבר סיימת ללמוד, שאת לומדת עכשיו, או שטרם נלמד? "
      + "החומר ממשיך להיות מעובד כ'לא ידוע' עד שתחליטי, ולא תישאלי שוב על אותו חומר."),
    groups.map((g) => {
      const known = state.subjects.find((x) => x.id === g.subject_id || x.name === g.subject);
      const id = identityOf(known ? known.id : g.subject_id || g.subject, g.subject);
      return h("div", { class: "card" },
        h("div", { class: "row" }, emblemTile(id, 40), h("h3", {}, h("bdi", {}, g.subject)),
          known && known.year ? h("span", { class: "year-chip" }, known.year) : null),
        g.items.map((it) => {
          const period = h("input", { type: "text", placeholder: "למשל: שנה א'" });
          const pick = (status) => actions.classify(it.id, status, period.value.trim() || null);
          return h("div", { class: "class-item" },
            h("div", { class: "stack", style: { gap: "2px", flex: "1 1 160px" } },
              h("bdi", { class: "name" }, it.collection || "התיקייה הראשית"),
              h("span", { class: "muted small" }, `${it.files} קבצים`)),
            h("label", { class: "field" }, "תקופה (לא חובה)", period),
            h("div", { class: "row" },
              h("button", { class: "btn", onclick: () => pick("completed") }, "סיימתי ללמוד"),
              h("button", { class: "btn ghost", onclick: () => pick("active") }, "לומדת עכשיו"),
              h("button", { class: "btn ghost", onclick: () => pick("not_studied") }, "טרם נלמד")));
        }));
    }));
}

// Decision 2026-11-27: the only question left – a file without a subject folder. Pick a subject or add one.
function subjectChoiceCard(a, actions) {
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
  return h("div", { class: "card decision" },
    h("div", { class: "row" },
      h("span", { class: "kind k-new_subject" }, "בחירת מקצוע"),
      a.count > 1 ? h("span", { class: "chip" }, `${a.count} קבצים`) : null),
    h("p", { class: "summary" }, a.summary),
    h("div", { class: "subject-pick" }, select, nameRow,
      h("button", { class: "btn", onclick: save }, icon("check", 16), "לשמור"),
      h("button", { class: "btn ghost", onclick: () => actions.decide(a.id, "reject") }, "לא שייך ללימודים")));
}

function decisionCard(a, actions) {
  if (a.kind === "new_subject" && a.subjects) return subjectChoiceCard(a, actions);
  const input = h("input", { type: "text", placeholder: "תיקון: השם הנכון", "aria-label": "תיקון" });
  const correct = () => input.value.trim() && actions.decide(a.id, "correct", { name: input.value.trim() });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") correct(); });
  return h("div", { class: "card decision" },
    h("div", { class: "row" },
      h("span", { class: `kind k-${a.kind}` }, KIND_LABELS[a.kind] || a.kind),
      a.count > 1 ? h("span", { class: "chip" }, `מ-${a.count} קבצים`) : null),
    h("p", { class: "summary" }, a.summary),
    h("div", { class: "controls" },
      h("button", { class: "btn", onclick: () => actions.decide(a.id, "approve") }, icon("check", 16), "לאשר"),
      h("button", { class: "btn ghost", onclick: () => actions.decide(a.id, "reject") }, "לדחות"),
      h("div", { class: "correct-row" }, input,
        h("button", { class: "btn ghost", onclick: correct }, icon("edit", 16), "לתקן"))));
}

export function approvalsView(state, actions) {
  return h("section", {},
    h("header", { class: "page-head" },
      h("h1", {}, "החלטות שממתינות לך"),
      h("p", {}, "המקצוע של כל קובץ נקבע לפי התיקייה שלו. כאן מופיעים רק קבצים שלא נמצאים בתוך תיקיית מקצוע – "
        + "בוחרים להם מקצוע מהרשימה, או מוסיפים מקצוע חדש. אין הגבלת זמן.")),
    classificationCards(state, actions),
    h("div", { class: "stack" },
      state.classifications && state.classifications.length ? sectionHead("הצעות לאישור") : null,
      state.approvals.length === 0
        ? h("div", { class: "card" }, emptyState("אין החלטות ממתינות", "הכול מסודר לפי התיקיות שלך."))
        : state.approvals.map((a) => decisionCard(a, actions))));
}
