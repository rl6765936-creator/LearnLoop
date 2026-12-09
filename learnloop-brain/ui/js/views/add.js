// Adding material myself (2026-12): a small chat instead of a form. She can ask "do I already have
// subject X?", name a subject, attach a file, or write "נושא: …". Under the hood the same routes as
// before: /api/uploads (with the subject she chose) and /api/topics. A file is NOT read here or in
// the brain: the local Collector reads it and filters secrets first.
import { h } from "../dom.js";
import { chatPanel } from "../chat.js";
import { icon, sectionHead } from "../components.js";

let panel = null, panelFor;        // one conversation while the app is open (kept across re-renders)

function addChat(state, actions) {
  const sid = state.addSubject || null;
  if (!panel || panelFor !== sid) {
    const subject = sid && state.subjects.find((s) => s.id === sid);
    panel = chatPanel(subject ? { kind: "add", subject_id: subject.id, subject_name: subject.name } : { kind: "add" }, actions, {
      variant: "inline", title: "מה תרצי להוסיף?", subtitle: "קובץ, מקצוע או נושא",
      intro: subject ? `נוסיף ל${/^[A-Za-z0-9]/.test(subject.name) ? "-" : ""}${subject.name}. אפשר לצרף קובץ (מהמהדק), או לכתוב "נושא: …".`
        : "אפשר לשאול \"יש לי כבר את המקצוע …?\", לכתוב שם של מקצוע ולצרף קובץ מהמהדק, או לכתוב \"נושא: …\".",
    });
    panelFor = sid;
  }
  return panel;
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
  return h("div", { class: "vstack add-chat-page", style: { gap: "20px", maxWidth: "860px" } },
    h("header", { class: "page-head" },
      h("h1", {}, "הוספה"),
      h("p", {}, "רוב החומר נכנס לבד מהתיקייה. כאן מוסיפים משהו בעצמך, בשיחה קצרה.")),
    addChat(state, actions),
    h("p", { class: "note add-safe" }, icon("shield-check", 16),
      "לפני שמשהו נשלח ל-AI, ה-Collector קורא את הקובץ ומסנן סודות, בדיוק כמו קבצים מהתיקייה. עד 15MB."),
    uploadsList(state));
}
