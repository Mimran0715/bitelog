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

The frontend is still a UI prototype. The AWS backend that replaces its local storage is built (Phase 2) and wired to the UI next (Phase 3).

- **Frontend today:** accounts in Postgres via NextAuth, and journal entries, goals and preferences in the browser (localStorage), mixed with generated sample data.
- **Backend ([`backend/`](./backend)):** chat with AI extraction and tool calling, entries, check-ins, goals, photo uploads and a public demo, deployed with AWS SAM. It runs locally with an in-memory store and a mock model, and it deploys with the mock model by default.
- **Next:** Cognito sign-in replaces NextAuth and Postgres, and the chat, journal and analytics pages call the API.

## Architecture

```mermaid
flowchart LR
  Browser["Next.js on Vercel"] -- "JWT" --> Api["API Gateway<br/>HTTP API (private)"]
  Browser -- "no auth" --> DemoApi["API Gateway<br/>HTTP API (demo)"]
  Browser -- "sign in (SRP)" --> Cognito["Cognito<br/>user pool"]
  Browser -- "presigned PUT" --> S3[("S3<br/>photos")]
  Api -- "checks JWT" --> Cognito
  Api --> Chat["Lambda: chat"] & Data["Lambdas: entries,<br/>check-ins, goals, upload-url"]
  DemoApi --> DemoChat["Lambda: demo-chat"] & DemoData["Lambda: demo-data"]
  Chat & DemoChat -- "Converse + tools" --> Bedrock["Bedrock<br/>Nova 2 Lite"]
  Chat & DemoChat & Data & DemoData --> DDB[("DynamoDB<br/>single table")]
  Chat -- "read photo" --> S3
```

**How a message flows.** The landing page is a chat box backed by one endpoint, `POST /chat`. The Lambda sends the message (and an optional photo) to Amazon Nova 2 Lite through the Bedrock Converse API with three tools. The model picks one:

- `log_entry`: extract structured fields (items, meal type, time, tags such as dairy, gluten and caffeine, symptoms, a rough nutrition estimate, and a confidence per field). The server validates them against a zod schema and returns a **draft**. Nothing is saved until the user confirms or edits it in a card, which posts to `POST /food-entries`. If validation fails, the draft keeps the raw text and output and is flagged `needsReview` instead of erroring.
- `query_entries`: fetch entries by date range, tag, food and local time of day ("how many days this week did I have caffeine after 3pm?").
- `get_stats`: goal progress, averages and tag-vs-check-in observations.

Counts and statistics are computed in code from DynamoDB. The model only chooses the tool and phrases the result, which keeps answers grounded in the user's own logs. The system prompt and UI state that BiteLog describes patterns, not medical advice.

**Photos.** The browser resizes to a ~1024px JPEG, gets a presigned S3 PUT URL (scoped to the user's prefix, JPEG only, exact size, 5 minutes) and uploads directly to a private bucket. The chat request carries only the S3 key, and the chat Lambda reads the image (it has read-only access) and passes it to the model. Image bytes never go through API Gateway.

**Key decisions**

| Decision | Why |
| --- | --- |
| Serverless (Lambda, HTTP API, DynamoDB on-demand) | ~$0 when idle; no VPC, NAT gateway or servers. |
| Single DynamoDB table, `PK=USER#<sub>`, time-sortable sort keys | A date-range query is one `SK BETWEEN` query. |
| Synchronous extraction in the chat request | The user sees and confirms the result right away. A small model answers in seconds. |
| Model behind an interface (`mock`, `bedrock`), id in config | Tests and local dev cost nothing; the model is swappable by deploy parameter. |
| Tools are read-only; saving needs user confirmation | The model can't write data on its own. |
| Separate public demo API | Demo routes have no authorizer and their own throttle, and can't be added to the private API without auth by accident. |
| IAM scoped per function, with `dynamodb:LeadingKeys` | The demo functions can only read the `USER#demo` partition. Only the upload-URL function can write to S3. |
| Invite-only Cognito | No open sign-up for a demo whose AI calls cost money. |

**Cost controls.** API Gateway throttling (stricter on the demo API), a per-user and a global demo daily cap on model calls (atomic DynamoDB counters with TTL), low `maxTokens`, short chat history, no photos in the demo, 14-day log retention, and AWS Budgets alerts at $10 and $25. All limits are template parameters. The main variable cost is Bedrock, at about $0.002 per chat message, and the demo cap bounds it at roughly $3 a month even if the demo is maxed out every day.

**Infrastructure as code.** Everything is in [`backend/template.yaml`](./backend/template.yaml) (AWS SAM), with a comment on each resource. Deploys go through a CloudFormation execution role, so the deploy user itself can't create resources directly ([`docs/aws-setup.md`](./docs/aws-setup.md)). The full design is in [`BiteLog Design Doc.md`](./BiteLog%20Design%20Doc.md).

## Tech stack

- [Next.js 14](https://nextjs.org/) (App Router) with React and TypeScript
- [Tailwind CSS](https://tailwindcss.com/) with a custom warm palette
- [NextAuth.js v5 (beta)](https://authjs.dev/) for email + password sign-in
- [Drizzle ORM](https://orm.drizzle.team/) over Postgres
- Backend: AWS SAM, Lambda (Node.js 22, TypeScript, esbuild), API Gateway HTTP API, DynamoDB, S3, Cognito, Amazon Bedrock (Nova 2 Lite), zod, vitest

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
backend/         AWS SAM app: Lambdas, template.yaml, tests (see backend/README.md)
docs/            AWS account setup guide and IAM policies
```

## Docker

```bash
docker build -t bitelog .
docker run -p 3000:3000 --env-file .env.local bitelog
```

The Dockerfile runs the dev server.
