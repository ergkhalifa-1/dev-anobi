# DevX

A developer portfolio laid out like a social timeline: a three-column desktop layout, a compact tablet nav, and a mobile bottom bar. Light and dark themes are included.

- `client/`: React 18 + Vite. Public homepage, projects, GitHub activity, profile, and a private admin dashboard.
- `server/`: Node + Express + MongoDB API with admin sessions, two-factor sign-in, posts, projects, uploads, GitHub sync and a contact inbox.

## Run (development)

```bash
# API
cd server
cp .env.example .env    # then set ADMIN_EMAIL and ADMIN_PASSWORD
npm install
npm run secrets         # writes strong random JWT_SECRET + MFA_ENCRYPTION_KEY into .env
npm run seed            # creates the admin account + sample content
npm run dev             # http://localhost:5000 (starts a local MongoDB if none is running)

# Frontend
cd client
npm install
npm run dev             # http://localhost:5173 (proxies /api to :5000)
```

If the API isn't running, the frontend falls back to the sample content in `client/src/data/seed.js`.

## Admin

The sign-in page isn't linked anywhere: go to `/login` directly. After signing in, the **Dashboard** manages projects, experience, tech stack, GitHub and **Security** (two-factor sign-in, password, sessions).

- `npm run admin:reset` (in `server/`) replaces the admin password with `ADMIN_PASSWORD` from `.env` and signs out every device. Use it if you're locked out.
- After the account exists you can delete `ADMIN_PASSWORD` from `.env`; only a bcrypt hash is stored.

## Security

| Area | What's in place |
| --- | --- |
| Sign-in | bcrypt (cost 12) password hashes; 12+ character passwords; per-IP and per-account lockout after 10 failures; optional **two-factor** (authenticator app, encrypted secret, single-use backup codes, no code reuse) |
| Sessions | Signed JWT in an `httpOnly`, `SameSite=Strict` (and `Secure` in production) cookie, 24 hours; revoked on password change or "Sign out everywhere" |
| Access control | Every create/update/delete and all settings check for a current admin session on the server; admin pages also require it in the browser |
| CSRF | SameSite cookie plus an Origin check on every state-changing request that carries the session |
| Input | Mongo operator keys (`$…`, `.`) and prototype keys stripped; control characters removed; types, lengths and URLs validated per field; search text regex-escaped |
| XSS | React escaping (no raw HTML anywhere); strict Content-Security-Policy in production (no inline scripts); links only `http(s)`/`mailto`/`tel` |
| Rate limits | 300 API requests/min per IP overall; tighter limits on sign-in, contact form (5/hour), comments, likes, uploads and company lookups |
| Headers | CSP, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy, COOP/CORP, HSTS in production; `X-Powered-By` removed |
| CORS | Only the origins in `CLIENT_ORIGIN`; fixed methods/headers |
| Uploads | Admin only, 5 MB, real JPEG/PNG/GIF/WebP checked by file signature, stored in MongoDB, served with `nosniff` + sandbox CSP |
| Secrets | Only in `server/.env` (git-ignored, never sent to the browser); the server refuses weak or placeholder secrets |
| Database | Local MongoDB only listens on 127.0.0.1; in production use a MongoDB with a username/password and TLS (e.g. Atlas) and a user limited to this database |
| Errors | No stack traces or internal messages in responses |

### Going to production

1. `NODE_ENV=production`, a real `MONGO_URI` with credentials, `CLIENT_ORIGIN=https://your-domain`, and `TRUST_PROXY=1` behind a host or proxy.
2. `cd client && npm run build`, then `cd server && npm start`: the API serves the built site itself (same origin, full security headers).
3. Serve over HTTPS only.
4. Check for vulnerable packages with `npm audit` in both folders.
