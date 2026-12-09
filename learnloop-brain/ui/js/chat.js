// Small side chat (2026-12): short answers from HER own material, on any page.
// chatPanel(context, actions, opts) builds ONE self-contained panel that keeps its own messages,
// so the page can re-render around it without losing what she typed. Nothing is saved.
// context: {kind: "topic" | "activity" | "project" | "add", id}
// opts: {variant: "drawer" | "inline", title, subtitle, intro, chips: [text], handle(text, panel) -> {reply, action}, onClose}
import { h } from "./dom.js";
import { icon } from "./components.js";

const ACCEPT = ".pdf,.docx,.pptx,.xlsx,.txt,.md,.csv,.json,.py,.cs,.java,.js,.ts,.jsx,.tsx,.c,.h,.cpp,.hpp,.sql,.html,.css,.png,.jpg,.jpeg";
const TITLES = { topic: "שאלה על הנושא", activity: "עזרה בבוחן", project: "שאלה על הפרויקט", add: "הוספה", help: "עוזרת קטנה", concept: "שאלות על המושג" };
const INTROS = {
  topic: "אפשר לבקש הסבר קצר, דוגמה, או בוחן קטן. אני עונה רק ממה שיש בחומר שלך.",
  activity: "השאלות לא ברורות? רוצה שאלות אחרות? כתבי לי. תשובות שכבר נתת נשארות.",
  project: "מה לא ברור בקוד? אפשר לשאול על כל שורה או חלק.",
  help: "היי! אני כאן כדי לעזור לך להתמצא. על מה תרצי לשאול?",
  concept: "מה עוד מעניין אותך במושג הזה? אפשר לשאול כל שאלה.",
  add: "מה תרצי להוסיף? אפשר לשאול אם יש לך כבר מקצוע, לכתוב שם של מקצוע ולצרף קובץ, או לכתוב \"נושא: …\".",
};
const CHIPS = {
  topic: ["תסבירי בקצרה", "תני דוגמה", "תבחני אותי"],
  activity: ["השאלות לא ברורות", "תחליף את השאלות"],
  project: ["מה הרעיון של הפרויקט?", "מה עושה החלק הראשון?"],
  add: ["אילו מקצועות יש לי?"],
  concept: ["תני דוגמה מהחיים", "במה זה שונה ממה שאני מכירה?", "איפה משתמשים בזה?"],
  help: ["איפה הבחנים?", "איך יוצרים פרויקט?", "איך מוסיפים קובץ?", "מה זה ✓ הכל יובא?"],
};

export function chatPanel(context, actions, opts = {}) {
  const variant = opts.variant || "drawer";
  const ctx = { ...context };
  const messages = [];                 // what is sent: {role, text}
  let busy = false;

  const log = h("div", { class: "chat-log", role: "log", "aria-live": "polite", "aria-label": "השיחה" });
  const input = h("textarea", { class: "chat-input", rows: "1", maxlength: "1000", placeholder: "כתבי כאן…", "aria-label": "הודעה" });
  const sendBtn = h("button", { class: "chat-send", type: "button", "aria-label": "לשלוח" }, icon("send", 18));
  const file = h("input", { type: "file", accept: ACCEPT, hidden: true, "aria-hidden": "true", tabindex: "-1" });
  const attachBtn = ctx.kind === "add" ? h("button", { class: "chat-attach", type: "button", "aria-label": "לצרף קובץ", title: "לצרף קובץ" },
    icon("paperclip", 18)) : null;
  const chipsRow = h("div", { class: "chat-chips" });

  const scroll = () => requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  const autosize = () => { input.style.height = "auto"; input.style.height = `${Math.min(input.scrollHeight, 132)}px`; };

  function bubble(role, text, extra) {
    // quoted code or English inside Hebrew: isolate it, so the line keeps its order
    const parts = String(text).split(/("[^"\n]+"|`[^`\n]+`)/).map((seg) => (/^["`][^\u0590-\u05FF]*[A-Za-z]/.test(seg) ? h("bdi", {}, seg) : seg));
    const el = h("div", { class: `chat-msg ${role}` }, h("div", { class: "chat-bubble" }, h("p", {}, parts), extra || null));
    log.append(el);
    scroll();
    return el;
  }
  function typing() {
    const el = h("div", { class: "chat-msg assistant typing", "aria-label": "כותבת…" },
      h("div", { class: "chat-bubble" }, h("span", { class: "chat-dots" }, h("i"), h("i"), h("i"))));
    log.append(el); scroll();
    return el;
  }
  function setChips(list) {
    chipsRow.replaceChildren(...(list || []).map((c) => typeof c === "string"
      ? h("button", { class: "chat-chip", type: "button", onclick: () => send(c) }, c)
      : h("button", { class: "chat-chip", type: "button", onclick: c.onclick }, c.icon ? icon(c.icon, 15) : null, c.label)));
    chipsRow.hidden = !(list && list.length);
  }
  function setBusy(on) {
    busy = on;
    sendBtn.disabled = on; input.disabled = on;
    if (attachBtn) attachBtn.disabled = on;
    panel.classList.toggle("busy", on);
  }
  function chosenName() { return ctx.subject_name || ctx.new_subject || null; }
  function choice() {
    return ctx.subject_id ? { subject_id: ctx.subject_id } : ctx.new_subject ? { new_subject: ctx.new_subject } : null;
  }
  function attachChip() {
    const name = chosenName();
    if (!name) return [];
    return [{ label: `לצרף קובץ ל${/^[A-Za-z0-9]/.test(name) ? "-" : ""}${name}`, icon: "paperclip", onclick: () => file.click() },
      { label: "להוסיף נושא", icon: "plus", onclick: () => { input.value = "נושא: "; autosize(); input.focus(); } }];
  }

  // What the brain asked the page to do
  function act(action, msgEl) {
    if (!action) return;
    const box = msgEl.querySelector(".chat-bubble");
    if (action.type === "activity_updated") actions.reloadActivity(action.activity_id);
    if (action.type === "go" || action.type === "open_subject") {        // help bot: a button to the right place
      box.append(h("div", { class: "chat-actions" }, h("button", { class: "btn sm", type: "button",
        onclick: () => (action.type === "go" ? actions.go(action.view) : actions.openSubject(action.subject_id)) },
        action.label, " ", icon("arrow-left", 16))));
    }
    if (action.type === "offer_quiz") {
      box.append(h("div", { class: "chat-actions" }, h("button", { class: "btn sm", type: "button",
        onclick: () => actions.startActivity(action.topic_id, "quiz", "learn") }, "לפתוח בוחן קצר", " ", icon("arrow-left", 16))));
    }
    if (action.type === "subject") {
      ctx.subject_id = action.exists ? action.subject_id : null;
      ctx.new_subject = action.exists ? null : action.new_subject;
      ctx.subject_name = action.name;
      setChips(attachChip());
    }
    if (action.type === "choices" && action.subjects?.length) {
      box.append(h("div", { class: "chat-actions wrap" }, action.subjects.slice(0, 10).map((s) => h("button", { class: "chat-chip", type: "button",
        onclick: () => {
          Object.assign(ctx, { subject_id: s.id, new_subject: null, subject_name: s.name });
          bubble("user", s.name);
          bubble("assistant", `נבחר המקצוע ${s.name}. אפשר לצרף קובץ, או לכתוב "נושא: …".`);
          messages.push({ role: "user", text: s.name }, { role: "assistant", text: `נבחר המקצוע ${s.name}.` });
          setChips(attachChip());
        } }, h("bdi", {}, s.name)))));
    }
    if (action.type === "topic_added") {
      actions.chatRefresh?.();
      box.append(h("div", { class: "chat-actions" }, h("button", { class: "ghost sm", type: "button",
        onclick: () => actions.openSubject(action.subject_id) }, "לפתוח את המקצוע")));
    }
    opts.onAction?.(action, panel);
  }

  async function send(text) {
    text = String(text ?? input.value).trim();
    if (!text || busy) return;
    input.value = ""; autosize();
    bubble("user", text);
    messages.push({ role: "user", text });
    setBusy(true);
    const dots = typing();
    try {
      const out = opts.handle ? await opts.handle(text, panel) : await actions.chatSend({ ...ctx, subject_name: undefined }, messages);
      dots.remove();
      if (out && out.reply) {
        const el = bubble("assistant", out.reply, out.extra);
        messages.push({ role: "assistant", text: out.reply });
        act(out.action, el);
      }
    } catch (e) {
      dots.remove();
      bubble("assistant", e.message && /[֐-׿]/.test(e.message) ? e.message
        : e.message === "budget_exhausted" ? "התקציב החודשי של ה-AI נגמר. אפשר לנסות שוב בחודש הבא."
          : "לא הצלחתי לענות עכשיו. אפשר לנסות שוב עוד רגע.").classList.add("soft");
    } finally {
      setBusy(false);
      input.focus();
    }
  }

  file.addEventListener("change", async () => {
    const f = file.files[0];
    file.value = "";
    if (!f) return;
    const c = choice();
    if (!c) {
      bubble("assistant", "לאיזה מקצוע שייך הקובץ? כתבי את שם המקצוע, ואז צרפי שוב.");
      return;
    }
    bubble("user", f.name, icon("paperclip", 15)).classList.add("file");
    setBusy(true);
    const dots = typing();
    const ok = await actions.attachFile(f, c);
    dots.remove();
    setBusy(false);
    const nm = chosenName();
    bubble("assistant", ok ? `קיבלתי את ${f.name} ל${/^[A-Za-z0-9.#]/.test(nm) ? "-" : ""}${nm}. ה-Collector יבדוק אותו ויסנן סודות לפני שמשהו נשלח, בדקות הקרובות.`
      : "הקובץ לא נשלח. אפשר לנסות שוב.");
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  });
  input.addEventListener("input", autosize);
  sendBtn.addEventListener("click", () => send());
  if (attachBtn) attachBtn.addEventListener("click", () => file.click());

  const title = opts.title || TITLES[ctx.kind] || "צ'אט";
  const head = h("div", { class: "chat-head" },
    h("div", { class: "chat-avatar" }, icon("sparkles", 18)),
    h("div", { class: "chat-tt" }, h("b", {}, title), h("small", {}, opts.subtitle || (ctx.kind === "help" ? "עזרה בניווט באתר" : ctx.kind === "concept" ? ctx.title : "תשובות קצרות מהחומר שלך"))),
    variant === "drawer" ? h("button", { class: "chat-close", type: "button", "aria-label": "לסגור", onclick: () => opts.onClose?.() }, icon("x", 18)) : null);

  const panel = h("section", { class: `chat-panel ${variant}${variant === "drawer" ? " glass" : ""}`, role: variant === "drawer" ? "dialog" : "region",
    "aria-label": title },
    head, log,
    h("div", { class: "chat-foot" }, chipsRow,
      h("div", { class: "chat-row" }, attachBtn, input, sendBtn), file));
  if (variant === "drawer") panel.addEventListener("keydown", (e) => { if (e.key === "Escape") opts.onClose?.(); });

  bubble("assistant", opts.intro || INTROS[ctx.kind] || "במה אפשר לעזור?");
  if (ctx.kind === "add" && ctx.subject_name) setChips(attachChip());
  else setChips(opts.chips || CHIPS[ctx.kind] || []);

  panel.chat = { send, bubble, setChips, ctx, focus: () => input.focus(), messages };
  return panel;
}
