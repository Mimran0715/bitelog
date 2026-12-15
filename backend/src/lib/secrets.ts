import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { config } from '../config';

// The Gemini API key. In AWS it's an SSM Parameter Store SecureString
// (encrypted with the AWS managed aws/ssm KMS key), read once per Lambda
// container and kept in memory. Only the functions that call the model have
// ssm:GetParameter on it. Locally (dev server), GEMINI_API_KEY is used instead.
// CloudFormation can't put a SecureString into a Lambda environment variable,
// which is also safer: the key never appears in the function's configuration.

let cached: Promise<string> | undefined;

export function getGeminiApiKey(): Promise<string> {
  if (config.gemini.apiKey) return Promise.resolve(config.gemini.apiKey);
  cached ??= readFromSsm().catch((err) => {
    cached = undefined; // retry on the next request instead of caching the failure
    throw err;
  });
  return cached;
}

async function readFromSsm(): Promise<string> {
  const name = config.gemini.apiKeyParameter;
  if (!name) throw new Error('No Gemini API key: set GEMINI_API_KEY or GEMINI_API_KEY_PARAM');
  const res = await new SSMClient({}).send(new GetParameterCommand({ Name: name, WithDecryption: true }));
  const value = res.Parameter?.Value;
  if (!value) throw new Error(`SSM parameter ${name} is empty`);
  return value;
}
