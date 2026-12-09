import { h } from "../dom.js";
import { sectionHead } from "../components.js";

// Settings (screen 14): temporary defaults (ASSUMPTION) in a quiet table.
export function settingsView(state) {
  return h("div", { class: "vstack", style: { gap: "20px" } },
    h("header", { class: "page-head" }, h("h1", {}, "הגדרות"),
      h("p", {}, "ערכים שמסומנים ASSUMPTION הם ברירות מחדל זמניות – לא החלטות מוצר.")),
    h("div", { class: "card glass" }, sectionHead("ברירות מחדל והנחות", null, "h3"),
      h("div", { class: "table-wrap" }, h("table", {},
        h("tr", {}, h("th", {}, "הגדרה"), h("th", {}, "ערך"), h("th", {}, "סטטוס"), h("th", {}, "למה")),
        state.settings.map((s) => h("tr", {},
          h("td", {}, h("code", {}, s.setting)), h("td", {}, h("code", {}, JSON.stringify(s.value))),
          h("td", {}, h("span", { class: "status-label" }, s.status)), h("td", { class: "muted" }, s.why)))))));
}
