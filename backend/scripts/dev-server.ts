// Local API for development: runs the real Lambda handlers in one Node
// process with in-memory data, in-memory photo storage and the mock model.
// No AWS account, Docker or network needed.
//
//   npm run dev                         -> http://localhost:4000, mock model
//   MODEL_PROVIDER=gemini npm run dev   -> real Gemini calls, key from GEMINI_API_KEY in ../.env.local
//
// Auth is faked: private routes act as the user "local-user". Both "local-user"
// and "demo" start with the same generated sample data, and (with the mock model)
// the summaries job runs once at startup so the analytics page has summaries to show.
// POST /dev/run-summaries {"period":"daily"|"weekly"} runs it again (local only).

import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { parseEnv } from 'node:util';

process.env.DATA_STORE = 'memory';
process.env.PHOTO_STORE = 'memory';
process.env.MODEL_PROVIDER ??= 'mock';
if (process.env.MODEL_PROVIDER === 'gemini' && !process.env.GEMINI_API_KEY) {
  // Take only the key from the frontend's (gitignored) .env.local, not its other settings.
  const envFile = new URL('../../.env.local', import.meta.url);
  const key = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')).GEMINI_API_KEY : undefined;
  if (!key) throw new Error('MODEL_PROVIDER=gemini needs GEMINI_API_KEY (in the environment or ../.env.local)');
  process.env.GEMINI_API_KEY = key;
}

// Import after setting the environment, because config is read at import time.
const { MemoryPhotoStore, setPhotoStore } = await import('../src/lib/photos');
const { getRepo } = await import('../src/lib/repo');
const { seedData } = await import('../src/seed-data');
const { config } = await import('../src/config');
const handlers = {
  chat: (await import('../src/handlers/chat')).handler,
  demoChat: (await import('../src/handlers/demo-chat')).handler,
  entries: (await import('../src/handlers/entries')).handler,
  uploadUrl: (await import('../src/handlers/upload-url')).handler,
  checkIns: (await import('../src/handlers/check-ins')).handler,
  goals: (await import('../src/handlers/goals')).handler,
  demoData: (await import('../src/handlers/demo-data')).handler,
  summaries: (await import('../src/handlers/summaries')).handler,
};
const { handler: summariesJob } = await import('../src/handlers/summaries-job');
const { setUserLister } = await import('../src/lib/users');

const PORT = Number(process.env.PORT ?? 4000);
const ORIGIN = process.env.ALLOWED_ORIGIN ?? 'http://localhost:3000';
const LOCAL_USER = 'local-user';

const photos = new MemoryPhotoStore(`http://localhost:${PORT}`);
setPhotoStore(photos);

const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
for (const user of ['demo', LOCAL_USER]) await getRepo().seed(user, seedData(timezone));

// Stand-in for EventBridge Scheduler + Cognito ListUsers.
setUserLister(async () => [LOCAL_USER]);
// With the real model, don't spend free-tier requests on every restart; run them on demand instead.
if (config.modelProvider === 'mock') for (const period of ['daily', 'weekly']) await summariesJob({ period });

// Same routes as template.yaml. `auth` marks routes on the private (JWT) API.
const routes: { method: string; path: string; handler: keyof typeof handlers; auth: boolean }[] = [
  { method: 'POST', path: '/chat', handler: 'chat', auth: true },
  { method: 'GET', path: '/food-entries', handler: 'entries', auth: true },
  { method: 'POST', path: '/food-entries', handler: 'entries', auth: true },
  { method: 'DELETE', path: '/food-entries/{id}', handler: 'entries', auth: true },
  { method: 'POST', path: '/food-entries/photo-upload-url', handler: 'uploadUrl', auth: true },
  { method: 'GET', path: '/check-ins', handler: 'checkIns', auth: true },
  { method: 'POST', path: '/check-ins', handler: 'checkIns', auth: true },
  { method: 'GET', path: '/goals', handler: 'goals', auth: true },
  { method: 'POST', path: '/goals', handler: 'goals', auth: true },
  { method: 'PUT', path: '/goals/{id}', handler: 'goals', auth: true },
  { method: 'DELETE', path: '/goals/{id}', handler: 'goals', auth: true },
  { method: 'GET', path: '/summaries', handler: 'summaries', auth: true },
  { method: 'POST', path: '/demo/chat', handler: 'demoChat', auth: false },
  { method: 'GET', path: '/demo/food-entries', handler: 'demoData', auth: false },
  { method: 'GET', path: '/demo/check-ins', handler: 'demoData', auth: false },
  { method: 'GET', path: '/demo/goals', handler: 'demoData', auth: false },
  { method: 'GET', path: '/demo/summaries', handler: 'demoData', auth: false },
];

function match(method: string, pathname: string) {
  for (const route of routes) {
    if (route.method !== method) continue;
    const names: string[] = [];
    const pattern = new RegExp(`^${route.path.replace(/\{(\w+)\}/g, (_, n) => (names.push(n), '([^/]+)'))}$`);
    const m = pattern.exec(pathname);
    if (m) return { route, params: Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

async function readBody(req: IncomingMessage, limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function send(res: ServerResponse, status: number, body?: string, headers: Record<string, string> = {}) {
  res.writeHead(status, {
    'access-control-allow-origin': ORIGIN,
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
    ...headers,
  });
  res.end(body);
}

function routeIndex() {
  return {
    api: 'BiteLog local API (mock model, in-memory data). Private routes act as "local-user".',
    routes: [
      ...routes.map((r) => `${r.method} ${r.path}${r.auth ? '' : '  (public demo)'}`),
      'POST /dev/run-summaries  (local only: runs the scheduled summaries job; body {"period":"daily"|"weekly"})',
    ],
    try: [
      `curl -s localhost:${PORT}/demo/goals`,
      `curl -s localhost:${PORT}/chat -H 'content-type: application/json' -d '{"messages":[{"role":"user","text":"I had ramen for lunch"}],"timezone":"America/Chicago"}'`,
    ],
  };
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const method = req.method ?? 'GET';
  if (method === 'OPTIONS') return send(res, 204);

  // Stand-in for the S3 bucket's presigned PUT and GET URLs.
  if (url.pathname.startsWith('/local-photos/')) {
    const key = decodeURIComponent(url.pathname.slice('/local-photos/'.length));
    if (method === 'PUT') {
      try {
        photos.files.set(key, new Uint8Array(await readBody(req, config.maxUploadBytes)));
        return send(res, 200);
      } catch {
        return send(res, 413, 'Photo too large');
      }
    }
    const file = photos.files.get(key);
    return file ? send(res, 200, Buffer.from(file) as never, { 'content-type': 'image/jpeg' }) : send(res, 404);
  }

  const jsonHeader = { 'content-type': 'application/json' };

  // A browser visiting the root gets a list of routes instead of a bare 404.
  if (method === 'GET' && url.pathname === '/') {
    return send(res, 200, JSON.stringify(routeIndex(), null, 2), jsonHeader);
  }

  // Local stand-in for the EventBridge schedule (not part of the deployed API).
  if (method === 'POST' && url.pathname === '/dev/run-summaries') {
    try {
      const { period } = JSON.parse((await readBody(req, 10_000)).toString('utf8') || '{}');
      return send(res, 200, JSON.stringify(await summariesJob({ period })), jsonHeader);
    } catch (err) {
      return send(res, 400, JSON.stringify({ error: (err as Error).message }), jsonHeader);
    }
  }

  const found = match(method, url.pathname);
  if (!found) {
    const allowed = [...new Set(routes.filter((r) => match(r.method, url.pathname)?.route === r).map((r) => r.method))];
    if (allowed.length) {
      return send(res, 405, JSON.stringify({ error: `Use ${allowed.join(' or ')} for ${url.pathname}` }), { ...jsonHeader, allow: allowed.join(', ') });
    }
    return send(res, 404, JSON.stringify({ error: 'Not found', hint: `GET http://localhost:${PORT}/ lists the routes` }), jsonHeader);
  }

  const body = (await readBody(req, 3_000_000)).toString('utf8'); // room for an inline demo photo
  const event = {
    routeKey: `${found.route.method} ${found.route.path}`,
    rawPath: url.pathname,
    body,
    isBase64Encoded: false,
    headers: Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, String(v)])),
    queryStringParameters: Object.fromEntries(url.searchParams),
    pathParameters: found.params,
    requestContext: {
      http: { sourceIp: req.socket.remoteAddress ?? 'local' },
      ...(found.route.auth && { authorizer: { jwt: { claims: { sub: LOCAL_USER } } } }),
    },
  };

  const result = (await handlers[found.route.handler](event as never)) as { statusCode: number; body?: string; headers?: Record<string, string> };
  console.log(`${method} ${url.pathname} -> ${result.statusCode}`);
  send(res, result.statusCode, result.body, result.headers);
}).listen(PORT, () => {
  console.log(`BiteLog local API on http://localhost:${PORT} (model: ${config.modelProvider}, data: in memory)`);
});
