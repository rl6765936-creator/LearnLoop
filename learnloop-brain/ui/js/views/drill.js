// Quick practice per subject (2026-12-09): "מרוץ נגד השעון" (60 seconds of quick concept questions)
// and "כרטיסיות לפני מבחן" (flip cards, two piles, another round on what is not known yet).
// For fun only: nothing here is evidence and nothing changes mastery. The concepts come from the
// brain (GET /api/subjects/<id>/concepts); the only thing saved is her personal best in the race.
// The screen keeps its own state and DOM, so a store re-render never stops a running timer.
import { h, s } from "../dom.js";
import { icon, identityOf, mono, subjectVars } from "../components.js";
import * as L from "../drill_logic.js";

const MODES = {
  race: { title: "מרוץ נגד השעון", icon: "clock", line: "60 שניות של שאלות מהירות. כמה מושגים תספיקי?" },
  cards: { title: "כרטיסיות לפני מבחן", icon: "layers", line: "מעבר מהיר על כל המושגים. הופכים, ומחליטים: ידעתי או עוד לא." },
};
const FUN_NOTE = "בשביל הכיף ולחזרה – לא משנה את ההתקדמות במקצוע.";
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

let session = null;          // the open drill screen (one at a time)
let focusTerms = null;       // terms she missed in the race, for "לחזור עליהם בכרטיסיות"

// ---------- entry: a small block on the subject page / the quizzes panel ----------
export function quickPractice(sid, actions, variant = "") {
  if (typeof actions.openDrill !== "function" || !sid) return null;
  const tile = (mode, sub) => h("button", { class: `qp-btn qp-${mode}`, type: "button", onclick: () => actions.openDrill(sid, mode) },
    h("span", { class: "qp-ic" }, icon(MODES[mode].icon, 20)),
    h("span", { class: "qp-tx" }, h("b", {}, MODES[mode].title), h("small", {}, sub)),
    icon("chevron-left", 16, "qp-go"));
  return h("section", { class: `qp glass${variant ? ` ${variant}` : ""}`, "aria-label": "תרגול מהיר" },
    h("div", { class: "qp-head" }, h("span", { class: "qp-spark" }, icon("sparkles", 16)), h("b", {}, "תרגול מהיר"),
      h("small", {}, "על המושגים של המקצוע")),
    h("div", { class: "qp-btns" }, tile("race", "60 שניות, כמה שיותר"), tile("cards", "הופכים ומסדרים בשתי ערימות")));
}

// ---------- the screen ----------
export function drillView(state, actions) {
  const sid = state.drillSubject, mode = MODES[state.drillMode] ? state.drillMode : "race";
  const key = `${sid}:${mode}:${state.drillNonce || 0}`;
  if (session && session.key === key) return session.root;
  stop();
  const subject = state.subjects.find((x) => x.id === sid);
  session = open(key, sid, mode, subject ? subject.name : "", actions);
  return session.root;
}

function stop() {
  if (!session) return;
  cancelAnimationFrame(session.raf);
  clearTimeout(session.timer);
  document.removeEventListener("keydown", session.onKey);
  session = null;
}

function open(key, sid, mode, name, actions) {
  const id = identityOf(sid, name);
  const stage = h("div", { class: "dr-stage", "aria-live": "polite" }, h("div", { class: "dr-loading" }, h("i"), h("i"), h("i")));
  const tabs = Object.entries(MODES).map(([m, x]) => h("button", { class: `dr-tab${m === mode ? " on" : ""}`, type: "button",
    "aria-pressed": String(m === mode), onclick: () => m !== mode && actions.openDrill(sid, m) }, icon(x.icon, 16), x.title));
  const root = h("div", { class: `dr dr-${mode}`, style: subjectVars(id) },
    h("div", { class: "dr-blob b1", "aria-hidden": "true" }), h("div", { class: "dr-blob b2", "aria-hidden": "true" }),
    h("header", { class: "dr-top" },
      h("button", { class: "dr-back", type: "button", onclick: () => actions.openSubject(sid) }, icon("arrow-left", 16, "flip"),
        mono(id, 28), h("bdi", {}, name || "המקצוע")),
      h("div", { class: "dr-tabs", role: "group", "aria-label": "סוג תרגול" }, tabs)),
    stage);
  const ses = { key, sid, mode, name, root, stage, actions, raf: 0, timer: 0, onKey: () => {}, data: null };
  ses.onKey = (e) => { if (ses.key === session?.key && root.isConnected && ses.handleKey) ses.handleKey(e); };
  document.addEventListener("keydown", ses.onKey);
  load(ses);
  return ses;
}

async function load(ses, build = false) {
  try {
    ses.data = build ? await ses.actions.drillBuild(ses.sid) : await ses.actions.drillConcepts(ses.sid);
  } catch (e) {
    if (session !== ses) return;
    if (build) { ses.actions.notify(e.message === "ai_not_ready" ? "ה-AI לא מחובר כרגע – נסי שוב כשיש אינטרנט" : `לא הצלחתי להכין מושגים: ${e.message}`); intro(ses); return; }
    ses.stage.replaceChildren(h("div", { class: "dr-intro glass" }, h("p", {}, "לא הצלחתי לטעון את המושגים. נסי שוב עוד רגע.")));
    return;
  }
  if (session !== ses) return;
  if (build && ses.data.added === 0) ses.actions.notify("לא נמצאו מושגים חדשים הפעם.");
  intro(ses);
}

function set(ses, ...nodes) {
  ses.handleKey = null;
  cancelAnimationFrame(ses.raf);
  clearTimeout(ses.timer);
  ses.stage.replaceChildren(...nodes.flat().filter(Boolean));
}

// ---------- intro: what this is, how many concepts, start ----------
function intro(ses) {
  const d = ses.data, m = MODES[ses.mode];
  const n = d.concepts.length;
  const ready = ses.mode === "race" ? d.race_ready : n > 0;
  const buildBtn = (label, cls) => d.ai ? h("button", { class: cls, type: "button", onclick: (e) => {
    e.currentTarget.disabled = true;
    e.currentTarget.replaceChildren(icon("loader", 17, "spin"), "מכינה מושגים…");
    load(ses, true);
  } }, icon("sparkles", 17), label) : null;
  const start = () => (ses.mode === "race" ? race(ses) : cards(ses));
  const art = ses.mode === "race" ? introRing() : introCards(d.concepts);
  set(ses, h("section", { class: "dr-intro glass" },
    h("div", { class: "dr-art", "aria-hidden": "true" }, art),
    h("div", { class: "dr-intro-tx" },
      h("small", { class: "dr-kicker" }, "תרגול מהיר"),
      h("h1", {}, m.title),
      h("p", {}, m.line),
      ready ? h("div", { class: "dr-chips" },
        h("span", {}, icon("book-open", 15), `${n} מושגים`),
        ses.mode === "race" ? h("span", {}, icon("trophy", 15), d.best ? `השיא שלך: ${d.best}` : "עוד אין שיא") : h("span", {}, icon("rotate-ccw", 15), "אפשר לערבב"))
        : h("p", { class: "dr-empty" }, n ? `יש כרגע ${n} מושגים. למרוץ צריך לפחות 4 עם הסברים שונים.`
          : "עוד אין מושגים עם הסבר במקצוע הזה. הם מגיעים ממשחקי הזיכרון והדאבל, מההעשרה – או בלחיצה כאן."),
      h("div", { class: "dr-actions" },
        ready ? h("button", { class: "dr-go", type: "button", onclick: start }, icon("play", 18), ses.mode === "race" ? "יאללה, מתחילות" : "להתחיל לעבור") : null,
        ready ? buildBtn("עוד מושגים", "dr-soft") : buildBtn("להכין מושגים מהנושאים", "dr-go"),
        !ready && !d.ai ? h("p", { class: "dr-empty" }, "ה-AI לא מחובר כרגע. משחק זיכרון על נושא יוסיף מושגים לכאן.") : null),
      d.ai ? h("small", { class: "dr-note" }, "בהכנת מושגים נשלחים רק שמות המקצוע והנושאים – לא הקבצים שלך.") : null,
      h("small", { class: "dr-note" }, FUN_NOTE))));
  ses.handleKey = (e) => { if (ready && e.key === "Enter" && e.target === document.body) { e.preventDefault(); start(); } };
}

function introRing() {
  return h("div", { class: "dr-introring" }, ring(1).el, h("b", { class: "dr-ring-num" }, "60"));
}

function introCards(list) {
  const sample = list.slice(0, 3);
  return h("div", { class: "dr-fan" }, (sample.length ? sample : [{ term: "?" }, { term: "?" }, { term: "?" }])
    .map((c, i) => h("div", { class: `dr-fan-card f${i}` }, h("bdi", {}, c.term))));
}

// ---------- the circular timer ----------
const R = 88, CIRC = 2 * Math.PI * R;
function ring(fraction) {
  const bar = s("circle", { class: "dr-ring-bar", cx: "100", cy: "100", r: String(R), "stroke-dasharray": CIRC.toFixed(1),
    "stroke-dashoffset": String(CIRC * (1 - fraction)) });
  const el = s("svg", { class: "dr-ring", viewBox: "0 0 200 200", "aria-hidden": "true" },
    s("defs", {}, s("linearGradient", { id: "drRingGrad", x1: "0", y1: "0", x2: "1", y2: "1" },
      s("stop", { offset: "0", style: { "stop-color": "var(--s-from, #FFD36E)" } }), s("stop", { offset: "1", style: { "stop-color": "var(--s-to, #F5BD55)" } }))),
    s("circle", { class: "dr-ring-track", cx: "100", cy: "100", r: String(R) }), bar);
  return { el, set: (f) => bar.setAttribute("stroke-dashoffset", String(CIRC * (1 - Math.max(0, f)))) };
}

// ---------- 1. race against the clock ----------
function race(ses) {
  const concepts = ses.data.concepts;
  let st = L.newRace(), locked = false, deadline = 0, last = null;
  const timer = ring(1);
  const secs = h("b", { class: "dr-ring-num" }, "60");
  const scoreEl = h("b", {}, "0"), streakEl = h("b", {}, "0");
  const streakBox = h("div", { class: "dr-stat dr-streak" }, icon("flame", 18), h("span", {}, streakEl, h("small", {}, "ברצף")));
  const card = h("div", { class: "dr-q glass" });
  const burst = h("div", { class: "dr-burst", "aria-hidden": "true" });
  const clock = h("div", { class: "dr-clock", role: "timer", "aria-label": "זמן שנשאר" }, timer.el, secs, burst);
  set(ses, h("section", { class: "dr-race-wrap" },
    h("aside", { class: "dr-side" }, clock,
      h("div", { class: "dr-stats" },
        h("div", { class: "dr-stat dr-score" }, icon("star", 18), h("span", {}, scoreEl, h("small", {}, "נקודות"))), streakBox)),
    card));

  function ask() {
    st.current = L.makeQuestion(concepts, Math.random, last);
    last = st.current.term;
    const q = st.current;
    locked = false;
    const opts = q.options.map((text, i) => h("button", { class: `dr-opt${q.kind === "tf" ? " tf" : ""}`, type: "button", "data-i": String(i),
      onclick: () => pick(i) }, h("kbd", {}, String(i + 1)), h("bdi", {}, text)));
    card.replaceChildren(...[
      h("small", { class: "dr-q-kicker" }, q.kind === "tf" ? "נכון או לא נכון?" : "מה המשמעות של…"),
      h("h2", { class: "dr-term" }, h("bdi", {}, q.term)),
      q.topic ? h("span", { class: "dr-topic" }, h("bdi", {}, q.topic)) : null,
      q.kind === "tf" ? h("p", { class: "dr-statement" }, h("bdi", {}, q.statement)) : null,
      h("div", { class: `dr-opts${q.kind === "tf" ? " two" : ""}` }, opts)].filter(Boolean));
    card.classList.remove("in"); void card.offsetWidth; card.classList.add("in");
  }

  function pick(i) {
    if (locked || !st.current) return;
    locked = true;
    const q = st.current, ok = i === q.answer;
    st = { ...L.raceStep(st, ok), current: q };
    scoreEl.textContent = String(st.score);
    streakEl.textContent = String(st.streak);
    streakBox.classList.toggle("hot", st.streak >= 3);
    const btns = card.querySelectorAll(".dr-opt");
    btns.forEach((b, k) => { b.disabled = true; if (k === q.answer) b.classList.add("ok"); });
    if (!ok) { btns[i].classList.add("no"); card.classList.add("shake"); }
    else {
      card.classList.add("good");
      pop(burst, st.streak > 0 && st.streak % 5 === 0 ? `רצף ${st.streak}!` : "+1");
    }
    ses.timer = setTimeout(() => { card.classList.remove("good", "shake"); if (performance.now() < deadline) ask(); }, ok ? 380 : 1100);
  }

  function tick() {
    const left = Math.max(0, deadline - performance.now());
    timer.set(left / (L.RACE_SECONDS * 1000));
    const n = Math.ceil(left / 1000);
    if (secs.textContent !== String(n)) secs.textContent = String(n);
    clock.classList.toggle("late", n <= 10);
    if (left <= 0) return finish();
    ses.raf = requestAnimationFrame(tick);
  }

  async function finish() {
    clearTimeout(ses.timer);
    ses.handleKey = null;
    card.querySelectorAll(".dr-opt").forEach((b) => { b.disabled = true; });
    let res = { best: Math.max(ses.data.best || 0, st.score), new_record: st.score > (ses.data.best || 0), previous: ses.data.best || 0 };
    try { res = await ses.actions.drillRace(ses.sid, st.score); } catch { /* the score still shows; only the best was not saved */ }
    if (session !== ses) return;
    ses.data.best = res.best;
    raceEnd(ses, st, res);
  }

  ses.handleKey = (e) => {
    const n = Number(e.key);
    if (n >= 1 && st.current && n <= st.current.options.length) { e.preventDefault(); pick(n - 1); }
  };

  // 3-2-1, then go
  const count = h("div", { class: "dr-count" });
  card.replaceChildren(h("small", { class: "dr-q-kicker" }, "מוכנה?"), count, h("p", { class: "dr-hint" }, "אפשר גם במקלדת: 1, 2, 3, 4"));
  let c = 3;
  const step = () => {
    if (session !== ses) return;
    if (c === 0) { deadline = performance.now() + L.RACE_SECONDS * 1000; ask(); ses.raf = requestAnimationFrame(tick); return; }
    count.textContent = String(c);
    count.classList.remove("beat"); void count.offsetWidth; count.classList.add("beat");
    c -= 1;
    ses.timer = setTimeout(step, reduced() ? 350 : 650);
  };
  step();
}

function pop(host, text) {
  const el = h("span", { class: "dr-pop" }, text);
  host.append(el);
  setTimeout(() => el.remove(), 900);
}

function raceEnd(ses, st, res) {
  const missed = [...new Set(st.missed)].slice(0, 8);
  const line = res.new_record ? (res.previous ? `שיא אישי חדש! קודם היה ${res.previous}.` : "השיא הראשון שלך במקצוע הזה!")
    : res.best ? `השיא שלך: ${res.best}` : "";
  const acc = st.answered ? Math.round((st.score / st.answered) * 100) : 0;
  set(ses, h("section", { class: `dr-end glass${res.new_record && st.score ? " record" : ""}` },
    res.new_record && st.score ? h("div", { class: "dr-confetti", "aria-hidden": "true" }, Array.from({ length: 14 }, (_, i) => h("i", { style: { "--i": String(i) } }))) : null,
    h("small", { class: "dr-kicker" }, "נגמר הזמן"),
    h("div", { class: "dr-big" }, h("b", { class: "num" }, String(st.score)), h("span", {}, st.score === 1 ? "תשובה נכונה" : "תשובות נכונות")),
    line ? h("p", { class: `dr-best${res.new_record && st.score ? " on" : ""}` }, icon("trophy", 17), line) : null,
    h("div", { class: "dr-chips center" },
      h("span", {}, `${st.answered} שאלות`), h("span", {}, `${acc}% נכון`), h("span", {}, icon("flame", 15), `רצף הכי ארוך: ${st.bestStreak}`)),
    missed.length ? h("div", { class: "dr-missed" }, h("small", {}, "כדאי לעבור שוב על:"),
      h("div", { class: "dr-terms" }, missed.map((t) => h("bdi", {}, t)))) : null,
    h("div", { class: "dr-actions center" },
      h("button", { class: "dr-go", type: "button", onclick: () => race(ses) }, icon("rotate-ccw", 17), "עוד מרוץ"),
      missed.length ? h("button", { class: "dr-soft", type: "button", onclick: () => { focusTerms = missed; ses.actions.openDrill(ses.sid, "cards"); } },
        icon("layers", 17), "לחזור עליהם בכרטיסיות") : h("button", { class: "dr-soft", type: "button", onclick: () => ses.actions.openDrill(ses.sid, "cards") }, icon("layers", 17), "לכרטיסיות"),
      h("button", { class: "dr-link", type: "button", onclick: () => ses.actions.openSubject(ses.sid) }, "חזרה למקצוע")),
    h("small", { class: "dr-note" }, FUN_NOTE)));
}

// ---------- 2. flashcards ----------
function cards(ses, deck = null) {
  if (!deck) {
    const all = ses.data.concepts;
    const only = focusTerms && all.filter((c) => focusTerms.includes(c.term));
    focusTerms = null;
    deck = L.newDeck(only && only.length ? only : all);
  }
  let flipped = false, busy = false;
  const knownN = h("b", {}, "0"), laterN = h("b", {}, "0");
  const pileKnown = h("div", { class: "dr-pile known" }, icon("circle-check", 18), h("span", {}, knownN, h("small", {}, "ידעתי")));
  const pileLater = h("div", { class: "dr-pile later" }, icon("rotate-ccw", 18), h("span", {}, laterN, h("small", {}, "עוד לא")));
  const progress = h("i");
  const counter = h("small", { class: "dr-count-line" });
  const holder = h("div", { class: "dr-deck" });
  const undoBtn = h("button", { class: "dr-icon", type: "button", title: "חזרה לכרטיס הקודם", "aria-label": "חזרה לכרטיס הקודם",
    onclick: () => { deck = L.undoCard(deck); paint(); } }, icon("skip-back", 17));
  set(ses, h("section", { class: "dr-cards-wrap" },
    h("div", { class: "dr-cards-top" },
      h("div", { class: "dr-progress" }, progress), counter,
      h("div", { class: "dr-tools" }, undoBtn,
        h("button", { class: "dr-icon", type: "button", title: "לערבב", "aria-label": "לערבב את הכרטיסים שנשארו",
          onclick: () => { deck = L.reshuffle(deck); paint(true); } }, icon("refresh-ccw", 17)))),
    h("div", { class: "dr-table" }, pileKnown, holder, pileLater),
    h("div", { class: "dr-card-btns" },
      h("button", { class: "dr-sort known", type: "button", onclick: () => decide(true) }, icon("check", 18), "ידעתי"),
      h("button", { class: "dr-sort flip", type: "button", onclick: () => flip() }, icon("refresh-ccw", 17), "להפוך"),
      h("button", { class: "dr-sort later", type: "button", onclick: () => decide(false) }, "עוד לא", icon("rotate-ccw", 17))),
    h("p", { class: "dr-hint" }, "לחיצה על הכרטיס הופכת אותו · החלקה ימינה = ידעתי, שמאלה = עוד לא · במקלדת: רווח, → ו-←")));

  function cardEl(c, cls = "") {
    return h("div", { class: `dr-card ${cls}` },
      h("div", { class: "dr-flip" },
        h("div", { class: "dr-face front" }, h("small", {}, c.topic ? h("bdi", {}, c.topic) : "מושג"), h("h2", {}, h("bdi", {}, c.term)),
          h("span", { class: "dr-tap" }, icon("eye", 15), "לחיצה להצצה")),
        h("div", { class: "dr-face back" }, h("small", {}, h("bdi", {}, c.term)), h("p", {}, h("bdi", {}, c.meaning)))));
  }

  function paint(fresh = false) {
    if (L.deckDone(deck)) return summary(ses, deck);
    flipped = false;
    const c = deck.cards[deck.at];
    const total = deck.cards.length;
    progress.style.width = `${Math.round((deck.at / total) * 100)}%`;
    counter.textContent = `כרטיס ${deck.at + 1} מתוך ${total}${deck.round > 1 ? ` · סיבוב ${deck.round}` : ""}`;
    knownN.textContent = String(deck.known.length);
    laterN.textContent = String(deck.later.length);
    undoBtn.disabled = !deck.at;
    const top = cardEl(c, `dr-top-card${fresh ? " shuffled" : " enter"}`);
    const behind = deck.cards.slice(deck.at + 1, deck.at + 3).map((x, i) => h("div", { class: `dr-card dr-ghost g${i + 1}`, "aria-hidden": "true" }));
    top.tabIndex = 0;
    top.setAttribute("role", "button");
    top.setAttribute("aria-label", `${c.term}. לחיצה להפיכה`);
    holder.replaceChildren(...behind.reverse(), top);
    drag(top);
  }

  function flip() {
    const top = holder.querySelector(".dr-card.dr-top-card");
    if (!top || busy) return;
    flipped = !flipped;
    top.classList.toggle("flipped", flipped);
    top.setAttribute("aria-label", flipped ? deck.cards[deck.at].meaning : deck.cards[deck.at].term);
  }

  function decide(knew) {
    const top = holder.querySelector(".dr-card.dr-top-card");
    if (!top || busy) return;
    busy = true;
    top.style.transition = "";
    top.classList.add(knew ? "out-right" : "out-left");
    (knew ? pileKnown : pileLater).classList.remove("bump"); void pileKnown.offsetWidth;
    (knew ? pileKnown : pileLater).classList.add("bump");
    ses.timer = setTimeout(() => { busy = false; deck = L.sortCard(deck, knew); paint(); }, reduced() ? 0 : 300);
  }

  function drag(el) {
    let x0 = null, dx = 0, moved = false;
    el.addEventListener("pointerdown", (e) => { if (busy) return; x0 = e.clientX; dx = 0; moved = false; el.setPointerCapture(e.pointerId); el.style.transition = "none"; });
    el.addEventListener("pointermove", (e) => {
      if (x0 === null) return;
      dx = e.clientX - x0;
      if (Math.abs(dx) > 6) moved = true;
      el.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
      el.dataset.lean = dx > 40 ? "known" : dx < -40 ? "later" : "";
    });
    const end = () => {
      if (x0 === null) return;
      x0 = null;
      el.style.transition = "";
      el.dataset.lean = "";
      if (Math.abs(dx) > 90) { el.style.transform = ""; decide(dx > 0); return; }
      el.style.transform = "";
      if (!moved) flip();
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); flip(); } });
  }

  ses.handleKey = (e) => {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === " " || e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); flip(); }
    else if (e.key === "ArrowRight") { e.preventDefault(); decide(true); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); decide(false); }
    else if (e.key === "Backspace" && deck.at) { e.preventDefault(); deck = L.undoCard(deck); paint(); }
  };
  paint();
}

function summary(ses, deck) {
  const total = deck.known.length + deck.later.length;
  const pct = total ? deck.known.length / total : 0;
  const r = ring(pct);
  const list = (items, cls) => h("div", { class: `dr-terms ${cls}` }, items.slice(0, 18).map((c) => h("bdi", {}, c.term)),
    items.length > 18 ? h("span", {}, `ועוד ${items.length - 18}`) : null);
  set(ses, h("section", { class: `dr-end glass${deck.later.length ? "" : " record"}` },
    !deck.later.length ? h("div", { class: "dr-confetti", "aria-hidden": "true" }, Array.from({ length: 14 }, (_, i) => h("i", { style: { "--i": String(i) } }))) : null,
    h("small", { class: "dr-kicker" }, deck.round > 1 ? `סוף סיבוב ${deck.round}` : "סוף הסיבוב"),
    h("div", { class: "dr-sumring" }, r.el, h("b", { class: "dr-ring-num" }, `${deck.known.length}/${total}`)),
    h("p", { class: "dr-best on" }, deck.later.length ? `סימנת ${deck.known.length} כ"ידעתי". עוד ${deck.later.length} מחכים לסיבוב נוסף.`
      : "כל הכרטיסים בערימה של \"ידעתי\". יפה מאוד!"),
    h("div", { class: "dr-piles-sum" },
      deck.known.length ? h("div", {}, h("small", { class: "known" }, icon("circle-check", 15), "ידעתי"), list(deck.known, "known")) : null,
      deck.later.length ? h("div", {}, h("small", { class: "later" }, icon("rotate-ccw", 15), "עוד לא"), list(deck.later, "later")) : null),
    h("div", { class: "dr-actions center" },
      deck.later.length ? h("button", { class: "dr-go", type: "button", onclick: () => cards(ses, L.againDeck(deck)) },
        icon("rotate-ccw", 17), `עוד סיבוב על מה שעוד לא (${deck.later.length})`) : null,
      h("button", { class: deck.later.length ? "dr-soft" : "dr-go", type: "button", onclick: () => cards(ses) }, icon("layers", 17), "סיבוב חדש על הכל"),
      h("button", { class: "dr-soft", type: "button", onclick: () => ses.actions.openDrill(ses.sid, "race") }, icon("clock", 17), "למרוץ נגד השעון"),
      h("button", { class: "dr-link", type: "button", onclick: () => ses.actions.openSubject(ses.sid) }, "חזרה למקצוע")),
    h("small", { class: "dr-note" }, "הערימות הן לפי מה שסימנת. " + FUN_NOTE)));
  // let the ring fill in, gently
  if (!reduced()) { r.set(0); requestAnimationFrame(() => requestAnimationFrame(() => r.set(pct))); }
}
