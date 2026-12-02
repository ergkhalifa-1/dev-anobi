import { GitHubActivity, GitHubRepo, GitHubState, Profile } from '../models.js';
import { graphql, hasToken, rest, restPaged } from './client.js';

const HISTORY_DAYS = 90;
const MAX_REPOS_FOR_COMMITS = 15;
const MAX_STAT_LOOKUPS = 25;

export async function getState() {
  return (
    (await GitHubState.findOne({ key: 'main' })) ||
    (await GitHubState.findOneAndUpdate({ key: 'main' }, {}, { upsert: true, new: true }))
  );
}

/** Configured GitHub username: admin settings (profile) first, then env. */
export async function getUsername() {
  const profile = await Profile.findOne({ key: 'main' }).lean();
  return (profile?.githubUsername || process.env.GITHUB_USERNAME || '').trim();
}

export async function getTimezone() {
  const profile = await Profile.findOne({ key: 'main' }).lean();
  return profile?.timezone || process.env.PORTFOLIO_TIMEZONE || 'UTC';
}

const isGitHubUrl = (u) => typeof u === 'string' && /^https:\/\/github\.com\//.test(u);
const firstLine = (s = '') => s.split('\n')[0];

/**
 * Insert commits idempotently: the unique commitHash index means re-delivered
 * webhooks or overlapping syncs never create duplicates. Returns inserted count.
 */
export async function upsertCommits(commits) {
  if (!commits.length) return 0;
  const ops = commits.map((c) => ({
    updateOne: {
      filter: { commitHash: c.commitHash },
      update: { $setOnInsert: c },
      upsert: true,
    },
  }));
  const res = await GitHubActivity.bulkWrite(ops, { ordered: false });
  return res.upsertedCount || 0;
}

/** Fill in additions/deletions (not included in push payloads or commit lists). */
export async function enrichStats(limit = MAX_STAT_LOOKUPS) {
  const pending = await GitHubActivity.find({ additions: null }).sort({ committedAt: -1 }).limit(limit).lean();
  for (const c of pending) {
    if (c.private && !hasToken()) continue;
    try {
      const detail = await rest(`/repos/${c.repositoryName}/commits/${c.commitHash}`);
      await GitHubActivity.updateOne(
        { _id: c._id },
        { additions: detail.stats?.additions ?? 0, deletions: detail.stats?.deletions ?? 0 }
      );
    } catch (err) {
      if (err.status === 403 || err.status === 429) break; // rate limited; try next sync
      if (err.status === 404 || err.status === 422) {
        await GitHubActivity.updateOne({ _id: c._id }, { additions: 0, deletions: 0 });
      }
    }
  }
}

async function syncRepos(username, includePrivate) {
  const raw =
    includePrivate && hasToken()
      ? await restPaged('/user/repos', { affiliation: 'owner', visibility: 'all', sort: 'pushed' })
      : await restPaged(`/users/${username}/repos`, { type: 'owner', sort: 'pushed' });

  const repos = raw.filter((r) => includePrivate || !r.private);
  for (const r of repos) {
    let languages;
    if (hasToken()) {
      languages = await rest(`/repos/${r.full_name}/languages`).catch(() => undefined);
    }
    await GitHubRepo.updateOne(
      { fullName: r.full_name },
      {
        // Only what the portfolio shows; no clone URLs, permissions, etc.
        name: r.name,
        description: r.description?.slice(0, 350) || '',
        url: r.html_url,
        language: r.language,
        ...(languages ? { languages } : {}),
        stars: r.stargazers_count,
        forks: r.forks_count,
        fork: r.fork,
        private: r.private,
        archived: r.archived,
        defaultBranch: r.default_branch,
        pushedAt: r.pushed_at,
        syncedAt: new Date(),
      },
      { upsert: true }
    );
  }
  // Drop repos that were deleted, renamed or made private-and-excluded.
  await GitHubRepo.deleteMany({ fullName: { $nin: repos.map((r) => r.full_name) } });
  return repos;
}

/** Historical commits from each repo's default branch (last 90 days). */
async function syncCommits(username, repos) {
  const since = new Date(Date.now() - HISTORY_DAYS * 864e5).toISOString();
  const candidates = repos
    .filter((r) => !r.fork && !r.archived && new Date(r.pushed_at) > new Date(since))
    .slice(0, MAX_REPOS_FOR_COMMITS);
  let inserted = 0;
  for (const r of candidates) {
    let list;
    try {
      list = await restPaged(`/repos/${r.full_name}/commits`, { since, sha: r.default_branch }, 2);
    } catch (err) {
      if (err.status === 409) continue; // empty repository
      throw err;
    }
    inserted += await upsertCommits(
      list
        .filter((c) => /^[0-9a-f]{40,64}$/.test(c.sha) && isGitHubUrl(c.html_url))
        .map((c) => ({
          commitHash: c.sha,
          commitMessage: (c.commit.message || '(no message)').slice(0, 1000),
          repositoryName: r.full_name,
          repositoryUrl: r.html_url,
          commitUrl: c.html_url,
          authorName: c.commit.author?.name?.slice(0, 100),
          authorUsername: c.author?.login,
          pushedBy: c.committer?.login || c.author?.login,
          authoredByOwner: (c.author?.login || '').toLowerCase() === username.toLowerCase(),
          branch: r.default_branch,
          committedAt: new Date(c.commit.author?.date || c.commit.committer?.date),
          private: r.private,
          source: 'sync',
        }))
    );
  }
  return inserted;
}

/** Contribution calendar via GraphQL (needs a token); else derived from stored commits. */
async function syncContributions(username) {
  if (hasToken()) {
    const data = await graphql(
      `query ($login: String!) {
        user(login: $login) {
          contributionsCollection {
            contributionCalendar {
              totalContributions
              weeks { contributionDays { date contributionCount } }
            }
          }
        }
      }`,
      { login: username }
    );
    const cal = data.user?.contributionsCollection?.contributionCalendar;
    if (cal) {
      return {
        source: 'graphql',
        total: cal.totalContributions,
        days: cal.weeks.flatMap((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount }))),
        fetchedAt: new Date(),
      };
    }
  }
  return contributionsFromCommits(username);
}

/** Fallback calendar: count of my own stored commits per day (portfolio timezone). */
export async function contributionsFromCommits() {
  const tz = await getTimezone();
  const since = new Date(Date.now() - 371 * 864e5);
  const rows = await GitHubActivity.aggregate([
    { $match: { authoredByOwner: true, committedAt: { $gte: since } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$committedAt', timezone: tz } }, count: { $sum: 1 } } },
  ]);
  const counts = new Map(rows.map((r) => [r._id, r.count]));
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz }); // YYYY-MM-DD
  const days = [];
  for (let i = 364; i >= 0; i--) {
    const date = fmt.format(new Date(Date.now() - i * 864e5));
    days.push({ date, count: counts.get(date) || 0 });
  }
  return { source: 'commits', total: days.reduce((s, d) => s + d.count, 0), days, fetchedAt: new Date() };
}

let running = null;
let retryTimer = null;

const NETWORK_RETRY_MS = 5 * 60e3;

/**
 * Retry automatically instead of waiting for the next scheduled sync:
 * just after a rate limit resets, or 5 minutes after a network failure.
 */
function scheduleRateLimitRetry(err) {
  if (retryTimer) return;
  const networkError = !err.status && (err.name === 'TypeError' || /fetch failed|ECONN|ETIMEDOUT|ENOTFOUND/i.test(err.message));
  let delay;
  if (err.resetAt) delay = Math.max(0, err.resetAt.getTime() - Date.now()) + 15_000;
  else if (networkError) delay = NETWORK_RETRY_MS;
  else return;
  if (delay > 2 * 3600e3) return; // the regular schedule will handle it
  const why = err.resetAt ? 'after the rate limit resets' : 'GitHub was unreachable';
  console.log(`[github] will retry at ${new Date(Date.now() + delay).toISOString()} (${why})`);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    runSync('rate-limit-retry').catch(() => {});
  }, delay);
  retryTimer.unref();
}

/** Full reconciliation. Concurrent calls share one run. */
export function runSync(reason = 'manual') {
  if (running) return running;
  running = (async () => {
    const username = await getUsername();
    if (!username) return { skipped: 'No GitHub username configured' };
    const state = await getState();
    await GitHubState.updateOne({ key: 'main' }, { syncing: true });
    const started = Date.now();
    try {
      const repos = await syncRepos(username, state.includePrivate);
      const inserted = await syncCommits(username, repos);
      const contributions = await syncContributions(username).catch(() => contributionsFromCommits());
      await GitHubState.updateOne(
        { key: 'main' },
        { lastSyncAt: new Date(), lastSyncError: '', contributions, syncing: false }
      );
      enrichStats().catch(() => {});
      console.log(`[github] ${reason} sync: ${repos.length} repos, ${inserted} new commits (${Date.now() - started}ms)`);
      return { repos: repos.length, inserted };
    } catch (err) {
      await GitHubState.updateOne({ key: 'main' }, { lastSyncError: err.message, syncing: false });
      console.error(`[github] ${reason} sync failed: ${err.message}`);
      scheduleRateLimitRetry(err);
      throw err;
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

export const isSyncing = () => Boolean(running);

/** Initial sync on boot (if stale) plus scheduled reconciliation for missed webhooks. */
export async function startScheduler() {
  const minutes = Math.max(15, Number(process.env.GITHUB_SYNC_INTERVAL_MINUTES) || 360);
  await GitHubState.updateOne({ key: 'main' }, { syncing: false }, { upsert: true }); // clear stale flag
  const state = await getState();
  const stale = !state.lastSyncAt || Date.now() - state.lastSyncAt.getTime() > minutes * 60e3;
  if (stale) setTimeout(() => runSync('initial').catch(() => {}), 5000).unref();
  setInterval(() => runSync('scheduled').catch(() => {}), minutes * 60e3).unref();
}

export { firstLine, isGitHubUrl };
