import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import routes from './routes.js';
import uploads, { importLegacyUploads, serveImage } from './uploads.js';
import github from './github/routes.js';
import companies from './companies.js';
import { startScheduler } from './github/sync.js';
import { connectDb, disconnectDb } from './db.js';
import { migrateProjectStatuses, seedDatabase } from './seed.js';
import { backfillStack } from './stack.js';

const { PORT = 5000, CLIENT_ORIGIN = 'http://localhost:5173' } = process.env;

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN.split(',') }));
// Pictures live in MongoDB (Image collection); same /uploads/<name> URLs as before.
app.get('/uploads/:name', serveImage);
// Mounted before express.json: uploads and the GitHub webhook need raw bodies.
app.use('/api', uploads);
app.use('/api', github);
app.use(express.json({ limit: '1mb' }));

// The API has no pages; send anyone who opens it in a browser to the site.
app.get('/', (_req, res) => res.redirect(CLIENT_ORIGIN.split(',')[0]));

app.get('/api/health', (_req, res) => res.json({ ok: true, db: mongoose.connection.readyState === 1 }));
app.use('/api', companies);
app.use('/api', routes);

app.use((err, _req, res, _next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Image is larger than 5 MB' });
  const status = err.name === 'ValidationError' || err.name === 'CastError' ? 400 : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Server error' : err.message });
});

try {
  const { embedded } = await connectDb();
  // The embedded dev DB starts empty, so seed it automatically.
  if (embedded) await seedDatabase();
  await migrateProjectStatuses();
  await importLegacyUploads();
  await backfillStack();
  await startScheduler();
  app.listen(PORT, () => console.log(`DevX API on http://localhost:${PORT}${embedded ? ' (embedded MongoDB)' : ''}`));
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
