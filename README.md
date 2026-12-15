# bitelog

An AI food journal. Log a meal with a sentence or a photo, confirm what the AI extracted, then ask questions about your own logs ("How many days this week did I have caffeine after 3pm?"). Daily and weekly summaries track your goals. It describes patterns in your logs, not medical advice.

A portfolio project built on a serverless AWS backend. **Live demo:** https://bitelog-beta.vercel.app (no sign-in needed).

## Stack

- **Frontend:** Next.js 14, React, TypeScript and Tailwind, deployed on Vercel.
- **Backend (`backend/`):** AWS SAM, with Cognito, API Gateway, Lambda, DynamoDB, S3, Bedrock (Nova 2 Lite), EventBridge Scheduler, CloudWatch Logs and IAM.

## Run it locally (no AWS needed)

```bash
npm install && (cd backend && npm install)
cd backend && npm run dev   # API on :4000, in-memory data, mock AI
npm run dev                 # in a second terminal, from the repo root: http://localhost:3000
```

## Docs

- [Overview](./docs/overview.md): features, architecture, key decisions, cost controls and setup against AWS.
- [Backend](./backend/README.md): API, deploy, seeding and scheduled summaries.
- [AWS setup](./docs/aws-setup.md): account, IAM and budget checklist.
- [Design doc](./BiteLog%20Design%20Doc.md): the original design and what changed during the build.
