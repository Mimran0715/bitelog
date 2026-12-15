# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project state

BiteLog is an AI food journal (log meals by text or photo, daily check-ins on skin, sleep and energy, insights linking food to outcomes). It is a learning and portfolio project that demonstrates AWS skills, so keep solutions simple, cheap and easy to explain.

- **Frontend (repo root):** Next.js 14 App Router on Vercel. Sign-in uses Cognito through Amplify Auth. The data comes from the backend API. NextAuth, Postgres and the localStorage journal were removed in Phase 3.
- **Backend (`backend/`):** AWS SAM, Lambda, HTTP API, DynamoDB, S3, Cognito and SSM. The AI is Google Gemini (`@google/genai`), which replaced Bedrock in December 2026. See the section below and `backend/README.md`.
- **Docs:** the root `README.md` is a short intro. The full overview (architecture, decisions, setup) is `docs/overview.md`.
- `BiteLog Design Doc.md` is the original design. Its section 0 lists where the build differs from it.
- Phases: 0 inspect, 1 AWS setup, 2 backend, 3 frontend, 4 scheduled AI summaries (EventBridge Scheduler). All built.

## Commands

```bash
npm run dev      # next dev --turbo on http://localhost:3000
npm run build    # also type-checks and lints
npm run lint     # next lint (extends next/core-web-vitals)
```

npm is the package manager (`package-lock.json`). Keep it the only lockfile: Vercel picks the package manager from the lockfile.

Docker: `Dockerfile` runs `next dev` on 0.0.0.0:3000. `docker-compose.yaml` is empty.

Environment (see `.env.example`): `NEXT_PUBLIC_*` values, all public: the API URLs and the Cognito pool and client ids from the stack outputs. The one secret is `GEMINI_API_KEY`, read only by the backend dev server; never prefix it with `NEXT_PUBLIC_` or add it to Vercel. If the Cognito ids are empty, the app runs in **local mode**: it calls the backend dev server on `:4000` and fakes sign-in. Run `cd backend && npm run dev` alongside `npm run dev`.

## Architecture (frontend)

- **Imports** use bare `app/...` paths (e.g. `import { useAuth } from 'app/_lib/auth'`), resolved through `baseUrl: "."`. The frontend imports types, stats and constants straight from `backend/src/shared/*` (`import type { FoodEntry } from 'backend/src/shared/schema'`). That's why `zod` is a root dependency too. The root tsconfig excludes `backend/`, but imported files still get type-checked.
- **Auth** (`app/_lib/auth.tsx`): `AuthProvider` in the root layout and the `useAuth()` hook. It wraps Amplify's `signIn` (SRP), `confirmSignIn` (the new-password challenge), `signOut`, `updatePassword` and `updateUserAttributes` (name). `getToken()` returns the Cognito ID token for the `Authorization` header. Sessions are client-side (Amplify stores tokens in localStorage), so:
  - There's no middleware. `/profile` and `/settings` are guarded client-side by `app/(main)/require-auth.tsx`. The API's JWT authorizer is the real security boundary.
  - Server components can't see the user. Pages that need the user render a client view (`profile-view.tsx`, `settings-view.tsx`) and keep `page.tsx` as a server component only for `metadata`.
  - Sign-up is invite-only, and there's no `/register` page. Account deletion isn't implemented.
- **API client** (`app/_lib/api.ts`): `createApi(mode, getToken)`. In `user` mode it calls the private API with the token. In `demo` mode it calls the public demo API under `/demo/*`. Photo upload asks for a presigned URL, then `PUT`s the JPEG straight to S3.
- **Data** (`app/_lib/journal.tsx`): `JournalProvider` in the `(main)` layout and the `useJournal()` hook. It loads the last 90 days of entries, check-ins and goals, and exposes `saveDraft`, `removeEntry`, `saveGoals` and `reload`. Signed out means demo mode: sample data, and saves go to sessionStorage only (`demo-*` ids). Pages render after `ready`.
- **Pages** (`app/(main)/`, which share the nav and the demo banner):
  - `/` (`chat.tsx`, `draft-card.tsx`): the chat. A meal comes back as an editable draft card with a per-field confidence. Editing a field sets its confidence to 1. Nothing is saved until Save. Photos are resized client-side (`app/_lib/image.ts`), and photos are disabled in demo mode. `page.tsx` picks a random prompt server-side (`force-dynamic`).
  - `/journal`: split view by `localDate`. `?day=YYYY-MM-DD` selects a day.
  - `/analytics`: the scheduled summaries (`analytics/summaries.tsx`, `GET /summaries`), then tiles, goals, trends and tags computed client-side. The observations use `summarize()` from `backend/src/shared/stats.ts`, the same code `get_stats` runs.
  - `/profile`: name (Cognito attribute), journal summary and goals editor (API). `/settings`: the nutrition toggle (localStorage, `preferences-store.ts`), password change and JSON export.
  - `/dashboard` redirects to `/analytics`.
- **Shared form UI** is in `app/_components/forms.tsx`: `Field`, `PasswordField`, `SubmitButton`, `FormAlert` and `Card`.
- **Styling** is Tailwind only, using the custom warm palette in `tailwind.config.ts`:
  - `sand-*`: cream-to-espresso neutrals. Pages use `bg-sand-50` and cards use `bg-sand-25`.
  - `clay-*`: the terracotta accent, also used for the primary button.
  - `coral`, `lavender`, `honey`: the skin, sleep and energy metric colors. `honey` is also used for warnings.
  - Use these rather than Tailwind's `stone`, `gray`, `white`, `amber` or `emerald`.

## Backend (`backend/`)

AWS SAM app, separate npm package (`cd backend && npm install`).

```bash
npm test         # vitest, offline (in-memory repo + mock model)
npm run dev      # local API on :4000 running the real handlers, in-memory data, mock model
npm run typecheck
npm run deploy   # sam build + sam deploy (asks to confirm the change set). Ask the user before running it.
```

- `template.yaml` is the source of truth for routes, IAM, limits (parameters) and resources. Keep a comment on every resource, because the user walks through it in interviews.
- Handlers are thin (`src/handlers/*`). The chat loop is `src/chat/run.ts`, tools are `src/chat/tools.ts`, and the model sits behind `src/model/types.ts` (`MODEL_PROVIDER=mock|gemini`). The Gemini key comes from SSM (`src/lib/secrets.ts`), or from `GEMINI_API_KEY` in the root `.env.local` locally. The free tier allows about 20 requests a day per model, so test with the mock first.
- `src/shared/*` (schemas, stats, time, tags) must stay free of Node and AWS imports, because the Next app imports it.
- Every tool only reads. `log_entry` returns a draft, and the browser saves it with `POST /food-entries`.
- Scheduled summaries: `src/handlers/summaries-job.ts` (invoked by two `ScheduleV2` events, not an API route) calls `src/summaries/run.ts` per user. The users come from Cognito (`src/lib/users.ts`). Stats come from `summarize()`, and the model only phrases them; a model call with no tools means plain text (the mock model uses `src/summaries/template.ts`, which is also the fallback).
- The root `tsconfig.json` excludes `backend/`, so `next build` doesn't type-check it.
- `esbuild` is a regular dependency because `sam build` installs only production dependencies. The ESM bundles need the `createRequire` banner in each function's `BuildProperties`.
- Region us-east-2, stack `bitelog-dev`, CLI profile `bitelog`. The account id is never committed: `scripts/deploy.sh` looks it up at run time.

## Gotchas

- `index.js` is gitignored. It once held a knex snippet with hard-coded credentials for an RDS database that has since been deleted, and it was removed from git history. Never commit connection strings or keys: keep them in `.env.local` or an AWS CLI profile.
- Never commit the AWS account id. `docs/iam/*.json` keep the `ACCOUNT_ID` placeholder, so check the diff before committing.
- `next dev` and `next build` share `.next/`. Don't run a production build while the user's dev server is running, and restart the dev server after deleting `.next/`.
- The private API's CORS only allows origins in the `AllowedOrigins` stack parameter (default: `http://localhost:3000` and the production Vercel URL, `https://bitelog-beta.vercel.app`). Vercel preview URLs are not allowed.
