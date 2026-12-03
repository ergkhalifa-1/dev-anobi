// `npm run db:copy` (target = ATLAS_URI in .env) or `npm run db:copy -- "<target MongoDB URI>"`
// Copies everything in your local database (MONGO_URI in .env, normally the
// one `npm run dev` runs) into another database, e.g. MongoDB Atlas for Render.
// Documents keep their ids; anything already in the target is left alone.
import 'dotenv/config';
import mongoose from 'mongoose';
import { resolveMongoUri } from './dnsfix.js';

const source = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/devx';
const target = (process.argv[2] || process.env.ATLAS_URI || '').trim();
const redact = (u) => u.replace(/\/\/[^@/]+@/, '//***@');

if (!target || !/^mongodb(\+srv)?:\/\//.test(target)) {
  console.error('Set ATLAS_URI in server/.env, or run: npm run db:copy -- "mongodb+srv://USER:PASSWORD@CLUSTER/devx?retryWrites=true&w=majority"');
  process.exit(1);
}
if (/<db_username>|<db_password>/.test(target)) {
  console.error('Replace <db_username> and <db_password> in ATLAS_URI with your Atlas database user (no < > brackets).');
  process.exit(1);
}
if (!/\.net\/[^/?]+/.test(target) && /^mongodb\+srv:/.test(target)) {
  console.error('Add the database name to the address: …mongodb.net/devx?retryWrites=true&w=majority');
  process.exit(1);
}
if (target === source) {
  console.error('The target is the same database as the source.');
  process.exit(1);
}

const targetUri = await resolveMongoUri(target).catch((err) => {
  console.error(err.message);
  process.exit(1);
});

// Short-lived records that shouldn't be copied.
const SKIP = new Set(['webhookdeliveries']);

const from = await mongoose.createConnection(source, { serverSelectionTimeoutMS: 5000 }).asPromise().catch((err) => {
  console.error(`Can't reach the local database (${redact(source)}). Is "npm run dev" running in server/?\n${err.message}`);
  process.exit(1);
});
const to = await mongoose.createConnection(targetUri, { serverSelectionTimeoutMS: 20000 }).asPromise().catch((err) => {
  console.error(`Can't reach the target database (${redact(target)}).\nCheck the username/password and that Atlas Network Access allows your IP.\n${err.message}`);
  process.exit(1);
});

console.log(`Copying ${redact(source)}  →  ${redact(target)}`);
const collections = (await from.db.listCollections().toArray()).map((c) => c.name).filter((n) => !n.startsWith('system.') && !SKIP.has(n));
for (const name of collections) {
  let docs = await from.db.collection(name).find().toArray();
  if (!docs.length) continue;
  if (name === 'users') {
    // Two-factor secrets are encrypted with this computer's MFA_ENCRYPTION_KEY, which the
    // hosted server doesn't have: copy accounts with two-factor off (turn it on again there).
    const hadMfa = docs.some((u) => u.mfa?.enabled);
    docs = docs.map((u) => ({ ...u, mfa: { enabled: false, secretEnc: '', pendingSecretEnc: '', backupCodeHashes: [], lastStep: -1 } }));
    if (hadMfa) console.log('  (two-factor is off in the copy: turn it on again in Dashboard → Security on the live site)');
  }
  let inserted = 0;
  try {
    const r = await to.db.collection(name).insertMany(docs, { ordered: false });
    inserted = r.insertedCount;
  } catch (err) {
    // Duplicate ids (already copied) are skipped; anything else is a real error.
    if (err.code !== 11000 && !err.writeErrors?.every((e) => e.code === 11000)) throw err;
    inserted = err.result?.insertedCount ?? err.insertedCount ?? 0;
  }
  console.log(`  ${name.padEnd(18)} ${String(inserted).padStart(4)} copied, ${docs.length - inserted} already there`);
}
await Promise.all([from.close(), to.close()]);
console.log('Done. Indexes are created by the app when it starts on Render.');
