# BiteLog: full overview

An AI food journal. Log what you ate with a quick sentence or a photo, check in on how you feel (skin, sleep, energy), and see how your food lines up with those outcomes over time.

## Features

- **Chat to log:** one chat box with a rotating prompt. Say what you ate ("ramen for lunch, felt bloated after") or send a photo. The AI extracts items, meal type, time, tags (dairy, gluten, caffeine…), symptoms and a rough nutrition estimate, and shows them in an editable card with a confidence for each field. Nothing is saved until you confirm.
- **Ask your journal:** the same box answers questions from your own data, such as "How many days this week did I have caffeine after 3pm?" or "How am I doing on my sleep goal?"
- **Journal:** a mail-style view, with days on the left and that day's check-in, meals, photos and estimated totals on the right. You can search by meal, ingredient or tag.
- **Analytics:** weekly stats, goal progress, 14-day check-in trends, common tags, and observations like "on days with late meals, your sleep averaged 2.0 vs 4.3". These are patterns in your logs, not medical advice.
- **Public demo:** visitors who aren't signed in can explore sample data and chat with it, and try one meal photo. The photo is sent inline and never stored, and a notice explains that Gemini's free tier may use it. Their saves stay in the browser tab.
- **Accounts:** invite-only sign-in with Amazon Cognito, a profile with editable goals, and settings to hide calorie numbers, change your password and export your data.

## Status

All four phases are built: AWS setup, the serverless backend, the connected frontend, and scheduled daily and weekly AI summaries. The AI is Google Gemini (`gemini-3.5-flash-lite`, free tier) since December 2026, replacing Amazon Bedrock, whose quota was 0 on a Free plan AWS account. The stack still defaults to the mock model, and switching to Gemini is one deploy parameter.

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
  Chat & DemoChat -- "function calling" --> Gemini["Google Gemini API<br/>gemini-3.5-flash-lite"]
  Chat & DemoChat & Job -- "API key (once per cold start)" --> SSM[("SSM Parameter Store<br/>SecureString")]
  Chat & DemoChat & Data & DemoData --> DDB[("DynamoDB<br/>single table")]
  Chat -- "read photo" --> S3
  Scheduler["EventBridge Scheduler<br/>daily + weekly"] --> Job["Lambda: summaries-job"]
  Job -- "list users" --> Cognito
  Job -- "phrase stats" --> Gemini
  Job --> DDB
```

**How a message flows.** The landing page is a chat box backed by one endpoint, `POST /chat`. The Lambda sends the message (and an optional photo) to Google Gemini (`gemini-3.5-flash-lite`) with three function declarations. The model picks one:

- `log_entry`: extract structured fields (items, meal type, time, tags such as dairy, gluten and caffeine, symptoms, a rough nutrition estimate, and a confidence per field). The server validates them against a zod schema and returns a **draft**. Nothing is saved until the user confirms or edits it in a card, which posts to `POST /food-entries`. If validation fails, the draft keeps the raw text and output and is flagged `needsReview` instead of erroring.
- `query_entries`: fetch entries by date range, tag, food and local time of day ("how many days this week did I have caffeine after 3pm?").
- `get_stats`: goal progress, averages and tag-vs-check-in observations.

Counts and statistics are computed in code from DynamoDB. The model only chooses the tool and phrases the result, which keeps answers grounded in the user's own logs. The system prompt and UI state that BiteLog describes patterns, not medical advice.

**Photos.** The browser resizes to a ~1024px JPEG, gets a presigned S3 PUT URL (scoped to the user's prefix, JPEG only, exact size, 5 minutes) and uploads directly to a private bucket. The chat request carries only the S3 key, and the chat Lambda reads the image (it has read-only access) and passes it to the model. Image bytes never go through API Gateway.

**Scheduled summaries.** EventBridge Scheduler runs one Lambda every morning, and again on Mondays for the week. For each Cognito user (and the demo), it computes yesterday's or the last 7 days' stats in code, including progress on each goal. The model then turns those numbers into a short recap, and the analytics page shows it. If the model is unavailable or over its daily cap, a template writes the text, so a run never fails on the AI. Users with nothing logged are skipped, which costs nothing.

**Key decisions**

| Decision | Why |
| --- | --- |
| Serverless (Lambda, HTTP API, DynamoDB on-demand) | ~$0 when idle; no VPC, NAT gateway or servers. |
| Single DynamoDB table, `PK=USER#<sub>`, time-sortable sort keys | A date-range query is one `SK BETWEEN` query. |
| Synchronous extraction in the chat request | The user sees and confirms the result right away. A small model answers in seconds. |
| Model behind an interface (`mock`, `gemini`), id in config | Tests and local dev cost nothing; the model is swappable by deploy parameter. Moving from Bedrock to Gemini was one new adapter file. |
| Gemini key in SSM Parameter Store (SecureString), read at run time | The key never sits in code, the template or a Lambda environment variable. Only the three model functions can read it. |
| Tools are read-only; saving needs user confirmation | The model can't write data on its own. |
| Separate public demo API | Demo routes have no authorizer and their own throttle, and can't be added to the private API without auth by accident. |
| IAM scoped per function, with `dynamodb:LeadingKeys` | The demo functions can only read the `USER#demo` partition. Only the upload-URL function can write to S3. |
| Invite-only Cognito | No open sign-up for a demo whose AI calls cost money. |
| Summaries: stats in code, model only writes, template fallback | Every number in a summary is computed, not generated, and the job always produces something. |
| Summaries: Scheduler invokes one Lambda that loops over users | Simple for a handful of users. At scale, the job would fan out one SQS message per user. |

**Cost controls.** API Gateway throttling (stricter on the demo API), a per-user and a global demo daily cap on model calls (atomic DynamoDB counters with TTL), low `maxTokens`, short chat history, demo photos limited to one per visitor (per IP a day, plus a global `DemoDailyPhotos` cap, default 10), 14-day log retention, and AWS Budgets alerts at $10 and $25. All limits are template parameters. The AI runs on Gemini's free tier, so it costs nothing, but the free tier has small per-model daily limits (Flash-Lite is the default partly because `gemini-3.8-flash` allowed only 20 requests a day). When Gemini returns 429, the chat still offers the meal as a draft to review and the summaries fall back to a template. On the Gemini free tier, Google may use prompts and responses (including photos) to improve its products, and human reviewers may read them. That's why the public demo runs on generated sample data, never real logs. Anything a signed-in user sends goes through the same free tier; enabling billing on the Google Cloud project moves the key to paid-tier terms, where prompts aren't used for training.

**Infrastructure as code.** Everything is in [`backend/template.yaml`](../backend/template.yaml) (AWS SAM), with a comment on each resource. Deploys go through a CloudFormation execution role, so the deploy user itself can't create resources directly ([`docs/aws-setup.md`](./aws-setup.md)). The full design is in [`BiteLog Design Doc.md`](../BiteLog%20Design%20Doc.md).

## Tech stack

- Frontend: [Next.js 14](https://nextjs.org/) (App Router), React, TypeScript, [Tailwind CSS](https://tailwindcss.com/) with a custom warm palette, and [Amplify Auth](https://docs.amplify.aws/) for Cognito sign-in. Deployed on Vercel.
- Backend: AWS SAM, Lambda (Node.js 22, TypeScript, esbuild), API Gateway HTTP API, DynamoDB, S3, Cognito, SSM Parameter Store, zod and vitest. AI: Google Gemini through the `@google/genai` SDK.

## Getting started

**Prerequisites:** Node.js 18.17 or newer.

### Option A: fully local (no AWS)

```bash
npm install
cd backend && npm install && npm run dev     # API on :4000, in-memory data, mock AI
# in a second terminal, from the repo root:
npm run dev                                   # app on http://localhost:3000
```

With no Cognito settings, the app runs in **local mode**: you're signed in as a local test user, and any email and password works on `/login`. Sign out to see the public demo.

### Option B: against the deployed stack

Deploy the backend first ([`backend/README.md`](../backend/README.md)). Then create `.env.local` (ignored by git) from [`.env.example`](../.env.example) and fill it in with the stack outputs:

```bash
sam list stack-outputs --stack-name bitelog-dev --profile bitelog
```

```bash
NEXT_PUBLIC_API_URL=<ApiUrl>
NEXT_PUBLIC_DEMO_API_URL=<DemoApiUrl>
NEXT_PUBLIC_COGNITO_USER_POOL_ID=<UserPoolId>
NEXT_PUBLIC_COGNITO_CLIENT_ID=<UserPoolClientId>
```

These values are public: they end up in the browser bundle, and the API is protected by Cognito tokens, not by keeping them secret. Then run `npm run dev` and sign in with the account you created with the CLI.

## Scripts

| Command         | What it does                                  |
| --------------- | --------------------------------------------- |
| `npm run dev`   | Start the dev server with Turbopack           |
| `npm run build` | Production build (also type-checks and lints) |
| `npm start`     | Run the production build                      |
| `npm run lint`  | Lint with ESLint                              |

Backend scripts (tests, local API, deploy, seed) are in [`backend/README.md`](../backend/README.md).

## Project structure

```
app/
  (main)/        Chat (/), Journal, Analytics, Profile, Settings, plus the nav and demo banner
  (auth)/        Sign-in page
  _components/   Shared form UI
  _lib/          Auth (Amplify), API client, journal data provider, image resizing, preferences
backend/         AWS SAM app: Lambdas, template.yaml, tests (see backend/README.md)
  src/shared/    Schemas, stats and helpers shared by the backend and the app
docs/            AWS account setup guide and IAM policies
```

## Docker

```bash
docker build -t bitelog .
docker run -p 3000:3000 --env-file .env.local bitelog
```

The Dockerfile runs the dev server.
