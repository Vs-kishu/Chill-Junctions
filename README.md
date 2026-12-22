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

- The API needs `DATABASE_URL`, `JWT_SECRET`, `CLIENT_ORIGIN` and `NODE_ENV=production`. See `server/.env.example` for the rest.
- If the API is on a different host than the frontend, set `VITE_API_URL` for the frontend build, and `PUBLIC_URL` and `COOKIE_SAMESITE=none` on the API.
- Uploaded images are stored on the API server's disk (`UPLOAD_DIR`). On a host without a persistent disk, replace `server/src/storage.ts` with an object-storage implementation first.


# App demo Video

https://github.com/Vs-kishu/Chill-Junctions/assets/91000916/b952a338-f5f0-4fb2-929f-c9960313f5ed
