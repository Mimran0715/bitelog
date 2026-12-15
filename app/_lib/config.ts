// Public settings from NEXT_PUBLIC_* environment variables (see .env.example).
// None of these are secrets: they end up in the browser bundle by design.

export const config = {
  apiUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000',
  demoApiUrl: process.env.NEXT_PUBLIC_DEMO_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000',
  userPoolId: process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID || '',
  userPoolClientId: process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID || '',
  /** Largest photo the API accepts (matches the MaxUploadBytes stack parameter). */
  maxUploadBytes: 2_000_000,
};

/**
 * Local mode: no Cognito configured, so the app talks to the backend's local
 * dev server (`cd backend && npm run dev`), which fakes auth as "local-user".
 */
export const localMode = !config.userPoolId || !config.userPoolClientId;
