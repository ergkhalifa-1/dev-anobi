import { createHmac, timingSafeEqual } from 'node:crypto';
import { GitHubState, WebhookDelivery } from '../models.js';
import { enrichStats, getState, getUsername, isGitHubUrl, runSync, upsertCommits } from './sync.js';

/** Constant-time check of X-Hub-Signature-256 against the raw request body. */
export function verifySignature(rawBody, header, secret) {
  if (!secret || typeof header !== 'string' || !header.startsWith('sha256=')) return false;
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`);
  const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const SHA = /^[0-9a-f]{40,64}$/;
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : undefined);

/** Validates a push payload and maps it to GitHubActivity documents. */
export function commitsFromPush(payload, username) {
  const repo = payload?.repository;
  if (!repo || typeof repo.full_name !== 'string' || !isGitHubUrl(repo.html_url)) {
    throw Object.assign(new Error('Invalid push payload: repository'), { status: 400 });
  }
  if (typeof payload.ref !== 'string' || !Array.isArray(payload.commits)) {
    throw Object.assign(new Error('Invalid push payload: ref/commits'), { status: 400 });
  }
  if (!payload.ref.startsWith('refs/heads/') || payload.deleted) return { repo, commits: [] }; // tags, branch deletes
  const branch = payload.ref.slice('refs/heads/'.length);
  const me = username.toLowerCase();
  const pushedBy = str(payload.pusher?.name, 39) || str(payload.sender?.login, 39);

  const commits = payload.commits
    .filter((c) => c && SHA.test(c.id) && isGitHubUrl(c.url) && !Number.isNaN(Date.parse(c.timestamp)))
    .map((c) => ({
      commitHash: c.id,
      commitMessage: str(c.message, 1000) || '(no message)',
      repositoryName: repo.full_name,
      repositoryUrl: repo.html_url,
      commitUrl: c.url,
      authorName: str(c.author?.name, 100),
      authorUsername: str(c.author?.username, 39),
      pushedBy,
      authoredByOwner: (c.author?.username || '').toLowerCase() === me,
      branch: branch.slice(0, 255),
      committedAt: new Date(c.timestamp), // stored as UTC
      private: Boolean(repo.private),
      source: 'webhook',
    }));
  return { repo, commits };
}

export async function webhookHandler(req, res) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!secret) return res.status(503).json({ error: 'GITHUB_WEBHOOK_SECRET is not configured' });
  if (!Buffer.isBuffer(req.body) || !verifySignature(req.body, req.get('x-hub-signature-256'), secret)) {
    return res.status(401).json({ error: 'Invalid signature' });
  }

  const event = req.get('x-github-event');
  const deliveryId = req.get('x-github-delivery');
  if (!event || !deliveryId || deliveryId.length > 100) return res.status(400).json({ error: 'Missing GitHub headers' });

  let payload;
  try {
    payload = JSON.parse(req.body.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Body is not JSON' });
  }

  // Idempotency: each delivery is processed once (GitHub redeliveries reuse the id).
  try {
    await WebhookDelivery.create({ deliveryId, event });
  } catch (err) {
    if (err.code === 11000) return res.status(200).json({ ok: true, duplicate: true });
    throw err;
  }

  if (event === 'ping') return res.json({ ok: true, pong: true });
  if (event !== 'push') return res.status(202).json({ ok: true, ignored: event });

  try {
    const username = await getUsername();
    if (!username) return res.status(202).json({ ok: true, ignored: 'no GitHub username configured' });

    const { repo, commits } = commitsFromPush(payload, username);
    const owner = (repo.owner?.login || repo.owner?.name || '').toLowerCase();
    const sender = (payload.sender?.login || '').toLowerCase();
    if (owner !== username.toLowerCase() && sender !== username.toLowerCase()) {
      return res.status(202).json({ ok: true, ignored: 'repository not owned or pushed by the portfolio owner' });
    }
    const state = await getState();
    if (repo.private && !state.includePrivate) {
      return res.status(202).json({ ok: true, ignored: 'private repositories are not enabled' });
    }

    const inserted = await upsertCommits(commits);
    await GitHubState.updateOne({ key: 'main' }, { lastWebhookAt: new Date() });
    res.status(200).json({ ok: true, received: commits.length, inserted });

    // After responding: stats lookup, and a full sync if GitHub truncated the list (>20 commits).
    enrichStats(10).catch(() => {});
    if (Number(payload.size) > commits.length) runSync('webhook-backfill').catch(() => {});
  } catch (err) {
    // Let GitHub retry/redeliver: forget this delivery id.
    await WebhookDelivery.deleteOne({ deliveryId }).catch(() => {});
    if (err.status === 400) return res.status(400).json({ error: err.message });
    throw err;
  }
}
