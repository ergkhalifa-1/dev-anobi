import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { User, Post, Project } from './models.js';
import { connectDb, disconnectDb } from './db.js';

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

/** Creates the admin account (from env) and sample content if the DB is empty. */
export async function seedDatabase() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
    await User.findOneAndUpdate({ email: ADMIN_EMAIL.toLowerCase() }, { passwordHash, role: 'admin' }, { upsert: true });
    console.log(`Admin account ready: ${ADMIN_EMAIL}`);
  } else {
    console.warn('ADMIN_EMAIL / ADMIN_PASSWORD not set in .env; skipping admin account.');
  }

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

// Run directly: `npm run seed`
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await connectDb();
    await seedDatabase();
  } catch (err) {
    console.error(err.friendly ? err.message : err);
    process.exitCode = 1;
  } finally {
    await disconnectDb().catch(() => {});
  }
}
