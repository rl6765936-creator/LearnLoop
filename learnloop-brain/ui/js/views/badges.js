// Badges collection ("תגים והישגים", 2026-12-09). Every badge comes from GET /api/badges, which
// computes it only from her own answers, quizzes, mastery history and study days. Display only.
// Earned: a colorful medallion with a gentle shine. Not yet: soft grey with a progress ring.
// A badge earned since the last visit gets a small celebration once (then POST /api/badges/seen).
import { h, s } from "../dom.js";
import { icon } from "../icons.js";

const PAL = {
  gold: ["#FFE18A", "#F5BD55", "#B07A14"], pink: ["#FFC2A8", "#F58EAA", "#C2577A"], sky: ["#C4E8F7", "#7EC6E8", "#3D86A8"],
  teal: ["#A9E5DE", "#5FBFB5", "#3E9C93"], peach: ["#FFD3BF", "#FF9F7E", "#B2603E"], butter: ["#FFF0BE", "#FFD36E", "#A0700F"],
};
const GROUPS = [["quizzes", "בחנים"], ["answers", "תשובות"], ["mastery", "שליטה"], ["days", "ימי למידה"], ["projects", "פרויקטים"]];
const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function dayLabel(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return y && m && d ? `${d}.${m}.${y}` : "";
}

function vars(b) {
  const [from, to, ink] = PAL[b.color] || PAL.gold;
  return { "--b-from": from, "--b-to": to, "--b-ink": ink };
}

// The medallion: a soft rosette shape with the icon; a progress ring around locked ones
function medal(b, size = 76) {
  const r = 34, c = 2 * Math.PI * r;
  const p = b.progress || { value: 0, target: 1 };
  const share = b.earned ? 1 : Math.max(0, Math.min(1, p.target ? p.value / p.target : 0));
  return h("div", { class: "bd-medal", style: { width: `${size}px`, height: `${size}px` } },
    s("svg", { class: "bd-ring", viewBox: "0 0 76 76", "aria-hidden": "true" },
      s("circle", { cx: "38", cy: "38", r: String(r), class: "bd-ring-bg" }),
      b.earned ? null : s("circle", { cx: "38", cy: "38", r: String(r), class: "bd-ring-fg",
        "stroke-dasharray": `${(c * share).toFixed(1)} ${c.toFixed(1)}`, transform: "rotate(-90 38 38)" })),
    h("div", { class: "bd-core" }, icon(b.icon, 26), b.earned ? h("i", { class: "bd-shine", "aria-hidden": "true" }) : null));
}

function card(b, i) {
  const p = b.progress || { value: 0, target: 1 };
  const status = b.earned ? (b.earned_at ? `הושג ב־${dayLabel(b.earned_at)}` : "הושג")
    : p.target > 1 ? `${p.value}/${p.target}` : "עוד לא";
  return h("li", { class: `bd${b.earned ? " on" : " off"}${b.new ? " new" : ""}`, style: { ...vars(b), "--i": String(i) },
    "aria-label": `${b.title}. ${b.text} ${status}` },
    b.new ? h("span", { class: "bd-new" }, "חדש") : null,
    medal(b),
    h("b", { class: "bd-title" }, h("bdi", {}, b.title)),
    h("span", { class: "bd-text" }, b.text),
    b.earned && b.detail && b.id !== "first_mastery" ? h("bdi", { class: "bd-detail" }, b.detail) : null,
    h("span", { class: "bd-status" }, b.earned ? icon("check", 13) : null, status));
}

// The whole collection, for the "הישגים וחוזקות" page
export function badgeCollection(data) {
  if (!data || !Array.isArray(data.badges)) return null;
  const list = data.badges;
  const earned = list.filter((b) => b.earned);
  const next = list.filter((b) => !b.earned && b.progress && b.progress.value > 0)
    .sort((a, b) => b.progress.value / b.progress.target - a.progress.value / a.progress.target)[0];
  const share = list.length ? earned.length / list.length : 0;
  const order = [...list].sort((a, b) => Number(b.earned) - Number(a.earned)
    || GROUPS.findIndex(([g]) => g === a.group) - GROUPS.findIndex(([g]) => g === b.group));
  return h("section", { class: "bd-wrap glass", "aria-label": "תגים והישגים" },
    h("div", { class: "bd-head" },
      h("div", { class: "bd-count" },
        h("span", { class: "num" }, String(earned.length)), h("small", {}, `מתוך ${list.length} תגים`)),
      h("div", { class: "bd-sum" },
        h("h3", {}, "האוסף שלך"),
        h("p", {}, !earned.length ? "התג הראשון מחכה לבוחן הראשון שלך."
          : next ? ["הכי קרוב עכשיו: ", h("b", {}, h("bdi", {}, next.title)), ` (${next.progress.value}/${next.progress.target})`]
            : "כל תג כאן הגיע מהתשובות שלך."),
        h("div", { class: "bd-track", role: "img", "aria-label": `${earned.length} מתוך ${list.length}` },
          h("i", { style: { width: `${Math.round(share * 100)}%` } })))),
    h("ul", { class: "bd-grid" }, order.map(card)));
}

// A small celebration for badges earned since the last visit. Marks them as seen (additive).
let celebrating = false;
export async function celebrateNewBadges(api, data) {
  if (celebrating) return;
  try {
    data = data || await api.badges();
  } catch { return; }
  const fresh = (data.badges || []).filter((b) => b.new);
  if (!fresh.length) return;
  celebrating = true;
  api.badgesSeen(fresh.map((b) => b.id)).catch(() => {});
  const b = fresh[0];
  const more = fresh.length - 1;
  const el = h("div", { class: "bd-pop glass", role: "status", "aria-live": "polite", style: vars(b) },
    reduced() ? null : h("div", { class: "bd-confetti", "aria-hidden": "true" },
      Array.from({ length: 14 }, (_, i) => h("i", { style: { "--k": String(i) } }))),
    medal({ ...b, earned: true }, 58),
    h("div", { class: "tx" }, h("small", {}, more ? `${fresh.length} תגים חדשים` : "תג חדש"),
      h("b", {}, h("bdi", {}, b.title)), h("span", {}, more ? `ועוד ${more}. כל הכבוד לך!` : b.text)),
    h("button", { class: "bd-x", type: "button", "aria-label": "לסגור", onclick: () => close() }, icon("x", 16)));
  const close = () => { el.classList.add("leaving"); setTimeout(() => { el.remove(); celebrating = false; }, 260); };
  document.body.append(el);
  setTimeout(close, 6000);
}
