import { seedPosts, seedProjects } from './data/seed.js';

const TOKEN_KEY = 'devx-token';
const VISITOR_KEY = 'devx-visitor';

function safeGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

export const getToken = () => safeGet(TOKEN_KEY);
export const setToken = (t) => safeSet(TOKEN_KEY, t);

/** Anonymous id so visitors can like posts without an account. */
export function visitorId() {
  let id = safeGet(VISITOR_KEY);
  if (!id) {
    id = (crypto.randomUUID?.() || String(Math.random()).slice(2)).slice(0, 36);
    safeSet(VISITOR_KEY, id);
  }
  return id;
}

async function request(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Our API always answers errors with { error }. A bare 5xx comes from the dev
    // proxy while the API is restarting, so treat it as "unreachable", not a failure.
    const unreachable = res.status >= 500 && !data.error;
    throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status, unreachable });
  }
  return data;
}

/**
 * Offline mode: true only while the API can't be reached. It is NOT permanent.
 * The API restarts for a few seconds on every server code change, so requests
 * first retry for ~10s, and while offline we poll /api/health and announce
 * recovery ('devx:online') so the app reloads real data instead of samples.
 */
let offline = false;
export const isOffline = () => offline;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// No response at all, or the dev proxy / gateway saying the API is down.
const isUnreachable = (err) => err.unreachable || !err.status || [502, 503, 504].includes(err.status);
const RETRY_DELAYS = [500, 1000, 1500, 2000, 2500, 3000, 3500]; // ~14s: a restart takes ~3-6s

let healthTimer = null;
function setOffline(value) {
  if (offline === value) return;
  offline = value;
  window.dispatchEvent(new Event(value ? 'devx:offline' : 'devx:online'));
  if (value && !healthTimer) {
    healthTimer = setInterval(async () => {
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        const body = await res.json();
        if (res.ok && body.db) {
          clearInterval(healthTimer);
          healthTimer = null;
          setOffline(false);
        }
      } catch {
        /* still down */
      }
    }, 2000);
  }
}

async function withFallback(fn, fallback) {
  // Already known to be down: don't make the page wait, use samples until recovery.
  const delays = offline ? [] : RETRY_DELAYS;
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await fn();
      setOffline(false);
      return result;
    } catch (err) {
      if (!isUnreachable(err)) throw err;
      if (attempt < delays.length) {
        await sleep(delays[attempt]);
        continue;
      }
      setOffline(true);
      return fallback();
    }
  }
}

export const api = {
  posts: (params = {}) =>
    withFallback(
      () => request(`/posts?${new URLSearchParams({ ...params, visitor: visitorId() })}`),
      () => seedPosts.filter((p) => !params.kind || p.kind === params.kind)
    ),
  post: (id) =>
    withFallback(
      () => request(`/posts/${id}?visitor=${visitorId()}`),
      () => seedPosts.find((p) => p.id === id) || null
    ),
  projects: () => withFallback(() => request('/projects'), () => seedProjects),

  toggleLike: (id, liked, likeCount) =>
    withFallback(
      () => request(`/posts/${id}/like`, { method: 'POST', body: { visitor: visitorId() } }),
      () => ({ liked: !liked, likeCount: likeCount + (liked ? -1 : 1) })
    ),
  comment: (id, authorName, text) =>
    withFallback(
      () => request(`/posts/${id}/comments`, { method: 'POST', body: { authorName, text } }),
      () => ({ _id: `local-${Date.now()}`, authorName: authorName || 'Visitor', text, createdAt: new Date().toISOString() })
    ),

  /** null while offline: callers keep whatever profile they already show. */
  profile: () => withFallback(() => request('/profile'), () => null),

  // GitHub (the token stays on the server; these only return public-safe data)
  githubSummary: () => request('/github/summary'),
  githubCommits: ({ page = 1, limit = 20, repo = '' } = {}) =>
    request(`/github/commits?${new URLSearchParams({ page, limit, ...(repo ? { repo } : {}) })}`),
  githubSettings: () => request('/github/settings'),
  updateGithubSettings: (body) => request('/github/settings', { method: 'PUT', body }),
  githubSync: () => request('/github/sync', { method: 'POST' }),
  updateProfile: (body) => request('/profile', { method: 'PATCH', body }),
  /** Admin: company suggestions for the experience form. */
  searchCompanies: (q) => request(`/companies/search?q=${encodeURIComponent(q)}`).then((r) => r.results),
  /** Admin: save a company's logo to /uploads; body is { domain } and/or { commonsFile }. */
  importCompanyLogo: (body) => request('/companies/logo', { method: 'POST', body }),

  createPost: (body) => request('/posts', { method: 'POST', body }),
  /** Uploads one image file (admin only); resolves to { url }. */
  uploadImage: async (file) => {
    const res = await fetch('/api/uploads', {
      method: 'POST',
      headers: { 'Content-Type': file.type, Authorization: `Bearer ${getToken()}` },
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `Upload failed (${res.status})`), { status: res.status });
    return data;
  },
  updatePost: (id, body) => request(`/posts/${id}`, { method: 'PATCH', body }),
  // Admin: contact inbox
  messages: () => request('/contact'),
  markMessage: (id, read) => request(`/contact/${id}`, { method: 'PATCH', body: { read } }),
  deleteMessage: (id) => request(`/contact/${id}`, { method: 'DELETE' }),

  createProject: (body) => request('/projects', { method: 'POST', body }),
  updateProject: (id, body) => request(`/projects/${id}`, { method: 'PATCH', body }),
  deleteProject: (id) => request(`/projects/${id}`, { method: 'DELETE' }),
  deletePost: (id) => request(`/posts/${id}`, { method: 'DELETE' }),

  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
  me: () => request('/auth/me'),
  contact: (body) => request('/contact', { method: 'POST', body }),
};

