import { h } from "../dom.js";
import { emptyState, quietFold, quietFolds } from "../components.js";

// Settings (screen 14), calm (2026-12-09): a short friendly line; the technical defaults wait folded.
export function settingsView(state) {
  return h("div", { class: "vstack", style: { gap: "20px" } },
    h("header", { class: "page-head" }, h("h1", {}, "הגדרות"),
      h("p", {}, "הכל כבר מכוון בשבילך. אין צורך לשנות כאן דבר.")),
    h("div", { class: "glass card" }, emptyState("הכל מוכן", "ההגדרות הטכניות שמורות למטה, לעיון בלבד.", null, "settings", "sky")),
    quietFolds(quietFold("set:adv", "settings", "הגדרות מתקדמות", `${state.settings.length} ערכים, לעיון בלבד`, () =>
      h("div", { class: "table-wrap" }, h("table", {},
        h("tr", {}, h("th", {}, "הגדרה"), h("th", {}, "ערך"), h("th", {}, "סטטוס"), h("th", {}, "למה")),
        state.settings.map((s) => h("tr", {},
          h("td", {}, h("code", {}, s.setting)), h("td", {}, h("code", {}, JSON.stringify(s.value))),
          h("td", {}, h("span", { class: "status-label" }, s.status)), h("td", { class: "muted" }, s.why))))))));
}
