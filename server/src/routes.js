import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { User, Post, Project, Message, Profile, GitHubRepo, CONTACT_TYPES } from './models.js';
import { getUsername } from './github/sync.js';
import { signToken, optionalAuth, requireAdmin } from './auth.js';
import { addToStack, newItems, skillsOf } from './stack.js';

const router = Router();

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Shape a post for the client without leaking visitor ids. */
function toClientPost(post, visitorId) {
  const p = post.toObject ? post.toObject() : post;
  return {
    ...p,
    id: p._id,
    likeCount: p.likes?.length || 0,
    liked: visitorId ? p.likes?.includes(visitorId) : false,
    likes: undefined,
  };
}

/** Only accept images this server stored (see uploads.js), max 4. */
function cleanImages(images) {
  if (!Array.isArray(images)) return [];
  return images.filter((u) => typeof u === 'string' && /^\/uploads\/[\w-]+\.(jpg|png|gif|webp)$/.test(u)).slice(0, 4);
}

// ---------- Auth ----------
// Slow down password guessing: 10 failed sign-ins per IP per 15 minutes.
const LOGIN_WINDOW_MS = 15 * 60e3;
const LOGIN_MAX_FAILS = 10;
const loginFails = new Map(); // ip -> { count, until }

router.post(
  '/auth/login',
  wrap(async (req, res) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const entry = loginFails.get(ip);
    if (entry && entry.until > now && entry.count >= LOGIN_MAX_FAILS) {
      const minutes = Math.ceil((entry.until - now) / 60e3);
      return res.status(429).json({ error: `Too many sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` });
    }
    const { email, password } = req.body || {};
    const user = await User.findOne({ email: String(email || '').toLowerCase().trim() });
    if (!user || user.role !== 'admin' || !(await bcrypt.compare(String(password || ''), user.passwordHash))) {
      const fresh = !entry || entry.until <= now;
      loginFails.set(ip, { count: fresh ? 1 : entry.count + 1, until: fresh ? now + LOGIN_WINDOW_MS : entry.until });
      if (loginFails.size > 5000) loginFails.clear();
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    loginFails.delete(ip);
    res.json({ token: signToken(user), user: { email: user.email, role: user.role } });
  })
);

router.get('/auth/me', requireAdmin, (req, res) => res.json({ user: req.user }));

// ---------- Posts ----------
router.get(
  '/posts',
  wrap(async (req, res) => {
    const filter = {};
    if (req.query.kind) filter.kind = req.query.kind;
    if (req.query.q) filter.text = { $regex: String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    const posts = await Post.find(filter).populate('project').sort({ pinned: -1, createdAt: -1 }).limit(100);
    res.json(posts.map((p) => toClientPost(p, req.query.visitor)));
  })
);

router.get(
  '/posts/:id',
  wrap(async (req, res) => {
    const post = await Post.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } }, { new: true }).populate('project');
    if (!post) return res.status(404).json({ error: 'Post not found' });
    res.json(toClientPost(post, req.query.visitor));
  })
);

router.post(
  '/posts',
  requireAdmin,
  wrap(async (req, res) => {
    const { kind, text = '', tags, pinned, project } = req.body || {};
    const images = cleanImages(req.body?.images);
    if (!text.trim() && !images.length) return res.status(400).json({ error: 'A post needs text or at least one image' });
    const post = await Post.create({ kind, text, tags, images, pinned, project: project || undefined });
    res.status(201).json(toClientPost(await post.populate('project')));
  })
);

router.patch(
  '/posts/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const allowed = ['kind', 'text', 'tags', 'images', 'pinned', 'project'];
    const update = Object.fromEntries(Object.entries(req.body || {}).filter(([k]) => allowed.includes(k)));
    if ('images' in update) update.images = cleanImages(update.images);
    const post = await Post.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true }).populate('project');
    if (!post) return res.status(404).json({ error: 'Post not found' });
    res.json(toClientPost(post));
  })
);

router.delete(
  '/posts/:id',
  requireAdmin,
  wrap(async (req, res) => {
    await Post.findByIdAndDelete(req.params.id);
    res.status(204).end();
  })
);

router.post(
  '/posts/:id/like',
  wrap(async (req, res) => {
    const visitor = String(req.body?.visitor || '').slice(0, 64);
    if (!visitor) return res.status(400).json({ error: 'visitor id required' });
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    const op = post.likes.includes(visitor) ? '$pull' : '$addToSet';
    const updated = await Post.findByIdAndUpdate(req.params.id, { [op]: { likes: visitor } }, { new: true });
    res.json({ liked: op === '$addToSet', likeCount: updated.likes.length });
  })
);

router.post(
  '/posts/:id/comments',
  optionalAuth,
  wrap(async (req, res) => {
    const { authorName, text } = req.body || {};
    if (!text?.trim()) return res.status(400).json({ error: 'Comment text required' });
    const isOwner = req.user?.role === 'admin';
    const post = await Post.findByIdAndUpdate(
      req.params.id,
      { $push: { comments: { authorName: isOwner ? 'owner' : authorName || 'Visitor', text, isOwner } } },
      { new: true, runValidators: true }
    );
    if (!post) return res.status(404).json({ error: 'Post not found' });
    res.status(201).json(post.comments.at(-1));
  })
);

router.delete(
  '/posts/:id/comments/:commentId',
  requireAdmin,
  wrap(async (req, res) => {
    await Post.findByIdAndUpdate(req.params.id, { $pull: { comments: { _id: req.params.commentId } } });
    res.status(204).end();
  })
);

// ---------- Projects ----------
router.get(
  '/projects',
  wrap(async (_req, res) => {
    res.json(await Project.find().sort({ featured: -1, createdAt: -1 }));
  })
);

const HTTP_URL = /^https?:\/\/[^\s]+$/i;
export const PROJECT_STATUSES = ['live', 'in-progress'];
// Older status names, accepted from older clients and converted on startup.
export const LEGACY_STATUS = { shipped: 'live', building: 'in-progress', paused: 'in-progress' };
// Same patterns the client uses to build the embed player.
const VIDEO_URL =
  /^https:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/|(?:www\.)?vimeo\.com\/|(?:www\.)?loom\.com\/(?:share|embed)\/)[\w-]+/i;

/** Whitelist and validate project fields; returns { data } or { error }. */
function cleanProject(body = {}, partial = false) {
  const data = {};
  const str = (k, max) => {
    if (body[k] === undefined) return;
    data[k] = String(body[k] ?? '').trim().slice(0, max);
  };
  str('name', 80);
  str('summary', 280);
  str('repoUrl', 300);
  str('liveUrl', 300);
  str('demoVideo', 300);
  if (body.status !== undefined) {
    const status = LEGACY_STATUS[body.status] || body.status;
    if (!PROJECT_STATUSES.includes(status)) return { error: 'Status must be Live or In Progress' };
    data.status = status;
  }
  if (body.stack !== undefined) {
    if (!Array.isArray(body.stack)) return { error: 'Stack must be a list' };
    data.stack = [...new Set(body.stack.map((s) => String(s).trim().slice(0, 30)).filter(Boolean))].slice(0, 12);
  }
  if (body.images !== undefined) {
    if (!Array.isArray(body.images) || body.images.length > 4) return { error: 'Up to 4 demo pictures' };
    if (body.images.some((u) => !UPLOAD_URL.test(u))) return { error: 'Demo pictures must be uploaded images' };
    data.images = body.images;
  }
  if (body.featured !== undefined) data.featured = Boolean(body.featured);

  if (!partial || 'name' in data) if (!data.name) return { error: 'Project name is required' };
  if (!partial || 'summary' in data) if (!data.summary) return { error: 'Add a short summary' };
  for (const k of ['repoUrl', 'liveUrl']) {
    if (data[k] && !HTTP_URL.test(data[k])) return { error: `${k === 'repoUrl' ? 'Repository' : 'Live demo'} link must start with http:// or https://` };
  }
  if (data.demoVideo && !VIDEO_URL.test(data.demoVideo)) return { error: 'Demo video must be a YouTube, Vimeo or Loom link' };
  return { data };
}

const slugify = (s) =>
  s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'project';

router.post(
  '/projects',
  requireAdmin,
  wrap(async (req, res) => {
    const { data, error } = cleanProject(req.body);
    if (error) return res.status(400).json({ error });
    const base = slugify(data.name);
    let slug = base;
    for (let i = 2; await Project.exists({ slug }); i++) slug = `${base}-${i}`;
    const project = await Project.create({ ...data, slug });
    await addToStack(project.stack);
    res.status(201).json(project);
  })
);

router.patch(
  '/projects/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const { data, error } = cleanProject(req.body, true);
    if (error) return res.status(400).json({ error });
    const before = await Project.findById(req.params.id).lean();
    if (!before) return res.status(404).json({ error: 'Project not found' });
    const project = await Project.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
    if (!project) return res.status(404).json({ error: 'Project not found' });
    if (data.stack) await addToStack(newItems(before.stack, data.stack));
    res.json(project);
  })
);

router.delete(
  '/projects/:id',
  requireAdmin,
  wrap(async (req, res) => {
    await Project.findByIdAndDelete(req.params.id);
    res.status(204).end();
  })
);

// ---------- Profile ----------
const UPLOAD_URL = /^\/uploads\/[\w-]+\.(jpg|png|gif|webp)$/;
const PROFILE_FIELDS = [
  'name', 'handle', 'bio', 'location', 'website', 'websiteUrl', 'avatar', 'banner',
  'email', 'githubUsername', 'joined', 'status', 'stats', 'stack', 'timezone', 'about', 'experience', 'contacts',
];

function isValidTimezone(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// Profile stats named like these are counted live, not typed in.
const AUTO_STAT = /^\s*(projects?|repos?|repositories|github repos(itories)?)\s*$/i;

/**
 * Stats shown on the profile: Projects (projects in the portfolio) and
 * Repositories (repos synced from GitHub) are counted live; the rest
 * (e.g. "Years coding") are the ones typed in Edit profile.
 */
async function liveStats(saved = []) {
  const manual = saved.filter((s) => !AUTO_STAT.test(s.label || ''));
  const [projects, repos, username] = await Promise.all([Project.countDocuments(), GitHubRepo.countDocuments(), getUsername()]);
  const auto = [{ value: projects, label: projects === 1 ? 'Project' : 'Projects', auto: true }];
  if (username) auto.push({ value: repos, label: repos === 1 ? 'Repository' : 'Repositories', auto: true });
  return [...auto, ...manual].slice(0, 4);
}

async function toClientProfile(doc) {
  const { _id, __v, key, createdAt, stackSynced, ...rest } = doc ? doc.toObject() : {};
  return { ...rest, stats: await liveStats(rest.stats) };
}

router.get(
  '/profile',
  wrap(async (_req, res) => res.json(await toClientProfile(await Profile.findOne({ key: 'main' }))))
);

router.patch(
  '/profile',
  requireAdmin,
  wrap(async (req, res) => {
    const update = Object.fromEntries(Object.entries(req.body || {}).filter(([k]) => PROFILE_FIELDS.includes(k)));
    for (const k of ['avatar', 'banner']) {
      // Only images uploaded to this server, or empty to remove.
      if (k in update && update[k] && !UPLOAD_URL.test(update[k])) {
        return res.status(400).json({ error: `${k} must be an uploaded image` });
      }
    }
    if (update.websiteUrl && !/^https?:\/\//i.test(update.websiteUrl)) {
      return res.status(400).json({ error: 'Website must start with http:// or https://' });
    }
    if (update.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(update.email)) {
      return res.status(400).json({ error: 'Enter a valid contact email' });
    }
    if (update.timezone && !isValidTimezone(update.timezone)) {
      return res.status(400).json({ error: 'Unknown timezone (use an IANA name like Africa/Accra)' });
    }
    if (update.joined && Number.isNaN(Date.parse(update.joined))) {
      return res.status(400).json({ error: 'Joined date is not a valid date' });
    }
    if ('experience' in update) {
      if (!Array.isArray(update.experience) || update.experience.length > 30) {
        return res.status(400).json({ error: 'Experience must be a list of up to 30 roles' });
      }
      const bad = update.experience.find((e) => e?.end && e.start && e.end < e.start);
      if (bad) return res.status(400).json({ error: `“${bad.role}”: end date is before the start date` });
      const badLogo = update.experience.find((e) => e?.companyLogo && !UPLOAD_URL.test(e.companyLogo));
      if (badLogo) return res.status(400).json({ error: `“${badLogo.company}”: logo must be an uploaded image` });
      const badUrl = update.experience.find((e) => e?.companyUrl && !/^https?:\/\/[^\s]+$/i.test(e.companyUrl));
      if (badUrl) return res.status(400).json({ error: `“${badUrl.company}”: website must start with http:// or https://` });
      update.experience = update.experience.map((e) => ({ ...e, skills: (e.skills || []).slice(0, 15) }));
    }
    if ('contacts' in update) {
      if (!Array.isArray(update.contacts) || update.contacts.length > 12) {
        return res.status(400).json({ error: 'Up to 12 contact links' });
      }
      const contacts = [];
      for (const c of update.contacts) {
        const type = String(c?.type || '');
        const value = String(c?.value || '').trim();
        if (!CONTACT_TYPES.includes(type)) return res.status(400).json({ error: 'Unknown contact type' });
        if (!value || value.length > 200) return res.status(400).json({ error: 'Each contact link needs a value (max 200 characters)' });
        // Only plain handles/numbers or web links: no javascript:, data: etc.
        if (value.includes(':') && !/^https?:\/\/[^\s]+$/i.test(value)) {
          return res.status(400).json({ error: 'Links must start with http:// or https://' });
        }
        contacts.push({ type, value });
      }
      update.contacts = contacts;
    }
    if (Array.isArray(update.stack)) update.stack = update.stack.slice(0, 50);
    if (Array.isArray(update.stats)) {
      // Only typed-in stats are stored; Projects / Repositories are always counted live.
      update.stats = update.stats
        .filter((s) => !s?.auto && !AUTO_STAT.test(s?.label || ''))
        .map(({ value, label }) => ({ value, label }))
        .slice(0, 2);
    }
    const before = 'experience' in update ? await Profile.findOne({ key: 'main' }).lean() : null;
    let doc = await Profile.findOneAndUpdate({ key: 'main' }, { $set: update }, { new: true, upsert: true, runValidators: true });
    if ('experience' in update) {
      // Newly added role skills join the tech stack.
      const added = await addToStack(newItems(skillsOf(before?.experience), skillsOf(update.experience)));
      if (added.length) doc = await Profile.findOne({ key: 'main' });
    }
    res.json(await toClientProfile(doc));
  })
);

// ---------- Contact ----------
router.post(
  '/contact',
  wrap(async (req, res) => {
    const { name, email, body } = req.body || {};
    if (!name?.trim() || !email?.includes('@') || !body?.trim()) {
      return res.status(400).json({ error: 'Name, a valid email and a message are required' });
    }
    await Message.create({ name, email, body });
    res.status(201).json({ ok: true });
  })
);

router.get(
  '/contact',
  requireAdmin,
  wrap(async (_req, res) => res.json(await Message.find().sort({ createdAt: -1 }).limit(500)))
);

router.patch(
  '/contact/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const msg = await Message.findByIdAndUpdate(req.params.id, { read: Boolean(req.body?.read) }, { new: true });
    if (!msg) return res.status(404).json({ error: 'Message not found' });
    res.json(msg);
  })
);

router.delete(
  '/contact/:id',
  requireAdmin,
  wrap(async (req, res) => {
    await Message.findByIdAndDelete(req.params.id);
    res.status(204).end();
  })
);

export default router;
