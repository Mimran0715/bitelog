# BiteLog Design Doc

Status: Draft. A serverless AWS food journal built as a portfolio project. This doc was generated with Claude based on OG Design.

## 0. Decisions made during the build (December 2026)

These supersede the draft sections they mention.

- **IaC: AWS SAM** (section 4). Region **us-east-2**.
- **Model: Google Gemini** (`gemini-3.5-flash-lite`, a config value), replacing Amazon Nova 2 Lite on Bedrock. Bedrock's quota for Nova 2 Lite was 0 on the Free plan AWS account, so Bedrock is no longer used. The Gemini API key is an SSM SecureString. The free tier may use prompts for training, so the public demo uses sample data only. Sections that mention Bedrock describe the original plan.
- **Synchronous analysis** (sections 4 and 7). Text and photo extraction happens inside the chat request, and the user confirms an editable draft before anything is saved. There's no S3-event analysis Lambda and no `pending` status.
- **One chat endpoint with tool use** (section 6): `POST /chat`, where the model calls `log_entry`, `query_entries` or `get_stats`. The "AI companion chat" moved from deferred to core.
- **Public demo** (section 9). Anonymous visitors use a separate HTTP API (`/demo/*`) without an authorizer: read-only sample data and chat with a global daily cap. One photo per guest: sent inline (never stored), limited to 1 per IP a day and `DemoDailyPhotos` overall, with a notice that the Gemini free tier may use it. There's no demo Cognito user.
- **Entry sort key** (section 5): `ENTRY#<yyyymmddThhmmssZ>-<rand>`. The part after `ENTRY#` is the entry id, so `DELETE /food-entries/{id}` needs no extra lookup.
- **Budgets:** alerts at $10 and $25 (section 8).
- **Scheduled insights** (sections 4 and 7): EventBridge Scheduler (`ScheduleV2`) invokes one job Lambda daily and weekly. It loops over Cognito users plus the demo, computes stats in code and has the model phrase them, with a template fallback. Summaries are stored as `SUMMARY#<period>#<date>` with a TTL and served by `GET /summaries`.
- **Not built yet:** daily stats rollups via Streams (stats are computed on read), `PATCH` for entries, `/journal`, `/ai/summarize`, account deletion.

## 1. Overview

BiteLog is an AI-powered food journal built around frictionless entry. Users log meals as text or photos, check in daily on subjective outcomes (skin, sleep, energy), and get insights that correlate food patterns with those outcomes.

This is a learning and portfolio project, not a product. 

## 2. Goals and non-goals

**Goals**

- Fast, low-friction meal logging (text or photo), with analysis that never blocks the user.
- Track progress toward subjective goals (e.g. clear skin, better sleep, low inflammation) through measurable daily check-ins.
- Show a clean, deployable, well-documented AWS architecture with infrastructure as code and CI/CD.
- Stay safely inside the credit budget, even if the demo is shared publicly.

**Non-goals**

- Production-scale traffic, multi-region availability, or monetization.
- Medical advice or clinical accuracy. Nutrition from photos is an estimate and is presented as one.
- A rich social or sharing layer.

## 3. Requirements

### Functional (MVP)

- Create, edit, and delete food entries from text or a photo.
- Analyze entries asynchronously for nutrition estimates and tags, with user-editable results.
- Submit a daily check-in (skin, sleep, energy, rated 1-5).
- Define goals with a target metric (e.g. skin rating ≥ 4 for N days).
- View daily journal, stats, and AI-generated insights.
- Sign in, and delete the account along with its data.

### Deferred (nice to have)

- Weekly journal view
- Export and share of stats or summaries
- AI companion chat
- Favorites 
- "Same as yesterday" quick re-log.

### Non-functional

- **Durability:** food and check-in data must not be lost (DynamoDB with point-in-time recovery, S3 versioning optional).
- **Availability over consistency:** journal entries are always readable; stats may lag.
- **Responsiveness:** an entry is acknowledged in under 1 second, with analysis filled in afterward.
- **Privacy:** photos are in a private bucket, scoped per user, and served via presigned URLs.
- **Cost ceiling:** hard guardrails so spend stays well under the credit budget.

## 4. Architecture

| Concern | Choice | Notes |
| --- | --- | --- |
| Frontend | Vercel | Calls the API with a Cognito JWT; CORS locked to the Vercel origin |
| Auth | Amazon Cognito | Self-signup disabled; invite-only accounts plus a seeded demo user |
| API | API Gateway (HTTP API) + Lambda | JWT authorizer; user identity comes from the token, never the path |
| Database | DynamoDB (on-demand) | Single-table design; replaces the earlier Aurora plan |
| Photo storage | S3 (private) | Direct upload via presigned URLs |
| Analysis | Lambda + pluggable analyzer | Triggered by S3 events and entry creation |
| Insights | EventBridge Scheduler + Lambda | Scheduled generation, cached in DynamoDB |
| Stats | DynamoDB Streams + Lambda | Asynchronous daily rollups |
| IaC | AWS CDK or SAM | One-command deploy and teardown |
| CI/CD | GitHub Actions | OIDC to an IAM role; no stored access keys |
| Observability | CloudWatch | Structured logs and a few alarms |

Lambdas run outside a VPC. This avoids NAT gateway and RDS Proxy costs, which were the main hidden cost of the original Aurora design.

### Key flows

**Text entry**

1. Client calls `POST /food-entries`. The Lambda writes the entry with `status = pending` and returns immediately.
2. An analysis Lambda is triggered, runs the analyzer, and updates the entry with nutrition, tags, confidence, and `status = complete` or `failed`.

**Photo entry**

1. Client calls `POST /food-entries/photo-upload-url` and receives a presigned S3 URL.
2. Client uploads the photo directly to S3 (resized client-side first).
3. An S3 event triggers the analysis Lambda, which updates the entry. An SQS dead-letter queue can be added for retries.

**Insights**

1. EventBridge Scheduler triggers a daily or weekly job.
2. Correlations and averages are computed deterministically in code.
3. An LLM phrases the computed findings, and the result is cached as a summary item. A template-based fallback is used if the LLM is unavailable or capped.

## 5. Data model (DynamoDB single table)

| Item | PK | SK | Key attributes |
| --- | --- | --- | --- |
| Food entry | `USER#<sub>` | `ENTRY#<eaten_at>#<id>` | text, photo S3 key, nutrition (map), tags, confidence, source, status, raw\_model\_output, model\_version, created\_at, timezone |
| Check-in | `USER#<sub>` | `CHECKIN#<date>` | skin, sleep, energy ratings |
| Goal | `USER#<sub>` | `GOAL#<id>` | title, description, target metric |
| Daily stats | `USER#<sub>` | `STATS#<date>` | aggregated nutrition, tag counts |
| AI summary | `USER#<sub>` | `SUMMARY#<from>#<to>` | text, generated\_at |
| Usage counter | `USER#<sub>` or `GLOBAL` | `USAGE#<date>` | count, TTL |

Design notes:

- Date-range queries are a single `SK between` query, which serves journal and stats reads.
- Timestamps are stored in UTC along with the user's timezone, so "a day" is computed correctly. `eaten_at` is kept separate from `created_at`.
- The journal is a query over entries, not a stored entity. Only generated summaries are stored.
- Cognito owns credentials. The profile is keyed on the Cognito `sub`, with no password fields in the database.

## 6. API

The user is always taken from the JWT.

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/food-entries` | Create a text entry (returns immediately) |
| POST | `/food-entries/photo-upload-url` | Get a presigned S3 upload URL |
| GET | `/food-entries?from=&to=&cursor=` | List entries (paginated) |
| GET | `/food-entries/{id}` | Get one entry |
| PATCH / DELETE | `/food-entries/{id}` | Edit or delete (including correcting AI estimates) |
| POST / GET | `/check-ins` | Submit or list daily check-ins |
| CRUD | `/goals` | Manage goals and target metrics |
| GET | `/stats?from=&to=` | Aggregated stats and progress |
| GET | `/journal?date=` | Journal view for a day |
| POST | `/ai/summarize` | Generate a summary for a range (cached, rate limited) |
| DELETE | `/account` | Delete the account and cascade to all data |

## 7. AI analysis

All AI sits behind one interface, selected by an environment variable:

- `analyze(image or text) -> { nutrition, tags, confidence }`
- `generate_insight(stats) -> text`

**Implementations**

- **Mock:** used for local development and CI so tests never call a paid API.
- **Bedrock:** a small, cheap vision-capable model for the deployed demo, with structured JSON output, capped output tokens, and client-side image resizing. Bedrock has no free tier, so volume is limited by the usage caps below.
- **Optional stretch:** a small open model in a Lambda container image (ECR). Suited to label-style food classification or short text insights, not full vision-language analysis. A free external API (e.g. Gemini free tier) is another option, with the tradeoff that data leaves AWS and free-tier terms change.

**Decisions**

- Insights are computed in code and the LLM only phrases them, which reduces hallucination and lets a small model suffice.
- A template-based fallback always works without an LLM.
- SageMaker real-time endpoints and always-on EC2 or Ollama are avoided because they bill hourly.
- Photo nutrition is shown as an editable estimate with a confidence value, never as fact.

## 8. Cost and abuse controls

Infrastructure (Lambda, API Gateway, DynamoDB on-demand, S3, Cognito) should cost very little at demo scale. Bedrock is the main cost risk. Controls:

- AWS Budgets alerts at about $20 and $50.
- API Gateway throttling per stage or route.
- Per-user and global daily AI-call counters in DynamoDB (atomic conditional writes with TTL).
- Reserved concurrency on the analysis Lambda, as a kill switch set to 0 on a spend spike, so the app degrades to the template fallback.
- No open signup. Accounts are invite-only, plus a seeded demo user.
- WAF is skipped because its fixed monthly cost is out of proportion to the demo.

## 9. Demo mode

- A "Try the demo" button logs visitors into a demo Cognito user whose data is seeded with several weeks of realistic entries, check-ins, goals, and pre-generated summaries.
- Demo reads exercise the real backend at almost no cost. Model-calling routes are disabled or tightly capped for the demo user.
- If writes are allowed, an EventBridge schedule resets the demo data.
- The seed script lives in the repo and doubles as test data.
- The README includes screenshots and a short screen recording, so the project can be evaluated even when the stack is torn down.

## 10. Security and privacy

- Private S3 bucket, keys prefixed by user, presigned GET URLs for viewing.
- Authorization is derived from the JWT `sub` on every route.
- Account deletion cascades to the Cognito user, the S3 prefix, and all DynamoDB items for the user.
- If using external AI providers, review their data-use terms, since food logs are personal data.
- GitHub Actions authenticates to AWS with OIDC to a role, with separate dev and prod stacks.

## 11. CI/CD and testing

- **Pull requests:** unit tests (pytest with moto or DynamoDB Local), TypeScript linting and type checks, and API tests against the mock analyzer.
- **Merge to main:** deploy via CDK or SAM using OIDC credentials.
- **Frontend:** deployed by Vercel, with environment variables for the API URL and Cognito IDs.

## 12. Frontend plan

The frontend is planned as vibe-coded. To keep generated code accurate:

- Finish the backend first and write an OpenAPI spec (or an endpoint list with example JSON) as the contract.
- Screens: login, entry form with camera upload, journal, check-in, stats and insights, and the demo button.
- Review generated code specifically for token storage, upload handling, CORS, and error states.

## 13. Implementation plan

1. **Safety setup:** non-root admin user, MFA, budget alarms, and a monorepo (`infra/`, `backend/`, `frontend/`).
2. **Backend skeleton:** Cognito, HTTP API with JWT authorizer, DynamoDB table, and text-entry CRUD with tests.
3. **Analysis pipeline:** analyzer interface with the mock first, then async text analysis, the photo flow, and finally Bedrock.
4. **Goals, stats, insights:** check-ins, goals, the stats stream, and scheduled insights with the template fallback.
5. **Protection and demo:** throttling, usage counters, kill switch, seed script, demo user and reset, CI/CD, and CloudWatch alarms.
6. **Frontend:** OpenAPI contract, generated UI, review, and Vercel configuration.
7. **Wrap-up:** README with architecture diagram and tradeoffs, screenshots and recording, and `cdk destroy` between demos.

If time is short, steps 1-4 plus demo mode and the README already tell a complete story.

## 14. Open questions and risks

- **Bedrock model choice and credit eligibility:** confirm the chosen model is covered by credits and check its current pricing.
- **Photo nutrition accuracy:** estimates are rough, so editing and confidence display are required UX.
- **Correlation quality:** a few weeks of data from one person is thin, so insights should be phrased as observations, not conclusions.
- **IaC tool:** CDK versus SAM is not yet decided.
- **Demo write policy:** decide whether the demo user can write (with scheduled reset) or is read-only.

### 15. OG Design

Thank you HelloInterview.

![Init Sys Design](./bitelog_v2.png)