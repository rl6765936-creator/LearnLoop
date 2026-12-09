// Controller: user actions -> api -> store. Views only read state and call actions.
import { api } from "./api.js";
import { bidiText, h } from "./dom.js";
import { brandMark, icon, identityOf, mono, setIdentities, subjectVars } from "./components.js";
import { TYPE_LABELS } from "./format.js";
import { animateProgress, glow, setSparkleAccent, startSparkles } from "./effects.js";
import { assignIdentities } from "./identity.js";
import { createStore, initialState } from "./store.js";
import { activityView } from "./views/activity.js";
import { activitiesView } from "./views/activities.js";
import { approvalsView } from "./views/approvals.js";
import { changesView } from "./views/changes.js";
import { enrichmentView } from "./views/enrichment.js";
import { helpView } from "./views/help.js";
import { addView } from "./views/add.js";
import { homeView } from "./views/home.js";
import { settingsView } from "./views/settings.js";
import { subjectView } from "./views/subject.js";
import { systemView } from "./views/system.js";

const store = createStore(initialState);
const $ = (id) => document.getElementById(id);

let toastTimer = 0;
function toast(text, kind = "info") {
  const el = $("toast");
  el.textContent = bidiText(text);
  el.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), kind === "error" ? 5000 : 3200);
}

async function guarded(fn) {
  try { await fn(); } catch (e) { toast(`הפעולה לא הושלמה: ${e.message}`, "error"); }
}

async function refresh() {
  const [{ subjects }, { approvals }, { next }, { log }, { classifications }, schedule, { strengths }] = await Promise.all(
    [api.subjects(), api.approvals(), api.next(), api.log(), api.classifications(), api.schedule(), api.strengths()]);
  const boards = await Promise.all(subjects.map((s) => api.dashboard(s.id).catch(() => null)));
  subjects.forEach((s, i) => {
    s.topicsCache = boards[i] ? boards[i].topics : [];
    s.mastery = boards[i] ? boards[i].estimated_mastery : null;   // display only: computed by the server
    s.timelineCache = boards[i] ? boards[i].timeline || [] : [];  // display only: "learning days this month"
  });
  setIdentities(assignIdentities(subjects));
  store.set({ subjects, approvals, next, log, classifications, schedule, strengths });
}

// Which subject an activity belongs to (for its colors only)
function subjectOfTopic(topicId) {
  for (const s of store.get().subjects) if ((s.topicsCache || []).some((t) => t.id === topicId)) return s.id;
  return null;
}

const actions = {
  go: (view) => guarded(async () => {
    store.set({ view, result: null, history: null });
    if (view === "settings") store.set({ settings: (await api.settings()).settings });
    if (view === "system") store.set({ system: await api.system() });
    if (view === "enrichment") store.set({ enrichment: await api.enrichment() });
    if (view === "add") store.set({ uploads: await api.uploads() });
    await refresh();
  }),
  openSubjects: () => guarded(async () => {           // "המקצועות שלי": the last opened subject, or the first one
    const { subjects, subjectId } = store.get();
    const id = subjects.some((x) => x.id === subjectId) ? subjectId : subjects[0]?.id;
    if (id) actions.openSubject(id);
    else { store.set({ view: "home" }); toast("עוד אין מקצועות. הם יופיעו לפי התיקיות שלך."); }
  }),
  openSubject: (id) => guarded(async () => {
    if (store.get().subjectId !== id) store.set({ view: "subject", subjectId: id, dashboard: null, subjectNext: null, history: null });
    const [dashboard, { next }] = await Promise.all([api.dashboard(id), api.next(id)]);   // both existing read calls
    store.set({ view: "subject", subjectId: id, history: null, dashboard, subjectNext: next });
  }),
  decide: (id, action, correction) => guarded(async () => {
    const r = await api.decide(id, action, correction);
    toast(r.summary || "ההחלטה נשמרה", "success");
    await refresh();
  }),
  classify: (id, status, period) => guarded(async () => {
    await api.classify(id, status, period);
    toast("הסיווג נשמר – לא תישאלי עליו שוב", "success");
    await refresh();
  }),
  startRecommended: (rec) => guarded(async () => {
    const next = rec || store.get().next;
    if (!next) return;
    const activity = next.action === "continue" ? await api.continueActivity(next.activity_id)
      : next.action === "start_track" ? await api.startTrack(next.subject_id, next.activity_type)
      : await api.startActivity(next.topic_id, next.activity_type, next.purpose);
    store.set({ view: "activity", activity, feedback: {}, result: null,
      activitySubject: next.subject_id || subjectOfTopic(next.topic_id) });
  }),
  startTrack: (subjectId, type) => guarded(async () => {
    store.set({ view: "activity", activity: await api.startTrack(subjectId, type), feedback: {}, result: null, activitySubject: subjectId });
  }),
  startActivity: (topicId, type, purpose) => guarded(async () => {
    store.set({ view: "activity", activity: await api.startActivity(topicId, type, purpose), feedback: {}, result: null,
      activitySubject: subjectOfTopic(topicId) });
  }),
  answer: (itemId, answer) => guarded(async () => {
    const fb = await api.answer(store.get().activity.id, itemId, answer);
    store.set((s) => ({ feedback: { ...s.feedback, [itemId]: fb } }));
  }),
  hint: (itemId) => guarded(async () => toast((await api.hint(store.get().activity.id, itemId)).hint)),
  solution: (itemId) => guarded(async () => toast((await api.solution(store.get().activity.id, itemId)).solution)),
  finish: () => guarded(async () => {
    const { id, type, title } = store.get().activity;
    store.set({ result: await api.finish(id), activity: null, finished: { type, title } });
    await refresh();
  }),
  skip: () => guarded(async () => {
    await api.skip(store.get().activity.id);
    toast("דילגת – אין לזה השפעה על ההתקדמות.");
    store.set({ activity: null, view: "home" });
    await refresh();
  }),
  notify: (text) => toast(text, "error"),
  addFor: (subjectId) => guarded(async () => {
    store.set({ view: "add", addSubject: subjectId, uploads: await api.uploads() });
  }),
  uploadFile: (file, choice) => guarded(async () => {
    if (file.size > 15 * 1024 * 1024) return toast("הקובץ גדול מ-15MB", "error");
    store.set({ busy: true });
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      await api.uploadFile(file.name, btoa(bin), choice);
      toast("הקובץ התקבל. ה-Collector יבדוק וישלח אותו בדקות הקרובות.", "success");
    } finally {
      store.set({ busy: false, uploads: await api.uploads() });
    }
  }),
  addTopic: (name, choice) => guarded(async () => {
    const r = await api.addTopic(name, choice);
    toast(r.created ? "הנושא נוסף" : "הנושא כבר קיים במקצוע הזה", "success");
    await refresh();
    actions.openSubject(r.subject_id);
  }),
  likeEnrichment: (title) => guarded(async () => {
    const r = await api.likeEnrichment(title);
    toast(r.liked ? "♥ נשמר – יגיעו עוד מושגים כאלה" : "הלב הוסר");
    store.set({ enrichment: await api.enrichment() });
  }),
  enrichGeneral: (focus) => guarded(async () => {
    store.set({ busy: true });
    try {
      await api.enrichGeneral(focus);
      toast("נוספו מושגים חדשים", "success");
    } catch (e) {
      toast(e.message === "ai_not_ready" ? "ה-AI לא מחובר כרגע – נסי שוב כשיש אינטרנט" : `לא הצלחתי להביא מושגים: ${e.message}`, "error");
    }
    store.set({ busy: false, enrichment: await api.enrichment() });
  }),
  answerActivity: (app, answer) => guarded(async () => {
    await api.answerActivity(app, answer);
    toast("נשמר – לא תישאלי על זה שוב", "success");
    store.set({ system: await api.system() });
  }),
  showHistory: (topicId, name) => guarded(async () => {
    store.set({ history: { name, items: (await api.history(topicId)).history } });
  }),
};

// Days this month with learning evidence (answers, explanations…), from the subjects' own timelines.
// Display only. Study material that was merely read does not count, and there is no streak.
function learningDaysThisMonth(state) {
  const month = new Date().toISOString().slice(0, 7), days = new Set();
  for (const s of state.subjects) for (const r of s.timelineCache || [])
    if (r.what === "evidence created" && r.why !== "ראיה מחומר הלימוד" && String(r.at).startsWith(month)) days.add(String(r.at).slice(0, 10));
  return days.size;
}

function railItem(state, s) {
  const id = identityOf(s.id, s.name);
  const current = state.view === "subject" && state.subjectId === s.id;
  const pct = s.mastery_percent;
  const none = pct === null || pct === undefined;
  return h("li", {}, h("button", { class: `subject-btn${current ? " active" : ""}`, type: "button",
    "aria-current": current ? "page" : null, onclick: () => actions.openSubject(s.id),
    title: none ? "עוד אין ראיות לציון" : `שליטה משוערת ${pct}%` },
    mono(id, 22, "sm"), h("bdi", { class: "name" }, s.name),
    s.indicator === "red" ? h("span", { class: "red-indicator", role: "img", "aria-label": "בוחן פתוח יותר מיומיים", title: "בוחן פתוח יותר מיומיים" })
      : none ? null : h("span", { class: "pc" }, `${pct}%`)));
}

function renderSidebar(state) {
  const waiting = state.approvals.length + (state.classifications || []).length;
  $("approval-count").textContent = waiting ? String(waiting) : "";
  const years = [];
  for (const s of state.subjects) {
    const y = s.year || "ללא שנה";
    let g = years.find((x) => x.year === y);
    if (!g) years.push(g = { year: y, items: [] });
    g.items.push(s);
  }
  const grouped = years.length > 1 || (years[0] && years[0].year !== "ללא שנה");
  $("subject-list").replaceChildren(...(state.subjects.length
    ? years.flatMap((g) => [grouped ? h("li", { class: "rail-year" }, g.year) : null, ...g.items.map((s) => railItem(state, s))].filter(Boolean))
    : [h("li", { class: "rail-empty" }, "המקצועות יופיעו כאן לפי התיקיות שלך.")]));
  const navView = state.view === "activity" ? "activities" : state.view;
  for (const b of document.querySelectorAll(".nav-btn")) {
    const on = b.dataset.view === navView;
    b.classList.toggle("active", on);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
  const days = learningDaysThisMonth(state);
  $("days-chip").replaceChildren(icon("calendar-check", 20), `${days} ימי למידה החודש`);
  $("decisions-btn").replaceChildren(icon("inbox", 20), waiting ? h("span", { class: "dot" }) : null);
  $("decisions-btn").setAttribute("aria-label", waiting ? `החלטות שממתינות לך: ${waiting}` : "החלטות שממתינות לך");
  const focus = state.view === "activity";                // activity screens: icon-only sidebar, lighter background
  $("app").classList.toggle("compact", focus);
  document.body.classList.toggle("focus-mode", focus);
}

// Search: subjects and topics that are already loaded (local only, nothing is sent anywhere)
function renderSearch() {
  const q = $("search").value.trim().toLowerCase();
  const box = $("search-results");
  if (!q) { box.replaceChildren(); return; }
  const hits = [];
  for (const s of store.get().subjects) {
    if (s.name.toLowerCase().includes(q)) hits.push({ label: s.name, kind: "מקצוע", s });
    for (const t of s.topicsCache || []) if (t.name.toLowerCase().includes(q)) hits.push({ label: t.name, kind: s.name, s });
  }
  box.replaceChildren(...(hits.length ? hits.slice(0, 8).map((x) => h("button", { type: "button", role: "option",
    onclick: () => { $("search").value = ""; box.replaceChildren(); actions.openSubject(x.s.id); } },
    mono(identityOf(x.s.id, x.s.name), 22, "sm"), h("bdi", {}, x.label), h("small", {}, h("bdi", {}, x.kind))))
    : [h("small", { style: { padding: "8px 10px" } }, "לא נמצא נושא או מקצוע כזה.")]));
}

// The recommended step as a small pop-up (27.11): "start" or "not now". "Not now" hides THIS
// recommendation in this browser only; nothing is recorded and nothing changes in the progress.
const DISMISS_KEY = "learnloop.dismissedNext";
function recKey(next) { return next ? `${next.action}:${next.activity_id || next.topic_id || next.subject_id}:${next.activity_type || ""}` : ""; }
function dismissed(next) { try { return localStorage.getItem(DISMISS_KEY) === recKey(next); } catch { return false; } }
let popHidden = "";
function renderNextPopup(state) {
  const old = document.getElementById("next-pop");
  const next = state.next;
  const show = state.view === "home" && next && !dismissed(next) && popHidden !== recKey(next);
  if (!show) { if (old) old.remove(); return; }
  const found = (() => { for (const s of state.subjects) for (const t of (s.topicsCache || [])) if (t.id === next.topic_id) return { s, t }; return null; })();
  const sub = found ? found.s : state.subjects.find((x) => x.id === next.subject_id);
  const what = next.action === "continue" ? "להמשיך את הפעילות" : (TYPE_LABELS[next.activity_type] || "פעילות קצרה");
  const close = () => {
    popHidden = recKey(next);
    try { localStorage.setItem(DISMISS_KEY, recKey(next)); } catch { /* storage unavailable: hide for now only */ }
    renderNextPopup(store.get());
  };
  const pop = h("aside", { id: "next-pop", class: "next-pop glass", role: "dialog", "aria-label": "הצעד המומלץ", style: sub ? subjectVars(identityOf(sub.id, sub.name)) : {} },
    h("button", { class: "x", type: "button", "aria-label": "לא עכשיו", onclick: close }, icon("x", 16)),
    h("span", { class: "tag" }, icon("sparkles", 14), "הצעד המומלץ", sub ? [" · ", h("bdi", {}, sub.name)] : ""),
    h("b", {}, what, found ? [" · ", h("bdi", {}, found.t.name)] : ""),
    h("span", { class: "why" }, next.reason),
    h("div", { class: "row" },
      h("button", { class: "btn", type: "button", onclick: () => { popHidden = recKey(next); actions.startRecommended(); } }, next.action === "continue" ? "להמשיך" : "להתחיל"),
      h("button", { class: "btn ghost", type: "button", onclick: close }, "לא עכשיו")));
  if (old) old.replaceWith(pop); else document.body.append(pop);
}

let lastScreen = "";
let lastHistory = null;
function render(state) {
  renderSidebar(state);
  renderNextPopup(state);
  const view = { home: homeView, approvals: approvalsView, subject: subjectView, activity: activityView, settings: settingsView,
    system: systemView, enrichment: enrichmentView, help: helpView, changes: changesView, add: addView,
    activities: activitiesView }[state.view] || homeView;
  const main = $("view");
  const screen = `${state.view}:${state.view === "subject" ? state.subjectId : ""}:${state.result ? "result" : ""}`;
  const sid = state.view === "subject" ? state.subjectId : state.view === "activity" ? state.activitySubject : null;
  const subject = sid && state.subjects.find((s) => s.id === sid);
  const vars = sid ? subjectVars(identityOf(sid, subject && subject.name)) : {};
  for (const k of ["--s-from", "--s-to", "--s-ink", "--s-tint", "--s-glow"]) main.style.removeProperty(k);
  for (const [k, v] of Object.entries(vars)) if (v) main.style.setProperty(k, v);
  setSparkleAccent(sid ? vars["--s-to"] : null);
  main.replaceChildren(view(state, actions, { learningDays: learningDaysThisMonth(state) }));
  if (screen !== lastScreen) {                      // a new screen: soft entrance, scroll to the top
    main.classList.remove("entering"); void main.offsetWidth; main.classList.add("entering");
    if (lastScreen) scrollTo({ top: 0 });
    lastScreen = screen;
  }
  animateProgress(main);
  if (state.history && state.history !== lastHistory) main.querySelector("#topic-history")?.scrollIntoView({ block: "nearest" });
  lastHistory = state.history;
  for (const el of main.querySelectorAll("[data-glow]")) glow(el);
}

store.subscribe(render);
api.system().then((s) => {           // the badge tells honestly which mode is running
  $("mode-badge").textContent = s.mode === "live" ? "הנתונים שלך · מוצפן במחשב" : "מצב הדגמה · נתונים מומצאים";
  $("mode-badge").classList.toggle("live", s.mode === "live");
}).catch(() => {});
$("brand").prepend(brandMark(40));
$("brand").addEventListener("click", () => actions.go("home"));
$("search-icon").replaceWith(icon("search", 20));
$("search").addEventListener("input", renderSearch);
$("search").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.target.value = ""; renderSearch(); } });
$("decisions-btn").addEventListener("click", () => actions.go("approvals"));
for (const b of document.querySelectorAll(".nav-btn")) {
  b.prepend(icon(b.dataset.icon, 20));
  b.title = b.textContent.trim();
  b.addEventListener("click", () => b.dataset.view === "subject" ? actions.openSubjects() : actions.go(b.dataset.view));
}
startSparkles();
actions.go("home");
