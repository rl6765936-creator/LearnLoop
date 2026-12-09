// What changed (transparency, screen 12): the system's own log, newest first. Display only.
import { h } from "../dom.js";
import { emptyState } from "../components.js";

export function changesView(state) {
  const log = [...(state.log || [])].reverse();
  return h("div", { class: "stack", style: { gap: "20px", maxWidth: "900px" } },
    h("header", { class: "page-head" }, h("h1", {}, "מה השתנה"),
      h("p", {}, "כל שינוי בהערכה או במפת הידע מופיע כאן עם ההסבר שלו.")),
    h("div", { class: "panel glass" },
      log.length ? h("ul", { class: "tl" }, log.map((t, i) => h("li", {}, h("span", { class: `d ${i === 0 ? "pink" : ""}` }), h("div", {}, t))))
        : emptyState("עדיין אין שינויים", "שינוי ראשון יופיע כאן אחרי שהחומר הראשון יעובד.", null, "history", "sky")));
}
