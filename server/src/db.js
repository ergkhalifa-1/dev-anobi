import mongoose from 'mongoose';
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DATA_DIR = fileURLToPath(new URL('../.data/db', import.meta.url));
// Optional pre-downloaded binary (avoids mongodb-memory-server's own download).
const LOCAL_BINARY = fileURLToPath(
  new URL(`../.data/bin/mongod${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url)
);
let embedded = null;

/**
 * Connects to MONGO_URI. In development, if nothing is listening there, falls
 * back to an embedded MongoDB (mongodb-memory-server) that persists to
 * server/.data/db. Set USE_EMBEDDED_DB=false to disable the fallback.
 */
export async function connectDb() {
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/devx';
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
    return { uri, embedded: false };
  } catch (err) {
    const allowEmbedded = process.env.NODE_ENV !== 'production' && process.env.USE_EMBEDDED_DB !== 'false';
    if (!allowEmbedded) throw friendly(err, uri);
  }

  let MongoMemoryServer;
  try {
    ({ MongoMemoryServer } = await import('mongodb-memory-server'));
  } catch {
    throw friendly(new Error('connection refused'), uri, true);
  }

  console.log(`MongoDB not reachable at ${redact(uri)}; starting embedded MongoDB (data in server/.data/db)…`);
  mkdirSync(DATA_DIR, { recursive: true });
  embedded = await MongoMemoryServer.create({
    instance: { dbPath: DATA_DIR, storageEngine: 'wiredTiger', dbName: 'devx' },
    ...(existsSync(LOCAL_BINARY) ? { binary: { systemBinary: LOCAL_BINARY } } : {}),
  });
  const embeddedUri = embedded.getUri('devx');
  await mongoose.connect(embeddedUri);
  return { uri: embeddedUri, embedded: true };
}

export async function disconnectDb() {
  await mongoose.disconnect();
  if (embedded) await embedded.stop({ doCleanup: false });
}

function redact(uri) {
  return uri.replace(/\/\/[^@/]+@/, '//***@');
}

function friendly(err, uri, noEmbedded = false) {
  const lines = [
    `Could not connect to MongoDB at ${redact(uri)} (${err.cause?.code || err.code || err.message}).`,
    'Fix one of these:',
    '  • Install/start MongoDB Community Server locally, or',
    '  • Put a MongoDB Atlas connection string in server/.env as MONGO_URI',
  ];
  if (noEmbedded) lines.push('  • Or run `npm install` in server/ to enable the embedded dev database');
  const e = new Error(lines.join('\n'));
  e.friendly = true;
  return e;
}
