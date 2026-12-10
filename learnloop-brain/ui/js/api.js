// The only module that talks to the backend. Every POST carries X-LearnLoop: 1
// (the server refuses POSTs without it – protection against requests from other sites).
async function call(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: method === "POST" ? { "Content-Type": "application/json", "X-LearnLoop": "1" } : {},
    body: method === "POST" ? JSON.stringify(body || {}) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export const api = {
  subjects: () => call("GET", "/api/subjects"),
  overview: () => call("GET", "/api/overview"),
  dashboard: (id) => call("GET", `/api/subjects/${encodeURIComponent(id)}/dashboard`),
  history: (topicId) => call("GET", `/api/topics/${encodeURIComponent(topicId)}/history`),
  approvals: () => call("GET", "/api/approvals"),
  decide: (id, action, correction) => call("POST", `/api/approvals/${encodeURIComponent(id)}`, { action, correction }),
  cycle: () => call("POST", "/api/cycle"),
  classifications: () => call("GET", "/api/classifications"),
  schedule: () => call("GET", "/api/schedule"),
  strengths: () => call("GET", "/api/strengths"),
  classify: (id, study_status, period) => call("POST", `/api/classifications/${encodeURIComponent(id)}`, { study_status, period }),
  next: (subjectId) => call("GET", subjectId ? `/api/subjects/${encodeURIComponent(subjectId)}/next` : "/api/next"),
  startActivity: (topic_id, activity_type, purpose, game_style) => call("POST", "/api/activities", { topic_id, activity_type, purpose, game_style }),
  checkPair: (id, item_id, left, right) => call("POST", `/api/activities/${encodeURIComponent(id)}/pair`, { item_id, left, right }),
  startTrack: (subjectId, activity_type) => call("POST", `/api/subjects/${encodeURIComponent(subjectId)}/track`, { activity_type }),
  continueActivity: (id) => call("POST", `/api/activities/${encodeURIComponent(id)}/continue`),
  answer: (id, item_id, answer) => call("POST", `/api/activities/${encodeURIComponent(id)}/answer`, { item_id, answer }),
  hint: (id, item_id) => call("POST", `/api/activities/${encodeURIComponent(id)}/hint`, { item_id }),
  solution: (id, item_id) => call("POST", `/api/activities/${encodeURIComponent(id)}/solution`, { item_id }),
  finish: (id) => call("POST", `/api/activities/${encodeURIComponent(id)}/finish`),
  skip: (id) => call("POST", `/api/activities/${encodeURIComponent(id)}/skip`),
  settings: () => call("GET", "/api/settings"),
  log: () => call("GET", "/api/log"),
  system: () => call("GET", "/api/system"),
  uploads: () => call("GET", "/api/uploads"),
  uploadFile: (name, data_b64, choice) => call("POST", "/api/uploads", { name, data_b64, ...choice }),
  addTopic: (name, choice) => call("POST", "/api/topics", { name, ...choice }),
  enrichment: () => call("GET", "/api/enrichment"),
  enrichGeneral: (focus) => call("POST", "/api/enrichment/general", focus ? { focus } : {}),
  likeEnrichment: (title) => call("POST", "/api/enrichment/like", { title }),
  exploreConcept: (concept) => call("POST", "/api/enrichment/concept", { concept }),
  learnedEnrichment: (title) => call("POST", "/api/enrichment/learned", { title }),
  conceptToday: () => call("GET", "/api/enrichment/today"),       // "מושג היום" (home)
  weekly: () => call("GET", "/api/weekly"),                        // short weekly summary (progress page)
  answerActivity: (app, answer) => call("POST", "/api/activity/questions", { app, answer }),
  // side chat + small project from a whole subject (2026-12)
  chat: (context, messages) => call("POST", "/api/chat", { context, messages }),
  projectSuggest: (subjectId, messages) => call("POST", `/api/subjects/${encodeURIComponent(subjectId)}/project/suggest`, { messages }),
  projectCreate: (subjectId, topic) => call("POST", `/api/subjects/${encodeURIComponent(subjectId)}/project`, { topic }),
  projectLatest: (subjectId) => call("GET", `/api/subjects/${encodeURIComponent(subjectId)}/project`),
  // year A: one comprehensive quiz (kind "full") or only the weak topics ("weak"); subjects already imported
  comprehensiveQuiz: (subjectId, kind) => call("POST", `/api/subjects/${encodeURIComponent(subjectId)}/comprehensive-quiz`, { kind }),
  imported: () => call("GET", "/api/imported"),
  // quick practice (2026-12-09): a subject's concepts, a glossary on request, her best in the race
  subjectConcepts: (subjectId) => call("GET", `/api/subjects/${encodeURIComponent(subjectId)}/concepts`),
  buildConcepts: (subjectId) => call("POST", `/api/subjects/${encodeURIComponent(subjectId)}/concepts`),
  raceDone: (subjectId, score) => call("POST", `/api/subjects/${encodeURIComponent(subjectId)}/race`, { score }),
  // badges (2026-12-09): honest, from her own data; "seen" is remembered additively
  badges: () => call("GET", "/api/badges"),
  badgesSeen: (ids) => call("POST", "/api/badges/seen", ids ? { ids } : {}),
  // think games (2026-12-09): feedback on her own explanation, and a short snippet with one bug. Not saved.
  explain: (body) => call("POST", "/api/explain", body),
  findBug: (body) => call("POST", "/api/findbug", body),
  // concepts page (2026-12-10): 3 multiple-choice + 1 written question per concept. Practice only.
  concepts: () => call("GET", "/api/concepts"),
  conceptAdd: (text) => call("POST", "/api/concepts/add", { text }),
  conceptAsk: (topic) => call("POST", "/api/concepts/ask", { topic }),
  conceptQuestions: (id, fresh) => call("POST", "/api/concepts/questions", { id, fresh: Boolean(fresh) }),
  conceptWritten: (id, answer) => call("POST", "/api/concepts/written", { id, answer }),
  conceptRemove: (id) => call("POST", "/api/concepts/remove", { id }),
};
