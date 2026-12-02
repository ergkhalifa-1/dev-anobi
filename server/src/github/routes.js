import { Router, json, raw } from 'express';
import { requireAdmin } from '../auth.js';
import { GitHubActivity, GitHubRepo, GitHubState, Profile } from '../models.js';
import { hasToken } from './client.js';
import { contributionsFromCommits, getState, getTimezone, getUsername, isSyncing, runSync } from './sync.js';
import { webhookHandler } from './webhook.js';

const router = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Signature verification needs the exact raw bytes, so this route parses its own body.
router.post('/github/webhook', raw({ type: '*/*', limit: '5mb' }), wrap(webhookHandler));

const publicCommit = (c) => ({
  id: c._id,
  commitHash: c.commitHash,
  shortHash: c.commitHash.slice(0, 7),
  commitMessage: c.commitMessage,
  repositoryName: c.repositoryName,
  repositoryUrl: c.repositoryUrl,
  commitUrl: c.commitUrl,
  authorName: c.authorName,
  authorUsername: c.authorUsername,
  pushedBy: c.pushedBy,
  authoredByOwner: c.authoredByOwner,
  branch: c.branch,
  committedAt: c.committedAt,
  additions: c.additions,
  deletions: c.deletions,
});

/** Paginated commit history: ?page=1&limit=20&repo=owner/name */
router.get(
  '/github/commits',
  wrap(async (req, res) => {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const page = Math.max(1, Number(req.query.page) || 1);
    const filter = {};
    if (typeof req.query.repo === 'string' && req.query.repo) filter.repositoryName = req.query.repo;
    const [items, total] = await Promise.all([
      GitHubActivity.find(filter).sort({ committedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      GitHubActivity.countDocuments(filter),
    ]);
    res.json({ items: items.map(publicCommit), page, limit, total, hasMore: page * limit < total });
  })
);

/** Everything the GitHub dashboard needs in one call. */
router.get(
  '/github/summary',
  wrap(async (_req, res) => {
    const [username, timezone, state] = await Promise.all([getUsername(), getTimezone(), getState()]);
    if (!username) return res.json({ connected: false });

    const repos = await GitHubRepo.find().lean();
    const since90 = new Date(Date.now() - 90 * 864e5);
    const [active, recent] = await Promise.all([
      GitHubActivity.aggregate([
        { $match: { committedAt: { $gte: since90 } } },
        { $group: { _id: '$repositoryName', commits: { $sum: 1 }, last: { $max: '$committedAt' } } },
        { $sort: { commits: -1 } },
        { $limit: 5 },
      ]),
      GitHubActivity.find().sort({ committedAt: -1 }).limit(5).lean(),
    ]);

    // Language breakdown: bytes when the token gave us per-repo languages, else primary language counts.
    const langTotals = {};
    let byBytes = false;
    for (const r of repos.filter((r) => !r.fork)) {
      if (r.languages && Object.keys(r.languages).length) {
        byBytes = true;
        for (const [lang, bytes] of Object.entries(r.languages)) langTotals[lang] = (langTotals[lang] || 0) + bytes;
      } else if (r.language && !byBytes) {
        langTotals[r.language] = (langTotals[r.language] || 0) + 1;
      }
    }
    const langSum = Object.values(langTotals).reduce((a, b) => a + b, 0) || 1;
    const languages = Object.entries(langTotals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, v]) => ({ name, percent: Math.round((v / langSum) * 1000) / 10 }));

    const contributions = state.contributions?.days?.length ? state.contributions : await contributionsFromCommits();

    res.json({
      connected: true,
      username,
      profileUrl: `https://github.com/${username}`,
      timezone,
      sync: {
        syncing: isSyncing(),
        lastSyncAt: state.lastSyncAt,
        lastSyncError: state.lastSyncError || null,
        lastWebhookAt: state.lastWebhookAt,
      },
      contributions: { source: contributions.source, total: contributions.total, days: contributions.days },
      repoStats: {
        count: repos.length,
        stars: repos.reduce((s, r) => s + (r.stars || 0), 0),
        forks: repos.reduce((s, r) => s + (r.forks || 0), 0),
        commitsStored: await GitHubActivity.estimatedDocumentCount(),
      },
      repos: repos
        .sort((a, b) => new Date(b.pushedAt) - new Date(a.pushedAt))
        .map(({ fullName, name, description, url, language, stars, forks, fork, archived, private: priv, pushedAt }) => ({
          fullName, name, description, url, language, stars, forks, fork, archived, private: priv, pushedAt,
        })),
      mostActive: active.map((a) => ({ repositoryName: a._id, commits: a.commits, lastCommitAt: a.last })),
      recentCommits: recent.map(publicCommit),
      languages: languages.map((l) => ({ ...l, basis: byBytes ? 'bytes' : 'repositories' })),
    });
  })
);

// ---------- Admin ----------
router.get(
  '/github/settings',
  requireAdmin,
  wrap(async (req, res) => {
    const state = await getState();
    res.json({
      username: await getUsername(),
      timezone: await getTimezone(),
      includePrivate: state.includePrivate,
      tokenConfigured: hasToken(), // never the token itself
      webhookSecretConfigured: Boolean(process.env.GITHUB_WEBHOOK_SECRET),
      webhookPath: '/api/github/webhook',
      publicUrl: process.env.PUBLIC_URL || '',
      syncIntervalMinutes: Math.max(15, Number(process.env.GITHUB_SYNC_INTERVAL_MINUTES) || 360),
      sync: {
        syncing: isSyncing(),
        lastSyncAt: state.lastSyncAt,
        lastSyncError: state.lastSyncError || null,
        lastWebhookAt: state.lastWebhookAt,
      },
    });
  })
);

router.put(
  '/github/settings',
  requireAdmin,
  json({ limit: '10kb' }),
  wrap(async (req, res) => {
    const { username, includePrivate } = req.body || {};
    if (username !== undefined) {
      if (typeof username !== 'string' || !/^$|^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(username.trim())) {
        return res.status(400).json({ error: 'Enter a valid GitHub username' });
      }
      const previous = await getUsername();
      await Profile.findOneAndUpdate({ key: 'main' }, { githubUsername: username.trim() }, { upsert: true });
      if (previous.toLowerCase() !== username.trim().toLowerCase()) {
        // Different account: clear cached data so nothing from the old one lingers.
        await Promise.all([
          GitHubActivity.deleteMany({}),
          GitHubRepo.deleteMany({}),
          GitHubState.updateOne({ key: 'main' }, { $unset: { contributions: 1, lastSyncAt: 1 } }),
        ]);
      }
    }
    if (includePrivate !== undefined) {
      if (includePrivate && !hasToken()) {
        return res.status(400).json({ error: 'Private repositories need GITHUB_TOKEN on the server' });
      }
      await GitHubState.updateOne({ key: 'main' }, { includePrivate: Boolean(includePrivate) }, { upsert: true });
      if (!includePrivate) {
        await Promise.all([GitHubActivity.deleteMany({ private: true }), GitHubRepo.deleteMany({ private: true })]);
      }
    }
    runSync('settings').catch(() => {});
    res.json({ ok: true });
  })
);

router.post(
  '/github/sync',
  requireAdmin,
  wrap(async (_req, res) => {
    if (!(await getUsername())) return res.status(400).json({ error: 'Set a GitHub username first' });
    const already = isSyncing();
    runSync('manual').catch(() => {});
    res.status(202).json({ ok: true, alreadyRunning: already });
  })
);

export default router;
