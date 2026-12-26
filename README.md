# Chill-Junction

A social media App where  user can login, signUp. user can Posts their Image. user like and save  the any post


## Features

- Login,Signup and Guest Login, Logout
- Fully Responsive
- Pages - Home, Profile, People, Saved Posts
- Create Post and Edit Post
- Edit User Profile


## Stack

- Frontend: React, TypeScript, Vite, Tailwind, TanStack Query (`src/`)
- Backend: Node, Express, Prisma, PostgreSQL (`server/`)


## Running locally

You need Node 20 or newer. Postgres does not have to be installed: `npm run db` starts one from an npm package and keeps its data in `server/.pgdata`.

One-time setup:

```bash
npm install
cd server
npm install
cp .env.example .env      # then set JWT_SECRET to a long random string
```

Then, in three terminals:

```bash
cd server && npm run db     # database; applies migrations. Ctrl+C or `npm run db:stop` to stop
cd server && npm run dev    # API on http://localhost:4000
npm run dev                 # frontend on http://localhost:5173
```

To use your own Postgres instead, set `DATABASE_URL` in `server/.env` and run `npm run migrate` in `server/`.


## Tests

```bash
cd server && npm test
```

The tests start their own throwaway Postgres, so nothing needs to be running.


## Deploying

### Live database

Development and tests keep using the local Postgres; only the deployed API talks to the live one. Any hosted Postgres works (Neon, Supabase, Railway, RDS, ...).

1. Create the database and copy two connection strings from its dashboard: the **pooled** one and the **direct** one. Both should end in `sslmode=require`; add `&pgbouncer=true` to the pooled one.
2. On the API host, set `DATABASE_URL` to the pooled URL and `DIRECT_URL` to the direct one.
3. Create the tables, either as the host's release/pre-deploy command (`npm run migrate`), or once from your machine:

   ```bash
   cd server
   cp .env.example .env.production   # fill in DATABASE_URL and DIRECT_URL; git ignores this file
   npm run migrate -- .env.production
   ```

   Run it again after every new migration.

### Images (Cloudinary)

Without Cloudinary, images are saved to `UPLOAD_DIR` on the API's disk, which is fine for development but lost on most hosts when they restart.

1. Sign up at cloudinary.com (free, no card).
2. On the dashboard, copy the **API environment variable**: `cloudinary://<api_key>:<api_secret>@<cloud_name>`.
3. Set it as `CLOUDINARY_URL` on the API host.

Images are stored in the `chilljunction` folder and served with automatic format and quality (`f_auto,q_auto`).

### Vercel (two projects from this repo)

- **Backend project**: Root Directory `server`. `server/vercel.json` runs the API as one serverless function (`server/api/index.ts`).
- **Frontend project**: Root Directory `./`. `vercel.json` builds the Vite app and forwards `/api/*` to the backend project, so the browser only ever talks to the frontend's domain: no CORS or cross-site cookie settings needed.

Backend project, **Settings → Environment Variables**:
- `DATABASE_URL`: the Neon **pooled** URL with `&pgbouncer=true&connection_limit=1`
- `JWT_SECRET`: a long random string
- `CLOUDINARY_URL`: required on Vercel, whose disk is read-only
- `CLIENT_ORIGIN`: the frontend's address, e.g. `https://your-app.vercel.app`

Then put the backend's address in the frontend's `vercel.json` (`chilljunction-api.vercel.app`) and redeploy the frontend. The frontend needs no environment variables.

Migrations are not run by the build: run `npm run migrate -- .env.production` in `server/` whenever a new one is added. Functions run in Singapore (`sin1`), next to the Neon database. Vercel limits request bodies to 4.5 MB, so images are capped at 4 MB.

# App demo Video

https://github.com/Vs-kishu/Chill-Junctions/assets/91000916/b952a338-f5f0-4fb2-929f-c9960313f5ed
