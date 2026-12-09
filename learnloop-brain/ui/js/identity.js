// Subject visual identity: a color, a geometric shape, a light tint and a dark ink per subject.
// Decision 25.11.2026 (palettes updated 27.11.2026): computed in the UI only, deterministically, from the subject's stable id.
// No database or server change. Pure functions – tested in ui/tests.
//
// How it works:
//  1. The first ten slots belong to the subjects named in the design brief (Python, C#, ...). A subject
//     whose name matches one of them takes that slot.
//  2. Any other subject prefers a slot from its id hash (FNV-1a), starting in the extended slots.
//  3. Collisions: subjects are processed in id order (subj_1, subj_2, ... – ids only grow), and a taken
//     slot moves the newcomer to the next free one. A new subject is always processed last, so it can
//     never change the identity of an existing subject.
//  4. More than 16 subjects: colors repeat, but the shape comes from a second hash, so the pair stays
//     distinguishable.

// Each subject palette has five tones: l1 (lightest background), l2 (soft), mid (the subject color,
// also the emblem fill), strong (progress, accents) and ink (text on light tones, 5:1 and more).
// Direction 27.11.2026 "A world of learning": the first five follow the approved brief.
const P = (key, shape, l1, l2, mid, strong, ink) => ({ key, shape, l1, l2, mid, strong, ink, base: mid });
export const PALETTE = [
  P("lavender", "hexagon", "#F5F1FE", "#E4DAFB", "#B9A3F0", "#7B5CD6", "#4E35A3"),   // Python
  P("sky", "diamond", "#EAF7FB", "#C6EBF4", "#5CC3DD", "#1A8FB5", "#0E5A78"),        // C#
  P("coral", "orbit", "#FFF1EC", "#FFD9CC", "#FF9E85", "#F0705A", "#B23A26"),        // AI / AI agents
  P("mint", "triangle", "#ECF9F2", "#C8EEDB", "#5ACB9C", "#1FA374", "#11694B"),      // Algorithms
  P("apricot", "cylinder", "#FFF5E8", "#FFE0B8", "#FFB561", "#F08A1C", "#A3520B"),   // Databases / SQL
  P("cornflower", "cube", "#F1F6FD", "#D3E1F8", "#87ABE8", "#2F66C6", "#183B77"),    // Data structures
  P("teal", "arch", "#F1FDFC", "#D3F8F5", "#87E8E0", "#2FC6BA", "#18776F"),          // Web development
  P("lemon", "split", "#FDFBF1", "#F8F1D3", "#E8D587", "#C6A82F", "#776418"),        // JavaScript
  P("orchid", "pentagon", "#FCF1FD", "#F5D3F8", "#E087E8", "#BA2FC6", "#6F1877"),    // React
  P("indigo", "layers", "#F1F3FD", "#D3D8F8", "#8794E8", "#2F43C6", "#182577"),      // Software architecture
  P("lime", "circle", "#F7FDF1", "#E6F8D3", "#B8E887", "#7AC62F", "#477718"),        // NumPy / data science
  // extended pool for subjects discovered later
  P("berry", "square", "#FDF1F7", "#F8D3E6", "#E887B8", "#C62F7A", "#771847"),
  P("green", "octagon", "#F1FDF4", "#D3F8DC", "#87E89F", "#2FC654", "#187730"),
  P("olive", "cross", "#FDFDF1", "#F7F8D3", "#E5E887", "#C1C62F", "#737718"),
  P("cyan", "drop", "#F1FCFD", "#D3F3F8", "#87DBE8", "#2FB2C6", "#186A77"),
];
const FIRST_EXTENDED = 11;

// Names (lower case, spaces and punctuation removed) of the subjects in the approved initial mapping.
const KNOWN = [
  ["python"],
  ["c#", "csharp", "c sharp", "סישארפ"],
  ["ai", "artificialintelligence", "בינהמלאכותית", "aiagents", "agents", "סוכניai", "סוכנים", "machinelearning", "למידתמכונה"],
  ["algorithms", "algorithm", "אלגוריתמים", "אלגוריתמיקה"],
  ["sql", "databases", "database", "מסדינתונים", "בסיסינתונים", "sqlומסדינתונים"],
  ["datastructures", "מבנינתונים"],
  ["web", "webdevelopment", "פיתוחweb", "פיתוחאתרים", "html", "css"],
  ["javascript", "js"],
  ["react"],
  ["softwarearchitecture", "ארכיטקטורתתוכנה", "architecture"],
  ["numpy", "datascience", "מדעיהנתונים", "numpyומדעיהנתונים"],
];

export function normalizeName(name) {
  const s = String(name || "").trim().toLowerCase();
  return s === "c#" || s === "c #" ? "c#" : s.replace(/[\s\-_.,:;'"()׳״]+/g, "");
}

export function knownSlot(name) {
  const n = normalizeName(name);
  const i = KNOWN.findIndex((names) => names.includes(n));
  return i === -1 ? null : i;
}

export function hash(text) {                       // FNV-1a, 32 bit
  let h = 0x811c9dc5;
  for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

function idOrder(a, b) {                           // subj_2 before subj_10
  const na = Number(String(a).match(/(\d+)$/)?.[1]), nb = Number(String(b).match(/(\d+)$/)?.[1]);
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

function make(slot, id, repeat) {
  const p = PALETTE[slot];
  const shape = repeat ? SHAPE_NAMES[hash(`shape:${id}`) % SHAPE_NAMES.length] : p.shape;
  return { slot, key: p.key, base: p.mid, l1: p.l1, l2: p.l2, mid: p.mid, strong: p.strong, ink: p.ink, shape };
}

// subjects: [{id, name}] -> Map(id -> identity). Same input set always gives the same result.
export function assignIdentities(subjects) {
  const out = new Map();
  const used = new Set();
  const list = [...subjects].sort((a, b) => idOrder(a.id, b.id));
  for (const s of list) {
    const known = knownSlot(s.name);
    if (known !== null && !used.has(known)) { used.add(known); out.set(s.id, make(known, s.id, false)); continue; }
    const n = PALETTE.length, ext = n - FIRST_EXTENDED;
    const order = [];
    const startExt = FIRST_EXTENDED + (hash(s.id) % ext);
    for (let i = 0; i < ext; i++) order.push(FIRST_EXTENDED + ((startExt - FIRST_EXTENDED + i) % ext));
    const start = hash(s.id) % FIRST_EXTENDED;
    for (let i = 0; i < FIRST_EXTENDED; i++) order.push((start + i) % FIRST_EXTENDED);
    const free = order.find((slot) => !used.has(slot));
    if (free !== undefined) { used.add(free); out.set(s.id, make(free, s.id, false)); }
    else out.set(s.id, make(hash(s.id) % n, s.id, true));
  }
  return out;
}

// One subject without the others (e.g. before the list has loaded): same rules, no collision check.
export function identityFor(id, name) {
  const known = knownSlot(name);
  if (known !== null) return make(known, id, false);
  return make(FIRST_EXTENDED + (hash(id) % (PALETTE.length - FIRST_EXTENDED)), id, false);
}

// Geometry of the signature shapes, 48x48 view box: [body, inner detail]
export const SHAPES = {
  hexagon: ["M24 4 L41.3 14 L41.3 34 L24 44 L6.7 34 L6.7 14 Z", "M24 13 L33.5 18.5 L33.5 29.5 L24 35 L14.5 29.5 L14.5 18.5 Z"],
  diamond: ["M24 4 L42 24 L24 44 L6 24 Z", "M6 24 H42 M24 4 L17 24 L24 44 M24 4 L31 24 L24 44"],
  star: ["M24 4 C25.6 16.2 31.8 22.4 44 24 C31.8 25.6 25.6 31.8 24 44 C22.4 31.8 16.2 25.6 4 24 C16.2 22.4 22.4 16.2 24 4 Z", "M24 19 L25.8 24 L24 29 L22.2 24 Z"],
  cube: ["M24 5 L41 14.5 L41 33.5 L24 43 L7 33.5 L7 14.5 Z", "M7 14.5 L24 24 L41 14.5 M24 24 V43"],
  circle: ["M24 5 A19 19 0 1 1 23.99 5 Z", "M24 13 A11 11 0 1 1 23.99 13"],
  cylinder: ["M8 12 C8 5 40 5 40 12 V36 C40 43 8 43 8 36 Z", "M8 12 C8 19 40 19 40 12 M8 24 C8 31 40 31 40 24"],
  triangle: ["M24 5 L44 41 H4 Z", "M24 18 L33 34 H15 Z"],
  split: ["M24 5 A19 19 0 1 1 23.99 5 Z", "M24 5 C34 14 14 34 24 43"],
  orbit: ["M24 18.5 A5.5 5.5 0 1 1 23.99 18.5 Z", "M4 24 C4 15 44 15 44 24 C44 33 4 33 4 24 Z M24 4 C33 4 33 44 24 44 C15 44 15 4 24 4 Z"],
  layers: ["M24 7 L42 15.5 L24 24 L6 15.5 Z", "M6 24 L24 32.5 L42 24 M6 32.5 L24 41 L42 32.5"],
  pentagon: ["M24 4 L43 18 L36 42 H12 L5 18 Z", "M24 14 L33.5 21 L30 33 H18 L14.5 21 Z"],
  octagon: ["M16 5 H32 L43 16 V32 L32 43 H16 L5 32 V16 Z", "M24 14 V34 M14 24 H34"],
  square: ["M9 9 H39 V39 H9 Z", "M17 17 H31 V31 H17 Z"],
  arch: ["M8 42 V22 A16 16 0 0 1 40 22 V42 Z", "M16 42 V24 A8 8 0 0 1 32 24 V42"],
  drop: ["M24 4 C32 16 40 24 40 31 A16 16 0 0 1 8 31 C8 24 16 16 24 4 Z", "M24 22 C28 27 31 30 31 33 A7 7 0 0 1 17 33 C17 30 20 27 24 22 Z"],
  cross: ["M18 5 H30 V18 H43 V30 H30 V43 H18 V30 H5 V18 H18 Z", "M24 14 V34 M14 24 H34"],
};
const SHAPE_NAMES = Object.keys(SHAPES).filter((k) => k !== "star");   // the star means "understood"

// Subject page look (decision 09.12.2026: "a page per subject, in its own colors and character").
// Keyed by the design color a subject already has on the rest of the site (components.js), so the
// page matches its card. Each look has two accents, a deep ink, two soft washes for the hero and a
// quiet background pattern. Only light, pastel tones – the same design language everywhere.
export const SUBJECT_LOOKS = {
  gold: { a1: "#FFD36E", a2: "#F5BD55", deep: "#A86F0C", w1: "rgba(255,211,110,.62)", w2: "rgba(255,173,141,.38)", pattern: "dots" },
  pink: { a1: "#F7A0B8", a2: "#E9789A", deep: "#B8466B", w1: "rgba(245,142,170,.5)", w2: "rgba(185,163,240,.4)", pattern: "diagonal" },
  sky: { a1: "#A9DDF3", a2: "#5EB4DC", deep: "#2F7396", w1: "rgba(145,210,239,.62)", w2: "rgba(120,207,198,.34)", pattern: "grid" },
  teal: { a1: "#8FDCD3", a2: "#4FB3A9", deep: "#2E837B", w1: "rgba(120,207,198,.55)", w2: "rgba(145,210,239,.4)", pattern: "rings" },
  peach: { a1: "#FFC2A6", a2: "#FF946F", deep: "#A9532F", w1: "rgba(255,173,141,.58)", w2: "rgba(255,225,138,.42)", pattern: "waves" },
  butter: { a1: "#FFE9A6", a2: "#F5C24A", deep: "#94660B", w1: "rgba(255,225,138,.66)", w2: "rgba(143,220,211,.36)", pattern: "cross" },
};

// CSS variables + pattern name for a subject page. color: the design color key; shape: identity shape.
export function subjectLook(color, shape) {
  const l = SUBJECT_LOOKS[color] || SUBJECT_LOOKS.gold;
  return { pattern: l.pattern, shape: SHAPES[shape] ? shape : "circle",
    vars: { "--hx-a1": l.a1, "--hx-a2": l.a2, "--hx-deep": l.deep, "--hx-w1": l.w1, "--hx-w2": l.w2 } };
}
