// What changed: the subjects already taken from her study folder (Collector), with a ✓ when
// everything in the folder was imported, then the system's own log. Display only.
import { h } from "../dom.js";
import { emptyState, icon, identityOf, mono, quietFold, quietFolds, STATE_PILL, subjectVars } from "../components.js";

function shortDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("he-IL", { day: "numeric", month: "long" });
}

function importPill(x) {
  const [bg, color] = x.complete ? STATE_PILL.understood : STATE_PILL.learning;
  const text = x.complete ? "הכל יובא" : x.total === null || x.total === undefined ? "בייבוא" : `${x.imported} מתוך ${x.total}`;
  return h("span", { class: "pill", style: { background: bg, color, margin: 0 } },
    x.complete ? h("span", { "aria-hidden": "true" }, "✓ ") : null, text);
}

function importedRow(x, actions) {
  const id = identityOf(x.id, x.name);
  const files = x.imported === 1 ? "קובץ אחד" : `${x.imported} קבצים`;
  return h("button", { class: "prog-row", type: "button", style: subjectVars(id), onclick: () => actions.openSubject(x.id) },
    mono(id, 40, "sm"),
    h("span", { class: "nm" }, h("b", {}, h("bdi", {}, x.name)), x.year ? h("small", {}, h("bdi", {}, x.year)) : null),
    h("span", { class: "row", style: { gap: "10px", alignItems: "center", flexWrap: "wrap" } },
      importPill(x), h("small", { style: { display: "inline" } }, files)),
    h("small", { title: "ייבוא אחרון" }, shortDate(x.last_import_at)));
}

export function changesView(state, actions) {
  const log = [...(state.log || [])].reverse();
  const imported = state.imported || [];
  const sch = state.schedule;
  return h("div", { class: "vstack", style: { gap: "20px" } },
    h("header", { class: "page-head" }, h("h1", {}, "מה השתנה"),
      h("p", {}, "המקצועות שכבר נלקחו מתיקיית הלימודים שלך. ✓ מסמן שכל מה שבתיקייה יובא.")),
    h("div", { class: "panel glass" },
      h("h3", {}, "מקצועות שיובאו"),
      imported.length ? imported.map((x) => importedRow(x, actions))
        : emptyState("עדיין לא יובאו מקצועות", "כשקבצים מהתיקייה שלך יעובדו, המקצועות יופיעו כאן.", null, "history", "sky")),
    log.length ? quietFolds(quietFold("chg:log", "history", "מה המערכת למדה", `${log.length} עדכונים`, () =>
      h("ul", { class: "tl" }, log.map((t, i) => h("li", {}, h("span", { class: `d ${i === 0 ? "pink" : ""}` }), h("div", {}, t))))))
      : null,
    sch && sch.pending_files
      ? h("div", { class: "guide glass" }, icon("clock", 18), h("span", {},
          sch.deferred_because_studying
            ? "חומר חדש יעובד אחרי שתסיימי – לא נפריע לך עכשיו."
            : `${sch.pending_files} קבצים ממתינים לעיבוד הקבוע (כל ${sch.interval_hours} שעות).`))
      : null);
}
