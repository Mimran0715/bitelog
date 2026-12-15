#!/bin/sh
# Build and deploy the stack with the deploy user's CLI profile.
# Extra arguments go to `sam deploy`, e.g.:
#   npm run deploy -- --parameter-overrides ModelProvider=bedrock
set -eu
cd "$(dirname "$0")/.."

PROFILE="${AWS_PROFILE:-bitelog}"
REGION="us-east-2"
ACCOUNT_ID="$(aws sts get-caller-identity --profile "$PROFILE" --query Account --output text)"

sam build
# CloudFormation creates the resources with the cfn-exec-bitelog role; the
# deploy user itself can only drive CloudFormation (see docs/aws-setup.md).
sam deploy \
  --profile "$PROFILE" \
  --region "$REGION" \
  --s3-bucket "bitelog-sam-artifacts-${ACCOUNT_ID}-${REGION}-an" \
  --role-arn "arn:aws:iam::${ACCOUNT_ID}:role/cfn-exec-bitelog" \
  "$@"
