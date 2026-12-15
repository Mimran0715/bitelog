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

## 7. Confirm Bedrock access to Nova 2 Lite

Since late 2025, Bedrock turns on Amazon's serverless models (including Nova) by default in commercial regions, so there is no model access form to submit. Check that the inference profile is there:

```bash
aws bedrock get-inference-profile --profile bitelog --region us-east-2 \
  --inference-profile-identifier us.amazon.nova-2-lite-v1:0 --query status
# "ACTIVE"
```

Optional smoke test. It's one real call and costs a fraction of a cent:

```bash
aws bedrock-runtime converse --profile bitelog --region us-east-2 \
  --model-id us.amazon.nova-2-lite-v1:0 \
  --messages '[{"role":"user","content":[{"text":"Reply with the word ok."}]}]' \
  --inference-config maxTokens=10 --query 'output.message.content[0].text'
```

An `AccessDeniedException` here usually means a placeholder `ACCOUNT_ID` is left in the policy.

### If the smoke test says "Too many tokens per day"

`ThrottlingException: Too many tokens per day` on the very first call means Bedrock's quota for the model is applied at 0 on your account. That is common for new accounts and for Free plan accounts. It's not caused by your request, and you can't raise it yourself.

1. Check **Service Quotas → Amazon Bedrock** (us-east-2). Search "Nova 2 Lite" and compare the *Applied* value of the cross-region tokens-per-day quota with the *AWS default*.
2. Free plan accounts: consider upgrading to the Paid plan (**Billing → Free plan → Upgrade**); remaining credits carry over. Don't join an AWS Organization to do it, which expires the credits.
3. Open a case in **Support Center** asking for the default Bedrock quotas for `us.amazon.nova-2-lite-v1:0` in us-east-2.

Nothing else is blocked meanwhile: the stack deploys with `ModelProvider=mock` (the default), and switching to Bedrock later is one parameter.

## Why it's set up this way (interview notes)

- **Two-layer deploy permissions.** The human user can only drive CloudFormation and pass it one role. The execution role can only touch resources whose names start with the stack name `bitelog-`, and the only managed policy it can attach to a role is `AWSLambdaBasicExecutionRole`. Within that name scope it allows whole services (`dynamodb:*`, `s3:*`, `logs:*`), because CloudFormation reads back many settings after creating a resource and those lists change over time. An explicit `Deny` keeps the artifact bucket read-only even though its name also starts with `bitelog-`. **Known gap:** it can still write inline policies on `bitelog-*` roles. The next step would be an IAM permissions boundary on every function role.
- **Cognito and API Gateway** IDs are generated, so those statements can't be scoped by name. That is noted in the statement `Sid`s.
- **Alternative to access keys.** IAM Identity Center (`aws configure sso`) issues short-lived credentials instead of a long-lived key, which is what I'd use for a team. CI will use GitHub OIDC with no stored keys at all (design doc §11).
- **Model:** `us.amazon.nova-2-lite-v1:0` is a US cross-region inference profile. Bedrock can route requests to other US regions for capacity, which is why the Lambda's IAM policy lists the foundation model in any region (`arn:aws:bedrock:*::foundation-model/...`) as well as the profile. Nova (v1) Lite reached end of life on 2026-09-30, so Nova 2 Lite replaces it. The model ID is a config value.
