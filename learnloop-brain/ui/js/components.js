// Shared visual building blocks ("אור של זריחה"). Every view uses these, so the same thing always looks the same.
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
    : BY_SLOT[base.slot] || ROTATION[hash(String(id)) % ROTATION.length];
  return { ...base, color, mono: monogram(name, base.slot) };
}

// CSS variables that tint an element in the subject's colors
export function subjectVars(identity) {
  const c = SUBJECT_COLORS[identity.color] || SUBJECT_COLORS.gold;
  return { "--s-from": c.from, "--s-to": c.to, "--s-ink": c.ink, "--s-tint": c.tint, "--s-glow": c.glow };
}

// Rounded monogram tile in the subject gradient (replaces the old geometric emblems)
export function mono(identity, size = 52, cls = "") {
  return h("span", { class: `mono ${cls}`.trim(), style: { ...subjectVars(identity), "--size": `${size}px` }, "aria-hidden": "true" }, identity.mono);
}
export const emblemTile = mono;

// Knowledge-state glyph: shape + color, so the state never depends on color alone
export function stateGlyph(state, size = 14) {
  const c = { cx: 8, cy: 8 };
  const parts = {
    understood: [s("rect", { x: 1.5, y: 1.5, width: 13, height: 13, rx: 4, class: "g-fill" }), s("path", { d: "M5 8.2 7.2 10.4 11 6", class: "g-tick" })],
    learning: [s("circle", { ...c, r: 6, class: "g-line" }), s("path", { d: "M8 2 A6 6 0 0 0 8 14 Z", class: "g-fill" })],
    reinforce: [s("circle", { ...c, r: 6, class: "g-line" }), s("circle", { ...c, r: 2.4, class: "g-fill" })],
    new: [s("rect", { x: 2, y: 2, width: 12, height: 12, rx: 4, class: "g-line g-dash" })],
  }[state] || [s("circle", { ...c, r: 6, class: "g-line g-dash" })];
  return s("svg", { viewBox: "0 0 16 16", width: size, height: size, class: `glyph st-${state}`, "aria-hidden": "true" }, ...parts);
}

export function stateChip(state, assessment, extra) {
  return h("span", { class: `state-chip st-${state}` }, stateGlyph(state, 14), masteryLabel(state, assessment), extra ? ` · ${extra}` : "");
}

// Stacked state bar + legend. 'new' is always "no evidence yet", never "not started".
export const ORDER = ["understood", "learning", "reinforce", "new"];
export const LEGEND_LABELS = { understood: "הובן", learning: "בלמידה", reinforce: "לחיזוק", new: "חדש · אין עדיין ראיות" };
export function stateBar(counts, cls = "") {
  const total = ORDER.reduce((n, k) => n + (counts[k] || 0), 0);
  if (!total) return h("div", { class: `stackbar empty ${cls}`, role: "img", "aria-label": "עדיין אין נושאים" });
  return h("div", { class: `stackbar ${cls}`, role: "img", "aria-label": ribbonLabel(counts) },
    ORDER.filter((k) => counts[k]).map((k) => h("i", { class: `seg-${k}`, style: { flex: `${counts[k]} 1 0` } })));
}
export const stateRibbon = stateBar;
export function ribbonLabel(counts) {
  return ORDER.filter((k) => counts[k]).map((k) => `${counts[k]} ${k === "new" ? "עדיין בלי ראיות" : STATE_LABELS[k]}`).join(", ");
}
export function stateLegend(counts) {
  return h("div", { class: "legend" }, ORDER.map((k) => h("span", {}, h("i", { class: `dot-${k}` }), `${LEGEND_LABELS[k]} ${counts[k] || 0}`)));
}
export function countStates(topics) {
  const c = { understood: 0, learning: 0, reinforce: 0, new: 0 };
  for (const t of topics || []) c[t.state] = (c[t.state] || 0) + 1;
  return c;
}

// Progress bar 0..1; colored by the subject (default) or by a knowledge state
export function bar(value, cls = "") {
  const pct = Math.max(0, Math.min(100, Math.round((value || 0) * 100)));
  return h("span", { class: `bar ${cls}`.trim(), role: "img", "aria-label": `${pct}%` }, h("i", { "data-width": `${pct}%` }));
}

// Icon tile (44×44, color at 25–45%)
export function iconTile(name, color = "pink", size) {
  return h("span", { class: `ic ${color}`, style: size ? { width: `${size}px`, height: `${size}px` } : null }, icon(name));
}

export function brandMark(size = 40) {
  return h("span", { class: "mark", style: { width: `${size}px`, height: `${size}px` } }, icon("refresh-ccw", 22));
}

// Empty state: line icon on a tinted tile, one sentence, an optional secondary button. No illustrations.
export function emptyState(title, text, action, iconName = "sparkles", color = "peach") {
  return h("div", { class: "empty" }, iconTile(iconName, color),
    h("p", { class: "empty-title" }, title), text ? h("p", {}, text) : null, action || null);
}

export function skeleton(lines = 3) {
  return h("div", { class: "glass card skeleton", "aria-busy": "true", "aria-label": "טוען" },
    Array.from({ length: lines }, (_, i) => h("span", { class: "sk-line", style: { width: `${90 - i * 18}%` } })));
}

// Section header: title (+ quiet count) on the right, a text link on the left
export function sectionHead(title, action, level = "h3", small) {
  return h("div", { class: "sh" }, h(level, {}, title, small ? h("small", {}, small) : null), action || null);
}
export function textLink(label, onclick) {
  return h("button", { class: "tlink", type: "button", onclick }, label, icon("chevron-left", 16));
}
export function primaryButton(label, onclick, arrow = true) {
  return h("button", { class: "btn", type: "button", onclick }, label, arrow ? icon("arrow-left", 18) : null);
}
