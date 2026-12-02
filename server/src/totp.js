import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Two-factor sign-in with authenticator apps (TOTP, RFC 6238: 30-second,
 * 6-digit codes, SHA-1, as used by Google/Microsoft Authenticator and Authy).
 * Secrets are stored encrypted with MFA_ENCRYPTION_KEY (AES-256-GCM).
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30;

export function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(str) {
  const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** 6-digit code for a given 30-second step. */
export function totpAt(secretBase32, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', base32Decode(secretBase32)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const num = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(num).padStart(6, '0');
}

export const currentStep = (now = Date.now()) => Math.floor(now / 1000 / STEP);

/**
 * Checks a code, allowing one step of clock drift either way. Returns the
 * matching step (to block replays) or null.
 */
export function verifyTotp(secretBase32, code, lastUsedStep = -1, now = Date.now()) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const step = currentStep(now);
  for (const s of [step, step - 1, step + 1]) {
    if (s <= lastUsedStep) continue; // already used: no replays
    const expected = Buffer.from(totpAt(secretBase32, s));
    if (timingSafeEqual(expected, Buffer.from(c))) return s;
  }
  return null;
}

export const newSecret = () => base32Encode(randomBytes(20)); // 160-bit, as RFC 4226 recommends

export function otpauthUrl(secret, account, issuer = 'DevX Portfolio') {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP}`;
}

// ---------- Encryption of stored secrets ----------
function key() {
  const k = process.env.MFA_ENCRYPTION_KEY || '';
  if (k.length < 32) return null;
  return createHash('sha256').update(k).digest(); // 32-byte AES key
}

export const mfaAvailable = () => Boolean(key());

export function encrypt(text) {
  const k = key();
  if (!k) throw new Error('MFA_ENCRYPTION_KEY is not set on the server');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', k, iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

export function decrypt(payload) {
  const k = key();
  if (!k) throw new Error('MFA_ENCRYPTION_KEY is not set on the server');
  const [iv, tag, data] = String(payload).split('.').map((s) => Buffer.from(s, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', k, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

// ---------- Backup codes ----------
const hashCode = (c) => createHash('sha256').update(c.replace(/[^a-z0-9]/gi, '').toLowerCase()).digest('hex');

/** 8 single-use backup codes like "k7f3-9xq2"; store only the hashes. */
export function newBackupCodes() {
  const codes = Array.from({ length: 8 }, () => {
    const s = base32Encode(randomBytes(5)).toLowerCase().slice(0, 8);
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
  return { codes, hashes: codes.map(hashCode) };
}

/** Index of the matching backup code hash, or -1. */
export function matchBackupCode(hashes = [], code = '') {
  const h = Buffer.from(hashCode(code));
  return hashes.findIndex((x) => x.length === h.length && timingSafeEqual(Buffer.from(x), h));
}
