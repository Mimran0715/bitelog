// All runtime settings come from environment variables, which template.yaml
// sets from stack parameters. Change a cap or limit by redeploying with a new
// parameter value, not by editing code.

const num = (name: string, fallback: number) => {
  const raw = process.env[name];
  const n = raw === undefined || raw === '' ? fallback : Number(raw);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number`);
  return n;
};

export const config = {
  /** 'mock' (keyword rules, free) or 'gemini' (Google Gemini API). */
  modelProvider: (process.env.MODEL_PROVIDER ?? 'mock') as 'mock' | 'gemini',
  modelId: process.env.MODEL_ID || 'gemini-3.5-flash-lite',
  gemini: {
    /** Set locally only (from .env.local). In AWS the key is read from SSM, see src/lib/secrets.ts. */
    apiKey: process.env.GEMINI_API_KEY ?? '',
    /** Name of the SSM SecureString parameter that holds the key. */
    apiKeyParameter: process.env.GEMINI_API_KEY_PARAM ?? '',
  },
  /** 'dynamodb' when deployed; 'memory' for the local dev server and tests. */
  dataStore: (process.env.DATA_STORE ?? 'dynamodb') as 'dynamodb' | 'memory',
  tableName: process.env.TABLE_NAME ?? '',
  /** 's3' when deployed; 'memory' for the local dev server and tests. */
  photoStore: (process.env.PHOTO_STORE ?? 's3') as 's3' | 'memory',
  photoBucket: process.env.PHOTO_BUCKET ?? '',
  maxUploadBytes: num('MAX_UPLOAD_BYTES', 2_000_000),

  user: {
    maxTokens: num('MAX_TOKENS', 600),
    historyTurns: num('HISTORY_TURNS', 8),
    dailyModelCalls: num('USER_DAILY_MODEL_CALLS', 200),
  },
  demo: {
    maxTokens: num('DEMO_MAX_TOKENS', 300),
    historyTurns: num('DEMO_HISTORY_TURNS', 4),
    /** Shared by every demo visitor; resets at 00:00 UTC. */
    dailyModelCalls: num('DEMO_DAILY_MODEL_CALLS', 100),
    /** Photos all demo visitors can send per UTC day (each also uses a model call). */
    dailyPhotos: num('DEMO_DAILY_PHOTOS', 10),
    /** Photos one IP address can send per UTC day. */
    photosPerIp: num('DEMO_PHOTOS_PER_IP', 1),
  },
  summaries: {
    maxTokens: num('SUMMARY_MAX_TOKENS', 300),
    /** Used for users who haven't logged anything with a timezone yet. */
    defaultTimezone: process.env.SUMMARY_TIMEZONE || 'UTC',
  },
  /** Set only on the scheduled summaries function, which lists users from Cognito. */
  userPoolId: process.env.USER_POOL_ID ?? '',
};

/** Partition used for the public, read-only sample data. */
export const DEMO_USER_ID = 'demo';
