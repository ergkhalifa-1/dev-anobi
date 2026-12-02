import jwt from 'jsonwebtoken';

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

export function requireAdmin(req, res, next) {
  optionalAuth(req, res, () => {
    if (req.user?.role === 'admin') return next();
    res.status(401).json({ error: 'Admin authentication required' });
  });
}
