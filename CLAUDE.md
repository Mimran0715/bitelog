# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project state

BiteLog is an AI food journal (log meals by text or photo, daily check-ins on skin, sleep and energy, insights linking food to outcomes). It is a learning and portfolio project. The repo is mid-transition, so keep these two apart:

- **What exists:** a Next.js 14 App Router app forked from Vercel's `nextjs-postgres-auth-starter` (NextAuth v5 beta credentials login + Drizzle + Postgres), plus a UI prototype (Log, Journal, Analytics) that runs on mock data and localStorage. There is no entries backend yet.
- **What is planned:** `BiteLog Design Doc.md` describes the target architecture: a serverless AWS backend (Cognito, API Gateway HTTP API + Lambda, single-table DynamoDB, S3 presigned uploads, a pluggable analyzer with Mock and Bedrock implementations, EventBridge-scheduled insights, CDK or SAM, GitHub Actions with OIDC), in a monorepo of `infra/`, `backend/` and `frontend/`. In that design, Cognito replaces NextAuth and the Postgres `User` table. Read the design doc before any backend, data model or API work. Its API routes (section 6) and DynamoDB keys (section 5) are the intended contract.

## Commands

```bash
npm run dev      # next dev --turbo on http://localhost:3000
npm run build
npm run lint     # next lint (extends next/core-web-vitals)
```

There is no test suite or test runner yet. Both `package-lock.json` and `pnpm-lock.yaml` are present. npm is the one in active use (the Dockerfile runs `npm install`, and `package-lock.json` is the newer one).

Docker: `Dockerfile` runs `next dev` on 0.0.0.0:3000. `docker-compose.yaml` is empty.

Environment (see `.env.example`): `POSTGRES_URL` (the code adds `sslmode=require` unless the URL sets one, so a local Postgres needs `ssl=on` or `?sslmode=disable`). The connection in `app/db.ts` is lazy, so pages render without a database and only account actions fail and `AUTH_SECRET`. When running `next start` locally (not on Vercel), also set `AUTH_TRUST_HOST=true`.

## Architecture (current code)

- **Imports** use bare `app/...` paths (e.g. `import { auth } from 'app/auth'`). These resolve through `baseUrl: "."` in `tsconfig.json`. The `@/` aliases are defined but unused.
- **Auth is split into two files on purpose:**
  - `app/auth.config.ts` is edge-safe (no providers) and is used by `middleware.ts`.
  - `app/auth.ts` adds the Credentials provider, which needs bcrypt and therefore Node.js. It exports `auth`, `signIn`, `signOut`, `update` and the route handlers re-exported by `app/api/auth/[...nextauth]/route.ts`.
  - Sessions are JWT-based. The token carries `id`, `email` and `name` only (never the password hash). Its `jwt` callback lets `update({ user: { name } })` refresh the name after a profile edit.
  - Keep Node-only code out of `auth.config.ts`.
- **Route protection** lives in the `authorized` callback in `auth.config.ts`. `/profile` and `/settings` (listed in `protectedPrefixes`) require a login. Logged-in users who visit `/login` or `/register` are redirected to `/`. Log, Journal and Analytics are public.
- **Database** (`app/db.ts`): a Drizzle client over `postgres-js`. There are no migrations. Once per server process, `ensureTableExists()` creates the `User` table and adds any missing columns with `ADD COLUMN IF NOT EXISTS`. Current columns: `id`, `email`, `password`, `name`, `created_at`. Add new columns the same way.
- **Account server actions** live in `app/_lib/account-actions.ts`: login, register, logout, profile update, password change and account deletion.
  - They return a `FormState` (`error`, `fieldErrors`, `success`) that client forms consume with `useFormState` from `react-dom` (React 18 / Next 14).
  - `signIn` throws an `AuthError` whose `type === 'CredentialsSignin'` for bad credentials. On success it throws Next's redirect, which must be re-thrown.
- **Auth pages** live in `app/(auth)/` (`/login`, `/register`), with a split brand-panel layout. `/login` honors NextAuth's `callbackUrl`, restricted to same-site paths.
- **Shared form UI** is in `app/_components/forms.tsx`: `Field`, `PasswordField`, `SubmitButton`, `FormAlert` and `Card`.
- **App pages** live in the `app/(main)/` route group, which shares a layout with the top nav (`nav.tsx`):
  - `/` (`page.tsx` + `capture.tsx`): quick meal capture. The server picks a random prompt from `app/_lib/phrases.ts`, so the page uses `force-dynamic`.
  - `/journal`: a mail-app split view, with days on the left and the selected day's check-in, totals and meals on the right.
  - `/analytics`: stats, goals, check-in trends and tag-vs-metric observations. These are computed in code from entries and check-ins.
  - `/profile`: name editing, journal stats and the goals editor.
  - `/settings`: the nutrition display toggle, password change, data export/clear and account deletion.
  - `/dashboard` redirects to `/analytics`.
  - `account-menu.tsx` holds the avatar dropdown. `layout.tsx` reads the session server-side and renders signed out if `auth()` throws.
- **Prototype data** (`app/_lib/`):
  - `types.ts` mirrors the design doc's entities.
  - `mock-data.ts` generates about 14 days of seed entries and check-ins relative to "now", plus hard-coded goals.
  - `journal-store.ts` keeps user-logged entries in localStorage (images are downscaled to JPEG data URLs) and merges them with the seed data. Pages read it through the `useJournal()` hook.
  - Because days are grouped by the browser's local timezone, the journal and analytics pages render only after mount (`ready`).
  - `preferences-store.ts` (`usePreferences()`) keeps goals and `showNutrition` in localStorage. Analytics and Journal read from it.
  - When the real `/food-entries` and `/goals` APIs exist, replace these two stores. Account data (name, password) is already in Postgres.
- **Styling** is Tailwind only, using the custom warm palette in `tailwind.config.ts`:
  - `sand-*`: cream-to-espresso neutrals. Pages use `bg-sand-50` and cards use `bg-sand-25`.
  - `clay-*`: the terracotta accent, also used for the primary button.
  - `coral`, `lavender`, `honey`: the skin, sleep and energy metric colors.
  - Use these rather than Tailwind's `stone`, `gray`, `white` or `emerald`.

## Backend (`backend/`)

AWS SAM app, separate npm package (`cd backend && npm install`). Phase 2 of the AWS plan is built; the frontend doesn't call it yet.

```bash
npm test         # vitest, offline (in-memory repo + mock model)
npm run dev      # local API on :4000 running the real handlers, in-memory data, mock model
npm run typecheck
npm run deploy   # sam build + sam deploy (asks to confirm the change set). Ask the user before running it.
```

- `template.yaml` is the source of truth for routes, IAM, limits (parameters) and resources. Keep a comment on every resource, because the user walks through it in interviews.
- Handlers are thin (`src/handlers/*`). The chat loop is `src/chat/run.ts`, tools are `src/chat/tools.ts`, and the model sits behind `src/model/types.ts` (`MODEL_PROVIDER=mock|bedrock`).
- `src/shared/*` (schemas, stats, time, tags) must stay free of Node and AWS imports; the Next app will import it.
- Every tool only reads. `log_entry` returns a draft, and the browser saves it with `POST /food-entries`.
- The root `tsconfig.json` excludes `backend/`, so `next build` doesn't type-check it.
- `esbuild` is a regular dependency because `sam build` installs only production dependencies. The ESM bundles need the `createRequire` banner in each function's `BuildProperties`.
- Region us-east-2, stack `bitelog-dev`, CLI profile `bitelog`. The account id is never committed: `scripts/deploy.sh` looks it up at run time.

## Gotchas

- `index.js` is gitignored. It once held a knex snippet with hard-coded credentials for an RDS database that has since been deleted, and it was removed from git history. Never commit connection strings or keys: keep them in `.env.local` or an AWS CLI profile.
- Journal entries and goals are per-browser and not tied to the signed-in user. Profile stats include the generated sample data.
- `next-auth` is pinned to `5.0.0-beta.4`. Its APIs differ from both v4 and later v5 betas, so check the installed version's types before you use newer Auth.js features.
