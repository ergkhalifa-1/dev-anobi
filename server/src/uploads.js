import { Router, raw } from 'express';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireAdmin } from './auth.js';

export const UPLOAD_DIR = fileURLToPath(new URL('../uploads', import.meta.url));
mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_BYTES = 5 * 1024 * 1024;

/** Identify the image type from its first bytes rather than trusting the header. */
export function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 6).toString('ascii').match(/^GIF8[79]a$/)) return 'gif';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

/** Save an already-sniffed image buffer; returns its public /uploads URL. */
export function saveImage(buf, ext) {
  const name = `${Date.now()}-${randomBytes(8).toString('hex')}.${ext}`;
  writeFileSync(join(UPLOAD_DIR, name), buf);
  return `/uploads/${name}`;
}

const router = Router();

/**
 * POST /api/uploads with the raw image as the body (Content-Type: image/*).
 * Admin only. Returns { url } for use in a post's `images`.
 */
router.post('/uploads', requireAdmin, raw({ type: 'image/*', limit: MAX_BYTES }), (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    return res.status(400).json({ error: 'Send the image as the request body with an image/* Content-Type' });
  }
  const ext = sniff(req.body);
  if (!ext) return res.status(415).json({ error: 'Only JPEG, PNG, GIF and WebP images are allowed' });
  res.status(201).json({ url: saveImage(req.body, ext) });
});

export default router;
