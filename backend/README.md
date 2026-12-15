# BiteLog backend

A serverless API on AWS, defined in [`template.yaml`](./template.yaml) (AWS SAM). TypeScript Lambdas on Node.js 22. See the [architecture overview](../docs/overview.md#architecture) for how the pieces fit together.

```
src/
  handlers/     one file per Lambda function (thin: auth, validation, response)
  chat/         the chat loop, system prompt and the three tools
  model/        model interface + Bedrock adapter + free mock
  lib/          DynamoDB repository, S3 photo store, HTTP helpers
  shared/       schemas (zod), stats, time and tag helpers (dependency-light; the frontend will import these)
  seed-data.ts  generated sample journal
scripts/        local dev server, seed script, deploy script
test/           vitest, fully offline
```

## Run it locally (no AWS needed)

```bash
cd backend
npm install
npm test          # 25 tests: schemas, tools, chat routing, quotas, handlers
npm run dev       # API on http://localhost:4000 with in-memory data and the mock model
```

The dev server runs the real handlers. Private routes act as the user `local-user`, and both that user and `demo` start with three weeks of sample data. Try:

```bash
curl -s localhost:4000/chat -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","text":"I had ramen for lunch"}],"timezone":"America/Chicago"}'

curl -s localhost:4000/demo/chat -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","text":"How many days this week did I have caffeine after 3pm?"}],"timezone":"America/Chicago"}'
```

## Mock mode

`MODEL_PROVIDER=mock` (the default everywhere, including the deployed stack's `ModelProvider` parameter) replaces Bedrock with keyword rules in `src/model/mock.ts`. It makes the same tool calls a model would, including for photos (it returns a low-confidence "meal from photo" draft), so the full flow runs at no AI cost. Switch to the real model with one deploy parameter:

```bash
npm run deploy -- --parameter-overrides ModelProvider=bedrock
```

## Deploy

Requires the one-time setup in [`docs/aws-setup.md`](../docs/aws-setup.md) (CLI profile `bitelog`, artifact bucket, `cfn-exec-bitelog` role).

```bash
npm run deploy
```

This runs `sam build`, then `sam deploy`, which shows the change set and waits for you to type `y`. The first deploy creates about 40 resources and takes 3 to 5 minutes. Settings such as caps and throttles are template parameters:

```bash
npm run deploy -- --parameter-overrides DemoDailyModelCalls=50 DemoRateLimit=1 AllowedOrigins=http://localhost:3000,https://your-app.vercel.app
```

When passing `--parameter-overrides`, list every parameter you want to differ from its default; values from earlier deploys aren't remembered.

Stack outputs (API URLs, Cognito ids, table name):

```bash
sam list stack-outputs --stack-name bitelog-dev --profile bitelog
```

To remove everything: `sam delete --stack-name bitelog-dev --profile bitelog` (empty the photo bucket first if you uploaded photos).

## Create your account (invite-only)

Self sign-up is off, so create your user with the CLI. The password is read without echoing, so it doesn't land in your shell history.

```bash
export AWS_PROFILE=bitelog
POOL=$(aws cloudformation describe-stacks --stack-name bitelog-dev \
  --query "Stacks[0].Outputs[?OutputKey=='UserPoolId'].OutputValue" --output text)
EMAIL=you@example.com
read -rs PW   # type a password: 12+ chars with upper, lower and a number

aws cognito-idp admin-create-user --user-pool-id "$POOL" --username "$EMAIL" \
  --user-attributes Name=email,Value="$EMAIL" Name=email_verified,Value=true \
  --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id "$POOL" --username "$EMAIL" \
  --password "$PW" --permanent

# Your user id (sub), used to seed your own account:
aws cognito-idp admin-get-user --user-pool-id "$POOL" --username "$EMAIL" \
  --query "UserAttributes[?Name=='sub'].Value" --output text
```

`--message-action SUPPRESS` skips the invitation email, and `--permanent` skips the forced password change on first sign-in.

## Seed sample data

```bash
TABLE=$(aws cloudformation describe-stacks --stack-name bitelog-dev \
  --query "Stacks[0].Outputs[?OutputKey=='TableName'].OutputValue" --output text)
npm run seed -- --table "$TABLE"                    # the public demo (USER#demo)
npm run seed -- --table "$TABLE" --user <your sub>  # optional: your own account
```

The data is generated relative to today, so re-run it to refresh the demo.

## Test the deployed API

```bash
API=$(aws cloudformation describe-stacks --stack-name bitelog-dev \
  --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" --output text)
DEMO=$(aws cloudformation describe-stacks --stack-name bitelog-dev \
  --query "Stacks[0].Outputs[?OutputKey=='DemoApiUrl'].OutputValue" --output text)
CLIENT=$(aws cloudformation describe-stacks --stack-name bitelog-dev \
  --query "Stacks[0].Outputs[?OutputKey=='UserPoolClientId'].OutputValue" --output text)

# Public demo: no token
curl -s "$DEMO/demo/goals"
curl -s "$DEMO/demo/chat" -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","text":"How am I doing on my sleep goal?"}],"timezone":"America/Chicago"}'

# Private API: 401 without a token
curl -s -o /dev/null -w '%{http_code}\n' "$API/goals"

# Get a token (ID token) and call it
TOKEN=$(aws cognito-idp admin-initiate-auth --user-pool-id "$POOL" --client-id "$CLIENT" \
  --auth-flow ADMIN_USER_PASSWORD_AUTH --auth-parameters "USERNAME=$EMAIL,PASSWORD=$PW" \
  --query AuthenticationResult.IdToken --output text)
curl -s "$API/goals" -H "Authorization: Bearer $TOKEN"
curl -s "$API/chat" -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","text":"Two eggs on toast and a black coffee at 8"}],"timezone":"America/Chicago"}'
```

Logs: `sam logs --stack-name bitelog-dev --name ChatFunction --tail --profile bitelog`.

## Scheduled summaries

EventBridge Scheduler invokes `SummariesJobFunction` daily at 06:00 (`{"period":"daily"}`) and on Mondays at 06:30 (`{"period":"weekly"}`), in the `SummaryTimezone` parameter's timezone (default UTC). For every Cognito user plus the demo, the job:

1. takes the user's timezone from their latest entry, so "yesterday" is their yesterday;
2. computes the period's stats with `summarize()` (meals, tags, goal progress, observations);
3. asks the model to phrase them in 2–4 sentences (no tools, `SummaryMaxTokens`), charged to the same daily model-call caps as the chat. If the model is busy, fails or is over its cap, a template writes the text instead;
4. saves it as `SUMMARY#<period>#<last day>` (180-day TTL). Reruns overwrite, so retries never duplicate.

Users with nothing logged in the period are skipped without a model call. The frontend shows the summaries on the analytics page (`GET /summaries`).

Run it by hand after a deploy:

```bash
FN=$(aws cloudformation describe-stacks --stack-name bitelog-dev --profile bitelog \
  --query "Stacks[0].Outputs[?OutputKey=='SummariesJobFunctionName'].OutputValue" --output text)
aws lambda invoke --function-name "$FN" --cli-binary-format raw-in-base64-out \
  --payload '{"period":"weekly"}' --profile bitelog /dev/stdout
```

It prints the counts, for example `"users":2,"written":2,"skipped":0,"failed":0`.

Locally, `npm run dev` runs both periods at startup; run again with `curl -X POST localhost:4000/dev/run-summaries -d '{"period":"daily"}'`. Pause the schedules with `--parameter-overrides SummariesState=DISABLED`.

## API

Private API (`ApiUrl`, every route needs `Authorization: Bearer <Cognito JWT>`):

| Method | Route | Body / query | Returns |
| --- | --- | --- | --- |
| POST | `/chat` | `{ messages: [{role, text}], timezone, photoKey? }` | `{ reply, draft?, data?, disclaimer }` |
| POST | `/food-entries/photo-upload-url` | `{ contentType: "image/jpeg", size }` | `{ uploadUrl, key, expiresIn }` |
| GET | `/food-entries` | `?from=YYYY-MM-DD&to=YYYY-MM-DD` (max 92 days) | `{ entries }` |
| POST | `/food-entries` | a `draft` from `/chat`, possibly edited | `{ entry }` |
| DELETE | `/food-entries/{id}` | | 204 |
| GET / POST | `/check-ins` | `?from&to` / `{ date, skin, sleep, energy }` | `{ checkIns }` / `{ checkIn }` |
| GET / POST | `/goals` | / `{ title, description, metric, target, days }` | `{ goals }` / `{ goal }` |
| PUT / DELETE | `/goals/{id}` | goal body / | `{ goal }` / 204 |
| GET | `/summaries` | | `{ daily, weekly }`: the newest 7 daily and 4 weekly summaries |

Public demo API (`DemoApiUrl`, no auth, read-only, throttled separately): `POST /demo/chat` (no photos), `GET /demo/food-entries`, `GET /demo/check-ins`, `GET /demo/goals`, `GET /demo/summaries`.

Photo flow: `POST /food-entries/photo-upload-url` → browser `PUT`s the resized JPEG to `uploadUrl` with `content-type: image/jpeg` → `POST /chat` with `photoKey` → `POST /food-entries` with the draft (keeps `photoKey`). `GET /food-entries` returns a 1-hour `photoUrl` for each photo.

Schemas live in [`src/shared/schema.ts`](./src/shared/schema.ts).
