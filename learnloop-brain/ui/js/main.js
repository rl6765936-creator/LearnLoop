// Controller: user actions -> api -> store. Views only read state and call actions.
import { api } from "./api.js";
import { bidiText, h } from "./dom.js";
import { brandMark, icon, identityOf, mono, setIdentities, subjectVars } from "./components.js";
import { animateProgress, glow, setSparkleAccent, startSparkles } from "./effects.js";
import { assignIdentities } from "./identity.js";
import { createStore, initialState } from "./store.js";
import { activityView } from "./views/activity.js";
import { activitiesView } from "./views/activities.js";
import { achievementsView, progressView, projectsView, subjectsView } from "./views/overview.js";
import { approvalsView } from "./views/approvals.js";
import { changesView } from "./views/changes.js";
import { enrichmentView } from "./views/enrichment.js";
import { helpView } from "./views/help.js";
import { addView } from "./views/add.js";
import { homeView } from "./views/home.js";
import { settingsView } from "./views/settings.js";
import { subjectView } from "./views/subject.js";
import { systemView } from "./views/system.js";
import { chatPanel } from "./chat.js";
import { thinkActions } from "./think.js";
import { projectView } from "./views/project.js";
import { drillView } from "./views/drill.js";
import { celebrateNewBadges } from "./views/badges.js";
import { conceptsView } from "./views/concepts.js";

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
  // ONE light call for all subjects (loading every full subject page here made the site hang)
  const { subjects: light } = await api.overview();
  const byId = new Map(light.map((x) => [x.id, x]));
  subjects.forEach((s) => {
    const o = byId.get(s.id);
    s.topicsCache = o ? o.topics : [];
    s.yearA = Boolean(o && o.year_a);                   // year A: one comprehensive quiz, not one per topic
    s.mastery = s.mastery_percent === null || s.mastery_percent === undefined ? null : s.mastery_percent / 100;   // computed by the server
    s.learningDays = o ? o.learning_days : [];          // days with answers (not material that was read)
    s.projectCache = o ? o.project_progress || null : null;
    s.workMinutes = o ? o.work_minutes_7d || 0 : 0;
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
    if (view === "concepts") store.set({ concepts: await api.concepts() });
    if (view === "add") store.set({ uploads: await api.uploads() });
    if (view === "changes") store.set({ imported: (await api.imported()).subjects });
    if (view === "achievements") {                    // badges (2026-12-09): the collection + a celebration once
      const badgeData = await api.badges().catch(() => null);
      store.set({ badgeData });
      if (badgeData) celebrateNewBadges(api, badgeData);
    }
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
      : next.action === "start_comprehensive" ? await api.comprehensiveQuiz(next.subject_id, next.kind)
      : await api.startActivity(next.topic_id, next.activity_type, next.purpose);
    store.set({ view: "activity", activity, feedback: {}, result: null,
      activitySubject: next.subject_id || subjectOfTopic(next.topic_id) });
  }),
  startComprehensive: (subjectId, kind = "full") => guarded(async () => {     // year A (decision 2026-12)
    store.set({ view: "activity", activity: await api.comprehensiveQuiz(subjectId, kind), feedback: {}, result: null, activitySubject: subjectId });
  }),
  startTrack: (subjectId, type) => guarded(async () => {
    store.set({ view: "activity", activity: await api.startTrack(subjectId, type), feedback: {}, result: null, activitySubject: subjectId });
  }),
  startActivity: (topicId, type, purpose) => guarded(async () => {
    store.set({ view: "activity", activity: await api.startActivity(topicId, type, purpose), feedback: {}, result: null,
      activitySubject: subjectOfTopic(topicId) });
  }),
  startGame: (topicId, style) => guarded(async () => {        // memory / dobble card games (2026-12)
    store.set({ view: "activity", activity: await api.startActivity(topicId, "game", "learn", style), feedback: {}, result: null,
      activitySubject: subjectOfTopic(topicId) });
  }),
  checkPair: (itemId, left, right) => api.checkPair(store.get().activity.id, itemId, left, right).then((r) => r.match),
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
    celebrateNewBadges(api);                          // a new badge from this activity: a small celebration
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
  learnedEnrichment: (title) => guarded(async () => {
    const r = await api.learnedEnrichment(title);
    toast(r.learned ? "כל הכבוד! המושג עבר להיסטוריה" : "המושג חזר לעמוד", "success");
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
  exploreConcept: (concept) => guarded(async () => {
    store.set({ busy: true });
    try {
      const r = await api.exploreConcept(concept);
      store.set({ enrichOpen: r.item.title });
      toast(`הנה ${r.item.title}`, "success");
    } catch (e) {
      toast(e.message === "ai_not_ready" ? "ה-AI לא מחובר כרגע – נסי שוב כשיש אינטרנט" : `לא הצלחתי להסביר את המושג: ${e.message}`, "error");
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
  // quick practice (2026-12-09): the drill screen keeps its own state; these only talk to the brain
  openDrill: (subjectId, mode) => store.set((s) => ({ view: "drill", drillSubject: subjectId, drillMode: mode,
    drillNonce: (s.drillNonce || 0) + 1, result: null })),
  drillConcepts: (subjectId) => api.subjectConcepts(subjectId),
  drillBuild: (subjectId) => api.buildConcepts(subjectId),
  drillRace: (subjectId, score) => api.raceDone(subjectId, score),
};

// ---- concepts page (2026-12-10): her concepts, each with 3 multiple-choice questions + 1 written question
const aiError = (e, what) => toast(e.message === "ai_not_ready" ? "ה-AI לא מחובר כרגע – נסי שוב כשיש אינטרנט" : `${what}: ${e.message}`, "error");
Object.assign(actions, {
  conceptAsk: async (topic) => {
    store.set({ conceptBusy: "ask" });
    try {
      const { item } = await api.conceptAsk(topic);
      store.set({ conceptOpen: item.id });
      toast(`הנה מושג: ${item.title}`, "success");
    } catch (e) { aiError(e, "לא הצלחתי להביא מושג"); }
    store.set({ conceptBusy: null, concepts: await api.concepts().catch(() => store.get().concepts) });
  },
  conceptAdd: async (text) => {
    store.set({ conceptBusy: "add" });
    try {
      const r = await api.conceptAdd(text);
      toast(r.added ? `נוספו ${r.added} מושגים. לחיצה על מושג תביא את השאלות.` : "המושגים האלה כבר ברשימה", "success");
    } catch (e) { toast(e.message === "empty_concepts" ? "כתבי לפחות מושג אחד" : `המושגים לא נוספו: ${e.message}`, "error"); }
    store.set({ conceptBusy: null, concepts: await api.concepts().catch(() => store.get().concepts) });
  },
  conceptQuestions: async (id, fresh = false) => {
    store.set({ conceptBusy: id });
    try { await api.conceptQuestions(id, fresh); } catch (e) { aiError(e, "לא הצלחתי להכין שאלות"); }
    store.set({ conceptBusy: null, concepts: await api.concepts().catch(() => store.get().concepts) });
  },
  conceptWritten: async (id, answer) => {
    try { return await api.conceptWritten(id, answer); } catch (e) { aiError(e, "לא הצלחתי לבדוק"); return null; }
  },
  conceptRemove: (id) => guarded(async () => {
    await api.conceptRemove(id);
    store.set({ concepts: await api.concepts() });
  }),
});

// ---- side chat + small project from a whole subject (2026-12). The drawer lives outside #view,
// so the page can re-render without losing the conversation. Nothing in the chat is saved.
let chatEl = null, chatView = null;
function closeChat() {
  if (!chatEl) return;
  const el = chatEl;
  chatEl = null; chatView = null;
  el.classList.add("leaving");
  setTimeout(() => el.remove(), 180);
}
Object.assign(actions, {
  openChat: (context) => {
    closeChat();
    chatEl = chatPanel(context, actions, { variant: "drawer", onClose: closeChat });
    chatView = store.get().view;
    for (const k of ["--s-from", "--s-to", "--s-ink", "--s-tint"]) {          // the subject's colors, when there is one
      const v = $("view").style.getPropertyValue(k);
      if (v) chatEl.style.setProperty(k, v);
    }
    document.body.append(chatEl);
    chatEl.chat.focus();
  },
  closeChat,
  chatSend: (context, messages) => api.chat(context, messages),
  chatRefresh: () => guarded(refresh),
  reloadActivity: (id) => guarded(async () => {
    const activity = await api.continueActivity(id);
    store.set({ activity });
  }),
  attachFile: async (file, choice) => {
    if (file.size > 15 * 1024 * 1024) { toast("הקובץ גדול מ-15MB", "error"); return false; }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      await api.uploadFile(file.name, btoa(bin), choice);
      store.set({ uploads: await api.uploads() });
      return true;
    } catch (e) {
      toast(`הקובץ לא נשלח: ${e.message}`, "error");
      return false;
    }
  },
  openProjectChat: (subjectId) => guarded(async () => {
    store.set({ view: "project", projectSubject: subjectId, project: null, projectOpen: null, result: null });
    const { project } = await api.projectLatest(subjectId);
    store.set({ projectOpen: project });
  }),
  showProject: (project) => store.set({ view: "project", project }),
  newProject: () => store.set({ project: null }),
  projectSuggest: (subjectId) => api.projectSuggest(subjectId),
  projectCreate: async (subjectId, topic) => {
    const project = await api.projectCreate(subjectId, topic);
    store.set({ project, projectOpen: null });
    return project;
  },
  startProjectQuiz: () => guarded(async () => {
    const { project, projectSubject } = store.get();
    const activity = await api.continueActivity(project.id);
    store.set({ view: "activity", activity, feedback: {}, result: null, activitySubject: projectSubject });
  }),
});
store.subscribe((state) => { if (chatEl && state.view !== chatView) closeChat(); });
Object.assign(actions, thinkActions(api));          // "הסבירי לי" / "מצאי את הבאג" (think.js, 2026-12-09)

// Days this month with learning evidence (answers, explanations…), from the subjects' own timelines.
// Display only. Study material that was merely read does not count, and there is no streak.
function learningDaysThisMonth(state) {
  const month = new Date().toISOString().slice(0, 7), days = new Set();
  for (const s of state.subjects) for (const d of s.learningDays || []) if (d.startsWith(month)) days.add(d);
  return days.size;
}

// "עוד": the system pages wait folded under one quiet item (2026-12-09).
let moreOpen = false;
function setMore(open) {
  moreOpen = open;
  $("nav-more-list").hidden = !open;
  $("nav-more").setAttribute("aria-expanded", String(open));
  $("nav-more").classList.toggle("open", open);
  $("more-count").hidden = open || !$("more-count").textContent;
}

// Pages that belong together share one item in the side menu and a small switch at the top.
const GROUPS = {
  activities: [["activities", "בחנים"], ["projects", "פרויקטים"], ["enrichment", "העשרה"]],
  progress: [["progress", "התקדמות"], ["achievements", "הישגים"]],
};
function groupTabs(view) {
  const key = Object.keys(GROUPS).find((g) => GROUPS[g].some(([v]) => v === view));
  if (!key) return null;
  return h("div", { class: "seg-tabs", role: "tablist" }, GROUPS[key].map(([v, label]) =>
    h("button", { type: "button", role: "tab", class: v === view ? "on" : "", "aria-selected": String(v === view),
      onclick: () => v !== view && actions.go(v) }, label)));
}

function renderSidebar(state) {
  const waiting = state.approvals.length + (state.classifications || []).length;
  $("approval-count").textContent = waiting ? String(waiting) : "";
  $("approval-count").hidden = !waiting;
  const navView = { activity: "activities", subject: "subjects", enrichment: "activities", add: "subjects", project: "activities",
    projects: "activities", achievements: "progress", drill: "subjects" }[state.view] || state.view;
  $("more-count").textContent = waiting ? String(waiting) : "";
  $("more-count").hidden = !waiting || moreOpen;
  if (["approvals", "changes", "system", "settings", "help"].includes(navView) && !moreOpen) setMore(true);
  for (const b of document.querySelectorAll(".nav a")) {
    const on = b.dataset.view === navView;
    b.classList.toggle("on", on);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
  $("decisions-btn").replaceChildren(...[icon("bell"), waiting ? h("span", { class: "dot" }) : null].filter(Boolean));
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
    system: systemView, enrichment: enrichmentView, help: helpView, changes: changesView, add: addView,
    activities: activitiesView, subjects: subjectsView, projects: projectsView, progress: progressView,
    achievements: achievementsView, project: projectView, drill: drillView, concepts: conceptsView }[state.view] || homeView;
  const main = $("view");
  const screen = `${state.view}:${state.view === "subject" ? state.subjectId : ""}:${state.result ? "result" : ""}`;
  const sid = state.view === "subject" ? state.subjectId : state.view === "activity" ? state.activitySubject
    : state.view === "project" ? state.projectSubject : state.view === "drill" ? state.drillSubject : null;
  const subject = sid && state.subjects.find((s) => s.id === sid);
  const vars = sid ? subjectVars(identityOf(sid, subject && subject.name)) : {};
  for (const k of ["--s-from", "--s-to", "--s-ink", "--s-tint", "--s-glow"]) main.style.removeProperty(k);
  for (const [k, v] of Object.entries(vars)) if (v) main.style.setProperty(k, v);
  setSparkleAccent(sid ? vars["--s-to"] : null);
  main.replaceChildren(...[groupTabs(state.view), view(state, actions, { learningDays: learningDaysThisMonth(state) })].flat(Infinity).filter(Boolean));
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
actions.rerender = () => render(store.get());

// A small chat button on every screen (2026-12). It opens the chat that fits where she is:
// the running quiz, the open project, or the help bot for finding her way.
const chatFab = h("button", { class: "chat-fab", type: "button", "aria-label": "צ'אט", title: "צ'אט" }, icon("message-circle", 24));
chatFab.onclick = () => {
  const st = store.get();
  if (st.view === "activity" && st.activity && st.activity.id) actions.openChat({ kind: "activity", id: st.activity.id });
  else if (st.view === "project" && st.project && st.project.id) actions.openChat({ kind: "project", id: st.project.id });
  else actions.openChat({ kind: "help" });
};
document.body.append(chatFab);
api.system().then((s) => {           // the badge tells honestly which mode is running
  $("mode-badge").textContent = s.mode === "live" ? "הנתונים שלך · מוצפן במחשב" : "מצב הדגמה · נתונים מומצאים";
  $("mode-badge").classList.toggle("live", s.mode === "live");
}).catch(() => {});
$("brand").prepend(brandMark());
$("brand").addEventListener("click", () => actions.go("home"));
$("search-icon").replaceWith(icon("search"));
$("search").addEventListener("input", renderSearch);
$("search").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.target.value = ""; renderSearch(); } });
$("decisions-btn").addEventListener("click", () => actions.go("approvals"));
$("add-ini").replaceChildren(icon("plus"));
$("add-btn").addEventListener("click", () => actions.go("add"));
$("nav-more").prepend(icon("chevron-down"));
$("nav-more").addEventListener("click", () => setMore(!moreOpen));
for (const b of document.querySelectorAll(".nav a")) {
  b.prepend(icon(b.dataset.icon)); b.setAttribute("role", "button"); b.tabIndex = 0; b.addEventListener("keydown", (e) => { if (e.key === "Enter") b.click(); });
  b.title = b.textContent.trim();
  b.addEventListener("click", () => actions.go(b.dataset.view));
}
startSparkles();
actions.go("home");
