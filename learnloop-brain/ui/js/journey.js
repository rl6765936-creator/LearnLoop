// Journey map ("מפת המסע", 2026-12-09): on a subject page, the subject as one winding path with a
// station per topic, in course order (chapters by her files, then the topic names). Each station
// shows its state from her own answers (done / on the way / not started yet); "את כאן" marks the
// next step. Display only – a click opens the topic's small menu (quiz, game, chat), like the topic list.
// The path folds into rows that fit the width (RTL: the first row starts on the right).
import { h, s } from "./dom.js";
import { icon } from "./icons.js";

const W = 1000;                       // SVG user units across; height follows the rows
const ROW_H = 120, PAD_X = 70, PAD_TOP = 64, PAD_BOTTOM = 70;
const MIN_STEP_PX = 128;              // the narrowest a station may get on screen
const ROWS_SHOWN = 4;                 // more rows scroll inside the card
const GENERAL = "כללי";

const LABEL = { done: "הובן", reinforce: "לחיזוק", learning: "בדרך", new: "עוד לא התחלנו" };
const closed = new Set();             // subject ids whose map she folded (while the app is open)
const drawn = new Set();              // subjects whose path was already drawn in (animate once)
const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function stationState(t) {
  if (t.state === "understood") return "done";
  if (t.state === "reinforce" || (t.state === "learning" && t.score !== null && t.score !== undefined && t.score < 0.5)) return "reinforce";
  if (t.state === "learning") return "learning";
  return "new";
}

// Course order: chapters in the order of her files, "כללי" last; topics by name inside a chapter
export function courseOrder(topics, materials) {
  const pos = new Map();
  for (const f of materials || []) if (f.chapter && !pos.has(f.chapter)) pos.set(f.chapter, pos.size);
  const at = (n) => (n === GENERAL || !n ? 1e9 : pos.has(n) ? pos.get(n) : 1e8);
  const cmp = (a, b) => String(a).localeCompare(String(b), "he", { numeric: true, sensitivity: "base" });
  return [...topics].sort((a, b) => at(a.chapter) - at(b.chapter) || cmp(a.chapter || "", b.chapter || "") || cmp(a.name, b.name));
}

// Where she is: the recommended topic if it is on this path, else the first station not yet done
export function hereIndex(order, nextTopicId) {
  const i = nextTopicId ? order.findIndex((t) => t.id === nextTopicId) : -1;
  if (i >= 0) return i;
  return order.findIndex((t) => stationState(t) !== "done");      // -1 = the whole path is done
}

// Points on a serpentine: row r runs right-to-left when even, left-to-right when odd
export function layout(n, perRow) {
  const cols = Math.max(1, Math.min(perRow, n));
  const step = cols > 1 ? (W - 2 * PAD_X) / (cols - 1) : 0;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols), c = i % cols;
    const col = r % 2 === 0 ? c : cols - 1 - c;
    pts.push({ x: cols > 1 ? W - PAD_X - col * step : W / 2, y: PAD_TOP + r * ROW_H, r });
  }
  const rows = Math.ceil(n / cols) || 1;
  return { pts, cols, rows, height: PAD_TOP + (rows - 1) * ROW_H + PAD_BOTTOM };
}

// One segment between two neighbours: a soft wave inside a row, a round U-turn between rows
function segment(a, b, k) {
  if (a.r === b.r) {
    const dx = (b.x - a.x) / 3, lift = k % 2 ? 16 : -16;
    return `C ${(a.x + dx).toFixed(1)} ${(a.y + lift).toFixed(1)} ${(b.x - dx).toFixed(1)} ${(b.y + lift).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  }
  const out = a.x > W / 2 ? 1 : -1, bulge = PAD_X * 0.85 * out;
  return `C ${(a.x + bulge).toFixed(1)} ${a.y.toFixed(1)} ${(b.x + bulge).toFixed(1)} ${b.y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
}
export function pathD(pts, upTo = pts.length - 1) {
  if (!pts.length) return "";
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i <= Math.min(upTo, pts.length - 1); i++) d += " " + segment(pts[i - 1], pts[i], i);
  return d;
}

function popover(t, st, d, actions, close) {
  const pct = t.score !== null && t.score !== undefined ? `${Math.round(t.score * 100)}%` : null;
  const btn = (ic, label, fn) => h("button", { class: "jr-pbtn", type: "button", onclick: (e) => { e.stopPropagation(); close(); fn(); } }, icon(ic, 15), label);
  return h("div", { class: "jr-pop glass", role: "dialog", "aria-label": t.name, onclick: (e) => e.stopPropagation() },
    h("div", { class: "jr-ptop" },
      h("span", { class: `jr-tag ${st}` }, LABEL[st]), pct ? h("small", {}, `שליטה משוערת ${pct}`) : null,
      h("button", { class: "jr-px", type: "button", "aria-label": "לסגור", onclick: (e) => { e.stopPropagation(); close(); } }, icon("x", 14))),
    h("b", {}, h("bdi", {}, t.name)),
    t.chapter ? h("small", { class: "jr-pch" }, h("bdi", {}, t.chapter)) : null,
    h("div", { class: "jr-pbtns" },
      !d.year_a && st !== "done" && typeof actions.startActivity === "function"
        ? btn("list-checks", "בוחן קצר", () => actions.startActivity(t.id, "quiz", st === "reinforce" ? "reinforce" : "learn")) : null,
      typeof actions.startGame === "function" ? btn("puzzle", "משחק", () => actions.startGame(t.id, "memory")) : null,
      typeof actions.openChat === "function" ? btn("message-circle", "צ'אט", () => actions.openChat({ kind: "topic", id: t.id })) : null));
}

function build(stage, d, order, here, actions, width) {
  const perRow = Math.max(2, Math.min(7, Math.floor((width - 40) / MIN_STEP_PX)));
  const { pts, rows, height } = layout(order.length + 1, perRow);       // +1: the finish flag
  const scale = width / W;
  const all = pathD(pts);
  const reach = here < 0 ? pts.length - 1 : here;      // where the scroll starts
  const animate = !drawn.has(d.subject_id) && !reduced();
  drawn.add(d.subject_id);
  const gid = `jrg-${d.subject_id}`;
  const svg = s("svg", { class: "jr-svg", viewBox: `0 0 ${W} ${height}`, preserveAspectRatio: "none", "aria-hidden": "true",
    style: { height: `${(height * scale).toFixed(0)}px` } },
    s("defs", {}, s("linearGradient", { id: gid, x1: "1", y1: "0", x2: "0", y2: "1" },
      s("stop", { offset: "0", style: { "stop-color": "var(--hx-a1)" } }), s("stop", { offset: "1", style: { "stop-color": "var(--hx-a2)" } }))),
    s("path", { d: all, class: "jr-road", "vector-effect": "non-scaling-stroke" }),
    s("path", { d: all, class: "jr-dash", "vector-effect": "non-scaling-stroke" }),
    // the stretches she already walked: every segment that leaves a station she understood
    ...pts.slice(1).map((p, k) => (k < order.length && stationState(order[k]) === "done"
      ? s("path", { d: `M ${pts[k].x.toFixed(1)} ${pts[k].y.toFixed(1)} ${segment(pts[k], p, k + 1)}`,
        class: `jr-done${animate ? " draw" : ""}`, stroke: `url(#${gid})`, "vector-effect": "non-scaling-stroke", pathLength: "1",
        style: { "animation-delay": `${150 + k * 90}ms` } }) : null)));
  let openPop = null;
  const closePop = () => { if (openPop) { openPop.remove(); openPop = null; } stage.querySelector(".jr-st.sel")?.classList.remove("sel"); };
  let lastChapter = null;
  const nodes = order.map((t, i) => {
    const p = pts[i], st = stationState(t), isHere = i === here;
    const chapterStart = (t.chapter || GENERAL) !== lastChapter && order.some((x) => (x.chapter || GENERAL) !== (order[0].chapter || GENERAL));
    lastChapter = t.chapter || GENERAL;
    const score = t.score !== null && t.score !== undefined ? Math.max(0, Math.min(1, t.score)) : 0;
    const el = h("button", { class: `jr-st ${st}${isHere ? " here" : ""}`, type: "button",
      style: { left: `${(p.x / W) * 100}%`, top: `${(p.y * scale).toFixed(1)}px`, "--i": String(i), "--sc": String(score) },
      "aria-label": `${t.name}: ${LABEL[st]}${isHere ? ", את כאן" : ""}` },
      isHere ? h("span", { class: "jr-here" }, "את כאן") : null,
      chapterStart && !isHere && t.chapter && t.chapter !== t.name ? h("span", { class: "jr-chap" }, h("bdi", {}, t.chapter)) : null,
      h("span", { class: "jr-dot" }, st === "done" ? icon("check", 16) : st === "new" ? null : h("i", {})),
      h("bdi", { class: "jr-nm" }, t.name));
    el.onclick = (e) => {
      e.stopPropagation();
      const was = el.classList.contains("sel");
      closePop();
      if (was) return;
      el.classList.add("sel");
      openPop = popover(t, st, d, actions, closePop);
      const leftSide = p.x < W / 2;
      openPop.style.top = `${(p.y * scale + 34).toFixed(0)}px`;
      openPop.style[leftSide ? "left" : "right"] = `${Math.max(8, (leftSide ? p.x : W - p.x) * scale - 120).toFixed(0)}px`;
      stage.append(openPop);
    };
    return el;
  });
  const end = pts[pts.length - 1];
  const finish = h("span", { class: `jr-end${here < 0 ? " reached" : ""}`, style: { left: `${(end.x / W) * 100}%`, top: `${(end.y * scale).toFixed(1)}px` },
    title: here < 0 ? "כל התחנות הובנו" : "סוף המסלול" }, icon("trophy", 18));
  stage.replaceChildren(svg, ...nodes, finish);
  stage.onclick = closePop;
  stage.onkeydown = (e) => { if (e.key === "Escape") closePop(); };
  stage.style.setProperty("--rows-shown", String(Math.min(rows, ROWS_SHOWN)));
  const scroller = stage.parentElement;
  if (scroller && rows > ROWS_SHOWN) {
    scroller.classList.add("scroll");
    scroller.style.maxHeight = `${Math.round((PAD_TOP + (ROWS_SHOWN - 0.35) * ROW_H) * scale + 30)}px`;
    const hp = pts[reach];
    requestAnimationFrame(() => { scroller.scrollTop = Math.max(0, hp.y * scale - ROW_H * scale); });
  }
}

export function journeyMap(state, d, actions) {
  if (!d || !d.topics || d.topics.length < 2) return null;
  const order = courseOrder(d.topics, d.materials);
  const next = state.subjectNext;
  const here = hereIndex(order, next && next.topic_id);
  const done = order.filter((t) => stationState(t) === "done").length;
  const isClosed = closed.has(d.subject_id);
  const stage = h("div", { class: "jr-stage" });
  const scroller = h("div", { class: "jr-scroll" }, stage);
  const section = h("section", { class: `jr glass${isClosed ? " closed" : ""}`, "aria-label": "מפת המסע" },
    h("div", { class: "jr-head" },
      h("span", { class: "jr-ic" }, icon("map", 18)),
      h("div", { class: "jr-tt" }, h("h3", {}, "מפת המסע"),
        h("small", {}, here < 0 ? `כל ${order.length} התחנות הובנו. איזה מסע!`
          : `${done} מתוך ${order.length} תחנות הובנו · התחנה הבאה: `, here < 0 ? null : h("bdi", {}, order[here].name))),
      h("div", { class: "jr-legend", "aria-hidden": "true" },
        h("span", {}, h("i", { class: "done" }), "הובן"), h("span", {}, h("i", { class: "learning" }), "בדרך"),
        h("span", {}, h("i", { class: "reinforce" }), "לחיזוק"), h("span", {}, h("i", { class: "new" }), "עוד לא")),
      h("button", { class: "jr-toggle", type: "button", "aria-expanded": String(!isClosed),
        onclick: (e) => {
          const nowClosed = !section.classList.contains("closed");
          section.classList.toggle("closed", nowClosed);
          if (nowClosed) closed.add(d.subject_id); else { closed.delete(d.subject_id); draw(); }
          e.currentTarget.setAttribute("aria-expanded", String(!nowClosed));
          e.currentTarget.lastChild.textContent = nowClosed ? "להציג" : "להסתיר";
        } }, icon("chevron-down", 16), h("span", {}, isClosed ? "להציג" : "להסתיר"))),
    scroller);
  let lastW = 0;
  const draw = () => {
    const w = Math.round(stage.clientWidth);
    if (!w || w === lastW) return;
    lastW = w;
    build(stage, d, order, here, actions, w);
  };
  if (typeof ResizeObserver === "function") new ResizeObserver(draw).observe(stage);
  else requestAnimationFrame(draw);
  return section;
}
