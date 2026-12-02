import { Router, raw } from 'express';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireAdmin } from './auth.js';
import { rateLimit } from './security.js';
import { Image } from './models.js';

/** Where uploads used to be written; only read now, to import old files. */
export const UPLOAD_DIR = fileURLToPath(new URL('../uploads', import.meta.url));

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };
const NAME = /^[\w-]+\.(jpg|png|gif|webp)$/;

/** Identify the image type from its first bytes rather than trusting the header. */
export function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 6).toString('ascii').match(/^GIF8[79]a$/)) return 'gif';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

/** Save an already-sniffed image in MongoDB; resolves to its public /uploads URL. */
export async function saveImage(buf, ext) {
  const name = `${Date.now()}-${randomBytes(8).toString('hex')}.${ext}`;
  await Image.create({ name, contentType: TYPES[ext], size: buf.length, data: buf });
  return `/uploads/${name}`;
}

/**
 * One-time import of pictures uploaded before images moved into MongoDB.
 * Files keep their names, so URLs already saved in profiles/posts still work.
 * The files are left on disk; delete server/uploads yourself once you're happy.
 */
export async function importLegacyUploads() {
  if (!existsSync(UPLOAD_DIR)) return;
  const files = readdirSync(UPLOAD_DIR).filter((f) => NAME.test(f));
  if (!files.length) return;
  const have = new Set((await Image.find({ name: { $in: files } }, { name: 1 }).lean()).map((i) => i.name));
  let imported = 0;
  for (const name of files.filter((f) => !have.has(f))) {
    const buf = readFileSync(join(UPLOAD_DIR, name));
    const ext = sniff(buf);
    if (!ext || buf.length > MAX_BYTES) continue;
    await Image.updateOne(
      { name },
      { $setOnInsert: { name, contentType: TYPES[ext], size: buf.length, data: buf } },
      { upsert: true }
    );
    imported++;
  }
  if (imported) console.log(`[uploads] imported ${imported} picture(s) from server/uploads into MongoDB`);
}

const router = Router();

/** GET /uploads/:name: serve a picture from MongoDB. Names are unique and never reused. */
export async function serveImage(req, res, next) {
  try {
    if (!NAME.test(req.params.name)) return res.status(404).end();
    if (req.headers['if-none-match'] === `"${req.params.name}"`) return res.status(304).end();
    const img = await Image.findOne({ name: req.params.name }).lean();
    if (!img) return res.status(404).end();
    res.set({
      'Content-Type': img.contentType,
      'Content-Length': img.size,
      'Cache-Control': 'public, max-age=2592000, immutable',
      ETag: `"${img.name}"`,
      'X-Content-Type-Options': 'nosniff',
    });
    // lean() gives a BSON Binary (whose .buffer is a Uint8Array of just this image).
    res.end(Buffer.isBuffer(img.data) ? img.data : Buffer.from(img.data.buffer));
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/uploads with the raw image as the body (Content-Type: image/*).
 * Admin only. Returns { url } for use in posts, projects and the profile.
 */
const uploadLimit = rateLimit({ name: 'uploads', windowMs: 10 * 60e3, max: 60 });

router.post('/uploads', uploadLimit, requireAdmin, raw({ type: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'], limit: MAX_BYTES }), async (req, res, next) => {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    return res.status(400).json({ error: 'Send the image as the request body with an image/* Content-Type' });
  }
  const ext = sniff(req.body);
  if (!ext) return res.status(415).json({ error: 'Only JPEG, PNG, GIF and WebP images are allowed' });
  try {
    res.status(201).json({ url: await saveImage(req.body, ext) });
  } catch (err) {
    next(err);
  }
});

export default router;
