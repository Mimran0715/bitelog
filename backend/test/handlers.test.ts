import { describe, expect, it } from 'vitest';
import { handler as chat } from '../src/handlers/chat';
import { handler as demoChat } from '../src/handlers/demo-chat';
import { handler as entries } from '../src/handlers/entries';
import { handler as uploadUrl } from '../src/handlers/upload-url';
import { handler as demoData } from '../src/handlers/demo-data';

// Minimal API Gateway HTTP API (v2) events.
const event = (routeKey: string, body?: unknown, opts: { sub?: string; query?: Record<string, string>; path?: Record<string, string> } = {}) =>
  ({
    routeKey,
    body: body === undefined ? undefined : JSON.stringify(body),
    isBase64Encoded: false,
    queryStringParameters: opts.query,
    pathParameters: opts.path,
    requestContext: opts.sub ? { authorizer: { jwt: { claims: { sub: opts.sub } } } } : {},
  }) as never;

const call = async (fn: (e: never) => Promise<unknown>, e: never) => {
  const res = (await fn(e)) as { statusCode: number; body?: string };
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : undefined };
};

describe('handlers', () => {
  it('rejects private routes without a user', async () => {
    expect((await call(entries, event('GET /food-entries'))).status).toBe(401);
  });

  it('saves a confirmed draft and lists it back', async () => {
    const draft = (await call(chat, event('POST /chat', { messages: [{ role: 'user', text: 'oatmeal with berries' }], timezone: 'UTC' }, { sub: 'u2' }))).body.draft;
    const saved = await call(entries, event('POST /food-entries', draft, { sub: 'u2' }));
    expect(saved.status).toBe(201);
    expect(saved.body.entry.id).toMatch(/^\d{8}T\d{6}Z-[0-9a-f]{8}$/);

    const list = await call(entries, event('GET /food-entries', undefined, { sub: 'u2', query: { from: draft.localDate, to: draft.localDate } }));
    expect(list.body.entries.map((e: any) => e.id)).toContain(saved.body.entry.id);

    // Another user can't see or delete it.
    const other = await call(entries, event('GET /food-entries', undefined, { sub: 'u3', query: { from: draft.localDate, to: draft.localDate } }));
    expect(other.body.entries).toEqual([]);
    const del = await call(entries, event('DELETE /food-entries/{id}', undefined, { sub: 'u3', path: { id: saved.body.entry.id } }));
    expect(del.status).toBe(404);
  });

  it('validates request bodies', async () => {
    const res = await call(entries, event('POST /food-entries', { text: 'x' }, { sub: 'u2' }));
    expect(res.status).toBe(400);
    expect(res.body.details.length).toBeGreaterThan(0);
  });

  it("refuses to read another user's photo", async () => {
    const res = await call(chat, event('POST /chat', { messages: [{ role: 'user', text: 'lunch' }], timezone: 'UTC', photoKey: 'uploads/someone-else/x.jpg' }, { sub: 'u2' }));
    expect(res.status).toBe(403);
  });

  it('enforces the upload size limit and scopes keys to the user', async () => {
    expect((await call(uploadUrl, event('POST /food-entries/photo-upload-url', { contentType: 'image/jpeg', size: 50_000_000 }, { sub: 'u2' }))).status).toBe(413);
    const ok = await call(uploadUrl, event('POST /food-entries/photo-upload-url', { contentType: 'image/jpeg', size: 200_000 }, { sub: 'u2' }));
    expect(ok.body.key).toMatch(/^uploads\/u2\/[0-9a-f-]+\.jpg$/);
  });

  it('keeps the demo read-only and photo-free', async () => {
    const photo = await call(demoChat, event('POST /demo/chat', { messages: [{ role: 'user', text: 'lunch' }], timezone: 'UTC', photoKey: 'uploads/demo/x.jpg' }));
    expect(photo.status).toBe(400);
    const res = await call(demoChat, event('POST /demo/chat', { messages: [{ role: 'user', text: 'a banana' }], timezone: 'UTC' }));
    expect(res.body.draft).toBeDefined(); // a draft for the browser only; nothing saved
    const goals = await call(demoData, event('GET /demo/goals'));
    expect(goals.status).toBe(200);
  });
});
