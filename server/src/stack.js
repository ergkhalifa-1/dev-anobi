import { Profile, Project } from './models.js';

/**
 * Keeps the profile's tech stack in step with what's used elsewhere: any
 * technology added to a project's stack or a role's skills is added to the
 * profile stack (once; spelling variants like "nodejs" / "Node.js" match).
 * Only additions are copied, so removing an item from the stack by hand sticks.
 */

const MAX_STACK = 50;

// Canonical name for common spellings (keys are normalised, see keyOf).
const ALIASES = {
  node: 'Node.js', nodejs: 'Node.js', expressjs: 'Express', reactjs: 'React', nextjs: 'Next.js', vuejs: 'Vue',
  js: 'JavaScript', javascript: 'JavaScript', ts: 'TypeScript', typescript: 'TypeScript', html5: 'HTML', css3: 'CSS',
  mongo: 'MongoDB', mongodb: 'MongoDB', postgres: 'PostgreSQL', postgresql: 'PostgreSQL', mysql: 'MySQL',
  github: 'GitHub', gitlab: 'GitLab', tailwind: 'Tailwind CSS', tailwindcss: 'Tailwind CSS', ethersjs: 'Ethers.js',
  web3js: 'Web3.js', socketio: 'Socket.IO', githubactions: 'GitHub Actions', reactnative: 'React Native',
};

const AREA_OF = {};
const CANONICAL = {}; // normalised key -> proper spelling, for every known technology
const area = (name, list) =>
  list.forEach((t) => {
    AREA_OF[keyOf(t)] = name;
    CANONICAL[keyOf(t)] = t;
  });
function keyOf(name) {
  return String(name).toLowerCase().replace(/[\s._-]+/g, '');
}
area('Frontend', ['HTML', 'CSS', 'JavaScript', 'React', 'Next.js', 'Vue', 'Angular', 'Svelte', 'Tailwind CSS', 'Bootstrap', 'Sass', 'Redux', 'Vite', 'jQuery', 'Three.js']);
area('Backend', ['Node.js', 'Express', 'NestJS', 'Django', 'Flask', 'FastAPI', 'Spring', 'Laravel', 'PHP', 'GraphQL', 'REST', 'REST APIs', 'Socket.IO', 'JWT']);
area('Database', ['MongoDB', 'Mongoose', 'PostgreSQL', 'MySQL', 'SQLite', 'Redis', 'Firebase', 'Supabase', 'Prisma', 'SQL']);
area('Blockchain', ['Solidity', 'Hardhat', 'Ethers.js', 'Web3.js', 'Foundry', 'Truffle', 'Ethereum', 'Smart contracts']);
area('Language', ['TypeScript', 'Python', 'Java', 'Go', 'Rust', 'C', 'C++', 'C#', 'Kotlin', 'Swift', 'Dart', 'Ruby']);
area('DevOps', ['Docker', 'Kubernetes', 'AWS', 'GCP', 'Azure', 'Vercel', 'Netlify', 'Render', 'GitHub Actions', 'CI/CD', 'Nginx', 'Linux']);
area('Tools', ['Git', 'GitHub', 'GitLab', 'Figma', 'Postman', 'Jest', 'VS Code', 'npm']);
area('Mobile', ['React Native', 'Flutter', 'Android', 'iOS']);

/** Display name: canonical spelling when known, otherwise as typed (trimmed). */
const displayName = (name) => ALIASES[keyOf(name)] || CANONICAL[keyOf(name)] || String(name).trim().slice(0, 30);
const stackKey = (name) => keyOf(displayName(name));

/** Add technologies to the profile stack; returns the names actually added. */
export async function addToStack(names = []) {
  const wanted = names.map((n) => String(n || '').trim()).filter(Boolean);
  if (!wanted.length) return [];
  const profile = await Profile.findOne({ key: 'main' }).lean();
  const stack = profile?.stack || [];
  const have = new Set(stack.map((s) => stackKey(s.name)));
  const added = [];
  for (const raw of wanted) {
    const key = stackKey(raw);
    if (!key || have.has(key) || stack.length + added.length >= MAX_STACK) continue;
    have.add(key);
    added.push({ name: displayName(raw), area: AREA_OF[key] || 'Other' });
  }
  if (added.length) {
    await Profile.updateOne({ key: 'main' }, { $push: { stack: { $each: added } } }, { upsert: true });
    console.log(`[stack] added ${added.map((a) => a.name).join(', ')}`);
  }
  return added.map((a) => a.name);
}

/** Items in `next` that weren't in `prev` (by normalised name). */
export function newItems(prev = [], next = []) {
  const before = new Set(prev.map(stackKey));
  return next.filter((n) => !before.has(stackKey(n)));
}

/** All skills across a list of roles. */
export const skillsOf = (experience = []) => experience.flatMap((e) => e?.skills || []);

/** One-time catch-up for roles and projects saved before this existed. */
export async function backfillStack() {
  const profile = await Profile.findOne({ key: 'main' }).lean();
  if (!profile || profile.stackSynced) return;
  const projects = await Project.find({}, { stack: 1 }).lean();
  await addToStack([...skillsOf(profile.experience), ...projects.flatMap((p) => p.stack || [])]);
  await Profile.updateOne({ key: 'main' }, { $set: { stackSynced: true } });
}
