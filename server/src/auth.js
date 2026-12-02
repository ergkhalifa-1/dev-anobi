import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { User } from './models.js';
import { SESSION_COOKIE } from './security.js';

/**
 * Roles: anyone without a valid admin session is a public visitor. Visitors can
 * read everything public, like posts, comment and send a contact message.
 * Every create/update/delete and all settings require `requireAdmin`.
 *
 * Sessions are a signed JWT in an httpOnly, SameSite=Strict cookie (JavaScript
 * on the page can't read it, other sites can't send it). A Bearer header is
 * still accepted for scripts/tests. Tokens carry the account's tokenVersion so
 * a password change or "sign out everywhere" revokes all older sessions.
 */

export const SESSION_HOURS = 24;
const JWT_OPTIONS = { algorithm: 'HS256', expiresIn: `${SESSION_HOURS}h`, issuer: 'devx', audience: 'devx-admin' };

export function signToken(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role, ver: user.tokenVersion || 0 }, process.env.JWT_SECRET, JWT_OPTIONS);
}

export function setSessionCookie(res, user) {
  res.cookie(SESSION_COOKIE, signToken(user), {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_HOURS * 3600e3,
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/' });
}

function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function tokenFrom(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  return readCookie(req, SESSION_COOKIE);
}

/** Sets req.user when a valid session is present; never rejects. */
export function optionalAuth(req, _res, next) {
  const token = tokenFrom(req);
  if (token) {
    try {
      req.user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'], issuer: 'devx', audience: 'devx-admin' });
    } catch {
      /* invalid or expired: treat as a visitor */
    }
  }
  next();
}

/**
 * Admin-only routes. Needs a valid, unexpired admin token AND the account must
 * still exist as an admin with the same tokenVersion, so removed accounts and
 * revoked sessions stop working immediately.
 */
export function requireAdmin(req, res, next) {
  optionalAuth(req, res, async () => {
    const deny = () => res.status(401).json({ error: 'Admin authentication required' });
    if (req.user?.role !== 'admin' || !mongoose.isValidObjectId(req.user.sub)) return deny();
    try {
      const user = await User.findOne({ _id: req.user.sub, role: 'admin' }, { tokenVersion: 1, email: 1, mfa: 1 }).lean();
      if (!user || (user.tokenVersion || 0) !== (req.user.ver || 0)) return deny();
      req.account = user;
      res.setHeader('Cache-Control', 'no-store'); // never cache admin responses
      next();
    } catch (err) {
      next(err);
    }
  });
}
