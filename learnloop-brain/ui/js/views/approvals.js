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
        h("div", { class: "hd" }, mono(id, 44), h("h3", {}, h("bdi", {}, g.subject)), h("span", { class: "kind k-class" }, "סיווג חומר")),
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

function decisionCard(a, actions, first) {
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
      h("p", {}, "המערכת לא משנה דבר בנושאים האלה עד שתחליטי. אין הגבלת זמן.")),
    classificationCards(state, actions),
    hasClass && state.approvals.length ? sectionHead("הצעות לאישור", null, "h3") : null,
    state.approvals.length === 0 && !hasClass
      ? h("div", { class: "glass card" }, emptyState("אין החלטות ממתינות", "כשהמערכת תזהה מקצוע, נושא או שינוי שדורש אישור, הוא יופיע כאן.", null, "inbox", "butter"))
      : state.approvals.map((a, i) => decisionCard(a, actions, i === 0)));
}
