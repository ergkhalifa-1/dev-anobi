import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { User, Post, Project } from './models.js';
import { connectDb, disconnectDb } from './db.js';
import { strongPassword } from './security.js';

const hoursAgo = (h) => new Date(Date.now() - h * 3600_000);

/** Convert projects saved with the old statuses to Live / In Progress (safe to run every start). */
export async function migrateProjectStatuses() {
  const live = await Project.updateMany({ status: 'shipped' }, { $set: { status: 'live' } });
  const wip = await Project.updateMany(
    { $or: [{ status: { $in: ['building', 'paused'] } }, { status: { $exists: false } }] },
    { $set: { status: 'in-progress' } }
  );
  const changed = live.modifiedCount + wip.modifiedCount;
  if (changed) console.log(`[projects] converted ${changed} project status(es) to Live / In Progress`);
}

/**
 * Admin account from ADMIN_EMAIL / ADMIN_PASSWORD. Creates it if missing; an
 * existing password is only replaced with `npm run admin:reset` (so a password
 * changed on the site isn't silently overwritten). Weak passwords are refused.
 */
export async function ensureAdmin({ reset = false } = {}) {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    console.warn('ADMIN_EMAIL / ADMIN_PASSWORD not set in .env; skipping admin account.');
    return;
  }
  const email = ADMIN_EMAIL.toLowerCase().trim();
  if (/@example\.(com|org|net)$/.test(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('ADMIN_EMAIL is a sample/placeholder address. Use your real email. Admin not saved.');
    process.exitCode = 1;
    return;
  }
  const existing = await User.findOne({ email });
  if (existing && !reset) {
    console.log(`Admin account exists: ${email} (password unchanged; use npm run admin:reset to replace it)`);
    return;
  }
  if (!strongPassword(ADMIN_PASSWORD)) {
    console.error('ADMIN_PASSWORD is too weak: use 12+ characters with 3 of lower case, upper case, numbers, symbols. Admin not saved.');
    process.exitCode = 1;
    return;
  }
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  await User.updateOne(
    { email },
    { $set: { passwordHash, role: 'admin' }, $inc: { tokenVersion: existing ? 1 : 0 } }, // reset signs out every device
    { upsert: true }
  );
  console.log(existing ? `Admin password reset: ${email} (all sessions signed out)` : `Admin account created: ${email}`);
  console.log('Tip: you can now remove ADMIN_PASSWORD from server/.env; the hashed password is stored in the database.');
}

/** Creates the admin account (from env) and sample content if the DB is empty. */
export async function seedDatabase() {
  await ensureAdmin();

  if ((await Post.countDocuments()) > 0) return;

  const [api, chain] = await Project.create([
    {
      name: 'DevX API',
      slug: 'devx-api',
      summary: 'Express + MongoDB backend powering this portfolio: JWT auth, posts, projects and analytics.',
      stack: ['Node.js', 'Express', 'MongoDB'],
      status: 'in-progress',
      featured: true,
    },
    {
      name: 'ChainLedger',
      slug: 'chainledger',
      summary: 'Solidity escrow contracts with a React dApp front end and Hardhat test suite.',
      stack: ['Solidity', 'Hardhat', 'React'],
      status: 'live',
      featured: true,
    },
  ]);

  await Post.create([
    {
      kind: 'announcement',
      pinned: true,
      text: 'Welcome to DevX, my developer portfolio. Projects, lessons and build logs, all in one timeline. Pinned so you see it first.',
      createdAt: hoursAgo(240),
    },
    {
      kind: 'project',
      project: api._id,
      text: 'Shipped JWT auth and role-based routes for the DevX API today. Next up: image uploads and analytics.',
      tags: ['nodejs', 'backend'],
      createdAt: hoursAgo(5),
    },
    {
      kind: 'lesson',
      text: 'Lesson learned: always index the fields you sort by in MongoDB. One compound index took a feed query from 380ms to 9ms.',
      tags: ['mongodb'],
      createdAt: hoursAgo(26),
    },
    {
      kind: 'project',
      project: chain._id,
      text: 'ChainLedger v1 is live on testnet. 42 Hardhat tests, 100% branch coverage on the escrow contract.',
      tags: ['solidity', 'web3'],
      createdAt: hoursAgo(72),
    },
  ]);
  console.log('Seeded sample projects and posts.');
}

// Run directly: `npm run seed` (or `npm run admin:reset` to replace the admin password)
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await connectDb();
    if (process.argv.includes('--reset-admin')) await ensureAdmin({ reset: true });
    else await seedDatabase();
  } catch (err) {
    console.error(err.friendly ? err.message : err);
    process.exitCode = 1;
  } finally {
    await disconnectDb().catch(() => {});
  }
}
