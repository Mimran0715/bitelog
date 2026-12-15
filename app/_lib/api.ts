import { config } from './config';
import type { ChatResponse, CheckIn, Draft, FoodEntry, Goal, PeriodSummary } from './types';

// Thin client for the BiteLog API. Signed-in users call the private API with
// their Cognito token; visitors call the public demo API, which is read-only.

export type Mode = 'user' | 'demo';
type GetToken = () => Promise<string | null>;

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: { path: string; message: string }[],
  ) {
    super(message);
  }
}

async function request<T>(mode: Mode, path: string, getToken: GetToken, init: RequestInit = {}): Promise<T> {
  const base = mode === 'demo' ? config.demoApiUrl : config.apiUrl;
  const headers = new Headers(init.headers);
  if (init.body) headers.set('content-type', 'application/json');
  if (mode === 'user') {
    const token = await getToken();
    if (token) headers.set('authorization', `Bearer ${token}`);
  }

  let res: Response;
  try {
    res = await fetch(`${base}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, 'Can’t reach the BiteLog API. Check your connection and try again.');
  }
  if (res.status === 204) return undefined as T;

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      res.status === 429
        ? // The API's own limits (e.g. the demo photo) explain themselves; a gateway throttle doesn't.
          (body.error ?? 'Lots of requests right now. Wait a moment and try again.')
        : res.status === 401
          ? 'Your session expired. Please sign in again.'
          : (body.error ?? body.message ?? `Request failed (${res.status})`);
    throw new ApiError(res.status, message, body.details);
  }
  return body as T;
}

const prefix = (mode: Mode) => (mode === 'demo' ? '/demo' : '');
const range = (from: string, to: string) => `?from=${from}&to=${to}`;

export function createApi(mode: Mode, getToken: GetToken) {
  const call = <T>(path: string, init?: RequestInit) => request<T>(mode, path, getToken, init);
  const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });

  return {
    mode,
    /** `photoKey`: an uploaded photo (signed in). `photo`: a base64 JPEG sent inline (demo only, never stored). */
    chat: (body: { messages: { role: 'user' | 'assistant'; text: string }[]; timezone: string; photoKey?: string; photo?: string }) =>
      call<ChatResponse>(`${prefix(mode)}/chat`, post(body)),

    listEntries: async (from: string, to: string) =>
      (await call<{ entries: FoodEntry[] }>(`${prefix(mode)}/food-entries${range(from, to)}`)).entries,
    listCheckIns: async (from: string, to: string) =>
      (await call<{ checkIns: CheckIn[] }>(`${prefix(mode)}/check-ins${range(from, to)}`)).checkIns,
    listGoals: async () => (await call<{ goals: Goal[] }>(`${prefix(mode)}/goals`)).goals,
    /** Written by the scheduled job; newest first. */
    listSummaries: () => call<{ daily: PeriodSummary[]; weekly: PeriodSummary[] }>(`${prefix(mode)}/summaries`),

    // Private API only.
    saveEntry: async (draft: Draft) => (await call<{ entry: FoodEntry }>('/food-entries', post(draft))).entry,
    deleteEntry: (id: string) => call<void>(`/food-entries/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    createGoal: async (goal: Omit<Goal, 'id'>) => (await call<{ goal: Goal }>('/goals', post(goal))).goal,
    updateGoal: async ({ id, ...goal }: Goal) =>
      (await call<{ goal: Goal }>(`/goals/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(goal) })).goal,
    deleteGoal: (id: string) => call<void>(`/goals/${encodeURIComponent(id)}`, { method: 'DELETE' }),

    /** Presigned upload: ask for a URL, then PUT the JPEG straight to S3. Returns the object key. */
    async uploadPhoto(photo: Blob): Promise<string> {
      const { uploadUrl, key } = await call<{ uploadUrl: string; key: string }>(
        '/food-entries/photo-upload-url',
        post({ contentType: 'image/jpeg', size: photo.size }),
      );
      const res = await fetch(uploadUrl, { method: 'PUT', body: photo, headers: { 'content-type': 'image/jpeg' } });
      if (!res.ok) throw new ApiError(res.status, 'The photo upload failed. Please try again.');
      return key;
    },
  };
}

export type Api = ReturnType<typeof createApi>;
