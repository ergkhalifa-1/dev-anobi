# DevX

A developer portfolio laid out like a social timeline: a three-column desktop layout, a compact tablet nav, and a mobile bottom bar. Light and dark themes are included.

- `client/`: React 18 + Vite. Public homepage, profile, explore, post detail, contact, bookmarks, and admin sign-in.
- `server/`: Node + Express + MongoDB API with JWT admin auth, posts (CRUD, likes, comments), projects (CRUD), and a contact inbox.

## Personalise

Edit `client/src/config/profile.js` (name, handle, bio, links, stack, stats, GitHub username). Put an avatar or banner image in `client/public/` and reference it there.

## Run

```bash
# API (needs MongoDB running locally or a MONGO_URI)
cd server
cp .env.example .env    # then set JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm install
npm run seed            # creates the admin account + sample content
npm run dev             # http://localhost:5000

# Frontend
cd client
npm install
npm run dev             # http://localhost:5173 (proxies /api to :5000)
```

If the API isn't running, the frontend falls back to the sample content in `client/src/data/seed.js`, so you can work on the design without the backend.

## Admin

Sign in at `/login` with the seeded admin account. Once you're signed in, the composer publishes posts (with a type selector), and each post's ⋯ menu has a Delete option.

## Roadmap (next pass)

Admin dashboard screens, image uploads, analytics, and a server-side GitHub integration.
