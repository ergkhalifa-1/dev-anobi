import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import routes from './routes.js';
import authRoutes from './authRoutes.js';
import uploads, { importLegacyUploads, serveImage } from './uploads.js';
import github from './github/routes.js';
import companies from './companies.js';
import { startScheduler } from './github/sync.js';
import { connectDb, disconnectDb } from './db.js';
import { ensureAdmin, migrateProjectStatuses, seedDatabase } from './seed.js';
import { backfillStack } from './stack.js';
import { checkEnvironment, csrfGuard, rateLimit, sanitizeInput, securityHeaders } from './security.js';

const isProd = process.env.NODE_ENV === 'production';
const { PORT = 5000, CLIENT_ORIGIN = 'http://localhost:5173' } = process.env;
const ORIGINS = CLIENT_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean);

// ---------- Refuse to start with unsafe settings ----------
const env = checkEnvironment();
for (const w of env.warnings) console.warn(`[security] ${w}`);
if (env.problems.length) {
  for (const p of env.problems) console.error(`[security] ${p}`);
  if (isProd || !process.env.JWT_SECRET) {
    console.error('Fix the settings above (server/.env locally, or Environment on your host, e.g. Render), then start again.');
    process.exit(1);
  }
}

const app = express();
app.disable('x-powered-by'); // don't advertise the framework
// Behind a reverse proxy/host (Render, Railway, Nginx…) set TRUST_PROXY=1 so
// rate limits see the visitor's IP instead of the proxy's.
app.set('trust proxy', process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY : 'loopback');

app.use(securityHeaders);
// CORS: only our own site may call the API from a browser.
app.use(
  cors({
    origin: (origin, cb) => cb(null, !origin || ORIGINS.includes(origin)),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
    maxAge: 600,
  })
);
app.use(sanitizeInput); // query strings (bodies are cleaned after parsing below)
app.use('/api', rateLimit({ name: 'api', windowMs: 60e3, max: 300 })); // overall per-IP cap
app.use('/api', csrfGuard(ORIGINS));

// Pictures live in MongoDB (Image collection), served at /uploads/<name>.
app.get('/uploads/:name', rateLimit({ name: 'images', windowMs: 60e3, max: 600 }), serveImage);
// Mounted before express.json: uploads and the GitHub webhook need raw bodies.
app.use('/api', uploads);
app.use('/api', github);
app.use(express.json({ limit: '1mb', strict: true }));
app.use(sanitizeInput);

app.get('/api/health', (_req, res) => res.json({ ok: true, db: mongoose.connection.readyState === 1 }));
app.use('/api', authRoutes);
app.use('/api', companies);
app.use('/api', routes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// ---------- The website ----------
const DIST = fileURLToPath(new URL('../../client/dist', import.meta.url));
if (isProd && existsSync(DIST)) {
  // Production: serve the built site from here (same origin as the API).
  app.use(
    express.static(DIST, {
      index: false,
      dotfiles: 'deny',
      setHeaders: (res, file) => {
        // Hashed build files never change; index.html must always be fresh.
        res.setHeader('Cache-Control', /[\\/]assets[\\/]/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    })
  );
  // Page addresses get the app; anything that looks like a file (has an
  // extension) or a dotfile (/.env, /.git/…) and wasn't found above is a 404.
  app.get(/^(?!\/api\/|\/uploads\/)(?!.*\/\.)(?!.*\.[a-z0-9]+$).*$/i, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(`${DIST}/index.html`);
  });
} else {
  // Development: the site runs on Vite; send browsers that open the API there.
  app.get('/', (_req, res) => res.redirect(ORIGINS[0]));
}

app.use((_req, res) => res.status(404).type('text/plain').send('Not found'));

// ---------- Errors: never leak internals ----------
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That is too large to upload' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  const status = err.name === 'ValidationError' || err.name === 'CastError' ? 400 : 500;
  if (status === 500) console.error(err);
  const message = status === 500 ? 'Server error' : err.name === 'CastError' ? 'Invalid value' : err.message;
  res.status(status).json({ error: message });
});

try {
  const { embedded } = await connectDb();
  // The embedded dev DB starts empty, so seed it automatically.
  if (embedded) await seedDatabase();
  // Hosted (e.g. Render, no shell): create the admin from ADMIN_EMAIL/ADMIN_PASSWORD
  // if it doesn't exist yet. An existing account is never changed here.
  else await ensureAdmin();
  await migrateProjectStatuses();
  await importLegacyUploads();
  await backfillStack();
  await startScheduler();
  app.listen(PORT, () => console.log(`DevX API on http://localhost:${PORT}${embedded ? ' (embedded MongoDB)' : ''}${isProd ? ' [production]' : ''}`));
} catch (err) {
  console.error(err.friendly ? err.message : err);
  process.exit(1);
}

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    await disconnectDb().catch(() => {});
    process.exit(0);
  });
}
