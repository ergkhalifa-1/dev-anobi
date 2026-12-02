import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { User } from './models.js';

/**
 * Roles: anyone without a valid admin token is a public visitor. Visitors can
 * read everything public, like posts, comment and send a contact message.
 * Every create/update/delete and all settings require `requireAdmin`.
 */

export function signToken(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

/** Sets req.user when a valid Bearer token is present; never rejects. */
export function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (token) {
    try {
      req.user = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      /* ignore invalid tokens for public routes */
    }
  }
  next();
}

/**
 * Admin-only routes. Besides a valid, unexpired token with the admin role, the
 * account must still exist as an admin in the database, so a removed admin's
 * old token stops working immediately.
 */
export function requireAdmin(req, res, next) {
  optionalAuth(req, res, async () => {
    const deny = () => res.status(401).json({ error: 'Admin authentication required' });
    if (req.user?.role !== 'admin' || !mongoose.isValidObjectId(req.user.sub)) return deny();
    try {
      if (!(await User.exists({ _id: req.user.sub, role: 'admin' }))) return deny();
      next();
    } catch (err) {
      next(err);
    }
  });
}
