/**
 * Security middleware: headers, rate limiting, input sanitising, CSRF checks
 * and a startup check of the environment. No extra dependencies.
 */

const isProd = () => process.env.NODE_ENV === 'production';

// ---------- Environment check (runs before the server starts) ----------
const PLACEHOLDER = /change-me|your-|example|secret$|^password$/i;

/** Returns a list of problems; in production any problem stops the server. */
export function checkEnvironment() {
  const e = process.env;
  const problems = [];
  const warnings = [];
  const secret = e.JWT_SECRET || '';
  if (!secret) problems.push('JWT_SECRET is not set.');
  else if (secret.length < 32 || PLACEHOLDER.test(secret) || new Set(secret).size < 10) {
    problems.push('JWT_SECRET is weak or a placeholder. Use 32+ random characters (see README: npm run secret).');
  }
  if (e.ADMIN_PASSWORD && !strongPassword(e.ADMIN_PASSWORD)) {
    warnings.push('ADMIN_PASSWORD is weak: use 12+ characters with upper and lower case letters, a number and a symbol.');
  }
  if (isProd()) {
    if (!e.MONGO_URI) problems.push('MONGO_URI must be set in production (your MongoDB Atlas address, including /devx).');
    else if (/<db_username>|<db_password>/.test(e.MONGO_URI)) problems.push('MONGO_URI still contains <db_username>/<db_password>: put your Atlas user in, without the < > brackets.');
    else if (/^mongodb:\/\/(localhost|127\.|\[::1\])/.test(e.MONGO_URI) && !/@/.test(e.MONGO_URI)) {
      warnings.push('MONGO_URI points at a local MongoDB without a username/password.');
    }
    if (!e.CLIENT_ORIGIN || /localhost|127\./.test(e.CLIENT_ORIGIN)) problems.push('CLIENT_ORIGIN must be your real https:// site address in production.');
    if (e.CLIENT_ORIGIN && !e.CLIENT_ORIGIN.split(',').every((o) => o.trim().startsWith('https://'))) {
      problems.push('CLIENT_ORIGIN must use https:// in production.');
    }
  }
  return { problems, warnings };
}

export function strongPassword(p = '') {
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  return p.length >= 12 && classes >= 3;
}

// ---------- Security headers ----------
/**
 * Headers for every response. The CSP here is for the built site served by
 * Express in production; API JSON gets an even stricter one.
 */
export const SITE_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  // React sets style="" attributes (avatars, sizes); no inline <script> is allowed.
  "style-src 'self' 'unsafe-inline'",
  // Uploaded pictures are same-origin; previews in the admin company search come from these hosts.
  "img-src 'self' data: blob: https://www.google.com https://*.gstatic.com https://commons.wikimedia.org https://upload.wikimedia.org",
  "font-src 'self'",
  "connect-src 'self'",
  // Demo videos on project pages
  'frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://www.loom.com',
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY'); // no clickjacking via iframes
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  if (isProd()) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  // API responses are data, never documents: lock them down completely.
  if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; sandbox");
  } else {
    // Over HTTPS, also upgrade any stray http:// sub-resource requests.
    res.setHeader('Content-Security-Policy', req.secure ? `${SITE_CSP}; upgrade-insecure-requests` : SITE_CSP);
  }
  next();
}

// ---------- Rate limiting (in memory, per IP) ----------
/**
 * rateLimit({ windowMs, max, name }) → middleware answering 429 with
 * Retry-After once an IP exceeds `max` requests in the window.
 */
export function rateLimit({ windowMs, max, name, message }) {
  const hits = new Map(); // ip -> { count, reset }
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [ip, h] of hits) if (h.reset <= now) hits.delete(ip);
  }, Math.min(windowMs, 60e3));
  sweep.unref();
  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    let h = hits.get(ip);
    if (!h || h.reset <= now) {
      h = { count: 0, reset: now + windowMs };
      hits.set(ip, h);
    }
    h.count++;
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - h.count)));
    if (h.count > max) {
      const retry = Math.ceil((h.reset - now) / 1000);
      res.setHeader('Retry-After', String(retry));
      if (h.count === max + 1) console.warn(`[security] rate limit "${name}" hit by ${ip}`);
      return res.status(429).json({ error: message || 'Too many requests. Please slow down and try again shortly.' });
    }
    next();
  };
}

// ---------- Input sanitising ----------
// Control characters (except tab/newline/carriage return) never belong in form input.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Cleans req.body / req.query in place:
 *  - drops keys starting with "$" or containing "." (MongoDB operator injection)
 *  - drops __proto__ / constructor / prototype (prototype pollution)
 *  - strips control characters from strings
 * Validation of each field still happens in the routes.
 */
export function sanitizeInput(req, _res, next) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) req.body = clean(req.body, 0);
  if (req.query && typeof req.query === 'object') {
    const q = clean(req.query, 0);
    for (const k of Object.keys(req.query)) delete req.query[k];
    Object.assign(req.query, q);
  }
  next();
}

const BAD_KEY = /^\$|\.|^__proto__$|^constructor$|^prototype$/;
function clean(value, depth) {
  if (depth > 20) return undefined;
  if (typeof value === 'string') return value.replace(CONTROL, '');
  if (Array.isArray(value)) return value.slice(0, 500).map((v) => clean(v, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) if (!BAD_KEY.test(k)) out[k] = clean(v, depth + 1);
    return out;
  }
  return value;
}

/** Escape user text before using it inside a RegExp (search boxes). */
export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- CSRF protection for cookie-authenticated requests ----------
/**
 * The admin session is an httpOnly, SameSite=Strict cookie. As a second layer,
 * any state-changing request carrying that cookie must come from one of our
 * own origins (checked via the Origin / Referer header).
 */
export function csrfGuard(allowedOrigins) {
  const allowed = new Set(allowedOrigins.map((o) => o.trim().replace(/\/$/, '')));
  return (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (!req.headers.cookie?.includes(`${SESSION_COOKIE}=`)) return next(); // no session: nothing to forge
    const origin = req.headers.origin || (req.headers.referer ? new URL(req.headers.referer).origin : '');
    const self = `${req.protocol}://${req.headers.host}`;
    if (origin && (allowed.has(origin) || origin === self)) return next();
    console.warn(`[security] blocked cross-site ${req.method} ${req.path} from ${origin || 'unknown origin'}`);
    res.status(403).json({ error: 'Request blocked: it did not come from this site.' });
  };
}

export const SESSION_COOKIE = 'devx_session';
