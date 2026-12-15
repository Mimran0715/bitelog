# bitelog

An AI food journal. Log a meal with a sentence or a photo, confirm what the AI extracted, then ask questions about your own logs ("How many days this week did I have caffeine after 3pm?"). Daily and weekly summaries track your goals. It describes patterns in your logs, not medical advice.

A portfolio project built on a serverless AWS backend. **Live demo:** https://bitelog-beta.vercel.app (no sign-in needed). Guests chat with a sample journal and can try one meal photo.

## Stack

- **Frontend:** Next.js 14, React, TypeScript and Tailwind, deployed on Vercel.
- **Backend (`backend/`):** AWS SAM, with Cognito, API Gateway, Lambda, DynamoDB, S3, EventBridge Scheduler, SSM Parameter Store, CloudWatch Logs and IAM.
- **AI:** Google Gemini (`gemini-3.5-flash-lite`, free tier from Google AI Studio) for meal text, photos, chat and summaries, through the official `@google/genai` SDK. It replaced Amazon Bedrock, whose model quota is 0 on a Free plan AWS account. The model sits behind one interface, so a free mock runs locally and in tests.

> **Privacy note:** On the Gemini free tier, Google may use prompts and responses (including photos) to improve its products, and human reviewers may read them. That's why the public demo runs on generated sample data, never real logs, and why the app warns guests before their one demo photo is sent (BiteLog doesn't store it, but Google's free-tier terms still apply). Anything a signed-in user sends goes through the same free tier; enabling billing on the Google Cloud project moves the key to paid-tier terms, where prompts aren't used for training.

## Run it locally (no AWS needed)

```bash
npm install && (cd backend && npm install)
cd backend && npm run dev   # API on :4000, in-memory data, mock AI
npm run dev                 # in a second terminal, from the repo root: http://localhost:3000
```

To use real Gemini locally, put `GEMINI_API_KEY=...` (from [Google AI Studio](https://aistudio.google.com/apikey)) in the root `.env.local` (gitignored) and start the API with `cd backend && MODEL_PROVIDER=gemini npm run dev`. For AWS, the key goes in SSM Parameter Store: see [AWS setup §7](./docs/aws-setup.md#7-gemini-api-key-in-ssm-parameter-store).

## Docs

- [Overview](./docs/overview.md): features, architecture, key decisions, cost controls and setup against AWS.
- [Backend](./backend/README.md): API, Gemini setup and free-tier limits, deploy, seeding, testing chat and photos, and scheduled summaries.
- [AWS setup](./docs/aws-setup.md): account, IAM and budget checklist.
- [Design doc](./BiteLog%20Design%20Doc.md): the original design and what changed during the build.
