// "What changed": the full update log (moved off the home page, 27.11 – the home page stays clean).
import { h } from "../dom.js";
import { emptyState, icon } from "../components.js";

export function changesView(state) {
  const items = (state.log || []).slice().reverse();
  return h("section", {},
    h("header", { class: "page-head" },
      h("h1", {}, "מה השתנה"),
      h("p", {}, "כל מה שהמערכת למדה מהחומר שלך, מהחדש לישן. אין כאן שום דבר שצריך לעשות – זה רק לעיון.")),
    h("div", { class: "card" },
      items.length
        ? h("ol", { class: "timeline" }, items.map((t) => h("li", {}, h("span", { class: "dot" }), h("span", {}, t))))
        : emptyState("עדיין אין שינויים", "כשחומר חדש יעובד, יופיע כאן מה נוסף.")),
    state.schedule && state.schedule.pending_files
      ? h("div", { class: "guide" }, icon("info"), h("span", {},
          state.schedule.deferred_because_studying
            ? "חומר חדש יעובד אחרי שתסיימי – לא נפריע לך עכשיו."
            : `${state.schedule.pending_files} קבצים ממתינים לעיבוד הקבוע (כל ${state.schedule.interval_hours} שעות).`))
      : null);
}
