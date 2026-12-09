// The parts of the approved mockups (design/mockups/html), built with safe DOM only. Every view uses these.
import { h, s } from "./dom.js";
import { hash, identityFor, normalizeName } from "./identity.js";
import { masteryLabel, STATE_LABELS } from "./format.js";
import { icon } from "./icons.js";

export { icon };

let identities = new Map();
export function setIdentities(map) { identities = map; }

// The six subject colors of the design system (pink/peach lead, butter/gold, sky/teal complement).
export const SUBJECT_COLORS = {
  gold: { from: "#FFD36E", to: "#F5BD55", ink: "#B07A14", tint: "rgba(255,225,138,.9)", glow: "rgba(245,189,85,.9)" },
  pink: { from: "#F7A0B8", to: "#F07FA0", ink: "#C2577A", tint: "rgba(245,142,170,.75)", glow: "rgba(240,127,160,.9)" },
  sky: { from: "#A9DDF3", to: "#7EC6E8", ink: "#3D86A8", tint: "rgba(145,210,239,.8)", glow: "rgba(126,198,232,.95)" },
  teal: { from: "#8FDCD3", to: "#5FBFB5", ink: "#3E9C93", tint: "rgba(120,207,198,.8)", glow: "rgba(95,191,181,.95)" },
  peach: { from: "#FFC2A6", to: "#FF9F7E", ink: "#B2603E", tint: "rgba(255,173,141,.8)", glow: "rgba(255,159,126,.9)" },
  butter: { from: "#FFE9A6", to: "#FFD36E", ink: "#A0700F", tint: "rgba(255,225,138,.75)", glow: "rgba(255,211,110,.9)" },
};
const ROTATION = ["gold", "pink", "sky", "teal", "peach", "butter"];
// Subjects named in the design (identity.js slots): Python, C#, AI, ... SQL
const BY_SLOT = { 0: "gold", 1: "pink", 2: "teal", 4: "sky" };
const MONO_BY_SLOT = { 0: "Py", 1: "C#", 2: "AI", 4: "SQL" };

// Monogram: 2–3 Latin letters (or the first Hebrew letters) of the subject name
export function monogram(name, slot) {
  const n = normalizeName(name);
  if (n.includes("backend")) return "BE";
  if (n.includes("sql")) return "SQL";
  if (n.startsWith("ai")) return "AI";
  if (MONO_BY_SLOT[slot]) return MONO_BY_SLOT[slot];
  const words = String(name || "").trim().split(/[\s\-_./]+/).filter(Boolean);
  if (!words.length) return "?";
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  const w = words[0];
  return /^[A-Za-z]/.test(w) ? w[0].toUpperCase() + (w[1] || "").toLowerCase() : w.slice(0, 2);
}

// Identity = the stable slot from identity.js + one of the six design colors + a monogram
export function identityOf(id, name) {
  const base = identities.get(id) || identityFor(id, name);
  const n = normalizeName(name);
  const color = n.includes("backend") ? "peach" : n.includes("sql") ? "sky" : n.startsWith("ai") ? "teal"
    : BY_SLOT[base.slot] || ROTATION[(Number.isInteger(base.slot) ? base.slot : hash(String(id))) % ROTATION.length];
  return { ...base, color, mono: monogram(name, base.slot) };
}

// CSS variables that tint an element in the subject's colors
export function subjectVars(identity) {
  const c = SUBJECT_COLORS[identity.color] || SUBJECT_COLORS.gold;
  return { "--s-from": c.from, "--s-to": c.to, "--s-ink": c.ink, "--s-tint": c.tint, "--s-glow": c.glow };
}

export const colorOf = (identity) => SUBJECT_COLORS[identity.color] || SUBJECT_COLORS.gold;
export const grad = (c, deg = 135) => `linear-gradient(${deg}deg,${c.from},${c.to})`;

// Monogram tile, as in the mockups: <div class="mono" style="background:…;--sh:…">Py</div>
export function mono(identity, size = 52, cls = "mono") {
  const c = colorOf(identity);
  const style = { background: grad(c), "--sh": c.glow };
  if (size !== 52) Object.assign(style, { width: `${size}px`, height: `${size}px`, "border-radius": `${Math.round(size / 3)}px`,
    "font-size": `${Math.max(10, Math.round(size / 3.1))}px` });
  if (identity.mono.length > 2 && size >= 52) style["font-size"] = "15px";
  return h("div", { class: cls, style, "aria-hidden": "true" }, identity.mono);
}
export const emblemTile = mono;

// Knowledge states, in the mockups' colors. 'new' is always "no evidence yet", never "not started".
export const ORDER = ["understood", "learning", "reinforce", "new"];
export const LEGEND_LABELS = { understood: "הובן", learning: "בלמידה", reinforce: "לחיזוק", new: "חדש · אין עדיין ראיות" };
export const STATE_GRAD = { understood: "linear-gradient(90deg,#78CFC6,#91D2EF)", learning: "linear-gradient(90deg,#FFE18A,#F5BD55)",
  reinforce: "linear-gradient(90deg,#FFAD8D,#F58EAA)", new: "rgba(81,65,109,.1)" };
export const STATE_DOT = { understood: "#78CFC6", learning: "#F5BD55", reinforce: "#F58EAA", new: "rgba(81,65,109,.18)" };
export const STATE_BAR = { understood: "linear-gradient(90deg,#8FDCD3,#5FBFB5)", learning: "linear-gradient(90deg,#FFD36E,#F5BD55)",
  reinforce: "linear-gradient(90deg,#FFAD8D,#F58EAA)", new: "rgba(81,65,109,.1)" };
export const STATE_PILL = { understood: ["rgba(120,207,198,.28)", "#3E9C93"], learning: ["rgba(255,225,138,.55)", "#9A6A10"],
  reinforce: ["rgba(245,142,170,.2)", "#C2577A"], new: ["rgba(145,210,239,.3)", "#3D86A8"] };

export function countStates(topics) {
  const c = { understood: 0, learning: 0, reinforce: 0, new: 0 };
  for (const t of topics || []) c[t.state] = (c[t.state] || 0) + 1;
  return c;
}
export function ribbonLabel(counts) {
  return ORDER.filter((k) => counts[k]).map((k) => `${counts[k]} ${k === "new" ? "עדיין בלי ראיות" : STATE_LABELS[k]}`).join(", ");
}
// <div class="stack"><i style="flex:7;background:…"></i>…</div>
export function stateBar(counts) {
  const total = ORDER.reduce((n, k) => n + (counts[k] || 0), 0);
  return h("div", { class: "stack", role: "img", "aria-label": total ? ribbonLabel(counts) : "עדיין אין נושאים" },
    total ? ORDER.filter((k) => counts[k]).map((k) => h("i", { style: { flex: String(counts[k]), background: STATE_GRAD[k] } }))
      : h("i", { style: { flex: "1", background: STATE_GRAD.new } }));
}
export const stateRibbon = stateBar;
export function stateLegend(counts) {
  return h("div", { class: "legend" }, ORDER.map((k) => h("span", {}, h("i", { style: { background: STATE_DOT[k] } }), `${LEGEND_LABELS[k]} ${counts[k] || 0}`)));
}
export function statePill(state) {
  const [bg, color] = STATE_PILL[state] || STATE_PILL.new;
  return h("span", { class: "pill", style: { background: bg, color } }, state === "new" ? "חדש" : STATE_LABELS[state]);
}
// Knowledge-state chip with an icon (result screen): <span class="st" style="…"><svg/>בלמידה · 63%</span>
const ST_ICON = { understood: "circle-check", learning: "loader", reinforce: "target", new: "sparkles" };
export function stateChip(state, text) {
  const [bg, color] = STATE_PILL[state] || STATE_PILL.new;
  return h("span", { class: "st", style: { background: bg, color } }, icon(ST_ICON[state] || "sparkles"), text);
}
export function stateGlyph(state, size = 14) {
  return h("i", { style: { width: `${size - 4}px`, height: `${size - 4}px`, "border-radius": "3px", display: "inline-block", background: STATE_DOT[state] } });
}

// <div class="bar"><i style="width:72%;background:…"></i></div>
export function bar(value, background = "linear-gradient(90deg,#F58EAA,#FFAD8D)") {
  const pct = Math.max(0, Math.min(100, Math.round((value || 0) * 100)));
  return h("div", { class: "bar", role: "img", "aria-label": `${pct}%` }, h("i", { style: { width: `${pct}%`, background } }));
}

// Icon tile of the mockups (qi .ic, str .m, li .m): tinted background + colored line icon
export const TILE = { pink: ["rgba(245,142,170,.2)", "#C2577A"], peach: ["rgba(255,173,141,.3)", "#C2577A"], butter: ["rgba(255,225,138,.45)", "#B07A14"],
  gold: ["rgba(255,225,138,.45)", "#B07A14"], sky: ["rgba(145,210,239,.3)", "#3D86A8"], teal: ["rgba(120,207,198,.28)", "#3E9C93"] };
export function iconTile(name, color = "pink", cls = "ic") {
  const [bg, fg] = TILE[color] || TILE.pink;
  return h("div", { class: cls, style: { background: bg, color: fg } }, icon(name));
}

export function brandMark() {
  return h("div", { class: "mark" }, icon("refresh-ccw"));
}

export function emptyState(title, text, action, iconName = "sparkles", color = "peach") {
  return h("div", { class: "empty" }, iconTile(iconName, color), h("b", {}, title), text ? h("p", {}, text) : null, action || null);
}
export function skeleton() {
  return h("div", { class: "glass sk", "aria-busy": "true", "aria-label": "טוען" });
}

// <div class="sh"><h3>כותרת<small>…</small></h3><a>קישור <svg/></a></div>
export function sectionHead(title, action, level = "h3", small) {
  return h("div", { class: "sh" }, h(level, {}, title, small ? h("small", {}, small) : null), action || null);
}
export function textLink(label, onclick) {
  return h("a", { role: "button", tabindex: "0", onclick, onkeydown: (e) => { if (e.key === "Enter") onclick(e); } }, label, " ", icon("chevron-left"));
}
// <div class="btn">להתחיל <svg/></div>
export function primaryButton(label, onclick, arrow = true) {
  return h("button", { class: "btn", type: "button", onclick }, label, arrow ? [" ", icon("arrow-left")] : null);
}
export function ghostButton(label, onclick) {
  return h("button", { class: "ghost", type: "button", onclick }, label);
}
export function pageHead(title, text) {
  return h("header", { class: "page-head" }, h("h1", {}, title), text ? h("p", {}, text) : null);
}

// A quiet heading that opens on a tap (2026-12-09, "קו נקי"): everything that is not the page's
// main thing waits behind one of these. Remembers what is open while the app is open.
const quietOpen = new Set();
export function quietFold(key, iconName, title, note, build, startOpen = false) {
  if (startOpen && !quietOpen.has(`seen:${key}`)) { quietOpen.add(`seen:${key}`); quietOpen.add(key); }
  const body = h("div", { class: "sp-fold-body" });
  const isOpen = quietOpen.has(key);
  if (isOpen) body.append(build());
  const head = h("button", { class: "sp-fold-head", type: "button", "aria-expanded": String(isOpen) },
    iconName ? h("span", { class: "sp-fold-ic" }, icon(iconName, 18)) : null,
    h("b", {}, title), note ? h("small", {}, note) : null, icon("chevron-down", 18));
  const el = h("div", { class: `sp-fold quiet${isOpen ? " open" : ""}` }, head, body);
  head.onclick = () => {
    const open = !el.classList.contains("open");
    if (open) { quietOpen.add(key); if (!body.childNodes.length) body.append(build()); } else quietOpen.delete(key);
    el.classList.toggle("open", open);
    head.setAttribute("aria-expanded", String(open));
  };
  return el;
}
export const quietFolds = (...folds) => h("div", { class: "sp-folds calm-folds" }, folds.filter(Boolean));
