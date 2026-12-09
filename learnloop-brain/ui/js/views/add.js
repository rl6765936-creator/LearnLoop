// Adding material myself (decision 2026-11-27): a file or a topic, with the subject chosen right away.
// A file is NOT read here or in the brain: the local Collector reads it and filters secrets first.
import { h } from "../dom.js";
import { icon, iconTile, sectionHead } from "../components.js";

const NEW = "__new__";
const ACCEPT = ".pdf,.docx,.pptx,.xlsx,.txt,.md,.csv,.json,.py,.cs,.java,.js,.ts,.jsx,.tsx,.c,.h,.cpp,.hpp,.sql,.html,.css,.png,.jpg,.jpeg";

function subjectPicker(state) {
  const select = h("select", { "aria-label": "מקצוע", required: true },
    h("option", { value: "" }, "בחרי מקצוע..."),
    state.subjects.map((s) => h("option", { value: s.id, selected: s.id === state.addSubject ? true : null },
      s.year ? `${s.name} · ${s.year}` : s.name)),
    h("option", { value: NEW }, "+ מקצוע חדש"));
  const name = h("input", { type: "text", placeholder: "שם המקצוע החדש", "aria-label": "שם המקצוע החדש" });
  const nameRow = h("label", { class: "field", style: { display: "none" } }, "שם המקצוע החדש", name);
  select.addEventListener("change", () => {
    const show = select.value === NEW;
    nameRow.style.setProperty("display", show ? "" : "none");
    if (show) name.focus();
  });
  const choice = () => (select.value === NEW ? (name.value.trim() ? { new_subject: name.value.trim() } : null)
    : select.value ? { subject_id: select.value } : null);
  return { el: [select, nameRow], choice };
}

function fileForm(state, actions) {
  const picker = subjectPicker(state);
  const file = h("input", { type: "file", accept: ACCEPT, "aria-label": "קובץ" });
  const send = () => {
    const c = picker.choice();
    if (!file.files.length) return actions.notify("בחרי קובץ");
    if (!c) return actions.notify("בחרי מקצוע");
    actions.uploadFile(file.files[0], c);
  };
  return h("section", { class: "panel glass add-card" },
    h("div", { class: "add-hd" }, iconTile("folder-kanban", "pink"), sectionHead("העלאת קובץ", null, "h3")),
    h("p", { class: "note" }, "בוחרים קובץ ואת המקצוע שלו. לפני שמשהו נשלח ל-AI, ה-Collector קורא את הקובץ ומסנן סודות, "
      + "בדיוק כמו קבצים מהתיקייה. עד 15MB."),
    h("div", { class: "subject-pick" }, file, picker.el,
      h("button", { class: "btn", type: "button", disabled: state.busy ? true : null, onclick: send }, icon("check", 18), state.busy ? "מעלה..." : "להעלות")));
}

function topicForm(state, actions) {
  const picker = subjectPicker(state);
  const name = h("input", { type: "text", placeholder: "למשל: רקורסיה", "aria-label": "שם הנושא" });
  const save = () => {
    const c = picker.choice();
    if (!name.value.trim()) return actions.notify("כתבי שם נושא");
    if (!c) return actions.notify("בחרי מקצוע");
    actions.addTopic(name.value.trim(), c);
  };
  name.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
  return h("section", { class: "panel glass add-card" },
    h("div", { class: "add-hd" }, iconTile("book-open", "sky"), sectionHead("הוספת נושא", null, "h3")),
    h("p", { class: "note" }, "נושא שאת לומדת ועוד אין עליו חומר בתיקייה. הוא יופיע במקצוע תחת \"עדיין בלי ראיות\", "
      + "ואפשר מיד לפתוח עליו בוחן קצר."),
    h("div", { class: "subject-pick" }, name, picker.el, h("button", { class: "btn", type: "button", onclick: save }, icon("check", 18), "להוסיף")));
}

function uploadsList(state) {
  const u = state.uploads;
  if (!u || (!u.waiting.length && !u.done.length)) return null;
  return h("section", { class: "panel glass" },
    sectionHead("קבצים שהעלית", null, "h3"),
    h("ul", { class: "uploads" },
      u.waiting.map((x) => h("li", {}, h("bdi", {}, x.name), " – ממתין ל-Collector (עד 10 דקות כשהוא פועל)")),
      u.done.slice(0, 10).map((x) => h("li", {}, h("bdi", {}, x.name), x.status === "sent"
        ? " – נבדק ונשלח ✓" : ` – לא נשלח: ${x.message || "הבדיקה נכשלה"}`))));
}

export function addView(state, actions) {
  return h("div", { class: "vstack", style: { gap: "20px", maxWidth: "980px" } },
    h("header", { class: "page-head" },
      h("h1", {}, "הוספה"),
      h("p", {}, "רוב החומר נכנס לבד מהתיקייה. כאן מוסיפים משהו בעצמך – קובץ או נושא – ובוחרים מיד לאיזה מקצוע הוא שייך.")),
    fileForm(state, actions),
    topicForm(state, actions),
    uploadsList(state));
}
