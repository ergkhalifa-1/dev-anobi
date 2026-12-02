import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// Contact link types; keep in sync with client/src/components/Contacts.jsx.
export const CONTACT_TYPES = [
  'linkedin', 'x', 'github', 'whatsapp', 'tiktok', 'instagram', 'facebook',
  'youtube', 'telegram', 'discord', 'phone', 'email', 'website', 'other',
];

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true }, // bcrypt, cost 12
    role: { type: String, enum: ['admin'], default: 'admin' },
    // Bumped on password change / "sign out everywhere": older sessions stop working.
    tokenVersion: { type: Number, default: 0 },
    // Two-factor sign-in (authenticator app). Secrets are AES-256-GCM encrypted.
    mfa: {
      enabled: { type: Boolean, default: false },
      secretEnc: { type: String, default: '' },
      pendingSecretEnc: { type: String, default: '' }, // during setup, until the first code is confirmed
      backupCodeHashes: { type: [String], default: [] },
      lastStep: { type: Number, default: -1 }, // last accepted 30s step (no code reuse)
    },
  },
  { timestamps: true }
);

const commentSchema = new Schema(
  {
    authorName: { type: String, required: true, trim: true, maxlength: 50 },
    text: { type: String, required: true, trim: true, maxlength: 280 },
    isOwner: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const postSchema = new Schema(
  {
    kind: { type: String, enum: ['post', 'project', 'lesson', 'repo', 'announcement'], default: 'post' },
    text: { type: String, default: '', maxlength: 2000 },
    tags: { type: [{ type: String, maxlength: 30 }], validate: [(v) => v.length <= 10, 'At most 10 tags'] },
    images: {
      type: [String],
      validate: [(v) => v.length <= 4, 'A post can have at most 4 images'],
    },
    pinned: { type: Boolean, default: false },
    project: { type: Schema.Types.ObjectId, ref: 'Project' },
    likes: [String], // anonymous visitor ids
    reposts: { type: Number, default: 0 },
    views: { type: Number, default: 0 },
    comments: [commentSchema],
  },
  { timestamps: true }
);

const projectSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, maxlength: 80 },
    summary: { type: String, required: true },
    stack: [String],
    // live = finished and available to use; in-progress = still being built.
    status: { type: String, enum: ['live', 'in-progress'], default: 'in-progress' },
    repoUrl: String,
    liveUrl: String, // live demo
    image: String,
    images: { type: [String], default: [] }, // demo screenshots (/uploads/…), max 4
    demoVideo: { type: String, default: '' }, // YouTube / Vimeo / Loom link
    featured: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const messageSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, trim: true, maxlength: 120 },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// Single document holding the public profile. Missing fields fall back to the
// client's defaults in client/src/config/profile.js.
const profileSchema = new Schema(
  {
    key: { type: String, default: 'main', unique: true },
    name: { type: String, trim: true, maxlength: 50 },
    handle: { type: String, trim: true, match: /^[A-Za-z0-9_]{1,15}$/ },
    bio: { type: String, trim: true, maxlength: 160 },
    location: { type: String, trim: true, maxlength: 30 },
    website: { type: String, trim: true, maxlength: 100 },
    websiteUrl: { type: String, trim: true, maxlength: 200 },
    avatar: String,
    banner: String,
    email: { type: String, trim: true, maxlength: 120 },
    githubUsername: { type: String, trim: true, maxlength: 39, match: /^$|^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/ },
    timezone: { type: String, trim: true, maxlength: 64 },
    joined: String,
    status: { label: { type: String, maxlength: 40 }, detail: { type: String, maxlength: 80 } },
    stats: [{ _id: false, value: { type: Number, min: 0 }, label: { type: String, maxlength: 20 } }],
    stack: [{ _id: false, name: { type: String, maxlength: 30 }, area: { type: String, maxlength: 30 } }],
    stackSynced: { type: Boolean, default: false }, // one-time catch-up from roles/projects done
    // Contact links (LinkedIn, X, WhatsApp…): a handle/number or a full https:// link.
    contacts: [
      {
        _id: false,
        type: { type: String, required: true, enum: CONTACT_TYPES },
        value: { type: String, required: true, trim: true, maxlength: 200 },
      },
    ],
    about: { type: String, trim: true, maxlength: 2000 },
    experience: [
      {
        _id: false,
        id: { type: String, required: true, maxlength: 40 },
        role: { type: String, required: true, trim: true, maxlength: 80 },
        company: { type: String, required: true, trim: true, maxlength: 80 },
        // Filled in from the company lookup (or typed); all optional.
        companyLogo: { type: String, default: '' }, // /uploads/… only
        companyUrl: { type: String, trim: true, maxlength: 200, default: '' },
        companyDescription: { type: String, trim: true, maxlength: 200, default: '' },
        companyIndustry: { type: String, trim: true, maxlength: 60, default: '' },
        type: { type: String, trim: true, maxlength: 30 }, // Full-time, Internship, Freelance…
        location: { type: String, trim: true, maxlength: 60 },
        start: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ }, // YYYY-MM
        end: { type: String, match: /^$|^\d{4}-(0[1-9]|1[0-2])$/ }, // empty = present
        description: { type: String, trim: true, maxlength: 1000 },
        skills: [{ type: String, trim: true, maxlength: 30 }],
      },
    ],
  },
  { timestamps: true }
);

export const Profile = model('Profile', profileSchema);

// ---------- GitHub ----------
const gitHubActivitySchema = new Schema({
  commitHash: { type: String, required: true, match: /^[0-9a-f]{40,64}$/ },
  commitMessage: { type: String, required: true, maxlength: 1000 },
  repositoryName: { type: String, required: true, maxlength: 140 }, // owner/repo
  repositoryUrl: { type: String, required: true },
  commitUrl: { type: String, required: true },
  authorName: { type: String, maxlength: 100 },
  authorUsername: { type: String, maxlength: 39 },
  pushedBy: { type: String, maxlength: 39 },
  authoredByOwner: { type: Boolean, default: true },
  branch: { type: String, maxlength: 255 },
  committedAt: { type: Date, required: true }, // UTC
  additions: { type: Number, default: null },
  deletions: { type: Number, default: null },
  private: { type: Boolean, default: false },
  source: { type: String, enum: ['webhook', 'sync'], required: true },
  syncedAt: { type: Date, default: Date.now },
});
gitHubActivitySchema.index({ commitHash: 1 }, { unique: true }); // no duplicate commits
gitHubActivitySchema.index({ committedAt: -1 });
gitHubActivitySchema.index({ repositoryName: 1, committedAt: -1 });

const gitHubRepoSchema = new Schema({
  fullName: { type: String, required: true, unique: true },
  name: String,
  description: String,
  url: String,
  language: String,
  languages: { type: Map, of: Number }, // bytes per language (token only)
  stars: Number,
  forks: Number,
  fork: Boolean,
  private: Boolean,
  archived: Boolean,
  defaultBranch: String,
  pushedAt: Date,
  syncedAt: { type: Date, default: Date.now },
});

// Singleton: settings + sync status + cached contribution calendar.
const gitHubStateSchema = new Schema({
  key: { type: String, default: 'main', unique: true },
  includePrivate: { type: Boolean, default: false },
  syncing: { type: Boolean, default: false },
  lastSyncAt: Date,
  lastSyncError: String,
  lastWebhookAt: Date,
  contributions: {
    source: String, // 'graphql' | 'commits'
    total: Number,
    days: [{ _id: false, date: String, count: Number }],
    fetchedAt: Date,
  },
});

// Webhook delivery ids, for idempotent processing (kept 30 days).
const webhookDeliverySchema = new Schema({
  deliveryId: { type: String, required: true, unique: true },
  event: String,
  receivedAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 30 },
});

export const GitHubActivity = model('GitHubActivity', gitHubActivitySchema);
export const GitHubRepo = model('GitHubRepo', gitHubRepoSchema);
export const GitHubState = model('GitHubState', gitHubStateSchema);
export const WebhookDelivery = model('WebhookDelivery', webhookDeliverySchema);
export const User = model('User', userSchema);
export const Post = model('Post', postSchema);
// Uploaded pictures (avatars, banners, post/project images, company logos).
// Stored in MongoDB so they live with the rest of the data; served at /uploads/<name>.
const imageSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, match: /^[\w-]+\.(jpg|png|gif|webp)$/ },
    contentType: { type: String, required: true, enum: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true },
  },
  { timestamps: true }
);
export const Image = model('Image', imageSchema);

export const Project = model('Project', projectSchema);
export const Message = model('Message', messageSchema);
