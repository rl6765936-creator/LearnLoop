// Controller: user actions -> api -> store. Views only read state and call actions.
import { api } from "./api.js";
import { bidiText, h } from "./dom.js";
import { brandMark, icon, identityOf, mono, setIdentities, subjectVars } from "./components.js";
import { animateProgress, glow, startSparkles } from "./effects.js";
import { assignIdentities } from "./identity.js";
import { createStore, initialState } from "./store.js";
import { activityView } from "./views/activity.js";
import { activitiesView } from "./views/activities.js";
import { approvalsView } from "./views/approvals.js";
import { changesView } from "./views/changes.js";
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
  for (const s of subjects) {
    const d = await api.dashboard(s.id);
    s.topicsCache = d.topics;
    s.mastery = d.estimated_mastery;          // display only: the value the server already computed
    s.timelineCache = d.timeline || [];
  }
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
    await refresh();
  }),
  openSubjects: () => guarded(async () => {           // "המקצועות שלי": the last opened subject, or the first one
    const { subjects, subjectId } = store.get();
    const id = subjects.some((x) => x.id === subjectId) ? subjectId : subjects[0]?.id;
    if (id) actions.openSubject(id);
    else { store.set({ view: "home" }); toast("עוד אין מקצועות. מקצוע חדש מופיע אחרי שתאשרי אותו."); }
  }),
  openSubject: (id) => guarded(async () => {
    const [dashboard, { next }] = await Promise.all([api.dashboard(id), api.next(id)]);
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

function renderSidebar(state) {
  const waiting = state.approvals.length + (state.classifications || []).length;
  $("approval-count").textContent = waiting ? String(waiting) : "";
  $("subject-list").replaceChildren(...state.subjects.map((s) => {
    const id = identityOf(s.id, s.name);
    const current = state.view === "subject" && state.subjectId === s.id;
    return h("li", {}, h("button", { class: `subject-btn${current ? " active" : ""}`, type: "button",
      "aria-current": current ? "page" : null, onclick: () => actions.openSubject(s.id) },
      mono(id, 22, "sm"), h("bdi", { class: "name" }, s.name),
      s.indicator === "red" ? h("span", { class: "red-indicator", role: "img", "aria-label": "בוחן פתוח יותר מיומיים", title: "בוחן פתוח יותר מיומיים" }) : null));
  }));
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

let lastScreen = "";
let lastHistory = null;
function render(state) {
  renderSidebar(state);
  const view = { home: homeView, approvals: approvalsView, subject: subjectView, activity: activityView, settings: settingsView,
    system: systemView, activities: activitiesView, changes: changesView }[state.view] || homeView;
  const main = $("view");
  const screen = `${state.view}:${state.view === "subject" ? state.subjectId : ""}:${state.result ? "result" : ""}`;
  const sid = state.view === "subject" ? state.subjectId : state.view === "activity" ? state.activitySubject : null;
  const subject = sid && state.subjects.find((s) => s.id === sid);
  const vars = sid ? subjectVars(identityOf(sid, subject && subject.name))
    : { "--s-from": "", "--s-to": "", "--s-ink": "", "--s-tint": "", "--s-glow": "" };
  for (const [k, v] of Object.entries(vars)) v ? main.style.setProperty(k, v) : main.style.removeProperty(k);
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
