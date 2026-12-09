// Card games from a topic (2026-12): memory and a Dobble-style "spot the match".
// Both play on the activity's match pairs. The page never knows the right pairs: each try is
// checked by the brain, and her FIRST choice for every term is sent at the end as a normal match
// answer, so the score is honest (finding the pair later by trying is fine – it just isn't counted).
import { h } from "./dom.js";
import { icon } from "./components.js";

const shuffle = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const boards = new Map();      // activity:item -> game state (kept across re-renders)

function finish(state, item, actions) {
  state.done = true;
  actions.answer(item.id, item.left.map((l) => [l, state.first.get(l) || ""]));
}

export function memoryGame(a, item, actions) {
  const key = `${a.id}:${item.id}`;
  let st = boards.get(key);
  if (!st) {
    st = { cards: shuffle([...item.left.map((t) => ({ side: "l", t })), ...item.right.map((t) => ({ side: "r", t }))]),
      open: [], found: new Set(), first: new Map(), tries: 0, done: false, busy: false };
    boards.set(key, st);
  }
  const status = h("p", { class: "game-status" });
  const grid = h("div", { class: "mem-grid", role: "grid", "aria-label": "משחק זיכרון" });
  const paint = () => {
    grid.replaceChildren(...st.cards.map((c, i) => {
      const shown = st.open.includes(i) || st.found.has(i);
      return h("button", { class: `mem-card ${c.side}${shown ? " up" : ""}${st.found.has(i) ? " found" : ""}`, type: "button",
        "aria-label": shown ? c.t : "קלף סגור", disabled: st.found.has(i) || st.done, onclick: () => flip(i) },
        h("span", { class: "back" }, icon("sparkles", 22)), h("bdi", { class: "face" }, c.t));
    }));
    status.textContent = st.done ? "כל הזוגות נמצאו!" : `נמצאו ${st.found.size / 2} מתוך ${item.left.length} זוגות · ${st.tries} ניסיונות`;
  };
  async function flip(i) {
    if (st.busy || st.open.includes(i) || st.done) return;
    st.open.push(i); paint();
    if (st.open.length < 2) return;
    const [x, y] = st.open.map((k) => st.cards[k]);
    st.tries += 1;
    if (x.side === y.side) { st.busy = true; setTimeout(() => { st.open = []; st.busy = false; paint(); }, 800); return; }
    const [l, r] = x.side === "l" ? [x.t, y.t] : [y.t, x.t];
    if (!st.first.has(l)) st.first.set(l, r);                 // her first guess for this term is what counts
    st.busy = true;
    const ok = await actions.checkPair(item.id, l, r).catch(() => false);
    setTimeout(() => {
      if (ok) st.open.forEach((k) => st.found.add(k));
      st.open = []; st.busy = false;
      if (st.found.size === st.cards.length) finish(st, item, actions);
      paint();
    }, ok ? 350 : 900);
  }
  paint();
  return { el: h("div", { class: "game" }, h("p", { class: "game-how" }, "הפכי שני קלפים: מושג והסבר שלו. זוג נכון נשאר פתוח."), grid, status),
    read: () => null };
}

export function dobbleGame(a, item, actions) {
  const key = `${a.id}:${item.id}`;
  let st = boards.get(key);
  if (!st) {
    st = { order: shuffle(item.left), round: 0, first: new Map(), wrong: new Set(), done: false, busy: false, options: null };
    boards.set(key, st);
  }
  const box = h("div", { class: "dob" });
  const paint = () => {
    if (st.done || st.round >= st.order.length) {
      box.replaceChildren(h("div", { class: "dob-done" }, icon("trophy", 30), h("b", {}, "סיימת את כל הסיבובים!")));
      return;
    }
    const term = st.order[st.round];
    st.options ||= shuffle(item.right);        // every meaning, newly mixed each round (the page doesn't know the answer)
    box.replaceChildren(
      h("div", { class: "dob-round" }, `סיבוב ${st.round + 1} מתוך ${st.order.length}`),
      h("div", { class: "dob-cards" },
        h("div", { class: "dob-disc term" }, h("bdi", {}, term)),
        h("div", { class: "dob-disc opts" }, st.options.map((opt, i) => h("button", {
          class: `dob-sym s${i}${st.wrong.has(opt) ? " no" : ""}`, type: "button", disabled: st.busy || st.wrong.has(opt),
          onclick: () => pick(term, opt) }, h("bdi", {}, opt))))),
      h("p", { class: "game-how" }, "מצאי בעיגול השני את ההסבר שמתאים למושג. הלחיצה הראשונה היא זו שנספרת."));
  };
  async function pick(term, opt) {
    if (st.busy) return;
    if (!st.first.has(term)) st.first.set(term, opt);
    st.busy = true; paint();
    const ok = await actions.checkPair(item.id, term, opt).catch(() => false);
    st.busy = false;
    if (ok) {
      st.round += 1; st.options = null; st.wrong = new Set();
      if (st.round >= st.order.length) finish(st, item, actions);
    } else st.wrong.add(opt);
    paint();
  }
  paint();
  return { el: h("div", { class: "game" }, box), read: () => null };
}
