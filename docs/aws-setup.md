# AWS setup (one-time, by hand)

You do these steps in the console and your own terminal. Nothing here is run by scripts or by Claude.
Region for everything: **us-east-2 (Ohio)**.

Two rules apply throughout:
- Access keys live only in `~/.aws/credentials`. Never put them in chat, in the repo, or in `.env` files.
- Replace `ACCOUNT_ID` in the policy files with your 12-digit account ID (top-right menu in the console).

## 0. Tools on your laptop

- AWS CLI v2: `brew install awscli`
- AWS SAM CLI: `brew install aws-sam-cli`
- Node.js 22, which matches the Lambda runtime `nodejs22.x`.
- Docker is **not** required. SAM builds the TypeScript with esbuild, and the local API runs in plain Node.

## 1. Lock down the root user

1. Sign in as root, open **IAM → Security credentials**, and add an MFA device (an authenticator app is fine).
2. If the root user has any access keys, delete them.
3. From here on, don't use root except for billing settings.

## 2. Budget alerts (do this before anything that can cost money)

1. Go to **Billing and Cost Management → Budgets → Create budget → Customize → Cost budget**.
2. Name it `bitelog-monthly`, with a monthly period and a budgeted amount of **$25**.
3. Under **Advanced options**, make sure **Credits** is **unchecked**. Otherwise your credits cancel out the spend and the alert never fires.
4. Add the alerts, each sent to your email:
   - Actual cost > **40%** ($10)
   - Actual cost > **100%** ($25)
   - Forecasted cost > **100%**
5. Optional and free: **Cost Anomaly Detection → Create monitor (AWS services)** with an email subscription.

If your account is on the AWS **Free plan** (accounts created after July 2025 that use credits), check **Billing → Free tier** for its end date. Free-plan accounts close when the plan expires unless you upgrade them to a paid plan. Your credits carry over when you upgrade.

## 3. Bucket for deploy artifacts

SAM uploads the packaged Lambda code here before CloudFormation deploys it.

1. **S3 → Create bucket** in us-east-2, choosing the **account regional namespace**. Enter the prefix `bitelog-sam-artifacts`; the console appends `-ACCOUNT_ID-us-east-2-an`. No other account can create a bucket with that suffix, so the name can't be squatted. The bucket must be in the same region as the stack, because Lambda only loads code from a bucket in its own region.
2. Keep **Block all public access** on. Encryption: SSE-S3 (the default).

## 4. CloudFormation execution role

This role is what actually creates the Lambdas, the table, the API and so on. Your deploy user can't create those resources directly; it can only ask CloudFormation to do it with this role.

1. **IAM → Roles → Create role**. Trusted entity: **AWS service → CloudFormation**.
2. Skip the managed policies and name the role `cfn-exec-bitelog`.
3. Open the role, choose **Add permissions → Create inline policy → JSON**, and paste in `docs/iam/cfn-exec-policy.json` with `ACCOUNT_ID` filled in. Name it `bitelog-stack-resources`.

If you change this file later (for example when a new kind of resource is added), edit the inline policy and paste the new version.

## 5. Deploy user with MFA

1. **IAM → Policies → Create policy → JSON**. Paste in `docs/iam/deployer-policy.json` with `ACCOUNT_ID` filled in, and name it `BiteLogDeployer`.
2. **IAM → Users → Create user**, named `bitelog-deployer`:
   - Enable console access with a password. This lets you look at resources; you can skip it if you only use the CLI.
   - Attach `BiteLogDeployer` directly. If you also want to browse the console, add `ReadOnlyAccess`.
3. Open the user. Under **Security credentials**, assign an MFA device.
4. Under **Create access key**, choose **Command Line Interface (CLI)**. Copy the key into the next step only. Don't save it anywhere else.

## 6. CLI profile

```bash
aws configure --profile bitelog
# Access key ID / Secret: paste here (this writes ~/.aws/credentials)
# Default region: us-east-2
# Output format: json

aws sts get-caller-identity --profile bitelog   # should show user/bitelog-deployer
```

All project commands will use `--profile bitelog`, or `export AWS_PROFILE=bitelog` in your shell.

## 7. Gemini API key in SSM Parameter Store

BiteLog's AI is Google Gemini, not Bedrock: Bedrock's quota for Nova 2 Lite is applied at 0 on Free plan AWS accounts, and the deploy can't raise it.

1. Create a key at [Google AI Studio → API keys](https://aistudio.google.com/apikey). The free tier needs no billing.
2. Add the `ManageTheGeminiKeyParameter` statement from [`iam/deployer-policy.json`](./iam/deployer-policy.json) to the deploy user's policy, if it isn't there yet.
3. Store the key as a SecureString. `read -rs` keeps it out of your shell history and off the screen:

```bash
read -rs GEMINI_KEY   # paste the key, press Enter
aws ssm put-parameter --profile bitelog --region us-east-2 \
  --name /bitelog/gemini-api-key --type SecureString --value "$GEMINI_KEY"
unset GEMINI_KEY
```

To rotate the key later, run the same command with `--overwrite`. Running Lambdas pick up the new key on their next cold start; to force that, redeploy or update any function setting.

4. Check it's there without printing the value: `aws ssm describe-parameters --profile bitelog --region us-east-2 --parameter-filters Key=Name,Values=/bitelog/gemini-api-key --query 'Parameters[0].Type'` shows `"SecureString"`.

SecureString uses the AWS managed `aws/ssm` KMS key, which is free. The stack doesn't create the parameter, because CloudFormation can't create SecureStrings. It only grants `ssm:GetParameter` on it to the three functions that call the model.

**Free tier terms.** On the free tier, Google may use prompts and responses (including photos) to improve its products, and human reviewers may read them. That's why the public demo only holds generated sample data. Enabling billing on the Google Cloud project moves the key to paid-tier terms, where prompts aren't used this way. Free-tier limits are per model and per project, and small (`gemini-3.8-flash` allowed only 20 requests a day on this project, one reason the default is Flash-Lite). See https://aistudio.google.com/rate-limit.

## Why it's set up this way (interview notes)

- **Two-layer deploy permissions.** The human user can only drive CloudFormation and pass it one role. The execution role can only touch resources whose names start with the stack name `bitelog-`, and the only managed policy it can attach to a role is `AWSLambdaBasicExecutionRole`. Within that name scope it allows whole services (`dynamodb:*`, `s3:*`, `logs:*`), because CloudFormation reads back many settings after creating a resource and those lists change over time. An explicit `Deny` keeps the artifact bucket read-only even though its name also starts with `bitelog-`. **Known gap:** it can still write inline policies on `bitelog-*` roles. The next step would be an IAM permissions boundary on every function role.
- **Cognito and API Gateway** IDs are generated, so those statements can't be scoped by name. That is noted in the statement `Sid`s.
- **Alternative to access keys.** IAM Identity Center (`aws configure sso`) issues short-lived credentials instead of a long-lived key, which is what I'd use for a team. CI will use GitHub OIDC with no stored keys at all (design doc §11).
- **Model:** the plan was Amazon Nova 2 Lite on Bedrock, but the account's Bedrock quota was 0, so the app calls Google Gemini over HTTPS instead. There's no AWS permission for the model itself. The secret is the API key, kept as an SSM SecureString and read at run time by only the three functions that need it, rather than stored in an environment variable. The model ID is a config value.
