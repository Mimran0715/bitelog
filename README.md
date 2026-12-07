# bitelog

An AI food journal. Log what you ate with a quick sentence or a photo, check in on how you feel (skin, sleep, energy), and see how your food lines up with those outcomes over time.

This is a learning and portfolio project.

## Features

- **Log:** a single text box with a rotating prompt ("What did you eat today?"). Type a meal, take a photo, or drag in a file, and press Enter.
- **Journal:** a mail-style view, with days on the left and that day's check-in, meals, photos and estimated totals on the right. You can search by meal, ingredient or tag.
- **Analytics:** weekly stats, progress toward your goals, 14-day check-in trends, common meal tags, and simple patterns (e.g. "on days with late meals, your sleep averaged 2.0 vs 4.3").
- **Accounts:** sign up, sign in, a profile with editable goals, and settings for:
  - hiding calorie and macro numbers
  - changing your password
  - exporting your data
  - deleting your account

## Status

This is a working UI prototype.

- **In Postgres:** accounts (sign-up, sign-in, name, password).
- **In your browser (localStorage):** journal entries, goals and preferences. They are mixed with about two weeks of generated sample data so the journal and analytics have something to show.
- **Not built yet:** meal analysis (nutrition estimates and tags). Meals you log show "Awaiting analysis."

The planned serverless AWS backend is described in [`BiteLog Design Doc.md`](./BiteLog%20Design%20Doc.md).

## Tech stack

- [Next.js 14](https://nextjs.org/) (App Router) with React and TypeScript
- [Tailwind CSS](https://tailwindcss.com/) with a custom warm palette
- [NextAuth.js v5 (beta)](https://authjs.dev/) for email + password sign-in
- [Drizzle ORM](https://orm.drizzle.team/) over Postgres

## Getting started

**Prerequisites:**

- Node.js 18.17 or newer
- A Postgres database that accepts SSL connections. Neon, Vercel Postgres and AWS RDS all work.

**1. Install dependencies.**

```bash
npm install
```

**2. Create `.env.local` in the project root.** This file is ignored by git.

```bash
POSTGRES_URL=postgres://USER:PASSWORD@HOST:5432/DATABASE
AUTH_SECRET=        # generate with: openssl rand -hex 32
```

If the URL doesn't already include an `sslmode`, `?sslmode=require` is added automatically. The `User` table is created on first use, so there are no migrations to run.

**3. Start the dev server.**

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Without a database, the Log, Journal and Analytics pages still work. Only sign-up and sign-in need one.

## Scripts

| Command         | What it does                                                                       |
| --------------- | ---------------------------------------------------------------------------------- |
| `npm run dev`   | Start the dev server with Turbopack                                                |
| `npm run build` | Production build                                                                   |
| `npm start`     | Run the production build (set `AUTH_TRUST_HOST=true` when not running on Vercel)   |
| `npm run lint`  | Lint with ESLint                                                                   |

## Project structure

```
app/
  (main)/        Log (/), Journal, Analytics, Profile, Settings, plus the shared nav
  (auth)/        Sign-in and sign-up pages
  _components/   Shared form UI
  _lib/          Types, sample data, local stores, server actions for accounts
  auth.ts        NextAuth setup (credentials provider)
  auth.config.ts Edge-safe auth config and route protection
  db.ts          Postgres client and user queries
middleware.ts    Protects /profile and /settings
```

## Docker

```bash
docker build -t bitelog .
docker run -p 3000:3000 --env-file .env.local bitelog
```

The Dockerfile runs the dev server.
