// What changed: the system's own log, newest first. Display only – nothing here needs doing.
import { h } from "../dom.js";
import { emptyState, icon } from "../components.js";

export function changesView(state) {
  const log = [...(state.log || [])].reverse();
  const sch = state.schedule;
  return h("div", { class: "vstack", style: { gap: "20px", maxWidth: "900px" } },
    h("header", { class: "page-head" }, h("h1", {}, "מה השתנה"),
      h("p", {}, "כל מה שהמערכת למדה מהחומר שלך, מהחדש לישן. אין כאן שום דבר שצריך לעשות – זה רק לעיון.")),
    h("div", { class: "panel glass" },
      log.length ? h("ul", { class: "tl" }, log.map((t, i) => h("li", {}, h("span", { class: `d ${i === 0 ? "pink" : ""}` }), h("div", {}, t))))
        : emptyState("עדיין אין שינויים", "כשחומר חדש יעובד, יופיע כאן מה נוסף.", null, "history", "sky")),
    sch && sch.pending_files
      ? h("div", { class: "guide glass" }, icon("clock", 18), h("span", {},
          sch.deferred_because_studying
            ? "חומר חדש יעובד אחרי שתסיימי – לא נפריע לך עכשיו."
            : `${sch.pending_files} קבצים ממתינים לעיבוד הקבוע (כל ${sch.interval_hours} שעות).`))
      : null);
}
