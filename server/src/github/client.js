// Minimal GitHub REST + GraphQL client. The token never leaves the server.
const API = 'https://api.github.com';

export const hasToken = () => Boolean(process.env.GITHUB_TOKEN);

export class GitHubError extends Error {
  constructor(message, status, resetAt) {
    super(message);
    this.status = status;
    this.resetAt = resetAt;
  }
}

function headers() {
  const h = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'devx-portfolio',
  };
  if (process.env.GITHUB_TOKEN) h.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return h;
}

async function handle(res) {
  if (res.ok) return res.status === 204 ? null : res.json();
  const body = await res.json().catch(() => ({}));
  const remaining = res.headers.get('x-ratelimit-remaining');
  if ((res.status === 403 || res.status === 429) && remaining === '0') {
    const resetAt = new Date(Number(res.headers.get('x-ratelimit-reset')) * 1000);
    throw new GitHubError(
      `GitHub rate limit reached; resets at ${resetAt.toISOString()}${hasToken() ? '' : '. Add GITHUB_TOKEN for a higher limit.'}`,
      res.status,
      resetAt
    );
  }
  if (res.status === 401) throw new GitHubError('GitHub rejected GITHUB_TOKEN (expired or revoked?)', 401);
  throw new GitHubError(body.message || `GitHub request failed (${res.status})`, res.status);
}

export async function rest(path, params = {}) {
  const url = new URL(path.startsWith('http') ? path : API + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, v);
  return handle(await fetch(url, { headers: headers() }));
}

/** Follows `Link: rel="next"` up to `maxPages`. */
export async function restPaged(path, params = {}, maxPages = 3) {
  const out = [];
  let url = new URL(API + path);
  for (const [k, v] of Object.entries({ per_page: 100, ...params })) if (v !== undefined) url.searchParams.set(k, v);
  for (let page = 0; url && page < maxPages; page++) {
    const res = await fetch(url, { headers: headers() });
    const data = await handle(res);
    out.push(...data);
    const next = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') || '');
    url = next ? new URL(next[1]) : null;
  }
  return out;
}

export async function graphql(query, variables) {
  if (!hasToken()) throw new GitHubError('GraphQL needs GITHUB_TOKEN', 401);
  const res = await fetch(`${API}/graphql`, {
    method: 'POST',
    headers: { ...headers(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const data = await handle(res);
  if (data.errors?.length) throw new GitHubError(data.errors[0].message, 400);
  return data.data;
}
