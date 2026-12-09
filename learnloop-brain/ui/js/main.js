// Controller: user actions -> api -> store. Views only read state and call actions.
import { api } from "./api.js";
import { bidiText, h } from "./dom.js";
import { brandMark, emblem, icon, identityOf, setIdentities, subjectVars } from "./components.js";
import { TYPE_LABELS } from "./format.js";
import { animateProgress, glow, setSparkleAccent, startSparkles } from "./effects.js";
import { assignIdentities } from "./identity.js";
import { createStore, initialState } from "./store.js";
import { activityView } from "./views/activity.js";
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
    store.set({ result: await api.finish(store.get().activity.id), activity: null });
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

function railItem(state, s) {
  const id = identityOf(s.id, s.name);
  const current = state.view === "subject" && state.subjectId === s.id;
  const pct = s.mastery_percent;
  return h("button", { class: `rail-item${current ? " active" : ""}`, style: subjectVars(id),
    "aria-current": current ? "page" : null, onclick: () => actions.openSubject(s.id),
    title: pct === null || pct === undefined ? "עוד אין ראיות לציון" : `שליטה משוערת ${pct}%` },
    h("span", { class: "dot-tile" }, emblem(id, 20)),
    h("span", { class: "nm" }, h("bdi", {}, s.name), s.year ? h("small", {}, s.year) : null),
    s.indicator === "red" ? h("span", { class: "red-indicator", role: "img", "aria-label": "בוחן פתוח יותר מיומיים" })
      : h("span", { class: `pc${pct === null || pct === undefined ? " none" : ""}` }, pct === null || pct === undefined ? "—" : `${pct}%`));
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
  $("subject-list").replaceChildren(...(state.subjects.length
    ? years.flatMap((g) => [h("div", { class: "rail-year" }, g.year), ...g.items.map((s) => railItem(state, s))])
    : [h("p", { class: "muted small rail-empty" }, "המקצועות יופיעו כאן לפי התיקיות שלך.")]));
  for (const b of document.querySelectorAll(".nav-btn")) {
    const on = b.dataset.view === state.view;
    b.classList.toggle("active", on);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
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
  const pop = h("aside", { id: "next-pop", class: "next-pop", role: "dialog", "aria-label": "הצעד המומלץ", style: sub ? subjectVars(identityOf(sub.id, sub.name)) : {} },
    h("button", { class: "x", "aria-label": "לא עכשיו", onclick: close }, icon("close", 16)),
    h("span", { class: "eyebrow" }, "הצעד המומלץ", sub ? [" · ", h("bdi", {}, sub.name)] : ""),
    h("b", {}, what, found ? [" · ", h("bdi", {}, found.t.name)] : ""),
    h("span", { class: "muted small" }, next.reason),
    h("div", { class: "row" },
      h("button", { class: "btn", onclick: () => { popHidden = recKey(next); actions.startRecommended(); } }, next.action === "continue" ? "להמשיך" : "להתחיל"),
      h("button", { class: "btn ghost", onclick: close }, "לא עכשיו")));
  if (old) old.replaceWith(pop); else document.body.append(pop);
}

let lastScreen = "";
let lastHistory = null;
function render(state) {
  renderSidebar(state);
  renderNextPopup(state);
  const view = { home: homeView, approvals: approvalsView, subject: subjectView, activity: activityView, settings: settingsView,
    system: systemView, enrichment: enrichmentView, help: helpView, changes: changesView, add: addView }[state.view] || homeView;
  const main = $("view");
  const screen = `${state.view}:${state.view === "subject" ? state.subjectId : ""}:${state.result ? "result" : ""}`;
  const sid = state.view === "subject" ? state.subjectId : state.view === "activity" ? state.activitySubject : null;
  const subject = sid && state.subjects.find((s) => s.id === sid);
  const vars = sid ? subjectVars(identityOf(sid, subject && subject.name)) : {};
  for (const k of ["--s-l1", "--s-l2", "--s-mid", "--s-strong", "--s-ink", "--s-base"]) main.style.removeProperty(k);
  for (const [k, v] of Object.entries(vars)) if (v) main.style.setProperty(k, v);
  setSparkleAccent(sid ? vars["--s-mid"] : null);
  main.replaceChildren(view(state, actions));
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
$("brand").prepend(brandMark(34));
for (const b of document.querySelectorAll(".nav-btn")) {
  b.prepend(icon(b.dataset.icon));
  b.addEventListener("click", () => actions.go(b.dataset.view));
}
startSparkles();
actions.go("home");
