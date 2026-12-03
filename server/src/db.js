import mongoose from 'mongoose';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { resolveMongoUri } from './dnsfix.js';

const DATA_DIR = fileURLToPath(new URL('../.data/db', import.meta.url));
const LOG_FILE = fileURLToPath(new URL('../.data/mongod.log', import.meta.url));
// Pre-downloaded MongoDB server binary (see README).
const LOCAL_BINARY = fileURLToPath(
  new URL(`../.data/bin/mongod${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url)
);
let embedded = null; // mongodb-memory-server instance (only when no local binary)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const devFallbackAllowed = () => process.env.NODE_ENV !== 'production' && process.env.USE_EMBEDDED_DB !== 'false';

/** Is something accepting connections on host:port? Answers in well under a second. */
function portOpen(port, host = '127.0.0.1', timeout = 700) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const done = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeout, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

/**
 * Start the bundled mongod as its own background process. It is not tied to the
 * API, so `node --watch` restarts don't stop it: the API reconnects in about a
 * second instead of waiting for a fresh database start. Stop it with `npm run db:stop`.
 */
async function startLocalMongod(port) {
  mkdirSync(DATA_DIR, { recursive: true });
  for (let attempt = 1; attempt <= 3; attempt++) {
    const child = spawn(
      LOCAL_BINARY,
      ['--port', String(port), '--dbpath', DATA_DIR, '--bind_ip', '127.0.0.1', '--logpath', LOG_FILE, '--logappend'],
      { detached: true, stdio: 'ignore', windowsHide: true }
    );
    child.unref();
    let exited = false;
    child.once('exit', () => (exited = true));
    for (let i = 0; i < 60 && !exited; i++) {
      if (await portOpen(port)) return true;
      await sleep(500);
    }
    // Usually the previous mongod still releasing the data folder; try again shortly.
    await sleep(2000);
  }
  return false;
}

/**
 * Connects to MONGO_URI. In development, when MONGO_URI points at this machine
 * and nothing is running there, starts the bundled MongoDB (data in
 * server/.data/db) at that address so the API, Compass and mongosh all share it.
 * Set USE_EMBEDDED_DB=false to disable this.
 */
export async function connectDb() {
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/devx';
  const target = localTarget(uri);
  let started = false;

  if (target.port && devFallbackAllowed() && existsSync(LOCAL_BINARY) && !(await portOpen(target.port))) {
    console.log(`Starting local MongoDB on 127.0.0.1:${target.port} (data in server/.data/db)…`);
    started = await startLocalMongod(target.port);
    if (started) console.log('Local MongoDB is running; it stays up across API restarts (stop it with `npm run db:stop`).');
    else console.warn(`Local MongoDB did not start; see ${LOG_FILE}`);
  }

  try {
    const connectUri = await resolveMongoUri(uri);
    await mongoose.connect(connectUri, { serverSelectionTimeoutMS: uri.startsWith('mongodb+srv://') ? 20000 : 3000 });
    return { uri, embedded: started };
  } catch (err) {
    if (!devFallbackAllowed()) throw friendly(err, uri);
  }

  // Last resort: mongodb-memory-server (downloads a binary if none is bundled).
  let MongoMemoryServer;
  try {
    ({ MongoMemoryServer } = await import('mongodb-memory-server'));
  } catch {
    throw friendly(new Error('connection refused'), uri, true);
  }
  console.log(`MongoDB not reachable at ${redact(uri)}; starting embedded MongoDB (data in server/.data/db)…`);
  mkdirSync(DATA_DIR, { recursive: true });
  embedded = await MongoMemoryServer.create({
    instance: { dbPath: DATA_DIR, storageEngine: 'wiredTiger', dbName: target.dbName },
    ...(existsSync(LOCAL_BINARY) ? { binary: { systemBinary: LOCAL_BINARY } } : {}),
  });
  const embeddedUri = embedded.getUri(target.dbName);
  await mongoose.connect(embeddedUri);
  console.log(`Embedded MongoDB ready at ${embeddedUri}`);
  return { uri: embeddedUri, embedded: true };
}

export async function disconnectDb() {
  await mongoose.disconnect();
  if (embedded) await embedded.stop({ doCleanup: false });
}

/** Port and database name from a local mongodb:// URI; port is undefined for remote hosts. */
function localTarget(uri) {
  try {
    const u = new URL(uri);
    const dbName = decodeURIComponent(u.pathname.replace(/^\//, '')) || 'devx';
    const local = u.protocol === 'mongodb:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) && !uri.includes(',');
    return { dbName, port: local ? Number(u.port || 27017) : undefined };
  } catch {
    return { dbName: 'devx', port: undefined };
  }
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
