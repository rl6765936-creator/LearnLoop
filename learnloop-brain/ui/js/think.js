// Two thinking games per topic (2026-12-09), opened as a soft sheet above the page:
// - "הסבירי לי": she explains a concept in a few words and gets kind, specific feedback
//   (what is right, what is missing, one tip) with a light 3-level indicator.
// - "מצאי את הבאג": a short snippet with exactly ONE mistake; she taps the line she thinks is wrong,
//   then the explanation and the fixed line are revealed.
// Feedback only: nothing here changes mastery or progress, and nothing is saved.
// All text from the model is set with textContent (dom.js h / el.textContent) – never as HTML.
import { h } from "./dom.js";
import { icon } from "./components.js";

const LEVELS = {
  revisit: { label: "כדאי לחזור", note: "עוד קצת ונגיע לשם", step: 0 },
  almost: { label: "כמעט", note: "את בכיוון הנכון", step: 1 },
  solid: { label: "מבינה היטב", note: "ההסבר שלך ברור", step: 2 },
};
const ERRORS = { ai_not_ready: "ה-AI לא מחובר כרגע. אפשר לנסות שוב כשיש חיבור.", bad_snippet: "הקוד שהתקבל לא היה תקין. נסי שוב.",
  budget_exhausted: "התקציב החודשי ל-AI נגמר.", "unknown concept": "לא מצאתי את המושג הזה.", "not found": "לא מצאתי את הנושא הזה." };
const errorText = (e) => ERRORS[e.message] || `משהו השתבש: ${e.message}`;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

let current = null;
function close() {
  if (!current) return;
  const { el, back, onKey } = current;
  current = null;
  document.removeEventListener("keydown", onKey);
  el.classList.add("leaving");
  setTimeout(() => el.remove(), reduced() ? 0 : 200);
  back?.focus?.();
}

// The sheet: backdrop + card in the subject's colors (copied from the page, like the side chat)
function sheet(kind, kicker, title, body) {
  close();
  const back = document.activeElement;
  const card = h("div", { class: `tk-sheet tk-${kind}`, role: "dialog", "aria-modal": "true", "aria-label": `${kicker}: ${title}` },
    h("span", { class: "tk-blob a", "aria-hidden": "true" }), h("span", { class: "tk-blob b", "aria-hidden": "true" }),
    h("header", { class: "tk-head" },
      h("span", { class: "tk-orb", "aria-hidden": "true" }, icon(kind === "bug" ? "code" : "pencil", 22)),
      h("div", { class: "tk-tt" }, h("small", {}, kicker), h("b", {}, h("bdi", {}, title))),
      h("button", { class: "tk-x", type: "button", "aria-label": "סגירה", onclick: close }, icon("x", 18))),
    body);
  const el = h("div", { class: "tk-layer", onclick: (e) => { if (e.target === el) close(); } }, card);
  const view = document.getElementById("view");
  for (const k of ["--s-from", "--s-to", "--s-ink", "--s-tint", "--s-glow"]) {
    const v = view && view.style.getPropertyValue(k);
    if (v) el.style.setProperty(k, v);
  }
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  document.body.append(el);
  current = { el, back, onKey };
  return card;
}

// ------------------------------------------------------------------ "הסבירי לי"
function meter(level) {
  const st = LEVELS[level] || LEVELS.almost;
  return h("div", { class: `tk-meter lv-${level}`, role: "img", "aria-label": `${st.label}. ${st.note}` },
    h("div", { class: "tk-track" }, Object.keys(LEVELS).map((k) => h("i", { class: LEVELS[k].step <= st.step ? "on" : "" })),
      h("span", { class: "tk-knob", style: { "--at": String(st.step) } })),
    h("div", { class: "tk-meter-tx" }, h("b", {}, st.label), h("small", {}, st.note)));
}

function note(cls, iconName, title, text) {
  return text ? h("div", { class: `tk-note ${cls}` }, h("span", { class: "tk-note-ic" }, icon(iconName, 16)),
    h("div", {}, h("small", {}, title), h("p", {}, text))) : null;
}

export function openExplain(api, target) {
  const name = target.name || target.concept || "המושג";
  const input = h("textarea", { class: "tk-input", dir: "auto", rows: "4", maxlength: "600", "aria-label": "ההסבר שלך",
    placeholder: `למשל: ${name} זה… משתמשים בזה כש…` });
  const count = h("small", { class: "tk-count" });
  const send = h("button", { class: "tk-go", type: "button" }, icon("send", 17), "לקבל משוב");
  const result = h("div", { class: "tk-result", "aria-live": "polite" });
  const pad = h("div", { class: "tk-pad" },
    h("p", { class: "tk-lead" }, "הסבירי במילים שלך, כמו לחברה שלא מכירה את המושג. כמה משפטים מספיקים."),
    h("div", { class: "tk-paper" }, input, h("div", { class: "tk-paper-foot" }, count, send)));
  const body = h("div", { class: "tk-body" }, pad, result,
    h("p", { class: "tk-honest" }, icon("shield-check", 14), "משוב בלבד: זה לא משנה את ההתקדמות ולא נשמר."));
  const card = sheet("explain", "הסבירי לי", name, body);
  const words = () => (input.value.trim().match(/\S+/g) || []).length;
  const paint = () => {
    const n = words();
    count.textContent = n ? `${n} מילים` : "";
    send.disabled = n < 2 || card.classList.contains("busy");
  };
  input.addEventListener("input", paint);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(); });
  async function submit() {
    if (words() < 2 || card.classList.contains("busy")) return;
    card.classList.add("busy"); paint();
    result.replaceChildren(h("div", { class: "tk-thinking" }, h("span", { class: "tk-dots" }, h("i"), h("i"), h("i")), "קוראת את ההסבר שלך…"));
    try {
      const body = { text: input.value.trim(), ...(target.topic_id ? { topic_id: target.topic_id } : { concept: target.concept }) };
      const r = await api.explain(body);
      card.classList.add("answered");
      result.replaceChildren(h("div", { class: "tk-feedback" },
        meter(r.level),
        h("p", { class: "tk-reply" }, r.reply),
        h("div", { class: "tk-notes" },
          note("n-right", "circle-check", "מה נכון", r.right),
          note("n-missing", "eye", "מה חסר", r.missing),
          note("n-tip", "lightbulb", "טיפ", r.tip)),
        h("div", { class: "tk-row" },
          h("button", { class: "tk-ghost", type: "button", onclick: () => { card.classList.remove("answered"); result.replaceChildren(); input.focus(); } },
            icon("pencil", 16), "לשפר את ההסבר"),
          h("button", { class: "tk-ghost", type: "button", onclick: close }, "סיימתי"))));
    } catch (e) {
      result.replaceChildren(h("p", { class: "tk-error" }, errorText(e)));
    }
    card.classList.remove("busy"); paint();
  }
  send.onclick = submit;
  paint();
  input.focus();
}

// ------------------------------------------------------------------ "מצאי את הבאג"
function codeView(r, onPick) {
  const rows = r.code.map((line, i) => {
    const code = h("code", {});
    code.textContent = line || " ";                       // raw text: no bidi marks inside code
    return h("button", { class: "tk-line", type: "button", "data-i": String(i), style: { "--d": `${i * 45}ms` },
      "aria-label": `שורה ${i + 1}: ${line.trim() || "ריקה"}`, disabled: line.trim() ? null : true, onclick: () => onPick(i) },
    h("span", { class: "tk-ln", "aria-hidden": "true" }, String(i + 1)), code);
  });
  const lang = h("span", { class: "tk-lang" });
  lang.textContent = r.language;
  return { el: h("div", { class: "tk-code", dir: "ltr" },
    h("div", { class: "tk-code-bar", "aria-hidden": "true" }, h("i"), h("i"), h("i"), lang),
    h("div", { class: "tk-lines", role: "group", "aria-label": "הקוד – בחרי את השורה עם הבאג" }, rows)), rows };
}

function fixRow(line) {
  const code = h("code", {});
  code.textContent = line;
  return h("div", { class: "tk-fix", dir: "ltr" }, h("span", { class: "tk-ln", "aria-hidden": "true" }, "+"), code);
}

export function openFindBug(api, target) {
  const name = target.name || "הנושא";
  const stage = h("div", { class: "tk-stage" });
  const verdict = h("div", { class: "tk-verdict", "aria-live": "polite" });
  const body = h("div", { class: "tk-body" },
    h("p", { class: "tk-lead" }, "בקוד הזה יש טעות אחת בדיוק. הקישי על השורה שלדעתך שגויה."),
    stage, verdict,
    h("p", { class: "tk-honest" }, icon("shield-check", 14), "משחק לכיף: זה לא משנה את ההתקדמות."));
  const card = sheet("bug", "מצאי את הבאג", name, body);

  async function load() {
    verdict.replaceChildren();
    card.classList.remove("solved", "missed");
    stage.replaceChildren(h("div", { class: "tk-code loading", dir: "ltr", "aria-label": "כותבת קוד עם באג אחד…" },
      h("div", { class: "tk-code-bar", "aria-hidden": "true" }, h("i"), h("i"), h("i")),
      h("div", { class: "tk-lines" }, [72, 48, 86, 60, 40, 78, 54].map((w, i) => h("span", { class: "tk-ghostline", style: { width: `${w}%`, "--d": `${i * 90}ms` } })))),
    h("p", { class: "tk-wait" }, h("span", { class: "tk-dots" }, h("i"), h("i"), h("i")), "כותבת קוד עם באג אחד…"));
    let r;
    try {
      r = await api.findBug({ topic_id: target.topic_id });
    } catch (e) {
      stage.replaceChildren(h("p", { class: "tk-error" }, errorText(e)),
        h("button", { class: "tk-ghost", type: "button", onclick: load }, icon("refresh-ccw", 16), "לנסות שוב"));
      return;
    }
    let picked = false;
    const view = codeView(r, (i) => {
      if (picked) return;
      picked = true;
      const hit = i === r.bug_line;
      const bug = view.rows[r.bug_line];
      view.el.classList.add("revealed");
      for (const row of view.rows) row.disabled = true;
      view.rows[i].classList.add(hit ? "hit" : "miss");
      bug.classList.add("bug");
      bug.after(fixRow(r.fixed_line));
      card.classList.add(hit ? "solved" : "missed");
      verdict.replaceChildren(h("div", { class: `tk-call ${hit ? "yes" : "no"}` },
        h("span", { class: "tk-call-ic" }, icon(hit ? "trophy" : "target", 22)),
        h("div", {}, h("b", {}, hit ? "מצאת אותו!" : `כמעט! הבאג בשורה ${r.bug_line + 1}`),
          h("p", {}, r.explanation))),
      h("div", { class: "tk-row" },
        h("button", { class: "tk-go", type: "button", onclick: load }, icon("refresh-ccw", 16), "עוד באג"),
        h("button", { class: "tk-ghost", type: "button", onclick: close }, "סיימתי")));
      if (hit && !reduced()) burst(view.rows[i]);
    });
    stage.replaceChildren(view.el);
    view.rows.find((b) => !b.disabled)?.focus({ preventScroll: true });
  }
  load();
}

// a few soft sparks from the line she found (decoration only)
function burst(row) {
  const box = h("span", { class: "tk-burst", "aria-hidden": "true" });
  for (let k = 0; k < 10; k++) box.append(h("i", { style: { "--a": `${k * 36}deg`, "--r": `${46 + (k % 3) * 16}px` } }));
  row.append(box);
  setTimeout(() => box.remove(), 1100);
}

// Buttons for a topic, in the subject page's style (sp-quiz in a chip, sp-act in a card)
export function thinkButtons(actions, topic, cls = "sp-quiz") {
  if (typeof actions.openExplain !== "function") return [];
  const t = () => (typeof topic === "function" ? topic() : topic);
  return [
    h("button", { class: cls, type: "button", title: "הסבירי במילים שלך וקבלי משוב", onclick: (e) => { e.stopPropagation(); actions.openExplain(t()); } },
      cls === "sp-quiz" ? null : icon("pencil", 17), "הסבירי לי"),
    h("button", { class: cls, type: "button", title: "קוד קצר עם טעות אחת", onclick: (e) => { e.stopPropagation(); actions.openFindBug(t()); } },
      cls === "sp-quiz" ? null : icon("code", 17), "מצאי את הבאג"),
  ];
}

export function thinkActions(api) {
  return {
    openExplain: (target) => openExplain(api, target),
    openFindBug: (target) => openFindBug(api, target),
    closeThink: close,
  };
}
