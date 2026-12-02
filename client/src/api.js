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
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  return data;
}

/** True once we know the API is down, so the UI works from seed data. */
let offline = false;
export const isOffline = () => offline;

async function withFallback(fn, fallback) {
  if (offline) return fallback();
  try {
    return await fn();
  } catch (err) {
    // Network failure or proxy error (no backend running): go offline.
    if (!err.status || err.status >= 500) {
      offline = true;
      return fallback();
    }
    throw err;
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

  profile: () => withFallback(() => request('/profile'), () => ({})),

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
  createProject: (body) => request('/projects', { method: 'POST', body }),
  updateProject: (id, body) => request(`/projects/${id}`, { method: 'PATCH', body }),
  deleteProject: (id) => request(`/projects/${id}`, { method: 'DELETE' }),
  deletePost: (id) => request(`/posts/${id}`, { method: 'DELETE' }),

  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
  me: () => request('/auth/me'),
  contact: (body) => request('/contact', { method: 'POST', body }),
};

