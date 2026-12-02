import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { User } from './models.js';
import { clearSessionCookie, requireAdmin, setSessionCookie, SESSION_HOURS } from './auth.js';
import { rateLimit, strongPassword } from './security.js';
import { decrypt, encrypt, matchBackupCode, mfaAvailable, newBackupCodes, newSecret, otpauthUrl, verifyTotp } from './totp.js';

/**
 * Admin sign-in, sessions and two-factor (authenticator app) routes.
 *   POST /auth/login              email + password (+ 6-digit or backup code when 2FA is on)
 *   POST /auth/logout             end this browser's session
 *   POST /auth/logout-all         end every session (all devices)
 *   GET  /auth/me                 who is signed in
 *   POST /auth/password           change password (ends other sessions)
 *   POST /auth/mfa/setup|enable|disable|backup-codes
 */

const router = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const BCRYPT_COST = 12;

// A dummy hash so unknown emails take as long as real ones (no account probing by timing).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_COST);

// ---------- Brute-force protection ----------
// Failed attempts per IP and per account; 10 failures lock that IP/account for 15 minutes.
const WINDOW_MS = 15 * 60e3;
const MAX_FAILS = 10;
const fails = new Map(); // key -> { count, until }

function lockedFor(key) {
  const f = fails.get(key);
  return f && f.until > Date.now() && f.count >= MAX_FAILS ? Math.ceil((f.until - Date.now()) / 60e3) : 0;
}
function recordFail(key) {
  const now = Date.now();
  const f = fails.get(key);
  const fresh = !f || f.until <= now;
  fails.set(key, { count: fresh ? 1 : f.count + 1, until: fresh ? now + WINDOW_MS : f.until });
  if (fails.size > 10_000) fails.clear();
}
const tooMany = (res, minutes) =>
  res.status(429).json({ error: `Too many sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` });

// Overall cap on the sign-in endpoint, on top of the failure lockout.
const loginLimit = rateLimit({ name: 'login', windowMs: 15 * 60e3, max: 30 });
const sensitiveLimit = rateLimit({ name: 'account-settings', windowMs: 15 * 60e3, max: 20 });

router.post(
  '/auth/login',
  loginLimit,
  wrap(async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase().trim().slice(0, 120) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().slice(0, 20) : '';
    const ipKey = `ip:${req.ip}`;
    const acctKey = `acct:${email}`;
    const wait = lockedFor(ipKey) || lockedFor(acctKey);
    if (wait) return tooMany(res, wait);

    const user = email ? await User.findOne({ email }) : null;
    const ok = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
    if (!user || user.role !== 'admin' || !ok) {
      recordFail(ipKey);
      recordFail(acctKey);
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (user.mfa?.enabled) {
      if (!code) return res.status(401).json({ mfaRequired: true, error: 'Enter the 6-digit code from your authenticator app.' });
      let accepted = false;
      if (/^\d{6}$/.test(code.replace(/\s/g, ''))) {
        const step = verifyTotp(decrypt(user.mfa.secretEnc), code, user.mfa.lastStep);
        if (step !== null) {
          // Atomic: only one request can claim this step (no reuse even in parallel).
          const claimed = await User.updateOne({ _id: user._id, 'mfa.lastStep': { $lt: step } }, { $set: { 'mfa.lastStep': step } });
          accepted = claimed.modifiedCount === 1;
        }
      } else {
        const i = matchBackupCode(user.mfa.backupCodeHashes, code);
        if (i >= 0) {
          const hash = user.mfa.backupCodeHashes[i];
          const used = await User.updateOne({ _id: user._id }, { $pull: { 'mfa.backupCodeHashes': hash } });
          accepted = used.modifiedCount === 1; // each backup code works once
        }
      }
      if (!accepted) {
        recordFail(ipKey);
        recordFail(acctKey);
        return res.status(401).json({ mfaRequired: true, error: 'That code is not valid. Check the time on your phone and try again.' });
      }
    }

    fails.delete(ipKey);
    fails.delete(acctKey);
    // Transparently upgrade older/weaker hashes to the current cost.
    if (bcrypt.getRounds(user.passwordHash) < BCRYPT_COST) {
      await User.updateOne({ _id: user._id }, { passwordHash: await bcrypt.hash(password, BCRYPT_COST) });
    }
    setSessionCookie(res, user);
    res.json({ ok: true, user: { email: user.email, mfaEnabled: Boolean(user.mfa?.enabled) }, sessionHours: SESSION_HOURS });
  })
);

router.post('/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.post(
  '/auth/logout-all',
  requireAdmin,
  wrap(async (req, res) => {
    await User.updateOne({ _id: req.account._id }, { $inc: { tokenVersion: 1 } });
    clearSessionCookie(res);
    res.json({ ok: true });
  })
);

router.get('/auth/me', requireAdmin, (req, res) =>
  res.json({
    user: {
      email: req.account.email,
      mfaEnabled: Boolean(req.account.mfa?.enabled),
      backupCodesLeft: req.account.mfa?.backupCodeHashes?.length || 0,
      mfaAvailable: mfaAvailable(),
    },
  })
);

/** Re-check the password (and 2FA code when on) before sensitive changes. */
async function confirmIdentity(req, { needCode }) {
  const user = await User.findById(req.account._id);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!(await bcrypt.compare(password, user.passwordHash))) return { error: 'Current password is incorrect' };
  if (needCode && user.mfa?.enabled) {
    const code = String(req.body?.code || '');
    const step = verifyTotp(decrypt(user.mfa.secretEnc), code, user.mfa.lastStep);
    if (step === null) return { error: 'Enter a current 6-digit code from your authenticator app' };
    await User.updateOne({ _id: user._id }, { 'mfa.lastStep': step });
  }
  return { user };
}

router.post(
  '/auth/password',
  requireAdmin,
  sensitiveLimit,
  wrap(async (req, res) => {
    const { user, error } = await confirmIdentity(req, { needCode: false });
    if (error) return res.status(400).json({ error });
    const next = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!strongPassword(next)) {
      return res.status(400).json({ error: 'Use at least 12 characters with 3 of: lower case, upper case, numbers, symbols.' });
    }
    if (await bcrypt.compare(next, user.passwordHash)) return res.status(400).json({ error: 'Choose a password you haven’t used here' });
    user.passwordHash = await bcrypt.hash(next, BCRYPT_COST);
    user.tokenVersion = (user.tokenVersion || 0) + 1; // signs out every other device
    await user.save();
    setSessionCookie(res, user); // keep this browser signed in
    res.json({ ok: true });
  })
);

// ---------- Two-factor setup ----------
router.post(
  '/auth/mfa/setup',
  requireAdmin,
  sensitiveLimit,
  wrap(async (req, res) => {
    if (!mfaAvailable()) return res.status(503).json({ error: 'Set MFA_ENCRYPTION_KEY in server/.env first (npm run secrets).' });
    const { user, error } = await confirmIdentity(req, { needCode: false });
    if (error) return res.status(400).json({ error });
    if (user.mfa?.enabled) return res.status(400).json({ error: 'Two-factor sign-in is already on' });
    const secret = newSecret();
    await User.updateOne({ _id: user._id }, { 'mfa.pendingSecretEnc': encrypt(secret) });
    res.json({ secret, otpauthUrl: otpauthUrl(secret, user.email) });
  })
);

router.post(
  '/auth/mfa/enable',
  requireAdmin,
  sensitiveLimit,
  wrap(async (req, res) => {
    const user = await User.findById(req.account._id);
    if (!user.mfa?.pendingSecretEnc) return res.status(400).json({ error: 'Start the setup first' });
    const secret = decrypt(user.mfa.pendingSecretEnc);
    const step = verifyTotp(secret, req.body?.code);
    if (step === null) return res.status(400).json({ error: 'That code doesn’t match. Make sure your phone’s clock is set automatically.' });
    const { codes, hashes } = newBackupCodes();
    await User.updateOne(
      { _id: user._id },
      { mfa: { enabled: true, secretEnc: user.mfa.pendingSecretEnc, pendingSecretEnc: '', backupCodeHashes: hashes, lastStep: step } }
    );
    res.json({ ok: true, backupCodes: codes }); // shown once
  })
);

router.post(
  '/auth/mfa/disable',
  requireAdmin,
  sensitiveLimit,
  wrap(async (req, res) => {
    const { user, error } = await confirmIdentity(req, { needCode: true });
    if (error) return res.status(400).json({ error });
    await User.updateOne({ _id: user._id }, { mfa: { enabled: false, secretEnc: '', pendingSecretEnc: '', backupCodeHashes: [], lastStep: -1 } });
    res.json({ ok: true });
  })
);

router.post(
  '/auth/mfa/backup-codes',
  requireAdmin,
  sensitiveLimit,
  wrap(async (req, res) => {
    const { user, error } = await confirmIdentity(req, { needCode: true });
    if (error) return res.status(400).json({ error });
    if (!user.mfa?.enabled) return res.status(400).json({ error: 'Turn on two-factor sign-in first' });
    const { codes, hashes } = newBackupCodes();
    await User.updateOne({ _id: user._id }, { 'mfa.backupCodeHashes': hashes });
    res.json({ backupCodes: codes });
  })
);

export default router;
